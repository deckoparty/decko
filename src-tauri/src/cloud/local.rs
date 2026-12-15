// Only a signed, personal main checkout is eligible. The source of uploads is
// the committed Git tree (not a recursive disk walk or an exported archive).
use super::model::*;
use crate::{trust, vcs};
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use uuid::Uuid;

const LOCAL: &str = "local";

pub struct Checkout {
	pub identity: String,
	pub head: String,
}
pub fn checkout(root: &Path) -> Result<Checkout> {
	let git = root.join(".git");
	if !git.is_dir() || git.is_symlink() || vcs::run(root, &["symbolic-ref", "-q", "HEAD"]).as_deref() != Ok("refs/heads/main") {
		return Err("personal");
	}
	let signed = trust::load(root).map_err(|_| "personal")?.ok_or("personal")?;
	let mine = trust::key_id(&trust::my_key());
	if signed.roster.review
		|| signed.roster.people.len() != 1
		|| !signed
			.roster
			.person_of(&mine)
			.is_some_and(|p| p.role == trust::Role::Approve && p.keys.len() == 1)
	{
		return Err("personal");
	}
	if vcs::run(root, &["rev-parse", "HEAD"]).map_err(|_| LOCAL)? != signed.head
		|| !vcs::run(root, &["status", "--porcelain", "-unormal"])
			.map_err(|_| LOCAL)?
			.is_empty()
	{
		return Err("pending");
	}
	Ok(Checkout {
		identity: signed.deck,
		head: signed.head,
	})
}

// One process per snapshot, not per slide. Use the Git object's actual size;
// fail before reading an oversized file or following any link.
fn inspect(root: &Path, head: &str) -> Result<BTreeMap<String, (String, usize)>> {
	let out = vcs::git(root)
		.args([
			"ls-tree",
			"-rlz",
			head,
			"--",
			"deck.json",
			"theme.css",
			"assets",
			"slides",
			"layouts",
			"components",
			"live",
		])
		.output()
		.map_err(|_| LOCAL)?;
	if !out.status.success() || out.stdout.len() > 4 * MAX_BODY {
		return Err(LOCAL);
	}
	let mut objects = BTreeMap::new();
	for entry in std::str::from_utf8(&out.stdout).map_err(|_| INVALID)?.split_terminator('\0') {
		let (meta, path) = entry.split_once('\t').ok_or(INVALID)?;
		let mut fields = meta.split_ascii_whitespace();
		if fields.next() != Some("100644") || fields.next() != Some("blob") || !path_ok(path) {
			return Err("unsupported");
		}
		let oid = fields.next().ok_or(INVALID)?.to_string();
		let size = fields.next().ok_or(INVALID)?.parse::<usize>().map_err(|_| INVALID)?;
		if size > MAX_FILE {
			return Err("local_file_limit");
		}
		if path == "deck.json" && size > MAX_BODY {
			return Err("local_index_limit");
		}
		objects.insert(path.to_owned(), (oid, size));
	}
	Ok(objects)
}

pub struct Snapshot {
	pub files: Files,
	pub title: String,
	pub index: Vec<u8>,
}
pub fn snapshot(root: &Path, head: &str) -> Result<Snapshot> {
	let objects = inspect(root, head)?;
	let mut proc = vcs::git(root)
		.args(["cat-file", "--batch"])
		.stdin(Stdio::piped())
		.stdout(Stdio::piped())
		.spawn()
		.map_err(|_| LOCAL)?;
	let result = (|| {
		let mut input = proc.stdin.take().ok_or(LOCAL)?;
		let mut output = BufReader::new(proc.stdout.take().ok_or(LOCAL)?);
		let mut read = |path: &str| -> Result<Vec<u8>> {
			let (oid, size) = objects.get(path).ok_or(INVALID)?;
			writeln!(input, "{oid}").map_err(|_| LOCAL)?;
			let mut header = String::new();
			output.read_line(&mut header).map_err(|_| LOCAL)?;
			if header != format!("{oid} blob {size}\n") {
				return Err(INVALID);
			}
			let mut bytes = vec![0; size + 1];
			output.read_exact(&mut bytes).map_err(|_| LOCAL)?;
			if bytes.pop() != Some(b'\n') {
				return Err(INVALID);
			}
			Ok(bytes)
		};
		let raw = read("deck.json")?;
		let (title, mut refs) = index(&raw)?;
		// Deleted slides are kept by Decko for Undo, but are not part of
		// the current deck. Media, including embedded fonts, is explicit.
		refs.extend(objects.keys().filter(|p| p.starts_with("assets/")).cloned());
		if refs.len() > MAX_FILES || refs.iter().map(|p| objects.get(p).map_or(0, |(_, n)| *n as u64)).sum::<u64>() > MAX_DECK {
			return Err("too_large");
		}
		let mut entries = Vec::new();
		for path in refs {
			let bytes = if path == "deck.json" { raw.clone() } else { read(&path)? };
			let entry = File {
				path,
				size: bytes.len(),
				sha256: digest(&bytes),
			};
			check_content(&entry, &bytes)?;
			entries.push(entry);
		}
		Ok(Snapshot {
			title,
			files: files(entries)?,
			index: raw,
		})
	})();
	let _ = proc.wait();
	result
}

