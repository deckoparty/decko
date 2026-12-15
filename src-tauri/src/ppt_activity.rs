// First-party account-day statistics, gated independently of local editing.
// No install ID, account ID, deck input, or request queue is stored here.
use crate::{cloud, party::Party, windows};
use serde::Serialize;
use std::{
	collections::HashMap,
	fs::{self, File},
	io::{Read, Write},
	path::{Path, PathBuf},
	sync::Mutex,
	time::{Duration, Instant},
};
use tauri::{Manager, State, WebviewWindow};

type Result<T> = std::result::Result<T, &'static str>;
const ON: &str = "share\n";
const OFF: &str = "off\n";
const MIN_DELAY: Duration = Duration::from_secs(15 * 60);

#[derive(Default)]
struct Consent {
	loaded: bool,
	choice: Option<bool>,
	dirty: bool,
	last_attempt: Option<Instant>,
}
#[derive(Default)]
pub struct Activity {
	consents: Mutex<HashMap<PathBuf, Consent>>,
	cancel: tokio::sync::watch::Sender<()>,
}
#[derive(Serialize)]
pub struct Status {
	available: bool,
	opted_in: Option<bool>,
	choice_session: Option<String>,
}
fn available() -> bool {
	cloud::configured() && option_env!("DECKO_PPT_USAGE_V1") == Some("1")
}
fn directory(window: &WebviewWindow) -> Result<PathBuf> {
	if !windows::is_app(window.label()) {
		return Err("denied");
	}
	window.path().app_data_dir().map(|p| p.join("ppt-usage-by-account-v1")).map_err(|_| "local")
}
fn read(path: &Path) -> Option<bool> {
	let mut bytes = String::new();
	File::open(path).ok()?.take(8).read_to_string(&mut bytes).ok()?;
	match bytes.as_str() { ON => Some(true), OFF => Some(false), _ => None }
}
impl Consent {
	fn load(&mut self, path: &Path) {
		if !self.loaded { self.choice = read(path); self.loaded = true; }
	}
	fn begin(&mut self, now: Instant) -> bool {
		if self.choice != Some(true) || self.last_attempt.is_some_and(|last| now.saturating_duration_since(last) < MIN_DELAY) {
			return false;
		}
		self.last_attempt = Some(now);
		true
	}
}
impl Activity {
	fn set(&self, path: &Path, share: bool) -> Result<()> {
		let mut consents = self.consents.lock().map_err(|_| "local")?;
		let consent = consents.entry(path.to_owned()).or_default();
		consent.load(path);
		if !consent.dirty && consent.choice == Some(share) { return Ok(()); }
		// Stop current attempts first, even if writing the user's choice fails.
		consent.loaded = true;
		consent.choice = Some(false);
		consent.dirty = true;
		consent.last_attempt = None;
		self.cancel.send_replace(());
		let parent = path.parent().ok_or("local")?;
		fs::create_dir_all(parent).map_err(|_| "local")?;
		// Truncate before writing; corruption or a partial write is never consent.
		let mut file = File::create(path).map_err(|_| "local")?;
		file.write_all((if share { ON } else { OFF }).as_bytes()).map_err(|_| "local")?;
		file.sync_all().map_err(|_| "local")?;
		consent.choice = Some(share);
		consent.dirty = false;
		Ok(())
	}
}

#[tauri::command]
pub async fn ppt_usage_status(window: WebviewWindow, party: State<'_, Party>, activity: State<'_, Activity>) -> Result<Status> {
	let dir = directory(&window)?;
	let unavailable = Status { available: false, opted_in: None, choice_session: None };
	if !available() { return Ok(unavailable); }
	let Ok(lease) = party.activity_lease(true).await else { return Ok(unavailable); };
	let path = dir.join(&lease.local_account);
	let mut consents = activity.consents.lock().map_err(|_| "local")?;
	let consent = consents.entry(path.clone()).or_default();
	consent.load(&path);
	Ok(Status { available: true, opted_in: consent.choice, choice_session: Some(lease.choice_session) })
}
#[tauri::command]
pub async fn ppt_usage_set(window: WebviewWindow, party: State<'_, Party>, activity: State<'_, Activity>, share: bool, choice_session: String) -> Result<()> {
	if !available() { return Err("unavailable"); }
	let dir = directory(&window)?;
	let lease = party.activity_lease(false).await?;
	if choice_session != lease.choice_session || lease.revoked.has_changed().unwrap_or(true) {
		return Err("unauthorized");
	}
	activity.set(&dir.join(lease.local_account), share)
}
#[tauri::command]
pub async fn ppt_usage_ping(window: WebviewWindow, party: State<'_, Party>, activity: State<'_, Activity>) -> Result<()> {
	if !available() || !window.is_focused().unwrap_or(false) || !window.is_visible().unwrap_or(false) { return Ok(()); }
	let dir = directory(&window)?;
	// Cached, account-bound lease only; this path never contacts the issuer or
	// the usage service when the current account did not explicitly opt in.
	let Ok(mut lease) = party.activity_lease(false).await else { return Ok(()); };
	let path = dir.join(&lease.local_account);
	let mut consent_revoked = {
		let mut consents = activity.consents.lock().map_err(|_| "local")?;
		let consent = consents.entry(path.clone()).or_default();
		consent.load(&path);
		if !consent.begin(Instant::now()) { return Ok(()); }
		activity.cancel.subscribe()
	};
	let v = &window.app_handle().package_info().version;
	let version = [v.major, v.minor, v.patch].iter().all(|n| *n <= 999)
		.then(|| format!("{}.{}.{}", v.major, v.minor, v.patch)).unwrap_or_else(|| "other".into());
	let platform = match std::env::consts::OS { "macos" => "macos", "windows" => "windows", "linux" => "linux", _ => "other" };
	tokio::select! { biased;
		_ = consent_revoked.changed() => {}
		_ = lease.revoked.changed() => {}
		_ = cloud::send_usage(lease.token, platform, &version) => {}
	}
	Ok(())
}

#[cfg(test)]
mod tests {
	use super::*;
	#[test]
	fn no_attempt_before_choice_or_after_revocation_and_no_backlog() {
		let activity = Activity::default();
		let dir = std::env::temp_dir().join(format!("decko-ppt-usage-test-{}", std::process::id()));
		let alice = dir.join("alice-test-scope");
		let bob = dir.join("bob-test-scope");
		let now = Instant::now();
		let attempt = |path: &Path, time: Instant| {
			let mut consents = activity.consents.lock().unwrap();
			let consent = consents.entry(path.to_owned()).or_default();
			consent.load(path);
			consent.begin(time)
		};
		assert!(!attempt(&alice, now));
		activity.set(&alice, true).unwrap();
		assert_eq!(read(&alice), Some(true));
		assert!(attempt(&alice, now));
		assert!(!attempt(&alice, now + Duration::from_secs(1)));
		// A new same-device account cannot resume Alice's choice or throttle.
		assert!(!attempt(&bob, now + MIN_DELAY));
		assert_eq!(read(&bob), None);
		let revoked = activity.cancel.subscribe();
		activity.set(&alice, false).unwrap();
		assert!(revoked.has_changed().unwrap());
		assert_eq!(read(&alice), Some(false));
		assert!(!attempt(&alice, now + MIN_DELAY));
		fs::write(&alice, "shar").unwrap();
		assert_eq!(read(&alice), None);
		fs::remove_dir_all(dir).unwrap();
	}
}
