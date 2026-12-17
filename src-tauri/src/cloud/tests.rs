use super::{client, http::Api, local, model::*};
use crate::{trust, vcs};
use axum::{
	Json, Router,
	body::Bytes,
	extract::State,
	http::{HeaderMap, Method, StatusCode, Uri},
	response::{IntoResponse, Response},
};
use serde_json::{Value, json};
use std::{
	collections::HashMap,
	fs,
	path::{Path, PathBuf},
	sync::{Arc, Mutex},
};
use uuid::Uuid;

struct Scratch(PathBuf);
impl Scratch {
	fn new() -> Self {
		let path = std::env::temp_dir().join(format!("decko-cloud-test-{}", Uuid::new_v4()));
		fs::create_dir(&path).unwrap();
		Self(path)
	}
}
impl Drop for Scratch {
	fn drop(&mut self) {
		let _ = fs::remove_dir_all(&self.0);
	}
}
fn commit(d: &Path) {
	vcs::vcs_commit(d.to_str().unwrap().into(), "fixture".into(), None).unwrap();
}
fn create(d: &Path) {
	for dir in ["slides", "assets/fonts", "source", ".decko"] {
		fs::create_dir_all(d.join(dir)).unwrap();
	}
	let doc = json!({"format":"decko/1","title":"발표","size":{"w":1280,"h":720},"theme":"theme.css","slides":[{"id":"a","file":"slides/a.html"},{"id":"b","file":"slides/b.html"}]});
	for (path, bytes) in [
		("slides/a.html", "a"),
		("slides/b.html", "b"),
		("slides/deleted.html", "undo only"),
		("assets/fonts/font.woff2", "font"),
		("theme.css", "body {}"),
		("source/original.pptx", "local only"),
		(".decko/talk.json", "private"),
	] {
		fs::write(d.join(path), bytes).unwrap();
	}
	fs::write(d.join("deck.json"), doc.to_string()).unwrap();
	commit(d);
}

