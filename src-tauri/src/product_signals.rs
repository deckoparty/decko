// Direct-distribution app only. The identity, billing and cloud sync clients
// never receive the local product key, and no deck data reaches this module.
use crate::{cloud, party::Party, windows};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
	collections::BTreeSet,
	fs,
	path::{Path, PathBuf},
	sync::Mutex,
	time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, State, WebviewWindow};

type Result<T> = std::result::Result<T, &'static str>;
const ACTIVE: &str = "active.all";
const GUEST: &str = "active.guest";
const CHOICE: &str = "ppt-signal-choice-v1";
const SEED: &str = "ppt-signal-local-v1";

#[derive(Default)]
pub struct Signals {
	inner: Mutex<Local>,
	stop: tokio::sync::watch::Sender<()>,
}
#[derive(Default)]
struct Local {
	seen: Option<bool>,
	loaded: bool,
	rev: u32,
	day: Option<Daily>,
}
#[derive(Serialize, Deserialize)]
struct Daily {
	secret: String,
	day: u64,
	sent: BTreeSet<String>,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Status {
	available: bool,
	noticed: bool,
	enabled: bool,
	revision: u32,
}
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Event {
	Create,
	Edit,
	Add,
	Present,
	PptxStart,
	PptxComplete,
	PptxFailed,
	PptxHeld,
	PptxRetry,
	PdfStart,
	PdfFallback,
	PdfComplete,
	PdfFailed,
	Fast,
	Medium,
	Slow,
}
impl Event {
	fn code(&self) -> &str {
		match self {
			Self::Create => "onboarding.create",
			Self::Edit => "editor.interact",
			Self::Add => "slide.add",
			Self::Present => "present.start",
			Self::PptxStart => "pptx.start",
			Self::PptxComplete => "pptx.complete",
			Self::PptxFailed => "pptx.failed",
			Self::PptxHeld => "pptx.held",
			Self::PptxRetry => "pptx.retry",
			Self::PdfStart => "pdf.start",
			Self::PdfFallback => "pdf.fallback",
			Self::PdfComplete => "pdf.complete",
			Self::PdfFailed => "pdf.failed",
			Self::Fast => "export.fast",
			Self::Medium => "export.medium",
			Self::Slow => "export.slow",
		}
	}
}
#[derive(Serialize)]
struct Packet {
	v: u8,
	day: u64,
	metric: String,
	token: String,
	build: String,
}

fn available() -> bool {
	option_env!("DECKO_PPT_USAGE_V1") != Some("1")
		&& cfg!(any(
			target_os = "windows",
			target_os = "linux",
			target_os = "macos"
		))
}
fn directory(window: &WebviewWindow) -> Result<PathBuf> {
	if !windows::is_app(window.label()) {
		return Err("denied");
	}
	window.path().app_data_dir().map_err(|_| "local")
}
fn today() -> Result<u64> {
	Ok((SystemTime::now()
		.duration_since(UNIX_EPOCH)
		.map_err(|_| "clock")?
		.as_secs()
		+ 32400)
		/ 86400)
}
// A previous refusal on this device must also protect logged-out use.
// Missing preferences use the installation default; malformed data fails closed.
fn previous(root: &Path) -> Option<bool> {
	match fs::read(root.join(CHOICE)) {
		Ok(v) => return Some(v == b"share-v1\n"),
		Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
		_ => return Some(false),
	}
	match fs::read_dir(root.join("ppt-usage-by-account-v1")) {
		Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
		Err(_) => Some(false),
		Ok(mut files) => files
			.any(|f| f.ok().and_then(|f| fs::read(f.path()).ok()).as_deref() != Some(b"share\n"))
			.then_some(false),
	}
}
impl Local {
	fn load(&mut self, root: &Path) {
		if !self.loaded {
			self.seen = previous(root);
			self.loaded = true;
		}
	}
	fn status(&self) -> Status {
		Status {
			available: true,
			noticed: self.seen.is_some(),
			enabled: self.seen.unwrap_or(true),
			revision: self.rev,
		}
	}
	fn change(&mut self, root: &Path, on: bool, rev: u32) -> Result<Status> {
		self.load(root);
		if rev != self.rev {
			return Err("stale");
		}
		self.rev = self.rev.wrapping_add(1);
		self.seen = Some(false);
		self.day = None;
		fs::create_dir_all(root).map_err(|_| "local")?;
		fs::write(root.join(CHOICE), if on { "share-v1\n" } else { "off\n" }).map_err(|_| "local")?;
		if !on {
			match fs::remove_file(root.join(SEED)) {
				Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err("local"),
				_ => (),
			}
		}
		self.seen = Some(on);
		Ok(self.status())
	}
	fn packets(
		&mut self,
		root: &Path,
		day: u64,
		event: Event,
		guest: bool,
		build: &str,
	) -> Result<Vec<Packet>> {
		self.load(root);
		if !self.status().enabled {
			return Ok(vec![]);
		}
		let local = self.day.get_or_insert_with(|| {
			fs::read(root.join(SEED))
				.ok()
				.and_then(|bytes| serde_json::from_slice::<Daily>(&bytes).ok())
				.filter(|m| {
					m.secret.len() == 64
						&& m.secret.bytes().all(|c| c.is_ascii_hexdigit())
						&& m.sent.len() <= 32
				})
				.unwrap_or_else(|| Daily::new(day))
		});
		if day < local.day || day - local.day >= 30 {
			*local = Daily::new(day)
		}
		if day != local.day {
			local.day = day;
			local.sent.clear();
		}
		let platform = match std::env::consts::OS {
			"macos" => "platform.macos",
			"windows" => "platform.windows",
			"linux" => "platform.linux",
			_ => return Ok(vec![]),
		};
		let mut out = vec![];
		for metric in [
			ACTIVE,
			if guest { GUEST } else { ACTIVE },
			platform,
			"release",
			event.code(),
		] {
			if !local.sent.insert(metric.to_owned()) {
				continue;
			}
			let scope = if metric == ACTIVE || metric == GUEST {
				"rolling".to_owned()
			} else {
				day.to_string()
			};
			let token = format!(
				"{:x}",
				Sha256::digest(format!("decko-ppt/v1/{scope}/{metric}/{}", local.secret))
			);
			out.push(Packet {
				v: 1,
				day,
				metric: metric.to_owned(),
				token,
				build: build.to_owned(),
			});
		}
		if !out.is_empty() {
			fs::create_dir_all(root).map_err(|_| "local")?;
			// Mark attempts before transport. No queue, retry or event history.
			fs::write(root.join(SEED), serde_json::to_vec(local).map_err(|_| "local")?)
				.map_err(|_| "local")?;
		}
		Ok(out)
	}
}
impl Daily {
	fn new(day: u64) -> Self {
		Self {
			day,
			secret: format!(
				"{}{}",
				uuid::Uuid::new_v4().simple(),
				uuid::Uuid::new_v4().simple()
			),
			sent: BTreeSet::new(),
		}
	}
}
#[tauri::command]
pub fn ppt_signal_status(window: WebviewWindow, signals: State<'_, Signals>) -> Result<Status> {
	if !available() {
		return Ok(Status {
			available: false,
			noticed: false,
			enabled: false,
			revision: 0,
		});
	}
	let root = directory(&window)?;
	let mut local = signals.inner.lock().map_err(|_| "local")?;
	local.load(&root);
	Ok(local.status())
}
#[tauri::command]
pub fn ppt_signal_set(
	window: WebviewWindow,
	signals: State<'_, Signals>,
	enabled: bool,
	revision: u32,
) -> Result<Status> {
	if !available() {
		return Err("unavailable");
	}
	let root = directory(&window)?;
	let mut local = signals.inner.lock().map_err(|_| "local")?;
	if !enabled {
		signals.stop.send_replace(());
	}
	local.change(&root, enabled, revision)
}
#[tauri::command]
pub async fn ppt_signal_event(
	window: WebviewWindow,
	party: State<'_, Party>,
	signals: State<'_, Signals>,
	event: Event,
	privacy_allows: bool,
) -> Result<()> {
	if !available()
		|| !cloud::configured()
		|| option_env!("DECKO_PPT_SIGNALS_V1") != Some("reviewed-direct-default-on-v1")
		|| !privacy_allows
		|| !window.is_focused().unwrap_or(false)
		|| !window.is_visible().unwrap_or(false)
	{
		return Ok(());
	}
	let root = directory(&window)?;
	let version = window.app_handle().package_info().version.to_string();
	// An unresolved account must not suppress installation counts or imply guest use.
	let guest = party.signal_guest() == Some(true);
	let (packets, mut stop) = {
		let mut local = signals.inner.lock().map_err(|_| "local")?;
		(
			local.packets(&root, today()?, event, guest, &version)?,
			signals.stop.subscribe(),
		)
	};
	if packets.is_empty() {
		return Ok(());
	}
	let client = reqwest::Client::builder()
		.https_only(true)
		.redirect(reqwest::redirect::Policy::none())
		.timeout(Duration::from_secs(4))
		.build()
		.map_err(|_| "offline")?;
	for packet in packets {
		if packet.day != today()? {
			break;
		}
		tokio::select! {biased;
		  _=stop.changed()=>break,
		  reply=client.post("https://sync.decko.party/v1/analytics/signals").json(&packet).send()=>{
			if !reply.is_ok_and(|r|r.status()==reqwest::StatusCode::NO_CONTENT){break}
		  }
		}
	}
	Ok(())
}
#[cfg(test)]
mod tests {
	use super::*;
	#[test]
	fn revocation_notices_daily_and_rolling_scopes() {
		let root = std::env::temp_dir().join(uuid::Uuid::new_v4().simple().to_string());
		let mut local = Local::default();
		let send = |s: &mut Local, n, g| s.packets(&root, n, Event::Create, g, "1.0.1").unwrap();
		let rows = send(&mut local, 11, true);
		assert_eq!(rows[1].metric, GUEST);
		assert_eq!(
			local.status(),
			Status {
				available: true,
				enabled: true,
				noticed: false,
				revision: 0
			}
		);
		assert!(!root.join(CHOICE).exists());
		assert_eq!(rows.len(), 5);
		assert_ne!(rows[0].token, rows[1].token);
		assert!(send(&mut local, 11, false).is_empty());
		let mut next = Local::default();
		assert!(send(&mut next, 11, true).is_empty());
		let later = send(&mut next, 12, true);
		assert_eq!(rows[0].token, later[0].token);
		assert_ne!(rows[4].token, later[4].token);
		assert_ne!(later[0].token, send(&mut next, 42, false)[0].token);
		next.change(&root, false, 0).unwrap();
		assert_eq!(next.change(&root, true, 0).unwrap_err(), "stale");
		assert!(!root.join(SEED).exists());
		assert!(send(&mut Local::default(), 43, true).is_empty());
		fs::remove_dir_all(root).unwrap();
	}
	#[test]
	fn old_notice_is_not_consent_and_signing_out_only_adds_guest() {
		let root = std::env::temp_dir().join(uuid::Uuid::new_v4().simple().to_string());
		fs::create_dir_all(&root).unwrap();
		fs::write(root.join(CHOICE), "noticed-v1\n").unwrap();
		let mut local = Local::default();
		let send = |s: &mut Local, guest| s.packets(&root, 11, Event::Edit, guest, "1.0.1").unwrap();
		assert!(send(&mut local, true).is_empty());
		assert!(!root.join(SEED).exists());
		local.change(&root, true, 0).unwrap();
		let rows = send(&mut local, false);
		assert_eq!(rows[0].metric, ACTIVE);
		assert!(rows.iter().all(|row| row.metric != GUEST));
		let mut restarted = Local::default();
		let signed_out = send(&mut restarted, true);
		assert_eq!(signed_out.len(), 1);
		assert_eq!(signed_out[0].metric, GUEST);
		assert!(send(&mut restarted, false).is_empty());
		fs::remove_dir_all(root).unwrap();
	}

	#[test]
	fn reject_unknown_code_and_keep_previous_account_refusal_when_offline() {
		let root = std::env::temp_dir().join(uuid::Uuid::new_v4().simple().to_string());
		let prior = root.join("ppt-usage-by-account-v1");
		fs::create_dir_all(&prior).unwrap();
		fs::write(prior.join("first"), "share\n").unwrap();
		assert_eq!(previous(&root), None);
		fs::write(prior.join("second"), "off\n").unwrap();
		assert_eq!(previous(&root), Some(false));
		let mut local = Local::default();
		assert!(local.packets(&root, 11, Event::Edit, true, "1.0.1").unwrap().is_empty());
		assert!(local.change(&root, true, 0).unwrap().enabled);
		assert!(!local.packets(&root, 11, Event::Edit, true, "1.0.1").unwrap().is_empty());
		assert!(serde_json::from_str::<Event>("\"unrecognized\"").is_err());
		assert!(serde_json::from_str::<Event>("{\"name\":\"edit\"}").is_err());
		fs::remove_dir_all(root).unwrap();
	}
}
