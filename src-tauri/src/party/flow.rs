// This loopback listener is created only by a local user action and only for
// one attempt. It never serves a deck or hands a bearer token to the browser.
use axum::{
	Router,
	http::{HeaderMap, Method, StatusCode, Uri},
	routing::get,
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use reqwest::{Client, Url};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
	sync::{Arc, Mutex},
	time::Duration,
};
use tokio::{net::TcpListener, sync::oneshot};
use uuid::Uuid;

const AUTH: &str = "https://land.decko.party/auth/ppt";
const CLIENT: &str = "decko-ppt";
const PATH: &str = "/decko-callback";
const EXPIRED: &str = "expired";
pub type Result<T> = std::result::Result<T, &'static str>;

fn random() -> String {
	format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}
fn hex(s: &str, n: usize) -> bool {
	s.len() == n && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}
fn valid_code(s: &str) -> bool {
	s.split_once('.')
		.is_some_and(|(shard, secret)| hex(shard, 2) && hex(secret, 64))
}
pub fn valid_token(s: &str) -> bool {
	s.strip_prefix("ppt.").is_some_and(valid_code)
}

pub struct Login {
	listener: TcpListener,
	redirect: String,
	state: String,
	verifier: String,
}

impl Login {
	pub async fn start() -> Result<Self> {
		let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|_| "browser")?;
		let addr = listener.local_addr().map_err(|_| "browser")?;
		Ok(Self {
			listener,
			redirect: format!("http://{addr}{PATH}"),
			state: random(),
			verifier: random(),
		})
	}

	pub fn url(&self) -> String {
		let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(self.verifier.as_bytes()));
		let mut url = Url::parse(&format!("{AUTH}/authorize")).expect("static authorization URL");
		url.query_pairs_mut()
			.append_pair("client_id", CLIENT)
			.append_pair("response_type", "code")
			.append_pair("redirect_uri", &self.redirect)
			.append_pair("code_challenge_method", "S256")
			.append_pair("code_challenge", &challenge)
			.append_pair("state", &self.state);
		url.into()
	}

	pub async fn finish(self) -> Result<Session> {
		let code = listen(self.listener, self.state).await?;
		let response = http()?
			.post(format!("{AUTH}/token"))
			.json(&serde_json::json!({
				"client_id":CLIENT,"grant_type":"authorization_code","code":code,
				"redirect_uri":self.redirect,"code_verifier":self.verifier,
			}))
			.send()
			.await
			.map_err(|_| "network")?;
		if !response.status().is_success() {
			return Err(EXPIRED);
		}
		let session: Session = response.json().await.map_err(|_| "network")?;
		if !valid_token(&session.token) || !hex(&session.account, 64) {
			return Err("network");
		}
		Ok(session)
	}
}

// Only a matching state and one non-ambiguous result can finish the attempt.
// Ignore browser probes, arbitrary local traffic and malformed replies.
fn callback(uri: &Uri, host: &str, state: &str) -> Option<Result<String>> {
	if uri.scheme().is_some() || uri.authority().is_some() || uri.path() != PATH {
		return None;
	}
	let url = Url::parse(&format!("http://{host}{uri}")).ok()?;
	let mut found = false;
	let mut result = None;
	for (key, value) in url.query_pairs() {
		match key.as_ref() {
			"state" if !found && value == state => found = true,
			"code" if result.is_none() && valid_code(&value) => result = Some(Ok(value.into_owned())),
			"error" if result.is_none() && value == "access_denied" => result = Some(Err("cancelled")),
			_ => return None,
		}
	}
	if found { result } else { None }
}

async fn listen(listener: TcpListener, state: String) -> Result<String> {
	let host = listener.local_addr().map_err(|_| "browser")?.to_string();
	let (send, rx) = oneshot::channel();
	let send = Arc::new(Mutex::new(Some(send)));
	let app = Router::new().route(
		PATH,
		get(move |method: Method, uri: Uri, headers: HeaderMap| {
			let valid = method == Method::GET && headers.get("host").and_then(|h| h.to_str().ok()) == Some(&host);
			let reply = if valid { callback(&uri, &host, &state) } else { None };
			let send = send.clone();
			async move {
				let accepted = reply.is_some_and(|msg| {
					send.lock()
						.ok()
						.and_then(|mut tx| tx.take())
						.is_some_and(|tx| tx.send(msg).is_ok())
				});
				let (status, text) = if accepted {
					(StatusCode::OK, include_str!("login_done.html"))
				} else {
					(StatusCode::BAD_REQUEST, include_str!("login_failed.html"))
				};
				(
					status,
					[
						("cache-control", "no-store"),
						("referrer-policy", "no-referrer"),
						("content-type", "text/html; charset=utf-8"),
						// 글자 모양만 인라인 스타일로 허용한다. 스크립트 · 외부 자원 · 프레임은 계속 막는다.
						("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"),
					],
					text,
				)
			}
		}),
	);
	tokio::select! {
		_ = axum::serve(listener,app) => Err("browser"),
		outcome = rx => outcome.unwrap_or(Err("cancelled")),
		_ = tokio::time::sleep(Duration::from_secs(600))=>Err(EXPIRED),
	}
}