pub fn store_blob(root: &Path, data: &[u8]) -> Result<String> {
	trust::git_in(root, &["hash-object", "-w", "--no-filters", "--stdin"], data).map_err(|_| LOCAL)
}

struct TempIndex(PathBuf);
impl Drop for TempIndex {
	fn drop(&mut self) {
		let _ = std::fs::remove_file(&self.0);
	}
}

// Build a *local* Git commit with exactly the signed head as parent. The temporary
// index preserves every unsynced path. Git's fast-forward checkout refuses dirty
// files; a refused or interrupted receive never resets the user's working copy.
pub fn install(root: &Path, storage: &Path, before: &Checkout, old: &Files, new: &Files, blobs: &BTreeMap<String, String>) -> Result<String> {
	let _lock = vcs::lock(root).map_err(|_| "busy")?;
	let current = checkout(root)?;
	if current.identity != before.identity || current.head != before.head {
		return Err("pending");
	}
	if old == new {
		return Ok(current.head);
	}
	let index = TempIndex(storage.join(format!("{}.idx", Uuid::new_v4())));
	let run = |args: &[&str], input: &[u8]| -> Result<String> {
		let mut child = vcs::git(root)
			.args(args)
			.env("GIT_INDEX_FILE", &index.0)
			.stdin(Stdio::piped())
			.stdout(Stdio::piped())
			.spawn()
			.map_err(|_| LOCAL)?;
		child.stdin.take().ok_or(LOCAL)?.write_all(input).map_err(|_| LOCAL)?;
		let output = child.wait_with_output().map_err(|_| LOCAL)?;
		if !output.status.success() {
			return Err(LOCAL);
		}
		Ok(String::from_utf8_lossy(&output.stdout).trim().into())
	};
	run(&["read-tree", &before.head], &[])?;
	let mut changes = String::new();
	for path in old.keys().filter(|p| !new.contains_key(*p)) {
		// Deleted slide HTML stays available for the editor's Undo as usual.
		if path.starts_with("assets/") {
			changes.push_str(&format!("0 {}\t{path}\0", "0".repeat(before.head.len())));
		}
	}
	for (path, entry) in new {
		if old.get(path) == Some(entry) {
			continue;
		}
		// An orphaned old file is not a valid target for a new cloud object.
		if !old.contains_key(path) && root.join(path).try_exists().map_err(|_| LOCAL)? {
			return Err("conflict");
		}
		let oid = blobs.get(&entry.sha256).ok_or(INVALID)?;
		changes.push_str(&format!("100644 {oid}\t{path}\0"));
	}
	run(&["update-index", "-z", "--index-info"], changes.as_bytes())?;
	let tree = run(&["write-tree"], &[])?;
	let next = vcs::run(root, &["commit-tree", &tree, "-p", &before.head, "-m", "Decko Cloud · 동기화"]).map_err(|_| LOCAL)?;
	vcs::run(root, &["merge", "--ff-only", "--no-overwrite-ignore", &next]).map_err(|_| "pending")?;
	trust::seal(root);
	let landed = checkout(root)?;
	if landed.head != next || landed.identity != before.identity {
		return Err("pending");
	}
	Ok(next)
}
