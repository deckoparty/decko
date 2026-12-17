// The gateway and Paddle run in an ephemeral, unprivileged webview, never in
// the editor. The only message back is a hint to re-read the server's plan.
use super::{http::approved_handoff, model::{Result, digest}};
use crate::party::Party;
use std::{collections::BTreeSet, sync::Mutex};
use tauri::{Emitter, Manager, Runtime, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, webview::NewWindowResponse};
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
	owners: BTreeSet<String>,
	scope: String,
	transaction: String,
	epoch: watch::Receiver<()>,
	closing: bool,
}

impl Active {
	fn new(owner: &str, scope: &str, url: &str, epoch: watch::Receiver<()>) -> Self {
		Self {
			// Labels are discoverable by other windows. Never use a transaction
			// or an account identifier, or a label covered by the deck-* ACL.
			label: format!("checkout-{}", uuid::Uuid::new_v4()),
			owners: BTreeSet::from([owner.to_owned()]),
			scope: scope.to_owned(),
			transaction: digest(url.as_bytes()),
			epoch,
			closing: false,
		}
	}

	fn reusable(&self, scope: &str, url: &str) -> bool {
		!self.closing && !self.epoch.has_changed().unwrap_or(true)
			&& self.scope == scope && self.transaction == digest(url.as_bytes())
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
			current.closing = true;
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

	fn finished(&self, label: &str) -> BTreeSet<String> {
		let Ok(mut active) = self.0.lock() else { return BTreeSet::new() };
		// A delayed Destroyed from the previous payment must not reset a new one.
		active.take_if(|current| current.label == label).map(|c| c.owners).unwrap_or_default()
	}

	pub(super) fn open(
		&self, owner: &WebviewWindow, scope: &str, url: &str, epoch: watch::Receiver<()>,
	) -> Result<()> {
		self.present(owner, scope, url, epoch, isolated)
	}

	fn present<R: Runtime>(
		&self, owner: &WebviewWindow<R>, scope: &str, url: &str, epoch: watch::Receiver<()>,
		build: impl FnOnce(&WebviewWindow<R>, &str, Url) -> Result<WebviewWindow<R>>,
	) -> Result<()> {
		if !approved_handoff(url, false) || !crate::windows::is_app(owner.label()) { return Err("denied"); }
		if epoch.has_changed().unwrap_or(true) { return Err("unauthorized"); }
		let pinned = Url::parse(url).map_err(|_| FAILED)?;
		let reuse = self.0.lock().map_err(|_| FAILED)?.as_mut()
			.filter(|c| c.reusable(scope, url)).map(|c| {
				c.owners.insert(owner.label().to_owned());
				c.label.clone()
			});
		if let Some(label) = reuse {
			if let Some(child) = owner.get_webview_window(&label) {
				return front(&child);
			}
		}
		self.close(owner, None)?;
		let current = Active::new(owner.label(), scope, url, epoch);
		let label = current.label.clone();
		let app = owner.app_handle().clone();
		let child = build(owner, &label, pinned)?;
		*self.0.lock().map_err(|_| FAILED)? = Some(current);
		child.on_window_event(move |event| {
			if matches!(event, WindowEvent::Destroyed) {
				for origin in app.state::<Party>().checkout.finished(&label) {
					let _ = app.emit_to(origin, CLOSED, ());
				}
			}
		});
		if let Err(error) = front(&child) {
			let _ = child.destroy();
			return Err(error);
		}
		Ok(())
	}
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
		let show = |owner, scope, url| party.checkout.present(owner, scope, url, epoch.clone(), build);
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
		let current = Active::new("main", "a", URL, epoch);
		assert!(!crate::windows::is_app(&current.label));
		assert!(!current.label.contains("txn_"));
		assert!(current.reusable("a", URL));
		assert!(!current.reusable("b", URL));
		assert!(!current.reusable("a", OTHER));
		sender.send_replace(());
		assert!(!current.reusable("a", URL));
		let next = Active::new("deck-1", "b", OTHER, sender.subscribe());
		let id = next.label.clone();
		let windows = Checkout(Mutex::new(Some(next)));
		assert!(windows.finished(&current.label).is_empty());
		assert_eq!(windows.finished(&id), BTreeSet::from(["deck-1".into()]));
		assert!(windows.finished(&id).is_empty());
	}
}
