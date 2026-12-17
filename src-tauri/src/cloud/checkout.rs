// The gateway and Paddle run in an ephemeral, unprivileged webview, never in
// the editor. The only message back is an account-free status for the editor.
use super::{authorized, http::{DiscardOutcome, approved_handoff}, model::{Result, digest, sha}};
use crate::party::Party;
use std::{collections::BTreeSet, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager, Runtime, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, webview::NewWindowResponse};
use tokio::sync::watch;

pub(super) static OPENING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
const RETURN: &str = "https://decko.party/";
const CLOSED: &str = "decko-checkout-closed";
const FAILED: &str = "checkout_window";

// Wry also reports child-frame navigations on macOS. Match the gateway's
// Paddle frame-src, not an arbitrary HTTPS URL or another Decko transaction.
// Issuer flows needing other hosts/popups can use the explicit browser option.
fn allowed(next: &Url, pinned: &Url) -> bool {
	next == pinned || next.as_str() == "about:blank" || (
		next.scheme() == "https" && next.username().is_empty() && next.password().is_none()
		&& next.port().is_none() && next.host_str().is_some_and(|host| {
			[".paddle.com", ".paddle.net"].iter().any(|suffix| {
				host.strip_suffix(suffix).is_some_and(|prefix| !prefix.is_empty())
			})
		})
	)
}

struct Active {
	label: String,
	parent: String,
	owners: BTreeSet<String>,
	scope: String,
	transaction: String,
	close_token: Option<String>,
	epoch: watch::Receiver<()>,
	presented: bool,
	closing: bool,
	notifying_owners: bool,
}

struct CloseIntent {
	observers: BTreeSet<String>,
	scope: String,
	token: String,
	epoch: watch::Receiver<()>,
}

#[derive(Clone, Copy, serde::Serialize)]
struct Notice {
	cancel: &'static str,
}

impl Active {
	fn new(owner: &str, scope: &str, url: &str, close_token: Option<String>, epoch: watch::Receiver<()>) -> Self {
		Self {
			// Labels are discoverable by other windows. Never use a transaction
			// or an account identifier, or a label covered by the deck-* ACL.
			label: format!("checkout-{}", uuid::Uuid::new_v4()),
			parent: owner.to_owned(),
			owners: BTreeSet::from([owner.to_owned()]),
			scope: scope.to_owned(),
			transaction: digest(url.as_bytes()),
			close_token,
			epoch,
			presented: false,
			closing: false,
			notifying_owners: false,
		}
	}

	fn reusable(&self, scope: &str, url: &str) -> bool {
		!self.closing && !self.epoch.has_changed().unwrap_or(true)
			&& self.scope == scope && self.transaction == digest(url.as_bytes())
	}

	fn suppress(&mut self) {
		self.closing = true;
		self.close_token = None;
	}

	fn claim_close(&mut self) -> Option<CloseIntent> {
		if self.closing { return None; }
		self.closing = true;
		if !self.presented || self.epoch.has_changed().unwrap_or(true) { return None; }
		let token = self.close_token.take().filter(|value| sha(value))?;
		self.notifying_owners = true;
		let mut observers = self.owners.clone();
		observers.insert("main".into());
		Some(CloseIntent { observers, scope: self.scope.clone(), token, epoch: self.epoch.clone() })
	}
}

#[derive(Default)]
pub(crate) struct Checkout(Mutex<Option<Active>>);

fn front<R: Runtime>(child: &WebviewWindow<R>) -> Result<()> {
	child.unminimize().and_then(|_| child.show()).and_then(|_| child.set_focus()).map_err(|_| FAILED)
}

fn isolated(owner: &WebviewWindow, label: &str, pinned: Url) -> Result<WebviewWindow> {
	let app = owner.app_handle();
	let returning = label.to_owned();
	WebviewWindowBuilder::new(app, label, WebviewUrl::External(pinned.clone()))
		.parent(owner).map_err(|_| FAILED)?
		.title("Decko · Paddle 결제")
		.inner_size(960.0, 760.0)
		.min_inner_size(390.0, 480.0)
		.center()
		.visible(false)
		.incognito(true)
		.devtools(false)
		.on_download(|_, _| false)
		.on_new_window(|_, _| NewWindowResponse::Deny)
		.on_navigation({
			let app = app.clone();
			move |next| {
				if next.as_str() == RETURN {
					// Never navigate the checkout to a marketing page. Defer closing
					// until after WebKit's navigation decision; no local paid flag.
					app.state::<Party>().checkout.suppress_label(&returning);
					let app = app.clone();
					let label = returning.clone();
					tauri::async_runtime::spawn(async move {
						if let Some(child) = app.get_webview_window(&label) { let _ = child.destroy(); }
					});
					return false;
				}
				allowed(next, &pinned)
			}
		})
		.build().map_err(|_| FAILED)
}