#[derive(Default)]
struct Store {
	blobs: HashMap<String, Vec<u8>>,
	revisions: Vec<Value>,
	puts: usize,
	reject_file_after: Option<usize>,
	corrupt: bool,
	reject: bool,
	billing_posts: Vec<Value>,
	voucher_posts: usize,
}
const TEST_CLOSE_TOKEN: &str = "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
const TEST_DRAFT_EXPIRY: &str = "2098-01-01T00:00:00.000Z";
type Backing = Arc<Mutex<Store>>;
async fn server(State(store): State<Backing>, headers: HeaderMap, method: Method, uri: Uri, body: Bytes) -> Response {
	let token = headers["authorization"].to_str().unwrap();
	if token == "Bearer revoked" {
		return StatusCode::UNAUTHORIZED.into_response();
	}
	let acct = digest(if token == "Bearer other" { b"other" } else { b"first" });
	if uri.path() == "/v1/session" {
		if token == "Bearer voucher-fixture" {
			let grant = store.lock().unwrap().voucher_posts > 0;
			let mut voucher = json!({"redeemAvailable":!grant});
			if grant {
				voucher["grant"] = json!({"tier":"50gb","until":"2098-01-01T00:00:00.000Z"});
			}
			return Json(json!({"accountId":acct,"canWrite":grant,"usedBytes":0,
				"quotaBytes":if grant { 50_000_000_000u64 } else { 0 },
				"billing":{"tier":null,"checkoutEnabled":false,"manageEnabled":false},"voucher":voucher})).into_response();
		}
		let new_draft = token == "Bearer close-draft";
		let active = token != "Bearer paused" && token != "Bearer pending" && !token.starts_with("Bearer close-");
		let quota: u64 = if active { 10_000_000_000 } else { 0 };
		let tier = active.then_some("10gb");
		return Json(json!({"accountId":acct,"canWrite":active,"usedBytes":0,"quotaBytes":quota,
			"billing":{"tier":tier,"checkoutEnabled":!active,"manageEnabled":active,
				"checkoutChecking":(token=="Bearer close-checking").then_some(true),
				"pendingTier":new_draft.then_some("50gb"),"pendingUntil":new_draft.then_some(TEST_DRAFT_EXPIRY),
				"availableTiers":(token=="Bearer pending").then_some(vec!["50gb"]),
				"upgradePending":false,"paidUntil":active.then_some("2099-01-01T00:00:00.000Z"),"upgradeTiers":["50gb","100gb"]}})).into_response();
	}
	assert_eq!(headers["x-decko-account"].to_str().unwrap(), acct);
	let mut db = store.lock().unwrap();
	let input = || serde_json::from_slice::<Value>(&body).unwrap();
	let parts: Vec<_> = uri.path().trim_start_matches("/v1/").split('/').collect();
	let reply = match (method, parts.as_slice()) {
		(Method::POST, ["billing","redeem"]) => {
			assert_eq!(token, "Bearer voucher-fixture");
			assert_eq!(input(), json!({"code":format!("DP-G-{}", "C".repeat(48))}));
			db.voucher_posts += 1;
			json!({"active":true})
		},
		(Method::POST, ["billing","upgrade-preview"]) => {
			assert_eq!(input(), json!({"tier":"50gb"}));
			json!({"quoteId":"c".repeat(64), "fromTier":"10gb","tier":"50gb","nowKrw":0,"mode":"next-renewal","nextKrw":5900,
				"nextBilledAt":"2099-01-01T00:00:00.000Z","expiresAt":"2098-01-01T00:00:00.000Z"})
		},
		(Method::POST, ["billing","upgrade"]) => {
			assert_eq!(input(), json!({"tier":"50gb", "quoteId":"c".repeat(64)}));
			json!({"pending":true})
		},
		(Method::POST, ["billing","checkout"]) => {
			let data = input();
			db.billing_posts.push(data.clone());
			if data == json!({"tier":"50gb","closeOnExit":true}) {
				if token == "Bearer close-conflict" {
					return (StatusCode::CONFLICT, Json(json!({"error":"billing_pending"}))).into_response();
				}
				if token == "Bearer pending" {
					return (StatusCode::BAD_REQUEST, Json(json!({"error":"invalid_billing_request"}))).into_response();
				}
				let proof = if token == "Bearer close-invalid" { TEST_CLOSE_TOKEN.to_ascii_uppercase() } else { TEST_CLOSE_TOKEN.into() };
				return Json(json!({"url":"https://decko.party/checkout/?_ptxn=txn_0123456789abcdefghijklmnop","closeToken":proof})).into_response();
			}
			assert_eq!(data, json!({"tier":"50gb"}));
			json!({"url":"https://decko.party/checkout/?_ptxn=txn_0123456789abcdefghijklmnop"})
		},
		(Method::POST, ["billing","manage"]) => {
			assert_eq!(input(),json!({}));
			json!({"url":"https://customer-portal.paddle.com/cpl_0123456789abcdefghijklmnop"})
		},
		(Method::POST, ["billing","discard-draft"]) => {
			let data = input();
			db.billing_posts.push(data.clone());
			if token == "Bearer close-draft" {
				assert_eq!(data, json!({"tier":"50gb","pendingUntil":TEST_DRAFT_EXPIRY}));
				return Json(json!({"discarded":true})).into_response();
			}
			assert_eq!(data, json!({"closeToken":TEST_CLOSE_TOKEN}));
			if token == "Bearer close-status-mismatch" {
				return (StatusCode::ACCEPTED, Json(json!({"discarded":true}))).into_response();
			}
			return (StatusCode::ACCEPTED, Json(json!({"pending":true}))).into_response();
		},
		(Method::GET, ["decks"]) => json!({"decks": db.revisions.last().into_iter().collect::<Vec<_>>() }),
		(Method::POST, ["blobs", "missing"]) => {
			let doc = input();
			json!({"missing":doc["hashes"].as_array().unwrap().iter().filter(|v| !db.blobs.contains_key(v.as_str().unwrap())).collect::<Vec<_>>()})
		}
		(Method::PUT, ["blobs", hash]) => {
			assert_eq!(digest(&body), *hash);
			if db.reject_file_after == Some(db.puts) {
				return (StatusCode::PAYLOAD_TOO_LARGE, Json(json!({"error":"file_too_large"}))).into_response();
			}
			db.puts += 1;
			db.blobs.insert((*hash).into(), body.to_vec());
			return StatusCode::CREATED.into_response();
		}
		(Method::GET, ["blobs", hash]) => {
			let mut data = db.blobs[*hash].clone();
			if db.corrupt {
				data[0] ^= 1;
			}
			return data.into_response();
		}
		(Method::GET, ["decks", _]) => match db.revisions.last() {
			None => return StatusCode::NOT_FOUND.into_response(),
			Some(head) => head.clone(),
		},
		(Method::GET, ["decks", _, "revisions", n]) => db.revisions[n.parse::<usize>().unwrap() - 1].clone(),
		(Method::POST, ["decks", deck, "revisions"]) => {
			let r = input();
			if db.reject || r["baseRevision"] != db.revisions.len() {
				return StatusCode::CONFLICT.into_response();
			}
			assert!(r["requestId"].as_str().is_some_and(sha));
			let head = json!({"deckId":deck, "revision":db.revisions.len()+1, "title":r["title"],
				"updatedAt":"2026-12-15T03:00:00.000Z", "files":r["files"]});
			db.revisions.push(head.clone());
			head
		}
		_ => return StatusCode::NOT_FOUND.into_response(),
	};
	Json(reply).into_response()
}

