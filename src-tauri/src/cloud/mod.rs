// Paid, private document sync, independent of peer collaboration.
pub(crate) mod checkout;
mod client;
mod http;
mod local;
mod model;
#[cfg(test)]
mod tests;

use crate::{party::Party, sync, windows};
use http::{Api, DiscardOutcome, Library, PlanStatus, Tier};
use tauri_plugin_opener::OpenerExt;
use model::Result;
use std::path::{Path, PathBuf};
use tauri::{Manager, State, WebviewWindow};

pub(crate) fn configured() -> bool { Api::configured() }
pub(crate) use http::send_usage;

fn storage(window: &WebviewWindow) -> Result<PathBuf> {
	if !windows::is_app(window.label()) {
		return Err("denied");
	}
	window.path().app_data_dir().map(|p| p.join("cloud-v1")).map_err(|_| "local")
}
fn owns(window: &WebviewWindow, dir: &str) -> Result<()> {
	if !windows::owns(&window.state::<windows::Windows>(), window.label(), dir) {
		return Err("denied");
	}
	Ok(())
}

async fn authorized<T, F: Future<Output = Result<T>>>(party: &Party, run: impl FnOnce(Api) -> F) -> Result<T> {
	if !Api::configured() {
		return Err("unavailable");
	}
	let (token, mut revoked) = party.lease()?;
	tokio::select! { biased;
		_ = revoked.changed() => Err("unauthorized"),
		result = async { run(Api::connect(token).await?).await } => result,
	}
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Binding {
	scope: String,
	deck_id: String,
	revision: u64,
}
#[derive(serde::Serialize)]
pub struct Status {
	configured: bool,
	link: Option<Binding>,
}

#[tauri::command]
pub fn cloud_status(window: WebviewWindow, dir: Option<String>) -> Result<Status> {
	let data = storage(&window)?;
	let link = match dir {
		Some(d) => {
			owns(&window, &d)?;
			client::linked(&data, Path::new(&d))?.map(|l| Binding {
				scope: l.scope,
				deck_id: l.deck_id,
				revision: l.revision,
			})
		}
		None => None,
	};
	Ok(Status {
		configured: Api::configured(),
		link,
	})
}

#[tauri::command]
pub async fn cloud_library(window: WebviewWindow, party: State<'_, Party>) -> Result<Library> {
	storage(&window)?;
	authorized(&party, |api| async move { api.library().await }).await
}

#[tauri::command]
pub async fn cloud_plan(window: WebviewWindow, party: State<'_, Party>) -> Result<PlanStatus> {
	storage(&window)?;
	authorized(&party, |api| async move { Ok(api.plan()) }).await
}

#[tauri::command]
pub async fn cloud_redeem_voucher(window: WebviewWindow, party: State<'_, Party>, scope: String, code: String) -> Result<()> {
	if window.label() != "main" {
		return Err("denied");
	}
	authorized(&party, |api| async move { api.redeem_voucher(&scope, &code).await }).await
}

#[tauri::command]
pub async fn cloud_billing(
	window: WebviewWindow, party: State<'_, Party>, scope: String, tier: Option<Tier>, browser: Option<bool>,
) -> Result<()> {
	storage(&window)?;
	let _guard = checkout::OPENING.try_lock().map_err(|_| "busy")?;
	let party = party.inner();
	let epoch = party.billing_epoch();
	let closes_here = tier.is_some() && browser != Some(true);
	authorized(party, |api| async move {
		let handoff = api.billing_url(&scope, tier, closes_here).await?;
		party.billing_handoff(&epoch, || {
			if tier.is_some() {
				if closes_here {
					return party.checkout.open(&window, &scope, &handoff.url, handoff.close_token, epoch.clone());
				}
				// A provider that needs a browser must not leave two payment surfaces open.
				checkout::dismiss(&window, &scope)?;
			}
			window.opener().open_url(handoff.url, None::<&str>).map_err(|_| "browser")
		})
	}).await
}

#[tauri::command]
pub async fn cloud_upgrade_preview(window: WebviewWindow, party: State<'_, Party>, scope: String, tier: Tier) -> Result<http::UpgradeQuote> {
	storage(&window)?;
	authorized(&party, |api| async move { api.upgrade_preview(&scope, tier).await }).await
}

#[tauri::command]
pub async fn cloud_upgrade(window: WebviewWindow, party: State<'_, Party>, scope: String, tier: Tier, quote_id: String) -> Result<()> {
	storage(&window)?;
	authorized(&party, |api| async move { api.upgrade(&scope, tier, &quote_id).await }).await
}

#[tauri::command]
pub async fn cloud_billing_discard_draft(
	window: WebviewWindow, party: State<'_, Party>, scope: String, tier: Tier, pending_until: String,
) -> Result<DiscardOutcome> {
	storage(&window)?;
	let _guard = checkout::OPENING.try_lock().map_err(|_| "busy")?;
	authorized(&party, |api| async move {
		let result = api.discard_unpaid(&scope, tier, &pending_until).await?;
		let _ = checkout::dismiss(&window, &scope);
		Ok(result)
	}).await
}

#[tauri::command]
pub async fn cloud_run(window: WebviewWindow, party: State<'_, Party>, dir: String, opt_in: Option<String>) -> Result<client::Outcome> {
	let data = storage(&window)?;
	owns(&window, &dir)?;
	let root = Path::new(&dir);
	let _guard = sync::busy(root).ok_or("busy")?;
	if opt_in.is_none() && client::linked(&data, root)?.is_none() {
		return Err("disabled");
	}
	authorized(
		&party,
		|api| async move { client::sync(&api, &data, root, opt_in.as_deref()).await },
	)
	.await
}

#[tauri::command]
pub fn cloud_disconnect(window: WebviewWindow, dir: String) -> Result<()> {
	owns(&window, &dir)?;
	let root = Path::new(&dir);
	let _guard = sync::busy(root).ok_or("busy")?;
	client::disconnect(&storage(&window)?, root)
}

#[tauri::command]
pub async fn cloud_restore(
	window: WebviewWindow,
	party: State<'_, Party>,
	scope: String,
	deck_id: String,
	revision: u64,
	dest: String,
	follow: bool,
) -> Result<()> {
	let data = storage(&window)?;
	let dest = PathBuf::from(dest);
	let value = crate::project::settings_load(window.app_handle().clone()).map_err(|_| "local")?;
	let library = value["library"]
		.as_str()
		.filter(|d| !d.is_empty())
		.map(PathBuf::from)
		.unwrap_or_else(|| crate::legacy::library(&dirs::document_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_default())));
	if dest.parent() != Some(library.as_path()) || !dest.file_name().is_some_and(|name| !name.to_string_lossy().starts_with('.')) {
		return Err("destination");
	}
	let _guard = sync::busy(&dest).ok_or("busy")?;
	authorized(&party, |api| async move {
		client::restore(&api, &data, &scope, &deck_id, revision, &dest, follow).await
	})
	.await
}