#[derive(Deserialize)]
pub struct Session {
	pub token: String,
	pub account: String,
}

fn http() -> Result<Client> {
	Client::builder()
		.https_only(true)
		.redirect(reqwest::redirect::Policy::none())
		.timeout(Duration::from_secs(12))
		.build()
		.map_err(|_| "network")
}

pub async fn account(token: &str) -> Result<Option<String>> {
	if !valid_token(token) {
		return Ok(None);
	}
	let response = http()?
		.get(format!("{AUTH}/me"))
		.bearer_auth(token)
		.send()
		.await
		.map_err(|_| "network")?;
	if response.status() == StatusCode::UNAUTHORIZED {
		return Ok(None);
	}
	if !response.status().is_success() {
		return Err("network");
	}
	#[derive(Deserialize)]
	struct Profile {
		account: String,
	}
	let value = response.json::<Profile>().await.map_err(|_| "network")?.account;
	if !hex(&value, 64) {
		return Err("network");
	}
	Ok(Some(value))
}

pub async fn logout(token: &str) -> Result<()> {
	if !valid_token(token) {
		return Ok(());
	}
	let response = http()?
		.post(format!("{AUTH}/logout"))
		.bearer_auth(token)
		.send()
		.await
		.map_err(|_| "network")?;
	if response.status().is_success() || response.status() == StatusCode::UNAUTHORIZED {
		Ok(())
	} else {
		Err("network")
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	#[tokio::test]
	async fn public_browser_sees_challenge_not_verifier() {
		let login = Login::start().await.unwrap();
		let url = Url::parse(&login.url()).unwrap();
		let params = url.query_pairs().collect::<std::collections::HashMap<_, _>>();
		assert_eq!(url.origin().ascii_serialization(), "https://land.decko.party");
		assert_eq!(params["code_challenge_method"], "S256");
		assert_eq!(
			params["code_challenge"],
			URL_SAFE_NO_PAD.encode(Sha256::digest(login.verifier.as_bytes()))
		);
		assert!(!login.url().contains(&login.verifier));
		assert_eq!(params["redirect_uri"], login.redirect);
		assert!(login.redirect.starts_with("http://127.0.0.1:"));
	}
	#[tokio::test]
	async fn callback_rejects_wrong_host_state_and_ambiguous_replies_without_stopping() {
		let login = Login::start().await.unwrap();
		let url = login.redirect;
		let state = login.state;
		let code = format!("a0.{}", random());
		let right = format!("{url}?state={state}&code={code}");
		let listener = tokio::spawn(listen(login.listener, state.clone()));
		let local = Client::builder().no_proxy().build().unwrap();
		for target in [
			format!("{url}?state=wrong&code={code}"),
			format!("{right}&state={state}"),
			format!("{right}&error=access_denied"),
			format!("{url}?state={state}&code=invalid"),
		] {
			assert_eq!(
				local.get(target).send().await.unwrap().status(),
				StatusCode::BAD_REQUEST
			);
		}
		assert_eq!(
			local
				.get(&right)
				.header("host", "attacker.example")
				.send()
				.await
				.unwrap()
				.status(),
			StatusCode::BAD_REQUEST
		);
		assert!(local.get(&right).send().await.unwrap().status().is_success());
		assert_eq!(listener.await.unwrap(), Ok(code));
	}
	#[tokio::test]
	async fn denial_never_produces_a_token() {
		let login = Login::start().await.unwrap();
		let url = format!("{}?state={}&error=access_denied", login.redirect, login.state);
		let listener = tokio::spawn(listen(login.listener, login.state));
		let local = Client::builder().no_proxy().build().unwrap();
		assert!(local.get(url).send().await.unwrap().status().is_success());
		assert_eq!(listener.await.unwrap(), Err("cancelled"));
		assert!(!valid_token(&format!("12.{}", random())));
	}
}