async fn fake() -> (String, Backing) {
	let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
	let origin = format!("http://{}", listener.local_addr().unwrap());
	let store = Backing::default();
	let app = Router::new().fallback(server).with_state(store.clone());
	tokio::spawn(async move {
		axum::serve(listener, app).await.unwrap();
	});
	(origin, store)
}

async fn round_trip(api: &Api, root: &Path) -> String {
	let (a, b, storage) = (root.join("A"), root.join("B"), root.join("metadata"));
	create(&a);
	let before = local::checkout(&a).unwrap();
	let publish = client::sync(api, &storage, &a, Some(&api.scope())).await.unwrap();
	assert_eq!(publish.revision, 1);
	let deck = publish.deck_id;
	let library = api.library().await.unwrap();
	assert!(
		library
			.decks
			.iter()
			.any(|d| d.deck_id == deck && d.title == "발표" && d.revision == 1)
	);
	client::restore(api, &storage, &api.scope(), &deck, 1, &b, true).await.unwrap();
	assert_eq!(fs::read(b.join("assets/fonts/font.woff2")).unwrap(), b"font");
	for omitted in ["slides/deleted.html", "source/original.pptx", ".decko/talk.json"] {
		assert!(!b.join(omitted).exists());
	}
	assert_ne!(local::checkout(&b).unwrap().identity, before.identity);
	fs::write(a.join("slides/a.html"), "A1").unwrap();
	commit(&a);
	fs::write(b.join("slides/b.html"), "B1").unwrap();
	commit(&b);
	assert_eq!(client::sync(api, &storage, &a, None).await.unwrap().revision, 2);
	let merged = client::sync(api, &storage, &b, None).await.unwrap();
	assert!(merged.received);
	assert_eq!(merged.revision, 3);
	assert_eq!(fs::read(b.join("slides/a.html")).unwrap(), b"A1");
	assert!(client::sync(api, &storage, &a, None).await.unwrap().received);
	assert_eq!(fs::read(a.join("slides/b.html")).unwrap(), b"B1");
	assert_eq!(local::checkout(&a).unwrap().identity, before.identity);
	assert_eq!(fs::read(a.join(".decko/talk.json")).unwrap(), b"private");
	assert_eq!(fs::read(a.join("source/original.pptx")).unwrap(), b"local only");
	assert_eq!(fs::read(a.join("slides/deleted.html")).unwrap(), b"undo only");
	let history = trust::read_chain(&a, trust::CHAIN).unwrap();
	assert!(history.len() >= 3 && trust::verify(&history, &trust::Git(&a)).bad.is_none());
	fs::write(a.join("slides/b.html"), "A2").unwrap();
	commit(&a);
	fs::write(b.join("slides/b.html"), "B2").unwrap();
	commit(&b);
	client::sync(api, &storage, &a, None).await.unwrap();
	assert_eq!(client::sync(api, &storage, &b, None).await.unwrap_err(), "conflict");
	assert_eq!(fs::read(b.join("slides/b.html")).unwrap(), b"B2");
	let copy = root.join("remote");
	client::restore(api, &storage, &api.scope(), &deck, 4, &copy, false).await.unwrap();
	assert_eq!(fs::read(copy.join("slides/b.html")).unwrap(), b"A2");
	assert!(client::linked(&storage, &copy).unwrap().is_none());
	deck
}

