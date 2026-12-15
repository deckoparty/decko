use super::{http::Api, local, model::*};
use crate::vcs;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Link {
	pub deck_id: String,
	pub revision: u64,
	pub scope: String,
	identity: String,
	head: String,
}

fn state_file(storage: &Path, root: &Path) -> Result<PathBuf> {
	let canonical = root.canonicalize().map_err(|_| "local")?;
	Ok(storage.join(format!("{}.json", digest(canonical.to_str().ok_or("local")?.as_bytes()))))
}
pub fn linked(storage: &Path, root: &Path) -> Result<Option<Link>> {
	let path = state_file(storage, root)?;
	if !path.try_exists().map_err(|_| "local")? {
		return Ok(None);
	}
	if path.is_symlink() || path.metadata().map_err(|_| "local")?.len() > 4096 {
		return Err("local");
	}
	let value: Link = serde_json::from_slice(&fs::read(path).map_err(|_| "local")?).map_err(|_| "local")?;
	if !id(&value.deck_id) || !sha(&value.scope) {
		return Err("local");
	}
	Ok(Some(value))
}
fn save(storage: &Path, root: &Path, link: &Link) -> Result<()> {
	fs::create_dir_all(storage).map_err(|_| "local")?;
	let path = state_file(storage, root)?;
	let tmp = storage.join(format!("{}.tmp", Uuid::new_v4()));
	fs::File::create_new(&tmp)
		.and_then(|mut f| {
			f.write_all(&serde_json::to_vec(link)?)?;
			f.sync_all()?;
			drop(f);
			fs::rename(&tmp, path)
		})
		.map_err(|_| "local")
}
pub fn disconnect(storage: &Path, root: &Path) -> Result<()> {
	let path = state_file(storage, root)?;
	if path.try_exists().map_err(|_| "local")? {
		fs::remove_file(path).map_err(|_| "local")?;
	}
	Ok(())
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
	pub deck_id: String,
	pub revision: u64,
	pub received: bool,
}

pub async fn sync(api: &Api, storage: &Path, root: &Path, opt_in: Option<&str>) -> Result<Outcome> {
	let local = local::checkout(root)?;
	let mut link = match linked(storage, root)? {
		Some(link) => {
			if link.identity != local.identity {
				return Err("personal");
			}
			if opt_in.is_some_and(|s| s != link.scope) {
				return Err("account");
			}
			link
		}
		None => {
			let scope = opt_in.ok_or("disabled")?;
			api.authorize(scope, true)?;
			Link {
				deck_id: Uuid::new_v4().simple().to_string(),
				identity: local.identity.clone(),
				scope: scope.into(),
				revision: 0,
				head: String::new(),
			}
		}
	};
	api.authorize(&link.scope, true)?;
	let (revision, remote) = match api.head(&link.deck_id, None).await {
		Ok((info, files)) if info.revision >= link.revision => (info.revision, files),
		Ok(_) => return Err("conflict"),
		Err("not_found") if link.revision == 0 => (0, Files::new()),
		Err(e) => return Err(e),
	};
	if revision == link.revision && link.head == local.head {
		return Ok(Outcome {
			deck_id: link.deck_id,
			revision,
			received: false,
		});
	}
	let snapshot = local::snapshot(root, &local.head)?;
	let current = &snapshot.files;
	let target = if revision == link.revision || &remote == current {
		current.clone()
	} else if link.revision == 0 {
		return Err("conflict");
	} else if link.head == local.head {
		remote.clone()
	} else {
		let (_, base) = api.head(&link.deck_id, Some(link.revision)).await?;
		reconcile(&base, current, &remote)?
	};

	// Before the first PUT persist the id, so a dropped response never forks a
	// second cloud deck. A pending initial publish is not a completed revision.
	if link.revision == 0 {
		save(storage, root, &link)?;
	}
	let mut blobs: BTreeMap<String, String> = BTreeMap::new();
	let mut raw = snapshot.index;
	for (path, entry) in &target {
		if current.get(path) == Some(entry) {
			continue;
		}
		let data = if let Some(oid) = blobs.get(&entry.sha256) {
			// Content checks are path-specific: the same bytes might appear
			// first as an image and then as an active slide or index.
			let out = vcs::git(root).args(["cat-file", "blob", oid]).output().map_err(|_| "local")?;
			if !out.status.success() {
				return Err("local");
			}
			check_content(entry, &out.stdout)?;
			out.stdout
		} else {
			let data = api.get(entry).await?;
			blobs.insert(entry.sha256.clone(), local::store_blob(root, &data)?);
			data
		};
		if path == "deck.json" {
			raw = data;
		}
	}
	let title = validate_index(&raw, &target)?;
	let committed = if target != remote {
		if title != snapshot.title {
			return Err("conflict");
		}
		let uploads: BTreeMap<_, _> = target
			.iter()
			.filter(|(p, f)| remote.get(*p) != Some(f))
			.map(|(_, f)| (f.sha256.as_str(), f))
			.collect();
		let keys = uploads.keys().copied().collect::<BTreeSet<_>>();
		for hash in api.missing(&keys).await? {
			let entry = uploads[hash.as_str()];
			let data = vcs::show_file(root, &local.head, &entry.path).ok_or("local")?;
			api.put(entry, data).await?;
		}
		let again = local::checkout(root)?;
		if again.identity != local.identity || again.head != local.head {
			return Err("pending");
		}
		api.publish(&link.deck_id, revision, &title, &target).await?.revision
	} else {
		revision
	};

	let head = local::install(root, storage, &local, current, &target, &blobs)?;
	link.head = head;
	link.revision = committed;
	save(storage, root, &link)?;
	Ok(Outcome {
		deck_id: link.deck_id,
		revision: committed,
		received: current != &target,
	})
}

