// Tokens stay in native memory. No redirects, cookies, caller-provided hosts,
// or generic HTTP command. The account pin applies even to blob lookups.
use super::model::*;
use reqwest::{Client, Method, RequestBuilder, Response};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{collections::BTreeSet, time::Duration};
const ORIGIN: &str = "https://sync.decko.party";

pub(super) fn valid_build_origin(value: Option<&str>) -> bool {
	value == Some(ORIGIN)
}

// A separate, bounded request with no cloud-session/entitlement lookup,
// cookie jar, caller-supplied URL, account pin, or reusable telemetry ID.
pub(crate) async fn send_usage(token: String, platform: &str, version: &str) -> Result<()> {
	if !Api::configured() { return Err("unavailable"); }
	let client = Client::builder()
		.https_only(true)
		.redirect(reqwest::redirect::Policy::none())
		.connect_timeout(Duration::from_secs(3))
		.timeout(Duration::from_secs(5))
		.build()
		.map_err(|_| "offline")?;
	let reply = client.post(format!("{ORIGIN}/v1/analytics/visit"))
		.bearer_auth(token)
		.json(&serde_json::json!({ "platform": platform, "version": version }))
		.send().await.map_err(|_| "offline")?;
	if reply.status() == reqwest::StatusCode::NO_CONTENT { Ok(()) } else { Err("unavailable") }
}