#[tokio::test]
async fn two_local_repos_dedup_merge_and_preserve_both_on_conflict() {
	let (url, store) = fake().await;
	let api = Api::fixture(url, "valid".into()).await.unwrap();
	let root = Scratch::new();
	round_trip(&api, &root.0).await;
	let db = store.lock().unwrap();
	assert_eq!(db.puts, 8); // initial 5 + three edited HTML blobs
	assert_eq!(db.revisions.len(), 4);
}

#[tokio::test]
async fn opt_in_scope_lapse_logout_integrity_dirty_checkout_and_cas_are_enforced() {
	let (url, store) = fake().await;
	let api = Api::fixture(url.clone(), "valid".into()).await.unwrap();
	let root = Scratch::new();
	let (a, state) = (root.0.join("A"), root.0.join("metadata"));
	create(&a);
	assert_eq!(client::sync(&api, &state, &a, None).await.unwrap_err(), "disabled");
	let first = client::sync(&api, &state, &a, Some(&api.scope())).await.unwrap();
	let other = Api::fixture(url.clone(), "other".into()).await.unwrap();
	assert_eq!(client::sync(&other, &state, &a, None).await.unwrap_err(), "account");
	let expired = Api::fixture(url.clone(), "paused".into()).await.unwrap();
	assert_eq!(client::sync(&expired, &state, &a, None).await.unwrap_err(), "subscription");
	assert_eq!(Api::fixture(url, "revoked".into()).await.err(), Some("unauthorized"));
	let dest = root.0.join("copy");
	client::restore(&expired, &state, &expired.scope(), &first.deck_id, 1, &dest, false)
		.await
		.unwrap();
	assert_eq!(
		client::restore(&expired, &state, &expired.scope(), &first.deck_id, 1, &dest, false)
			.await
			.unwrap_err(),
		"destination"
	);
	store.lock().unwrap().corrupt = true;
	let bad = root.0.join("bad");
	assert_eq!(
		client::restore(&api, &state, &api.scope(), &first.deck_id, 1, &bad, false)
			.await
			.unwrap_err(),
		"integrity"
	);
	assert!(!bad.exists());
	fs::write(a.join("slides/a.html"), "unfinished").unwrap();
	assert_eq!(client::sync(&api, &state, &a, None).await.unwrap_err(), "pending");
	commit(&a);
	store.lock().unwrap().reject = true;
	assert_eq!(client::sync(&api, &state, &a, None).await.unwrap_err(), "conflict");
	assert_eq!(client::linked(&state, &a).unwrap().unwrap().revision, 1);
	assert_eq!(fs::read(a.join("slides/a.html")).unwrap(), b"unfinished");
	client::disconnect(&state, &a).unwrap();
	assert_eq!(client::sync(&api, &state, &a, None).await.unwrap_err(), "disabled");
}

