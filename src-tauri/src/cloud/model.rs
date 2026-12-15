// A cloud revision describes content, never an executable/archive or a Git repository.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub type Result<T> = std::result::Result<T, &'static str>;
pub const INVALID: &str = "invalid";
pub const MAX_FILES: usize = 2048;
pub const MAX_FILE: usize = 16 << 20;
pub const MAX_BODY: usize = 1 << 20;
pub const MAX_DECK: u64 = 1_000_000_000;

pub fn digest(bytes: &[u8]) -> String {
	format!("{:x}", Sha256::digest(bytes))
}
pub fn id(name: &str) -> bool {
	(1..=128).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
pub fn sha(name: &str) -> bool {
	name.len() == 64 && name.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
}
pub fn path_ok(path: &str) -> bool {
	if path.len() > 512 || path.chars().any(|c| c.is_control() || "\\:*?\"<>|".contains(c)) {
		return false;
	}
	for part in path.split('/') {
		if part.is_empty() || part.starts_with('.') || part.ends_with([' ', '.']) || part.len() > 255 {
			return false;
		}
		let stem = part.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
		if matches!(&*stem, "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
			|| (stem.starts_with("COM") || stem.starts_with("LPT"))
				&& stem[3..].chars().count() == 1
				&& stem.ends_with(|c: char| c.is_ascii_digit() || "¹²³".contains(c))
		{
			return false;
		}
	}
	match path.split_once('/') {
		None => matches!(path, "deck.json" | "theme.css"),
		Some(("slides" | "components" | "layouts", file)) => file.strip_suffix(".html").is_some_and(id),
		Some(("assets", file)) => file.rsplit_once('.').is_some_and(|(_, ext)| {
			matches!(
				ext.to_ascii_lowercase().as_str(),
				"png"
					| "jpg"
					| "jpeg"
					| "gif"
					| "webp"
					| "avif"
					| "bmp"
					| "svg"
					| "woff"
					| "woff2"
					| "ttf"
					| "otf"
					| "mp3"
					| "wav"
					| "m4a"
					| "ogg"
					| "mp4"
					| "webm"
					| "mov"
			)
		}),
		_ => false,
	}
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
pub struct File {
	pub path: String,
	pub sha256: String,
	pub size: usize,
}
pub type Files = BTreeMap<String, File>;

#[derive(Deserialize, Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
	pub deck_id: String,
	pub revision: u64,
	pub title: String,
	pub updated_at: String,
}
impl Summary {
	pub fn valid(&self) -> bool {
		id(&self.deck_id)
			&& (1..(1 << 53)).contains(&self.revision)
			&& !self.title.trim().is_empty()
			&& self.title.chars().count() <= 200
			&& !self.title.chars().any(char::is_control)
			&& chrono::DateTime::parse_from_rfc3339(&self.updated_at).is_ok()
	}
}
#[derive(Deserialize, Serialize, Debug)]
pub struct Manifest {
	#[serde(flatten)]
	pub summary: Summary,
	pub files: Vec<File>,
}
impl Manifest {
	pub fn checked(self, expected: &str, revision: Option<u64>) -> Result<(Summary, Files)> {
		if !self.summary.valid() || self.summary.deck_id != expected || revision.is_some_and(|r| r != self.summary.revision) {
			return Err(INVALID);
		}
		Ok((self.summary, files(self.files)?))
	}
}
pub fn files(entries: Vec<File>) -> Result<Files> {
	let mut paths = BTreeSet::new();
	let mut sizes = BTreeMap::new();
	let mut total = 0u64;
	let mut map = Files::new();
	if entries.len() > MAX_FILES {
		return Err("too_large");
	}
	for file in entries {
		if file.size > MAX_FILE || file.path == "deck.json" && file.size > MAX_BODY {
			return Err("too_large");
		}
		total += file.size as u64;
		if total > MAX_DECK {
			return Err("too_large");
		}
		if !path_ok(&file.path)
			|| !sha(&file.sha256)
			|| !paths.insert(file.path.to_lowercase())
			|| sizes.insert(file.sha256.clone(), file.size).is_some_and(|n| n != file.size)
		{
			return Err(INVALID);
		}
		map.insert(file.path.clone(), file);
	}
	if paths.iter().any(|p| p.match_indices('/').any(|(i, _)| paths.contains(&p[..i]))) {
		return Err(INVALID);
	}
	if !map.contains_key("deck.json") || !map.contains_key("theme.css") {
		return Err(INVALID);
	}
	Ok(map)
}

// deck.json is used by several writers, not just the renderer. Validate every
// project-relative reference, including identifiers interpolated into paths.
pub fn index(bytes: &[u8]) -> Result<(String, BTreeSet<String>)> {
	if bytes.len() > MAX_BODY {
		return Err("too_large");
	}
	let d: Value = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
	if d["format"] != "decko/1"
		|| d.get("tplEdit").is_some()
		|| d["theme"] != "theme.css"
		|| d.get("master").is_some_and(|v| v != "layouts/master.html")
		|| d["source"].get("file").is_some_and(|v| v != "source/original.pptx")
		|| d.get("template").is_some_and(|v| !v.as_str().is_some_and(id))
		|| !["w", "h"]
			.iter()
			.all(|k| d["size"][*k].as_f64().is_some_and(|n| n > 0.0 && n <= 16384.0))
		|| !d["slides"].is_array()
	{
		return Err(INVALID);
	}
	let mut refs = BTreeSet::from(["deck.json".into(), "theme.css".into()]);
	if d.get("master").is_some() {
		refs.insert("layouts/master.html".into());
	}
	for key in ["slides", "layouts", "components"] {
		let Some(list) = d.get(key) else {
			continue;
		};
		let mut ids = BTreeSet::new();
		for row in list.as_array().ok_or(INVALID)? {
			let name = row["id"].as_str().filter(|s| id(s)).ok_or(INVALID)?;
			if !ids.insert(name) || row.get("layout").is_some_and(|v| !v.as_str().is_some_and(id)) {
				return Err(INVALID);
			}
			if key == "layouts" && row.get("file").is_none() {
				continue;
			}
			let path = format!("{key}/{name}.html");
			if (key != "components" || row.get("file").is_some()) && row["file"] != path || !refs.insert(path) {
				return Err(INVALID);
			}
		}
	}
	let title: String = d["title"]
		.as_str()
		.ok_or(INVALID)?
		.trim()
		.chars()
		.filter(|c| !c.is_control())
		.take(200)
		.collect();
	Ok((if title.is_empty() { "Untitled".into() } else { title }, refs))
}
pub fn validate_index(raw: &[u8], set: &Files) -> Result<String> {
	let (title, refs) = index(raw)?;
	if !refs.iter().all(|p| set.contains_key(p)) || set.keys().any(|p| !p.starts_with("assets/") && !refs.contains(p)) {
		return Err(INVALID);
	}
	Ok(title)
}
pub fn check_content(file: &File, data: &[u8]) -> Result<()> {
	if data.len() != file.size || digest(data) != file.sha256 {
		return Err("integrity");
	}
	if file.path.ends_with(".html") || file.path.to_ascii_lowercase().ends_with(".svg") {
		// The normal sandbox + nonce CSP remain mandatory. Never ingest live/
		// documents as slides, even when the file name has been changed.
		let html = std::str::from_utf8(data).map_err(|_| INVALID)?.to_ascii_lowercase();
		if [
			"<script",
			"<iframe",
			"<object",
			"<embed",
			"<base ",
			"javascript:",
			"http-equiv",
			"data-live",
			"../live/",
		]
		.iter()
		.any(|x| html.contains(x))
		{
			return Err("unsupported");
		}
	}
	Ok(())
}

// Whole-file fast forwards are fine. Diverged checkpoints may auto-combine only
// independent edits to existing slides. Any metadata, theme, asset, template,
// create/delete, or same-slide conflict leaves BOTH snapshots untouched.
pub fn reconcile(base: &Files, local: &Files, cloud: &Files) -> Result<Files> {
	if local == cloud || base == cloud {
		return Ok(local.clone());
	}
	if base == local {
		return Ok(cloud.clone());
	}
	if !base.keys().eq(local.keys()) || !base.keys().eq(cloud.keys()) {
		return Err("conflict");
	}
	let mut merged = local.clone();
	for (path, old) in base {
		let left = &local[path];
		let right = &cloud[path];
		if left == old && right == old {
			continue;
		}
		if !path.starts_with("slides/") || (left != old && right != old && left != right) {
			return Err("conflict");
		}
		if left == old {
			merged.insert(path.clone(), right.clone());
		}
	}
	Ok(merged)
}