struct Stage(PathBuf);
impl Drop for Stage {
	fn drop(&mut self) {
		let _ = fs::remove_dir_all(&self.0);
	}
}

// A fresh local repository, not an imported .git. Never alter an existing
// directory, and never auto-subscribe a downloaded copy for future uploads.
pub async fn restore(api: &Api, storage: &Path, scope: &str, deck_id: &str, revision: u64, dest: &Path, follow: bool) -> Result<()> {
	api.authorize(scope, follow)?;
	if !id(deck_id) || revision == 0 || !dest.is_absolute() || dest.file_name().is_none() || dest.try_exists().map_err(|_| "local")? {
		return Err("destination");
	}
	let parent = dest.parent().ok_or("destination")?;
	fs::create_dir_all(parent).map_err(|_| "destination")?;
	let (_, files) = api.head(deck_id, Some(revision)).await?;
	let index = api.get(&files["deck.json"]).await?;
	validate_index(&index, &files)?;
	let tmp = parent.join(format!(".decko-{}", Uuid::new_v4()));
	fs::create_dir(&tmp).map_err(|_| "destination")?;
	let stage = Stage(tmp);
	for (p, file) in &files {
		let bytes = if p == "deck.json" { index.clone() } else { api.get(file).await? };
		let path = stage.0.join(p);
		fs::create_dir_all(path.parent().ok_or(INVALID)?).map_err(|_| "local")?;
		fs::File::create_new(path)
			.and_then(|mut f| f.write_all(&bytes))
			.map_err(|_| "local")?;
	}
	vcs::vcs_commit(stage.0.to_str().ok_or("local")?.into(), "Decko Cloud · 가져옴".into(), None).map_err(|_| "local")?;
	let local = local::checkout(&stage.0)?;
	if local::snapshot(&stage.0, &local.head)?.files != files {
		return Err("integrity");
	}
	if dest.try_exists().map_err(|_| "local")? {
		return Err("destination");
	}
	fs::rename(&stage.0, dest).map_err(|_| "destination")?;
	if follow {
		save(
			storage,
			dest,
			&Link {
				deck_id: deck_id.into(),
				revision,
				scope: scope.into(),
				identity: local.identity,
				head: local.head,
			},
		)?;
	} else {
		// A previously deleted project may have occupied the same library slot.
		disconnect(storage, dest)?;
	}
	Ok(())
}