#[test]
fn manifest_and_metadata_do_not_admit_malicious_paths_or_live_documents() {
	for path in [
		"../secret",
		"/root",
		"assets/../../db.jpg",
		".git/config",
		"assets/.env.png",
		"assets/a:b.jpg",
		"assets/aux.jpg",
		"assets/com1.ttf",
		"slides/..\\x.html",
		"live/view.html",
		"assets/evil.js",
		"slides/nested/o.html",
	] {
		assert!(!path_ok(path), "{path}");
	}
	let mut doc =
		json!({"format":"decko/1","title":"abc","theme":"theme.css","size":{"w":12,"h":9},"slides":[{"id":"s1","file":"slides/s1.html"}]});
	assert!(index(doc.to_string().as_bytes()).is_ok());
	doc["slides"][0]["file"] = "../evil".into();
	assert!(index(doc.to_string().as_bytes()).is_err());
	let bytes = b"<script>throw 0</script>";
	assert_eq!(
		check_content(
			&File {
				path: "slides/x.html".into(),
				size: bytes.len(),
				sha256: digest(bytes)
			},
			bytes
		)
		.unwrap_err(),
		"unsupported"
	);
}

#[test]
fn layout_plus_slide_and_overlimit_manifests_never_automerge() {
	let root = Scratch::new();
	create(&root.0);
	let local = local::checkout(&root.0).unwrap();
	let base = local::snapshot(&root.0, &local.head).unwrap().files;
	let mut a = base.clone();
	let mut b = base.clone();
	a.get_mut("slides/a.html").unwrap().sha256 = digest(b"change");
	b.get_mut("theme.css").unwrap().sha256 = digest(b"new theme");
	assert_eq!(reconcile(&base, &a, &b).unwrap_err(), "conflict");
	a.get_mut("slides/a.html").unwrap().size = MAX_FILE + 1;
	assert_eq!(files(a.into_values().collect()).unwrap_err(), "too_large");
	let mut double = base.into_values().collect::<Vec<_>>();
	double.push(File {
		path: "slides/A.html".into(),
		sha256: digest(b"duplicate"),
		size: 9,
	});
	assert_eq!(files(double).unwrap_err(), INVALID);
}

#[tokio::test]
#[ignore = "requires local cloud-sync/test/fixture.mjs; no live credentials"]
async fn worker_contract_roundtrip() {
	let url = std::env::var("DECKO_FIXTURE_ORIGIN").unwrap();
	let port = url.strip_prefix("http://127.0.0.1:").unwrap().parse::<u16>().unwrap();
	let api = Api::fixture(format!("http://127.0.0.1:{port}"), format!("ppt.aa.{}", "a".repeat(64)))
		.await
		.unwrap();
	assert_eq!(api.plan().billing.paid_until.as_deref(), Some("2099-01-01T00:00:00.000Z"));
	let root = Scratch::new();
	round_trip(&api, &root.0).await;
}

#[tokio::test]
async fn billing_binds_the_verified_scope_and_does_not_grant_access() {
	use super::http::Tier;
	let (url, _) = fake().await;
	let free = Api::fixture(url.clone(), "paused".into()).await.unwrap();
	let paid = Api::fixture(url, "valid".into()).await.unwrap();
	assert_eq!(free.billing_url("different", Some(Tier::Fifty), false).await.err(), Some("account"));
	assert_eq!(free.billing_url(&free.scope(), None, false).await.err(), Some("billing_disabled"));
	assert_eq!(paid.billing_url(&paid.scope(), Some(Tier::Ten), false).await.err(), Some("billing_disabled"));
	assert!(free.billing_url(&free.scope(), Some(Tier::Fifty), false).await.unwrap().url.contains("?_ptxn="));
	assert!(!free.plan().can_write);
	assert!(free.plan().billing.tier.is_none());
	assert!(paid.billing_url(&paid.scope(), None, false).await.unwrap().url.starts_with("https://customer-portal.paddle.com/"));
	assert_eq!(paid.plan().billing.tier, Some(Tier::Ten));
	assert_eq!(paid.plan().quota_bytes, 10_000_000_000);
}