impl Checkout {
	// Never hold the state lock across a native call: destroy may deliver its
	// callback on the UI thread while the command waits for that thread.
	fn close<R: Runtime>(&self, owner: &WebviewWindow<R>, scope: Option<&str>) -> Result<()> {
		let label = {
			let mut active = self.0.lock().map_err(|_| FAILED)?;
			let Some(current) = active.as_mut() else { return Ok(()) };
			if scope.is_some_and(|s| current.scope != s) { return Err("account"); }
			current.suppress();
			current.label.clone()
		};
		if let Some(child) = owner.get_webview_window(&label) {
			let _ = child.hide();
			child.destroy().map_err(|_| FAILED)?;
		}
		Ok(())
	}

	pub(crate) fn logout(&self, owner: &WebviewWindow) {
		let _ = self.close(owner, None);
	}

	pub(crate) fn suppress_parent_close(&self, parent: &str) {
		if let Ok(mut active) = self.0.lock() {
			if let Some(current) = active.as_mut().filter(|current| current.parent == parent) {
				current.suppress();
			}
		}
	}

	fn suppress_label(&self, label: &str) {
		if let Ok(mut active) = self.0.lock() {
			if let Some(current) = active.as_mut().filter(|current| current.label == label) {
				current.suppress();
			}
		}
	}

	fn claim_close(&self, label: &str) -> Option<CloseIntent> {
		self.0.lock().ok()?.as_mut().filter(|current| current.label == label)?.claim_close()
	}

	fn mark_presented(&self, label: &str) -> Result<()> {
		if let Some(current) = self.0.lock().map_err(|_| FAILED)?.as_mut().filter(|current| current.label == label) {
			current.presented = !current.closing;
		}
		Ok(())
	}

	fn finished(&self, label: &str) -> BTreeSet<String> {
		let Ok(mut active) = self.0.lock() else { return BTreeSet::new() };
		// A delayed Destroyed from the previous payment must not reset a new one.
		active.take_if(|current| current.label == label).map(|current| {
			// The cancellation job (not Destroyed) updates these windows.
			if current.notifying_owners { BTreeSet::new() } else { current.owners }
		}).unwrap_or_default()
	}

	pub(super) fn open(
		&self, owner: &WebviewWindow, scope: &str, url: &str, close_token: Option<String>, epoch: watch::Receiver<()>,
	) -> Result<()> {
		self.present(owner, scope, url, close_token, epoch, isolated)
	}

	fn present<R: Runtime>(
		&self, owner: &WebviewWindow<R>, scope: &str, url: &str, close_token: Option<String>, epoch: watch::Receiver<()>,
		build: impl FnOnce(&WebviewWindow<R>, &str, Url) -> Result<WebviewWindow<R>>,
	) -> Result<()> {
		if !approved_handoff(url, false) || !crate::windows::is_app(owner.label()) { return Err("denied"); }
		if epoch.has_changed().unwrap_or(true) { return Err("unauthorized"); }
		let pinned = Url::parse(url).map_err(|_| FAILED)?;
		let reuse = self.0.lock().map_err(|_| FAILED)?.as_mut()
			.filter(|c| c.reusable(scope, url)).map(|c| {
				c.owners.insert(owner.label().to_owned());
				c.close_token.clone_from(&close_token);
				c.label.clone()
			});
		if let Some(label) = reuse {
			if let Some(child) = owner.get_webview_window(&label) {
				return front(&child);
			}
		}
		self.close(owner, None)?;
		let current = Active::new(owner.label(), scope, url, close_token, epoch);
		let label = current.label.clone();
		let app = owner.app_handle().clone();
		let child = build(owner, &label, pinned)?;
		*self.0.lock().map_err(|_| FAILED)? = Some(current);
		child.on_window_event(move |event| {
			let checkout = &app.state::<Party>().checkout;
			match event {
				// Programmatic code must use destroy, never close, which would
				// synthesize a CloseRequested as if the person pressed X.
				WindowEvent::CloseRequested { .. } => request_discard(&app, &label),
				WindowEvent::Destroyed => {
					for origin in checkout.finished(&label) {
						let _ = app.emit_to(origin, CLOSED, ());
					}
				}
				_ => {}
			}
		});
		if let Err(error) = front(&child) {
			self.suppress_label(child.label());
			let _ = child.destroy();
			return Err(error);
		}
		self.mark_presented(child.label())?;
		Ok(())
	}
}

