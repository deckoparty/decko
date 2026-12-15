// Optional identity lives in the main window's Rust process. Do not put it
// in settings, a project, collaboration state, the CLI or the webview.
mod flow;
use crate::runner::dpapi;
use std::{path::PathBuf, sync::Mutex};
use tauri::{State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::oneshot;

#[derive(Default)]
pub struct Party {
	revoked: tokio::sync::watch::Sender<()>,
	operation: tokio::sync::Mutex<Option<String>>,
	cancel: Mutex<Option<oneshot::Sender<()>>>,
}

impl Party {
	// Native-only credential lease. Dropping every in-flight HTTP future on
	// sign-out is as important as removing the persisted token.
	pub(crate) fn lease(&self) -> flow::Result<(String, tokio::sync::watch::Receiver<()>)> {
		let session = self.operation.try_lock().map_err(|_| "busy")?;
		let token = session.clone().or_else(stored).filter(|t| flow::valid_token(t)).ok_or("unauthorized")?;
		Ok((token, self.revoked.subscribe()))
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
		party.revoked.send_replace(());
		*session = None;
		forget()?;
		return Ok(status(None, false));
	}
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
	party.revoked.send_replace(());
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