#[tokio::test]
async fn voucher_is_account_bound_and_a_post_receipt_does_not_create_paid_access() {
	let (url, store) = fake().await;
	let recipient = Api::fixture(url.clone(), "voucher-fixture".into()).await.unwrap();
	let legacy = Api::fixture(url.clone(), "paused".into()).await.unwrap();
	let code = format!("DP-G-{}", "C".repeat(48));
	assert_eq!(recipient.redeem_voucher("different", &code).await, Err("account"));
	assert_eq!(recipient.redeem_voucher(&recipient.scope(), &format!("DL-G-{}", "C".repeat(48))).await, Err("voucher_invalid"));
	assert_eq!(legacy.redeem_voucher(&legacy.scope(), &code).await, Err("voucher_unavailable"));
	assert_eq!(store.lock().unwrap().voucher_posts, 0);
	recipient.redeem_voucher(&recipient.scope(), &code).await.unwrap();
	assert!(!recipient.plan().can_write);
	assert_eq!(recipient.plan().quota_bytes, 0);
	let refreshed = Api::fixture(url, "voucher-fixture".into()).await.unwrap();
	assert!(refreshed.plan().can_write);
	assert_eq!(refreshed.plan().quota_bytes, 50_000_000_000);
	assert_eq!(refreshed.plan().billing.tier, None);
	assert_eq!(refreshed.plan().voucher.unwrap().grant.unwrap().tier, super::http::Tier::Fifty);
	assert_eq!(refreshed.redeem_voucher(&refreshed.scope(), &code).await, Err("voucher_unavailable"));
	assert_eq!(store.lock().unwrap().voucher_posts, 1);
}

#[tokio::test]
async fn pending_and_upgrades_are_bound_to_the_exact_session_and_not_local_grants() {
	use super::http::Tier;
	let (url, _) = fake().await;
	let pending = Api::fixture(url.clone(), "pending".into()).await.unwrap();
	assert_eq!(pending.plan().billing.pending_tier, None);
	assert_eq!(pending.plan().billing.available_tiers, Some(vec![Tier::Fifty]));
	assert_eq!(pending.billing_url(&pending.scope(), Some(Tier::Ten), false).await.err(), Some("billing_capacity"));
	assert!(pending.billing_url(&pending.scope(), Some(Tier::Fifty), false).await.unwrap().url.starts_with("https://decko.party/checkout/?_ptxn="));
	assert_eq!(pending.plan().quota_bytes, 0);
	let paid = Api::fixture(url, "valid".into()).await.unwrap();
	assert!(pending.upgrade_preview(&pending.scope(), Tier::Fifty).await.is_err());
	assert!(paid.upgrade_preview(&paid.scope(), Tier::Ten).await.is_err());
	assert!(paid.upgrade_preview("other", Tier::Fifty).await.is_err());
	let quote = paid.upgrade_preview(&paid.scope(), Tier::Fifty).await.unwrap();
	assert_eq!((quote.now_krw, quote.next_krw), (0, 5900));
	assert_eq!(paid.upgrade("other", Tier::Fifty, &quote.quote_id).await, Err("account"));
	assert_eq!(paid.upgrade(&paid.scope(), Tier::Fifty, "wrong").await, Err(INVALID));
	paid.upgrade(&paid.scope(), Tier::Fifty, &quote.quote_id).await.unwrap();
	assert_eq!(paid.plan().quota_bytes, 10_000_000_000);
	assert_eq!(paid.plan().billing.tier, Some(Tier::Ten));
}