fn request_discard<R: Runtime>(app: &AppHandle<R>, label: &str) {
	let checkout = &app.state::<Party>().checkout;
	// Serialize with browser handoff, manual dismiss and another checkout.
	// An overlapping command or shutdown is ambiguous: leave the draft alone.
	let Ok(gate) = OPENING.try_lock() else { checkout.suppress_label(label); return };
	if app.get_webview_window("main").is_none() {
		checkout.suppress_label(label);
		return;
	}
	let Some(CloseIntent { observers, scope, token, mut epoch }) = checkout.claim_close(label) else { return };
	let app = app.clone();
	tauri::async_runtime::spawn(async move {
		let _gate = gate;
		let party = app.state::<Party>();
		let notify = |cancel: Option<&'static str>| {
			for label in &observers {
				if let Some(cancel) = cancel { let _ = app.emit_to(label.as_str(), CLOSED, Notice { cancel }); }
				else { let _ = app.emit_to(label.as_str(), CLOSED, ()); }
			}
		};
		if !party.billing_notice(&epoch, || notify(Some("checking"))).await {
			notify(None);
			return;
		}
		let future = authorized(&party, |api| async move { api.discard_checkout_on_close(&scope, &token).await });
		let result = tokio::select! { biased;
			_ = epoch.changed() => Err("unauthorized"),
			result = tokio::time::timeout(Duration::from_secs(30), future) => result.unwrap_or(Err("offline")),
		};
		// A session refresh might race the request. Never put the old user's
		// terminal result in a newly signed-in user's UI.
		let cancel = match result {
			Ok(DiscardOutcome::Discarded { .. }) => "discarded",
			Ok(DiscardOutcome::Pending { .. }) => "pending",
			Err("unauthorized" | "account") => {
				notify(None);
				return;
			}
			Err(_) => "failed",
		};
		if !party.billing_notice(&epoch, || notify(Some(cancel))).await {
			notify(None);
		}
	});
}

pub(super) fn dismiss(owner: &WebviewWindow, scope: &str) -> Result<()> {
	owner.state::<Party>().checkout.close(owner, Some(scope))
}

#[cfg(test)]
mod tests {
	use super::*;
	const URL: &str = "https://decko.party/checkout/?_ptxn=txn_0123456789abcdefghijklmnop";
	const OTHER: &str = "https://decko.party/checkout/?_ptxn=txn_0123456789abcdefghijklmnoq";

	#[test]
	fn only_same_transaction_and_isolated_paddle_frames_can_navigate() {
		let pinned = Url::parse(URL).unwrap();
		for url in [URL, "about:blank", "https://checkout.paddle.com/frame", "https://sandbox-checkout.paddle.net/"] {
			assert!(allowed(&Url::parse(url).unwrap(), &pinned), "{url}");
		}
		for url in [OTHER, RETURN, "https://decko.party/checkout/", "http://checkout.paddle.com/",
			"https://checkout.paddle.com.evil.example/", "https://notpaddle.net/", "https://checkout.paddle.com:1443/",
			"https://paddle.com@evil.example/", "https://evil.example@checkout.paddle.com/", "tauri://localhost/",
			"http://tauri.localhost/", "file:///tmp/test", "data:text/html,test", "https://decko.party/?anything"] {
			assert!(!allowed(&Url::parse(url).unwrap(), &pinned), "{url}");
		}
	}

