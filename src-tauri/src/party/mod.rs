// Optional identity lives in the main window's Rust process. Do not put it
// in settings, a project, collaboration state, the CLI or the webview.
mod flow;
use crate::runner::dpapi;
use sha2::{Digest, Sha256};
use std::{path::PathBuf, sync::Mutex};
use tauri::{State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::oneshot;

#[derive(Default)]
pub struct Party {
	pub(crate) checkout: crate::cloud::checkout::Checkout,
	revoked: tokio::sync::watch::Sender<()>,
	operation: tokio::sync::Mutex<Option<String>>,
	cancel: Mutex<Option<oneshot::Sender<()>>>,
	activity_scope: Mutex<Option<(String, String)>>,
}

pub(crate) struct ActivityLease {
	pub token: String,
	pub revoked: tokio::sync::watch::Receiver<()>,
	pub local_account: String,
	pub choice_session: String,
}

fn choice_session(token: &str) -> String {
	format!("{:x}", Sha256::digest(format!("decko/ppt/usage/choice-session/v1/{token}")))
}
fn local_account(account: &str) -> String {
	format!("{:x}", Sha256::digest(format!("decko/ppt/usage/local-account/v1/{account}")))
}

impl Party {
	// No account lookup or token decryption for product counts. Never call an
	// unverified, possibly persisted session a guest.
	pub(crate) fn signal_guest(&self) -> Option<bool> {
		let session = self.operation.try_lock().ok()?;
		if session.is_some() { return Some(false); }
		if let Some(path) = path() {
			if path.try_exists().ok()? { return None; }
		}
		Some(true)
	}

	pub(crate) fn billing_epoch(&self) -> tokio::sync::watch::Receiver<()> {
		self.revoked.subscribe()
	}

	// The HTTP lease is cancellable, but creating/focusing a native window is
	// synchronous. Don't let logout run between this last check and the handoff.
	pub(crate) fn billing_handoff(
		&self, epoch: &tokio::sync::watch::Receiver<()>, handoff: impl FnOnce() -> flow::Result<()>,
	) -> flow::Result<()> {
		let _session = self.operation.try_lock().map_err(|_| "busy")?;
		if epoch.has_changed().unwrap_or(true) { return Err("unauthorized"); }
		handoff()
	}

	pub(crate) async fn billing_notice(
		&self, epoch: &tokio::sync::watch::Receiver<()>, notify: impl FnOnce(),
	) -> bool {
		let mut alive = epoch.clone();
		let _session = tokio::select! { biased;
			_ = alive.changed() => return false,
			guard = self.operation.lock() => guard,
		};
		if epoch.has_changed().unwrap_or(true) { return false; }
		notify();
		true
	}

	// Native-only credential lease. Dropping every in-flight HTTP future on
	// sign-out is as important as removing the persisted token.
	pub(crate) fn lease(&self) -> flow::Result<(String, tokio::sync::watch::Receiver<()>)> {
		let session = self.operation.try_lock().map_err(|_| "busy")?;
		let token = session.clone().or_else(stored).filter(|t| flow::valid_token(t)).ok_or("unauthorized")?;
		Ok((token, self.revoked.subscribe()))
	}

	fn remember_activity_scope(&self, token: &str, account: &str) {
		if let Ok(mut scope) = self.activity_scope.lock() {
			*scope = Some((choice_session(token), local_account(account)));
		}
	}
	fn activity_scope(&self, proof: &str) -> Option<String> {
		self.activity_scope.lock().ok()?.as_ref()
			.filter(|(session, _)| session == proof).map(|(_, local)| local.clone())
	}
	fn clear_activity_scope(&self) {
		if let Ok(mut scope) = self.activity_scope.lock() { scope.take(); }
	}

	// Only a settings/status render may resolve a persisted session with the
	// existing issuer's /me. Foreground pings never resolve identity over the
	// network to discover whether collection is allowed.
	pub(crate) async fn activity_lease(&self, verify: bool) -> flow::Result<ActivityLease> {
		let (token, mut revoked) = self.lease()?;
		let choice_session = choice_session(&token);
		let local_account = if let Some(local) = self.activity_scope(&choice_session) {
			local
		} else {
			if !verify { return Err("unauthorized"); }
			let account = tokio::select! { biased;
				_ = revoked.changed() => return Err("unauthorized"),
				result = flow::account(&token) => result?,
			}.ok_or("unauthorized")?;
			if revoked.has_changed().unwrap_or(true) { return Err("unauthorized"); }
			self.remember_activity_scope(&token, &account);
			local_account(&account)
		};
		if revoked.has_changed().unwrap_or(true) { return Err("unauthorized"); }
		Ok(ActivityLease { token, revoked, local_account, choice_session })
	}

}

#[derive(serde::Serialize)]
pub struct Status {
	// Just the short account hint shown on the confirmation page.
	account: Option<String>,
	persistent: bool,
}

fn main_only(window: &WebviewWindow) -> flow::Result<()> {
	if window.label() != "main" {
		return Err("denied");
	}
	if !crate::cloud::configured() {
		return Err("unavailable");
	}
	Ok(())
}

// Windows DPAPI is per-user. On unsupported platforms, or if it fails,
// explicitly report a memory-only session. Never fall back to plaintext.
fn path() -> Option<PathBuf> {
	if !cfg!(windows) {
		return None;
	}
	Some(
		dirs::data_local_dir()?
			.join(crate::control::IDENT)
			.join("party-session.bin"),
	)
}
fn stored() -> Option<String> {
	let bytes = std::fs::read(path()?).ok()?;
	let token = String::from_utf8(dpapi::unprotect(&bytes)?).ok()?;
	flow::valid_token(&token).then_some(token)
}
fn persist(token: &str) -> Option<()> {
	let file = path()?;
	let sealed = dpapi::protect(token.as_bytes())?;
	std::fs::create_dir_all(file.parent()?).ok()?;
	std::fs::write(file, sealed).ok()
}
fn forget() -> flow::Result<()> {
	if let Some(file) = path() {
		if let Err(e) = std::fs::remove_file(file) {
			if e.kind() != std::io::ErrorKind::NotFound {
				return Err("storage");
			}
		}
	}
	Ok(())
}
fn status(account: Option<String>, persistent: bool) -> Status {
	Status {
		account: account.map(|id| id.chars().take(8).collect()),
		persistent,
	}
}

#[tauri::command]
pub async fn party_status(window: WebviewWindow, party: State<'_, Party>) -> flow::Result<Status> {
	main_only(&window)?;
	let mut session = party.operation.try_lock().map_err(|_| "busy")?;
	let persistent = stored();
	let Some(token) = session.as_ref().or(persistent.as_ref()) else {
		return Ok(status(None, false));
	};
	let account = flow::account(token).await?;
	if account.is_none() {
		party.clear_activity_scope();
		party.revoked.send_replace(());
		party.checkout.logout(&window);
		*session = None;
		forget()?;
		return Ok(status(None, false));
	}
	if let Some(account) = &account { party.remember_activity_scope(token, account); }
	Ok(status(account, persistent.as_ref() == Some(token)))
}

#[tauri::command]
pub async fn party_sign_in(window: WebviewWindow, party: State<'_, Party>) -> flow::Result<Status> {
	main_only(&window)?;
	let mut session = party.operation.try_lock().map_err(|_| "busy")?;
	if session.is_some() || stored().is_some() {
		return Err("busy");
	}
	let (tx, rx) = oneshot::channel();
	*party.cancel.lock().map_err(|_| "busy")? = Some(tx);
	let login = async {
		let login = flow::Login::start().await?;
		window
			.opener()
			.open_url(login.url(), None::<&str>)
			.map_err(|_| "browser")?;
		login.finish().await
	};
	let outcome = tokio::select! {biased;
		_=rx=>Err("cancelled"),
		result=login=>result,
	};
	party.cancel.lock().map_err(|_| "busy")?.take();
	let signed = outcome?;
	let persistent = persist(&signed.token).is_some();
	party.remember_activity_scope(&signed.token, &signed.account);
	*session = Some(signed.token);
	let _ = window.set_focus();
	Ok(status(Some(signed.account), persistent))
}

#[tauri::command]
pub fn party_cancel(window: WebviewWindow, party: State<'_, Party>) -> flow::Result<()> {
	main_only(&window)?;
	if let Some(cancel) = party.cancel.lock().map_err(|_| "busy")?.take() {
		let _ = cancel.send(());
	}
	Ok(())
}

#[tauri::command]
pub async fn party_sign_out(window: WebviewWindow, party: State<'_, Party>) -> flow::Result<()> {
	main_only(&window)?;
	let mut session = party.operation.try_lock().map_err(|_| "busy")?;
	party.clear_activity_scope();
	party.revoked.send_replace(());
	party.checkout.logout(&window);
	let token = session.take().or_else(stored);
	let removed = forget();
	// Revoke even if this PC refused to remove the file. Never let a failed
	// connection restore an already-cleared credential on the next launch.
	let result = if let Some(token) = token {
		flow::logout(&token).await
	} else {
		Ok(())
	};
	removed?;
	result.map_err(|_| "offline_logout")
}

#[cfg(test)]
mod activity_scope_tests {
	use super::*;
	#[test]
	fn no_handoff_during_or_after_sign_out() {
		let party = Party::default();
		let epoch = party.billing_epoch();
		assert_eq!(party.billing_handoff(&epoch, || Ok(())), Ok(()));
		let operation = party.operation.try_lock().unwrap();
		assert_eq!(party.billing_handoff(&epoch, || panic!("signing out")), Err("busy"));
		party.revoked.send_replace(());
		drop(operation);
		assert_eq!(party.billing_handoff(&epoch, || panic!("old login")), Err("unauthorized"));
	}

	#[tokio::test]
	async fn checkout_notices_do_not_cross_the_login_epoch() {
		let party = Party::default();
		let before = party.billing_epoch();
		assert!(party.billing_notice(&before, || {}).await);
		let _operation = party.operation.lock().await;
		party.revoked.send_replace(());
		assert!(!tokio::time::timeout(
			std::time::Duration::from_secs(1),
			party.billing_notice(&before, || panic!("revoked checkout result")),
		).await.unwrap(), "old result must not wait on an unrelated account operation");
	}

	#[tokio::test]
	async fn choices_are_account_local_and_pending_choices_are_session_local() {
		let party = Party::default();
		let fixture_token = |hex: &str| format!("ppt.{}.{}", hex.repeat(2), hex.repeat(64));
		let a = fixture_token("a");
		let b = fixture_token("b");
		let a_later = fixture_token("c");
		let account_a = "1".repeat(64);
		let account_b = "2".repeat(64);
		*party.operation.lock().await = Some(a.clone());
		party.remember_activity_scope(&a, &account_a);
		let first = party.activity_lease(false).await.unwrap();
		assert_ne!(first.local_account, account_a);
		party.clear_activity_scope();
		party.revoked.send_replace(());
		assert!(first.revoked.has_changed().unwrap());
		*party.operation.lock().await = Some(b.clone());
		assert!(party.activity_lease(false).await.is_err(), "no network or reuse of the previous scope");
		party.remember_activity_scope(&b, &account_b);
		let second = party.activity_lease(false).await.unwrap();
		assert_ne!(first.local_account, second.local_account);
		assert_ne!(first.choice_session, second.choice_session);
		*party.operation.lock().await = Some(a_later.clone());
		party.remember_activity_scope(&a_later, &account_a);
		let first_again = party.activity_lease(false).await.unwrap();
		assert_eq!(first.local_account, first_again.local_account);
		assert_ne!(first.choice_session, first_again.choice_session, "the old screen cannot save a preference");
	}
}