#[tokio::test]
async fn only_native_checkout_requests_proof_and_retries_the_legacy_rejection() {
	use super::http::Tier;
	let (url, store) = fake().await;
	let native = Api::fixture(url.clone(), "close-native".into()).await.unwrap();
	let legacy = Api::fixture(url.clone(), "pending".into()).await.unwrap();
	let conflict = Api::fixture(url.clone(), "close-conflict".into()).await.unwrap();
	let checking = Api::fixture(url.clone(), "close-checking".into()).await.unwrap();
	let invalid = Api::fixture(url, "close-invalid".into()).await.unwrap();
	let offered = native.billing_url(&native.scope(), Some(Tier::Fifty), true).await.unwrap();
	assert_eq!(offered.close_token.as_deref(), Some(TEST_CLOSE_TOKEN));
	assert!(!offered.url.contains(TEST_CLOSE_TOKEN));
	assert!(native.billing_url(&native.scope(), Some(Tier::Fifty), false).await.unwrap().close_token.is_none());
	assert!(legacy.billing_url(&legacy.scope(), Some(Tier::Fifty), true).await.unwrap().close_token.is_none());
	assert_eq!(conflict.billing_url(&conflict.scope(), Some(Tier::Fifty), true).await.err(), Some("billing_pending"));
	assert_eq!(checking.billing_url(&checking.scope(), Some(Tier::Fifty), true).await.err(), Some("billing_pending"));
	assert_eq!(serde_json::to_value(checking.plan()).unwrap()["billing"]["checkoutChecking"], true);
	assert_eq!(invalid.billing_url(&invalid.scope(), Some(Tier::Fifty), true).await.err(), Some("billing_unavailable"));
	let legacy = json!({"tier":"50gb"});
	let native = json!({"tier":"50gb","closeOnExit":true});
	assert_eq!(store.lock().unwrap().billing_posts, [native.clone(),legacy.clone(),native.clone(),legacy,native.clone(),native]);
}

#[tokio::test]
async fn discard_uses_only_its_own_bound_proof_and_requires_a_matching_http_receipt() {
	use super::http::{DiscardOutcome, Tier};
	let (url, store) = fake().await;
	let unpaid = Api::fixture(url.clone(), "close-draft".into()).await.unwrap();
	let native = Api::fixture(url.clone(), "close-native".into()).await.unwrap();
	let mismatch = Api::fixture(url.clone(), "close-status-mismatch".into()).await.unwrap();
	let paid = Api::fixture(url, "valid".into()).await.unwrap();
	assert_eq!(paid.discard_checkout_on_close(&paid.scope(), TEST_CLOSE_TOKEN).await, Err("billing_changed"));
	assert_eq!(native.discard_checkout_on_close("different", TEST_CLOSE_TOKEN).await, Err("account"));
	assert_eq!(native.discard_checkout_on_close(&native.scope(), "not-a-token").await, Err(INVALID));
	assert_eq!(unpaid.discard_unpaid(&unpaid.scope(), Tier::Ten, TEST_DRAFT_EXPIRY).await, Err("billing_changed"));
	assert_eq!(unpaid.discard_unpaid(&unpaid.scope(), Tier::Fifty, "2098-01-01T00:00:00Z").await, Err("billing_changed"));
	assert!(store.lock().unwrap().billing_posts.is_empty());
	assert_eq!(unpaid.discard_unpaid(&unpaid.scope(), Tier::Fifty, TEST_DRAFT_EXPIRY).await, Ok(DiscardOutcome::Discarded { discarded: true }));
	assert_eq!(native.discard_checkout_on_close(&native.scope(), TEST_CLOSE_TOKEN).await, Ok(DiscardOutcome::Pending { pending: true }));
	assert_eq!(mismatch.discard_checkout_on_close(&mismatch.scope(), TEST_CLOSE_TOKEN).await, Err(INVALID));
	assert_eq!(store.lock().unwrap().billing_posts.len(), 3);
}