	#[test]
	fn mock_checkout_reuses_only_the_live_payment_and_forbids_untrusted_callers() {
		use tauri::test::{MockRuntime, mock_builder};
		fn build(owner: &WebviewWindow<MockRuntime>, name: &str, url: Url) -> Result<WebviewWindow<MockRuntime>> {
			// MockRuntime has no native NSWindow to parent. It creates no real webview or network.
			WebviewWindowBuilder::new(owner.app_handle(), name, WebviewUrl::External(url)).build().map_err(|_| FAILED)
		}
		let app = mock_builder().manage(Party::default()).build(tauri::generate_context!(test = true)).unwrap();
		let first = WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
		let deck = WebviewWindowBuilder::new(&app, "deck-1", Default::default()).build().unwrap();
		let party = app.state::<Party>();
		let (sender, epoch) = watch::channel(());
		let show = |owner, scope, url| party.checkout.present(owner, scope, url, None, epoch.clone(), build);
		let label = || party.checkout.0.lock().unwrap().as_ref().unwrap().label.clone();
		assert_eq!(show(&first, "a", RETURN), Err("denied"));
		show(&first, "a", URL).unwrap();
		let old = label();
		let untrusted = app.get_webview_window(&old).unwrap();
		assert_eq!(show(&untrusted, "a", URL), Err("denied"));
		show(&deck, "a", URL).unwrap();
		assert_eq!(label(), old);
		assert_eq!(app.webview_windows().len(), 3);
		assert_eq!(party.checkout.close(&first, Some("b")), Err("account"));
		show(&first, "a", OTHER).unwrap();
		assert_ne!(label(), old);
		let other = label();
		show(&first, "b", OTHER).unwrap();
		assert_ne!(label(), other);
		sender.send_replace(());
		assert_eq!(show(&first, "b", OTHER), Err("unauthorized"));
		party.checkout.close(&first, None).unwrap();
		assert!(party.checkout.0.lock().unwrap().as_ref().unwrap().closing);
	}

	#[test]
	fn reuse_is_account_transaction_and_login_specific() {
		let (sender, epoch) = watch::channel(());
		let current = Active::new("main", "a", URL, None, epoch);
		assert!(!crate::windows::is_app(&current.label));
		assert!(!current.label.contains("txn_"));
		assert!(current.reusable("a", URL));
		assert!(!current.reusable("b", URL));
		assert!(!current.reusable("a", OTHER));
		sender.send_replace(());
		assert!(!current.reusable("a", URL));
		let next = Active::new("deck-1", "b", OTHER, None, sender.subscribe());
		let id = next.label.clone();
		let windows = Checkout(Mutex::new(Some(next)));
		assert!(windows.finished(&current.label).is_empty());
		assert_eq!(windows.finished(&id), BTreeSet::from(["deck-1".into()]));
		assert!(windows.finished(&id).is_empty());
	}

	#[test]
	fn only_a_presented_live_checkout_can_claim_one_user_close_intent() {
		let (auth, epoch) = watch::channel(());
		let token = "1".repeat(64);
		let make = || Active::new("main", "scope", URL, Some(token.clone()), auth.subscribe());
		let mut active = make();
		active.presented = true;
		active.owners.insert("deck-1".into());
		let label = active.label.clone();
		let checkout = Checkout(Mutex::new(Some(active)));
		assert!(checkout.claim_close("unrelated-or-old-window").is_none());
		let intent = checkout.claim_close(&label).unwrap();
		assert_eq!(intent.scope, "scope");
		assert_eq!(intent.token, token);
		assert_eq!(intent.observers, BTreeSet::from(["deck-1".into(), "main".into()]));
		assert!(checkout.claim_close(&label).is_none());
		assert!(checkout.finished(&label).is_empty());
		assert!(!intent.epoch.has_changed().unwrap());
		auth.send_replace(());
		assert!(intent.epoch.has_changed().unwrap());

		let mut revoked = Active::new("main", "scope", URL, Some(token.clone()), epoch);
		revoked.presented = true;
		assert!(revoked.claim_close().is_none());
		assert!(!revoked.notifying_owners);
		assert!(make().claim_close().is_none(), "failed build/front takes no intent");
	}

	#[test]
	fn implicit_closes_do_not_cancel_and_keep_the_programmatic_refresh() {
		let (auth, _) = watch::channel(());
		for programmatic in ["return", "logout", "browser-handoff", "replacement", "parent-shutdown", "legacy-no-proof"] {
			let token = (programmatic != "legacy-no-proof").then(|| "a".repeat(64));
			let mut active = Active::new("main", "scope", URL, token, auth.subscribe());
			active.presented = true;
			let label = active.label.clone();
			let checkout = Checkout(Mutex::new(Some(active)));
			match programmatic {
				"legacy-no-proof" => {},
				"parent-shutdown" => checkout.suppress_parent_close("main"),
				_ => checkout.suppress_label(&label),
			}
			assert!(checkout.claim_close(&label).is_none(), "{programmatic}");
			assert_eq!(checkout.finished(&label), BTreeSet::from(["main".into()]), "{programmatic}");
		}
	}
}