#[derive(Deserialize, Serialize, Copy, Clone, Debug, PartialEq, Eq)]
pub enum Tier {
	#[serde(rename = "10gb")]
	Ten,
	#[serde(rename = "50gb")]
	Fifty,
	#[serde(rename = "100gb")]
	Hundred,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Billing {
	pub tier: Option<Tier>,
	pub checkout_enabled: bool,
	pub manage_enabled: bool,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub checkout_checking: Option<bool>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub available_tiers: Option<Vec<Tier>>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub pending_tier: Option<Tier>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub pending_until: Option<String>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub upgrade_tiers: Option<Vec<Tier>>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub upgrade_pending: Option<bool>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub upgrade_blocked: Option<String>,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub upgrade_scheduled: Option<UpgradeSchedule>,
	// Display only; authorization still uses the ledger-backed tier and can_write.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub paid_until: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpgradeSchedule {
	pub tier: Tier,
	pub starts_at: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpgradeQuote {
	pub quote_id: String,
	pub from_tier: Tier,
	pub tier: Tier,
	pub now_krw: u32,
	pub mode: String,
	pub next_krw: u32,
	pub next_billed_at: String,
	pub expires_at: String,
}

impl Tier {
	fn monthly(self) -> u32 {
		match self { Self::Ten => 2900, Self::Fifty => 5900, Self::Hundred => 9900 }
	}
	fn quota(self) -> u64 {
		match self { Self::Ten => 10_000_000_000, Self::Fifty => 50_000_000_000, Self::Hundred => 100_000_000_000 }
	}
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CodeGrant {
	pub tier: Tier,
	pub until: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Voucher {
	pub redeem_available: bool,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub grant: Option<CodeGrant>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Session {
	pub account_id: String,
	pub can_write: bool,
	pub used_bytes: u64,
	pub quota_bytes: u64,
	pub billing: Billing,
	#[serde(default)]
	pub voucher: Option<Voucher>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanStatus {
	pub scope: String,
	pub account_hint: String,
	pub can_write: bool,
	pub used_bytes: u64,
	pub quota_bytes: u64,
	pub billing: Billing,
	#[serde(skip_serializing_if = "Option::is_none")]
	pub voucher: Option<Voucher>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
	pub scope: String,
	pub can_write: bool,
	pub used_bytes: u64,
	pub quota_bytes: u64,
	pub decks: Vec<Summary>,
}

pub struct Api {
	client: Client,
	base: String,
	token: String,
	pub session: Session,
}

// This never crosses IPC. Only the checkout URL goes in the remote webview.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct BillingHandoff {
	pub url: String,
	pub close_token: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum DiscardOutcome {
	Discarded { discarded: bool },
	Pending { pending: bool },
}

fn canonical_pending_until(value: &str) -> bool {
	chrono::DateTime::parse_from_rfc3339(value).ok().is_some_and(|date| {
		date.to_utc().to_rfc3339_opts(chrono::SecondsFormat::Millis, true) == value
	})
}

async fn read(mut response: Response, limit: usize) -> Result<Vec<u8>> {
	if response.content_length().is_some_and(|s| s > limit as u64) {
		return Err("too_large");
	}
	let mut bytes = Vec::new();
	while let Some(part) = response.chunk().await.map_err(|_| "offline")? {
		if part.len() > limit - bytes.len() {
			return Err("too_large");
		}
		bytes.extend_from_slice(&part);
	}
	Ok(bytes)
}

async fn send(req: RequestBuilder) -> Result<Response> {
	let res = req.send().await.map_err(|_| "offline")?;
	match res.status().as_u16() {
		200 | 201 => Ok(res),
		401 => Err("unauthorized"),
		403 => Err("forbidden"),
		404 => Err("not_found"),
		409 => Err("conflict"),
		413 => {
			let body = read(res, 4096).await?;
			let reply = serde_json::from_slice::<serde_json::Value>(&body).unwrap_or_default();
			Err(match reply["error"].as_str() {
				Some("history_quota_exceeded") => "history_quota",
				Some("file_too_large") => "file_limit",
				Some("manifest_too_large") => "manifest_limit",
				Some("deck_too_large") => "deck_limit",
				_ => "quota",
			})
		},
		429 => Err("limited"),
		500..=599 => Err("offline"),
		_ => Err(INVALID),
	}
}

async fn json<T: DeserializeOwned>(req: RequestBuilder) -> Result<T> {
	serde_json::from_slice(&read(send(req).await?, 2 * MAX_BODY).await?).map_err(|_| INVALID)
}

impl Api {
	pub fn configured() -> bool {
		valid_build_origin(option_env!("DECKO_CLOUD_SYNC_URL"))
	}

	pub async fn connect(token: String) -> Result<Self> {
		if !Self::configured() {
			return Err("unavailable");
		}
		Self::start(ORIGIN.to_string(), token).await
	}

	#[cfg(test)]
	pub async fn fixture(origin: String, token: String) -> Result<Self> {
		assert!(origin.starts_with("http://127.0.0.1:"));
		Self::start(origin, token).await
	}

	async fn start(origin: String, token: String) -> Result<Self> {
		let client = Client::builder()
			.https_only(origin == ORIGIN)
			.redirect(reqwest::redirect::Policy::none())
			.connect_timeout(Duration::from_secs(10))
			.timeout(Duration::from_secs(60))
			.build()
			.map_err(|_| "offline")?;
		let base = format!("{origin}/v1");
		let mut session: Session = json(client.get(format!("{base}/session")).bearer_auth(&token)).await?;
		if session.billing.tier.is_some() || session.billing.pending_tier.is_none()
			|| !session.billing.pending_until.as_deref().is_some_and(canonical_pending_until)
		{
			session.billing.pending_until = None;
		}
		if session.billing.tier.is_none() || session.billing.paid_until.as_deref()
			.is_some_and(|value| !value.ends_with('Z') || chrono::DateTime::parse_from_rfc3339(value).is_err())
		{
			session.billing.paid_until = None;
		}
		let mut expected = session.billing.tier.map_or(0, Tier::quota);
		if let Some(voucher) = &session.voucher {
			if let Some(grant) = &voucher.grant {
				let valid = chrono::DateTime::parse_from_rfc3339(&grant.until)
					.is_ok_and(|until| until > chrono::Utc::now() && grant.until.len() == 24 && grant.until.ends_with('Z'));
				if voucher.redeem_available || !valid {
					return Err(INVALID);
				}
				expected = expected.max(grant.tier.quota());
			}
		}
		if !sha(&session.account_id) || session.quota_bytes != expected
			|| session.can_write && (expected == 0 || session.used_bytes > expected) {
			return Err(INVALID);
		}
		Ok(Self {
			client,
			base,
			token,
			session,
		})
	}
	pub fn scope(&self) -> String {
		digest(format!("Decko sync:{}", self.session.account_id).as_bytes())
	}
	pub fn authorize(&self, expected: &str, write: bool) -> Result<()> {
		if self.scope() != expected {
			return Err("account");
		}
		if write && self.session.quota_bytes > 0 && self.session.used_bytes > self.session.quota_bytes {
			return Err("quota");
		}
		if write && !self.session.can_write {
			return Err("subscription");
		}
		Ok(())
	}
	fn request(&self, method: Method, path: String) -> RequestBuilder {
		self.client
			.request(method, format!("{}/{}", self.base, path))
			.bearer_auth(&self.token)
			.header("X-Decko-Account", &self.session.account_id)
	}
	pub fn plan(&self) -> PlanStatus {
		PlanStatus {
			scope: self.scope(),
			account_hint: self.session.account_id[..8].to_owned(),
			can_write: self.session.can_write,
			used_bytes: self.session.used_bytes,
			quota_bytes: self.session.quota_bytes,
			billing: self.session.billing.clone(),
			voucher: self.session.voucher.clone(),
		}
	}

	pub async fn redeem_voucher(&self, scope: &str, code: &str) -> Result<()> {
		self.authorize(scope, false)?;
		if !self.session.voucher.as_ref().is_some_and(|voucher| voucher.redeem_available) {
			return Err("voucher_unavailable");
		}
		if !code.strip_prefix("DP-G-").is_some_and(|suffix| suffix.len() == 48 &&
			suffix.bytes().all(|b| b.is_ascii_digit() || (b'A'..=b'F').contains(&b))) {
			return Err("voucher_invalid");
		}
		let response = self.request(Method::POST, "billing/redeem".into())
			.json(&serde_json::json!({ "code": code })).send().await.map_err(|_| "voucher_unavailable")?;
		match response.status().as_u16() {
			200 => {},
			400 | 404 => return Err("voucher_invalid"),
			401 => return Err("unauthorized"),
			429 => return Err("limited"),
			_ => return Err("voucher_unavailable"),
		}
		#[derive(Deserialize)]
		#[serde(deny_unknown_fields)]
		struct Accepted { active: bool }
		let result: Accepted = serde_json::from_slice(&read(response, 512).await?).map_err(|_| INVALID)?;
		// UI re-reads authorization from the server; a POST acknowledgement grants nothing locally.
		result.active.then_some(()).ok_or("voucher_unavailable")
	}

	// The UI sends only a scope and choice. Never accept a caller-provided
	// target URL, amount, user id, transaction id or a local "paid" flag.
	pub(super) async fn billing_url(&self, scope: &str, tier: Option<Tier>, close_on_exit: bool) -> Result<BillingHandoff> {
		self.authorize(scope, false)?;
		let billing = &self.session.billing;
		let (path, body) = match tier {
			Some(_) if billing.checkout_checking == Some(true) => return Err("billing_pending"),
			Some(t) if billing.checkout_enabled && billing.tier.is_none() => {
				if billing.available_tiers.as_ref().is_some_and(|list| !list.contains(&t)) {
					return Err("billing_capacity");
				}
				("billing/checkout", serde_json::json!({ "tier": t }))
			},
			None if billing.manage_enabled => ("billing/manage", serde_json::json!({})),
			_ => return Err("billing_disabled"),
		};
		let attempt_cancel = close_on_exit && tier.is_some();
		let post = |args: &serde_json::Value| self.request(Method::POST, path.into()).json(args);
		let mut scoped = body.clone();
		if attempt_cancel { scoped["closeOnExit"] = true.into(); }
		let mut response = post(&scoped).send().await.map_err(|_| "offline")?;
		let mut accept_token = attempt_cancel;
		if attempt_cancel && response.status().as_u16() == 400 {
			let bytes = read(response, 1024).await?;
			let value = serde_json::from_slice::<serde_json::Value>(&bytes).unwrap_or_default();
			if value["error"].as_str() != Some("invalid_billing_request") {
				return Err("billing_unavailable");
			}
			// An older Worker rejects the unknown field before taking a draft
			// reservation. Never retry a timeout, conflict or ambiguous response.
			response = post(&body).send().await.map_err(|_| "offline")?;
			accept_token = false;
		}
		match response.status().as_u16() {
			200 => {},
			401 => return Err("unauthorized"),
			402 => return Err("billing_declined"),
			409 => {
				let bytes = read(response, 1024).await?;
				let value = serde_json::from_slice::<serde_json::Value>(&bytes).unwrap_or_default();
				return Err(match value["error"].as_str() {
					Some("billing_pending") => "billing_pending",
					Some("billing_changed") => "billing_changed",
					Some("billing_renewal_lock") => "billing_renewal_lock",
					Some("billing_past_due") => "billing_past_due",
					Some("billing_not_available") => "billing_capacity",
					_ => "billing_unavailable",
				});
			},
			429 => return Err("limited"),
			_ => return Err("billing_unavailable"),
		}
		let mut reply: BillingHandoff = serde_json::from_slice(&read(response, 1024).await?).map_err(|_| INVALID)?;
		if !approved_handoff(&reply.url, tier.is_none()) {
			return Err("billing_unavailable");
		}
		if !accept_token {
			reply.close_token = None;
		} else if reply.close_token.as_deref().is_some_and(|token| !sha(token)) {
			return Err("billing_unavailable");
		}
		Ok(reply)
	}

	pub async fn discard_checkout_on_close(&self, scope: &str, close_token: &str) -> Result<DiscardOutcome> {
		self.authorize(scope, false)?;
		if !sha(close_token) { return Err(INVALID); }
		if self.session.billing.tier.is_some() || self.session.billing.manage_enabled {
			return Err("billing_changed");
		}
		parse_discard(self.request(Method::POST, "billing/discard-draft".into())
			.json(&serde_json::json!({ "closeToken": close_token }))).await
	}

	pub async fn discard_unpaid(&self, scope: &str, tier: Tier, pending_until: &str) -> Result<DiscardOutcome> {
		self.authorize(scope, false)?;
		let billing = &self.session.billing;
		if !canonical_pending_until(pending_until) || billing.tier.is_some() || billing.manage_enabled
			|| billing.pending_tier != Some(tier) || billing.pending_until.as_deref() != Some(pending_until)
		{
			return Err("billing_changed");
		}
		parse_discard(self.request(Method::POST, "billing/discard-draft".into())
			.json(&serde_json::json!({ "tier": tier, "pendingUntil": pending_until }))).await
	}

	async fn billing_post<T: DeserializeOwned>(&self, path: &'static str, body: serde_json::Value) -> Result<T> {
		let response = self.request(Method::POST, path.into()).json(&body).send().await.map_err(|_| "offline")?;
		match response.status().as_u16() {
			200 => {},
			401 => return Err("unauthorized"),
			402 => return Err("billing_declined"),
			409 => {
				let bytes = read(response, 1024).await?;
				let value = serde_json::from_slice::<serde_json::Value>(&bytes).unwrap_or_default();
				return Err(match value["error"].as_str() {
					Some("billing_pending") => "billing_pending",
					Some("billing_changed") => "billing_changed",
					Some("billing_renewal_lock") => "billing_renewal_lock",
					Some("billing_past_due") => "billing_past_due",
					Some("billing_no_renewal") => "billing_no_renewal",
					Some("billing_not_available") => "billing_capacity",
					_ => "billing_unavailable",
				});
			},
			429 => return Err("limited"),
			_ => return Err("billing_unavailable"),
		}
		serde_json::from_slice(&read(response, 1024).await?).map_err(|_| INVALID)
	}

	fn upgrade_from(&self, scope: &str, tier: Tier) -> Result<Tier> {
		self.authorize(scope, false)?;
		let b = &self.session.billing;
		match b.upgrade_blocked.as_deref() {
			Some("billing_renewal_lock") => return Err("billing_renewal_lock"),
			Some("billing_past_due") => return Err("billing_past_due"),
			Some("billing_no_renewal") => return Err("billing_no_renewal"),
			Some(_) => return Err("billing_changed"),
			None => {},
		}
		b.tier.filter(|from| from.monthly() < tier.monthly() && b.upgrade_pending == Some(false) && b.upgrade_scheduled.is_none()
			&& b.upgrade_tiers.as_ref().is_some_and(|choices| choices.contains(&tier))).ok_or("billing_changed")
	}

	pub async fn upgrade_preview(&self, scope: &str, tier: Tier) -> Result<UpgradeQuote> {
		let from = self.upgrade_from(scope, tier)?;
		let quote: UpgradeQuote = self.billing_post("billing/upgrade-preview", serde_json::json!({ "tier": tier })).await?;
		let expires = chrono::DateTime::parse_from_rfc3339(&quote.expires_at).map_err(|_| INVALID)?;
		let next = chrono::DateTime::parse_from_rfc3339(&quote.next_billed_at).map_err(|_| INVALID)?;
		if !sha(&quote.quote_id) || quote.from_tier != from || quote.tier != tier || quote.now_krw != 0 || quote.mode != "next-renewal"
			|| Some(quote.next_billed_at.as_str()) != self.session.billing.paid_until.as_deref()
			|| quote.next_krw != tier.monthly() || expires <= chrono::Utc::now() || next <= expires {
			return Err("billing_changed");
		}
		Ok(quote)
	}

	pub async fn upgrade(&self, scope: &str, tier: Tier, quote_id: &str) -> Result<()> {
		self.upgrade_from(scope, tier)?;
		if !sha(quote_id) { return Err(INVALID); }
		#[derive(Deserialize)]
		struct Accepted { pending: bool }
		let reply: Accepted = self.billing_post("billing/upgrade", serde_json::json!({ "tier": tier, "quoteId": quote_id })).await?;
		// Never grant quota from an HTTP acknowledgement. Re-read the ledger.
		reply.pending.then_some(()).ok_or("billing_unavailable")
	}

	pub async fn library(&self) -> Result<Library> {
		#[derive(Deserialize)]
		struct List {
			decks: Vec<Summary>,
		}
		let list: List = json(self.request(Method::GET, "decks".into())).await?;
		let mut seen = BTreeSet::new();
		if !list.decks.iter().all(|d| d.valid() && seen.insert(&d.deck_id)) {
			return Err(INVALID);
		}
		Ok(Library {
			scope: self.scope(),
			can_write: self.session.can_write,
			used_bytes: self.session.used_bytes,
			quota_bytes: self.session.quota_bytes,
			decks: list.decks,
		})
	}
	pub async fn head(&self, deck: &str, rev: Option<u64>) -> Result<(Summary, Files)> {
		if !id(deck) {
			return Err(INVALID);
		}
		let path = if let Some(n) = rev {
			format!("decks/{deck}/revisions/{n}")
		} else {
			format!("decks/{deck}")
		};
		json::<Manifest>(self.request(Method::GET, path)).await?.checked(deck, rev)
	}
	pub async fn missing(&self, hashes: &BTreeSet<&str>) -> Result<Vec<String>> {
		if hashes.is_empty() {
			return Ok(Vec::new());
		}
		if hashes.len() > MAX_FILES || !hashes.iter().all(|h| sha(h)) {
			return Err(INVALID);
		}
		#[derive(Deserialize)]
		struct Missing {
			missing: Vec<String>,
		}
		let result: Missing = json(
			self.request(Method::POST, "blobs/missing".into())
				.json(&serde_json::json!({ "hashes": hashes })),
		)
		.await?;
		if result.missing.len() > hashes.len() || !result.missing.iter().all(|h| hashes.contains(h.as_str())) {
			return Err(INVALID);
		}
		Ok(result.missing)
	}
	pub async fn put(&self, file: &File, bytes: Vec<u8>) -> Result<()> {
		check_content(file, &bytes)?;
		send(
			self.request(Method::PUT, format!("blobs/{}", file.sha256))
				.header("Content-Type", "application/octet-stream")
				.body(bytes),
		)
		.await?;
		Ok(())
	}
	pub async fn get(&self, file: &File) -> Result<Vec<u8>> {
		if !sha(&file.sha256) || file.size > MAX_FILE {
			return Err(INVALID);
		}
		let bytes = read(send(self.request(Method::GET, format!("blobs/{}", file.sha256))).await?, file.size).await?;
		check_content(file, &bytes)?;
		Ok(bytes)
	}
	pub async fn publish(&self, deck: &str, base: u64, title: &str, files: &Files) -> Result<Summary> {
		if !id(deck) {
			return Err(INVALID);
		}
		let mut body = serde_json::json!({
			"baseRevision": base, "title": title, "files": files.values().collect::<Vec<_>>(),
		});
		// Stable id across retries after an ambiguous timeout. Scope is server-side.
		body["requestId"] = digest(&serde_json::to_vec(&(deck, &body)).map_err(|_| INVALID)?).into();
		let raw = serde_json::to_vec(&body).map_err(|_| INVALID)?;
		if raw.len() > MAX_BODY {
			return Err("too_large");
		}
		let reply = json::<Manifest>(
			self.request(Method::POST, format!("decks/{deck}/revisions"))
				.header("Content-Type", "application/json")
				.body(raw),
		)
		.await?;
		let (next, stored) = reply.checked(deck, Some(base + 1))?;
		if &stored != files || next.title != title {
			return Err(INVALID);
		}
		Ok(next)
	}
}

async fn parse_discard(req: RequestBuilder) -> Result<DiscardOutcome> {
	let response = req.send().await.map_err(|_| "offline")?;
	let status = response.status().as_u16();
	match status {
		200 | 202 => {},
		401 => return Err("unauthorized"),
		403 | 409 => return Err("billing_changed"),
		429 => return Err("limited"),
		_ => return Err("billing_unavailable"),
	}
	let value = serde_json::from_slice::<serde_json::Value>(&read(response, 1024).await?).map_err(|_| INVALID)?;
	if value.as_object().is_none_or(|obj| obj.len() != 1) { return Err(INVALID); }
	match status {
		200 if value["discarded"].as_bool() == Some(true) => Ok(DiscardOutcome::Discarded { discarded: true }),
		202 if value["pending"].as_bool() == Some(true) => Ok(DiscardOutcome::Pending { pending: true }),
		_ => Err(INVALID),
	}
}

// Exact canonical forms. In particular the portal requires its own login:
// never pass browser session credentials or Paddle magic links.
pub(super) fn approved_handoff(url: &str, manage: bool) -> bool {
	let suffix = if manage {
		url.strip_prefix("https://customer-portal.paddle.com/cpl_").or_else(|| {
			if cfg!(debug_assertions) { url.strip_prefix("https://sandbox-customer-portal.paddle.com/cpl_") } else { None }
		})
	} else {
		url.strip_prefix("https://decko.party/checkout/?_ptxn=txn_")
	};
	suffix.is_some_and(|s| s.len() == 26 && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}