#[test]
fn native_browser_only_opens_exact_checkout_and_portal_forms() {
	use super::http::approved_handoff;
	let checkout = "https://decko.party/checkout/?_ptxn=txn_0123456789abcdefghijklmnop";
	let manage = "https://customer-portal.paddle.com/cpl_0123456789abcdefghijklmnop";
	assert!(approved_handoff(checkout, false));
	assert!(approved_handoff(manage, true));
	assert!(!approved_handoff(checkout, true));
	assert!(!approved_handoff(manage, false));
	for bad in [checkout.replace("https:", "http:"), checkout.replace("party/", "party.evil/"),
		checkout.replace("party/", "party@other/"), format!("{checkout}&x=y"), format!("{checkout}#data"),
		format!("{manage}?auth=secret"), manage.replace(".com/", ".com:443/"), checkout[..checkout.len()-1].into()] {
		assert!(!approved_handoff(&bad, true) && !approved_handoff(&bad, false));
	}
}

#[test]
fn only_pinned_https_deployment_build_origin_enables_cloud() {
	use super::http::valid_build_origin;
	assert!(valid_build_origin(Some("https://sync.decko.party")));
	for value in [None, Some(""), Some("https://sync.decko.party/"), Some("http://sync.decko.party"),
		Some("http://127.0.0.1:8787"), Some("https://sync.decko.party.invalid"), Some("true")] {
		assert!(!valid_build_origin(value));
	}
}

#[tokio::test]
async fn oversized_asset_transfers_no_files_and_preserves_local_source_and_prior_revision() {
	let (url, store) = fake().await;
	let api = Api::fixture(url, "valid".into()).await.unwrap();
	let root = Scratch::new();
	let (deck, state) = (root.0.join("A"), root.0.join("metadata"));
	create(&deck);
	let asset = deck.join("assets/large.mp4");
	let make_large = || fs::File::create(&asset).unwrap().set_len(MAX_FILE as u64 + 1).unwrap();
	make_large();
	commit(&deck);
	let head = local::checkout(&deck).unwrap().head;
	assert_eq!(client::sync(&api, &state, &deck, Some(&api.scope())).await.unwrap_err(), "local_file_limit");
	assert_eq!(local::checkout(&deck).unwrap().head, head);
	assert_eq!(fs::metadata(&asset).unwrap().len(), MAX_FILE as u64 + 1);
	assert_eq!(fs::read(deck.join("source/original.pptx")).unwrap(), b"local only");
	assert!(client::linked(&state, &deck).unwrap().is_none());
	{
		let db = store.lock().unwrap();
		assert_eq!(db.puts, 0);
		assert!(db.revisions.is_empty());
	}
	fs::write(&asset, b"smaller").unwrap();
	commit(&deck);
	client::sync(&api, &state, &deck, Some(&api.scope())).await.unwrap();
	let puts = store.lock().unwrap().puts;
	make_large();
	commit(&deck);
	let changed_head = local::checkout(&deck).unwrap().head;
	assert_eq!(client::sync(&api, &state, &deck, None).await.unwrap_err(), "local_file_limit");
	assert_eq!(local::checkout(&deck).unwrap().head, changed_head);
	assert_eq!(client::linked(&state, &deck).unwrap().unwrap().revision, 1);
	let db = store.lock().unwrap();
	assert_eq!(db.puts, puts);
	assert_eq!(db.revisions.len(), 1);
}

#[tokio::test]
async fn a_server_file_limit_can_follow_staging_but_never_publishes_or_replaces_local_source() {
	let (url, store) = fake().await;
	let api = Api::fixture(url, "valid".into()).await.unwrap();
	let root = Scratch::new();
	let (deck, state) = (root.0.join("A"), root.0.join("metadata"));
	create(&deck);
	let head = local::checkout(&deck).unwrap().head;
	store.lock().unwrap().reject_file_after = Some(1);
	assert_eq!(client::sync(&api, &state, &deck, Some(&api.scope())).await.unwrap_err(), "file_limit");
	assert_eq!(local::checkout(&deck).unwrap().head, head);
	assert_eq!(client::linked(&state, &deck).unwrap().unwrap().revision, 0);
	let db = store.lock().unwrap();
	assert_eq!(db.puts, 1);
	assert!(db.revisions.is_empty());
}
