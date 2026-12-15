// 클라우드 동기화 (2026.12.15) — 로컬 저장은 늘 무료 · 무제한이고, 이 파일은 「사용자가 켠 경우에만」 도는 덤이다.
// 서버는 Cloudflare Worker (cloud/ · docs/cloud.md). 이 앱은 서버에 구글 로그인으로만 알려지고, 비밀번호 · 가입 화면은 없다.
//
// 목차
//   로그인    cloud_login : 127.0.0.1 임시 포트 + PKCE(RFC 8252). 브라우저에서 구글로 확인 → 서버가 한 번짜리 코드를 이 포트로 돌려준다 →
//             코드 + verifier 로 세션 토큰을 받는다. 구글 클라이언트 비밀은 서버에만 있고 이 앱에는 없다
//   세션      cloud_session · cloud_logout. 토큰은 화면(웹뷰)에 넘기지 않는다 — 파일은 Windows 보호 저장(DPAPI)으로 봉한다
//   서버 부르기 cloud_api : 화면이 /v1/ 아래(구독 · 기기 · 결제)를 부르는 길. 토큰은 여기서 붙인다. 동기화 길(/v1/sync/)은 막아 둔다
//   동기화    cloud_sync_run : 덱 폴더 ↔ 서버. 바뀐 파일만(증분) 올리고 받는다. 판단은 decide() 한 곳
//
// 동기화 규칙
//   - 파일 하나 = 키 `덱폴더/상대경로`. .git(판 이력)과 임시 · 캐시는 빼고, .decko/ 는 대화 · 세션 · 첨부 · 핀 · 점검 기록만 올린다
//   - API 키 · 토큰 · 비밀번호가 든 파일은 올리지 않는다: 이름(.env · *.pem · *secret* …)과 작은 글 파일의 내용(sk-ant- · 개인 키 …)으로 거른다. 서버도 이름으로 한 번 더 막는다
//   - 마지막으로 서버와 맞춘 판(base)을 기억해 두 쪽 모두 바뀐 파일(충돌)을 가린다: 로컬 사본을 「충돌」 이름으로 남기고 서버 것을 받는다 — 어느 쪽도 지우지 않는다
//   - 용량을 넘으면(413) 올리기만 멈추고 내려받기는 계속한다. 서버에 닿지 않으면 보고서에만 남기고 로컬 기능은 그대로다
//   - 큰 파일은 8MiB 조각으로 올린다. 끊기면 서버가 받은 조각을 알려 줘 이어 올리고, 내려받기는 .part 파일에서 Range 로 잇는다

use crate::{Res, err};
use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_opener::OpenerExt;

const DEFAULT_SERVER: &str = "https://cloud.decko.party";
const PART: u64 = 8 * 1024 * 1024;
const SINGLE: u64 = 16 * 1024 * 1024;
const MAX_FILE: u64 = 5 * 1024 * 1024 * 1024;
const SCAN_TEXT: u64 = 2 * 1024 * 1024;
const LOGIN_WAIT: Duration = Duration::from_secs(300);

fn b64() -> base64::engine::GeneralPurpose {
	base64::engine::general_purpose::URL_SAFE_NO_PAD
}

/// 서버 주소 — 개발 중에는 DECKO_CLOUD_URL 로 바꾼다. 로컬 시험 말고는 https 만 받는다
fn server() -> String {
	let s = std::env::var("DECKO_CLOUD_URL").ok().map(|v| v.trim().trim_end_matches('/').to_string()).filter(|v| !v.is_empty());
	match s {
		Some(v) if v.starts_with("https://") || v.starts_with("http://127.0.0.1") || v.starts_with("http://localhost") => v,
		_ => DEFAULT_SERVER.to_string(),
	}
}

fn http() -> Res<reqwest::Client> {
	reqwest::Client::builder().user_agent("Decko").connect_timeout(Duration::from_secs(15)).timeout(Duration::from_secs(60)).build().map_err(err)
}

fn device_name() -> String {
	std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).ok().filter(|s| !s.trim().is_empty()).map(|s| s.chars().take(60).collect()).unwrap_or_else(|| "이 PC".into())
}

// ── 세션 ────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone)]
struct Session {
	server: String,
	token: String,
	#[serde(rename = "deviceId")]
	device_id: String,
	user: String,
	email: String,
	name: String,
}

static MEM: Mutex<Option<Session>> = Mutex::new(None);

fn session_file() -> PathBuf {
	crate::control::data_dir().join("cloud-session.bin")
}

fn load_session() -> Option<Session> {
	if let Some(s) = MEM.lock().unwrap().clone() {
		return Some(s);
	}
	let sealed = std::fs::read(session_file()).ok()?;
	let s: Session = serde_json::from_slice(&crate::runner::dpapi::unprotect(&sealed)?).ok()?;
	*MEM.lock().unwrap() = Some(s.clone());
	Some(s)
}

fn save_session(s: &Session) {
	*MEM.lock().unwrap() = Some(s.clone());
	if let (Some(sealed), Ok(())) = (crate::runner::dpapi::protect(&serde_json::to_vec(s).unwrap_or_default()), std::fs::create_dir_all(crate::control::data_dir())) {
		let _ = std::fs::write(session_file(), sealed);
	}
}

fn clear_session() {
	*MEM.lock().unwrap() = None;
	let _ = std::fs::remove_file(session_file());
	let _ = std::fs::remove_file(state_file());
}

/// 화면이 보는 로그인 정보 — 토큰은 없다
#[tauri::command]
pub fn cloud_session() -> Value {
	match load_session() {
		Some(s) => json!({ "linked": true, "email": s.email, "name": s.name, "server": s.server, "deviceId": s.device_id }),
		None => json!({ "linked": false, "server": server() }),
	}
}

static LOGGING_IN: AtomicBool = AtomicBool::new(false);

struct Flag(&'static AtomicBool);
impl Drop for Flag {
	fn drop(&mut self) {
		self.0.store(false, Ordering::SeqCst);
	}
}

fn random_url_token() -> String {
	let mut b = [0u8; 32];
	b[..16].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
	b[16..].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
	b64().encode(b)
}

const DONE_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Decko</title><body style=\"font-family:system-ui,'Malgun Gothic',sans-serif;display:grid;place-items:center;height:90vh;color:#222\"><div style=\"text-align:center\"><h2>Google 계정을 연결했습니다</h2><p>Decko 앱으로 돌아가세요. 이 창은 닫아도 됩니다.</p></div>";
const FAIL_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Decko</title><body style=\"font-family:system-ui,'Malgun Gothic',sans-serif;display:grid;place-items:center;height:90vh;color:#222\"><div style=\"text-align:center\"><h2>연결하지 못했습니다</h2><p>Decko 앱에서 다시 시도하세요.</p></div>";

/// 로컬 포트로 돌아온 구글 로그인 결과를 기다린다 — (코드 또는 오류). state 가 다른 요청은 무시한다(다른 프로그램이 찔러 본 것)
async fn wait_callback(l: &tokio::net::TcpListener, state: &str) -> Res<String> {
	use tokio::io::{AsyncReadExt, AsyncWriteExt};
	loop {
		let (mut sock, _) = l.accept().await.map_err(err)?;
		let mut buf = vec![0u8; 8192];
		let n = tokio::time::timeout(Duration::from_secs(5), sock.read(&mut buf)).await.ok().and_then(|r| r.ok()).unwrap_or(0);
		let head = String::from_utf8_lossy(&buf[..n]).to_string();
		let path = head.lines().next().and_then(|l| l.split(' ').nth(1)).unwrap_or("").to_string();
		let reply = |body: &'static str, code: &str| format!("HTTP/1.1 {code}\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
		let Ok(u) = reqwest::Url::parse(&format!("http://127.0.0.1{path}")) else { continue };
		if u.path() != "/callback" {
			let _ = sock.write_all(reply("", "404 Not Found").as_bytes()).await;
			continue;
		}
		let q: HashMap<String, String> = u.query_pairs().map(|(k, v)| (k.to_string(), v.to_string())).collect();
		if q.get("state").map(String::as_str) != Some(state) {
			let _ = sock.write_all(reply("", "400 Bad Request").as_bytes()).await;
			continue;
		}
		if let Some(code) = q.get("code") {
			let _ = sock.write_all(reply(DONE_PAGE, "200 OK").as_bytes()).await;
			return Ok(code.clone());
		}
		let _ = sock.write_all(reply(FAIL_PAGE, "200 OK").as_bytes()).await;
		return Err(match q.get("error").map(String::as_str) { Some("denied") => "Google 계정 연결을 취소했습니다".into(), _ => "Google 계정을 확인하지 못했습니다".to_string() });
	}
}

#[tauri::command(async)]
pub async fn cloud_login(app: AppHandle) -> Res<Value> {
	if LOGGING_IN.swap(true, Ordering::SeqCst) {
		return Err("이미 로그인 중입니다".into());
	}
	let _guard = Flag(&LOGGING_IN);
	let verifier = random_url_token();
	let challenge = b64().encode(Sha256::digest(verifier.as_bytes()));
	let state = random_url_token();
	let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.map_err(err)?;
	let port = listener.local_addr().map_err(err)?.port();
	let base = server();
	let url = format!("{base}/auth/google/start?challenge={challenge}&port={port}&state={state}");
	app.opener().open_url(url, None::<&str>).map_err(err)?;
	let code = tokio::time::timeout(LOGIN_WAIT, wait_callback(&listener, &state)).await.map_err(|_| "로그인 시간이 지났습니다. 다시 시도하세요".to_string())??;
	let res = http()?
		.post(format!("{base}/auth/token"))
		.json(&json!({ "code": code, "verifier": verifier, "deviceName": device_name(), "platform": std::env::consts::OS }))
		.send().await.map_err(|_| "클라우드 서버에 연결하지 못했습니다".to_string())?;
	let status = res.status();
	let v: Value = res.json().await.unwrap_or(Value::Null);
	if !status.is_success() {
		return Err(v["message"].as_str().unwrap_or("로그인하지 못했습니다").to_string());
	}
	let s = Session {
		server: base,
		token: v["token"].as_str().ok_or("서버 답이 올바르지 않습니다")?.to_string(),
		device_id: v["deviceId"].as_str().unwrap_or("").to_string(),
		user: v["user"]["id"].as_str().unwrap_or("").to_string(),
		email: v["user"]["email"].as_str().unwrap_or("").to_string(),
		name: v["user"]["name"].as_str().unwrap_or("").to_string(),
	};
	// 다른 계정으로 바꿨으면 이전 동기화 기록은 쓸 수 없다
	if load_session().is_some_and(|o| o.user != s.user) {
		let _ = std::fs::remove_file(state_file());
	}
	save_session(&s);
	Ok(cloud_session())
}

/// 연결 해제 : 서버에서 이 기기를 지우고(실패해도 상관없다) 이 PC 의 세션 · 동기화 기록을 지운다. 덱 파일은 그대로다
#[tauri::command(async)]
pub async fn cloud_logout() -> Res<()> {
	if let Some(s) = load_session() {
		if let Ok(c) = http() {
			let _ = c.delete(format!("{}/v1/devices/{}", s.server, s.device_id)).bearer_auth(&s.token).send().await;
		}
	}
	clear_session();
	Ok(())
}

/// 화면이 부르는 서버 길 — /v1/ 아래에서 동기화(/v1/sync/)만 뺀다. 토큰은 여기서 붙이고 화면에는 주지 않는다
#[tauri::command(async)]
pub async fn cloud_api(method: String, path: String, body: Option<Value>) -> Res<Value> {
	if !path.starts_with("/v1/") || path.starts_with("/v1/sync/") || path.contains("..") || path.contains("://") || path.contains('\\') {
		return Err("허용하지 않는 주소입니다".into());
	}
	let m = reqwest::Method::from_bytes(method.to_uppercase().as_bytes()).map_err(err)?;
	if !matches!(m, reqwest::Method::GET | reqwest::Method::POST | reqwest::Method::DELETE) {
		return Err("허용하지 않는 방식입니다".into());
	}
	let s = load_session().ok_or("Google 계정이 연결되어 있지 않습니다")?;
	let mut r = http()?.request(m, format!("{}{}", s.server, path)).bearer_auth(&s.token);
	if let Some(b) = body {
		r = r.json(&b);
	}
	let res = r.send().await.map_err(|_| "클라우드 서버에 연결하지 못했습니다".to_string())?;
	let status = res.status().as_u16();
	if status == 401 {
		// 다른 기기에서 이 기기를 해제했거나 세션이 지났다 — 이 PC 의 연결을 풀어 다시 로그인하게 한다
		clear_session();
	}
	Ok(json!({ "status": status, "body": res.json::<Value>().await.unwrap_or(Value::Null) }))
}

// ── 동기화 : 거르기 ─────────────────────────────────────────────

/// 동기화하지 않는 이름 (서버 cloud/src/util.ts sensitivePath 와 같은 목록 — 한쪽만 고치지 않는다)
fn sensitive_name(name: &str) -> bool {
	let n = name.to_lowercase();
	let ext = n.rsplit_once('.').map(|x| x.1).unwrap_or("");
	n == ".env" || n.starts_with(".env.") || matches!(ext, "pem" | "key" | "p12" | "pfx" | "jks" | "keystore" | "ppk" | "kdbx" | "part")
		|| matches!(n.as_str(), ".netrc" | "netrc" | ".npmrc" | ".pypirc" | ".git-credentials" | "auth.json")
		|| ["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"].iter().any(|p| n == *p || n == format!("{p}.pub"))
		|| ["credential", "secret", "password", "passwd"].iter().any(|p| n.contains(p))
		|| n.contains("apikey") || n.contains("api-key") || n.contains("api_key")
		|| ["access", "refresh", "id"].iter().any(|p| ["-", "_", ""].iter().any(|s| n.starts_with(&format!("{p}{s}token"))))
}

/// 덱 안 .decko/ 에서 올리는 것 : 대화 · 세션 · 첨부 · 핀 · 점검 기록 (run · check · shots · versions · settings 같은 임시 · 캐시 · 설정은 뺀다)
fn decko_ok(seg: &str) -> bool {
	matches!(seg, "attach" | "sessions" | "audit") || ["talk", "pins", "assign", "polls"].iter().any(|p| seg == *p || seg.starts_with(&format!("{p}.")))
}

/// 키(덱폴더/상대경로)를 동기화하지 않는가
fn excluded(key: &str) -> bool {
	let parts: Vec<&str> = key.split('/').collect();
	let Some(name) = parts.last() else { return true };
	if parts[..parts.len() - 1].iter().any(|p| matches!(*p, ".git" | "node_modules")) {
		return true;
	}
	if parts.get(1) == Some(&".decko") && !(parts.len() > 2 && decko_ok(parts[2])) {
		return true;
	}
	sensitive_name(name)
}

/// 서버가 알려 준 키를 믿고 디스크에 쓰기 전의 검사 — 위로 오르기 · 절대경로 · 거른 이름은 받지 않는다
fn safe_key(key: &str) -> bool {
	!key.is_empty() && key.len() <= 600 && key.contains('/') && !key.starts_with('/') && !key.contains('\\') && !key.chars().any(|c| c.is_control() || c == ':')
		&& !key.split('/').any(|p| p.is_empty() || p == "." || p == "..") && !excluded(key)
}

/// 작은 글 파일에 비밀이 들었나 — 알려진 키 꼴만 본다 (이름으로 못 거른 것의 마지막 그물)
fn has_secret(bytes: &[u8]) -> bool {
	let Ok(t) = std::str::from_utf8(bytes) else { return false };
	const MARKS: [&str; 7] = ["sk-ant-", "-----BEGIN RSA PRIVATE KEY", "-----BEGIN PRIVATE KEY", "-----BEGIN OPENSSH PRIVATE KEY", "-----BEGIN EC PRIVATE KEY", "ghp_", "xoxb-"];
	if MARKS.iter().any(|m| t.contains(m)) {
		return true;
	}
	// AWS · Google API 키
	let b = t.as_bytes();
	let run = |s: usize, pre: &[u8], len: usize, ok: &dyn Fn(u8) -> bool| b[s..].starts_with(pre) && b.len() >= s + pre.len() + len && b[s + pre.len()..s + pre.len() + len].iter().all(|c| ok(*c));
	(0..b.len()).any(|i| (b[i] == b'A' && run(i, b"AKIA", 16, &|c| c.is_ascii_uppercase() || c.is_ascii_digit())) || (b[i] == b'A' && run(i, b"AIza", 35, &|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')))
}

// ── 동기화 : 상태 · 판단 ─────────────────────────────────────────

/// 마지막으로 서버와 맞춘 파일의 내용(sha)과 판(rev). sha 가 비면 지워진 것
#[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
struct Known {
	sha: String,
	rev: i64,
	size: u64,
}
/// 서버 목록의 지금 모습 (변경 피드로 모은다)
#[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
struct Remote {
	sha: String,
	rev: i64,
	size: u64,
	deleted: bool,
}
#[derive(Serialize, Deserialize, Clone, Default)]
struct Hashed {
	size: u64,
	mtime: i64,
	sha: String,
	secret: bool,
}
#[derive(Serialize, Deserialize, Default)]
struct State {
	user: String,
	cursor: i64,
	base: HashMap<String, Known>,
	remote: HashMap<String, Remote>,
	hashes: HashMap<String, Hashed>,
}

fn state_file() -> PathBuf {
	crate::control::data_dir().join("cloud-state.json")
}
fn load_state(user: &str) -> State {
	let s: State = std::fs::read_to_string(state_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
	if s.user == user { s } else { State { user: user.to_string(), ..Default::default() } }
}
fn save_state(s: &State) {
	let _ = std::fs::create_dir_all(crate::control::data_dir());
	let tmp = state_file().with_extension("tmp");
	if std::fs::write(&tmp, serde_json::to_vec(s).unwrap_or_default()).is_ok() {
		let _ = std::fs::rename(&tmp, state_file());
	}
}

#[derive(Debug, PartialEq)]
enum Decision {
	Noop,
	/// 두 쪽이 같은 내용으로 바뀌었다 — 판만 맞춘다
	Adopt,
	Pull,
	DeleteLocal,
	Push,
	DeleteRemote,
	/// 두 쪽이 서로 다르게 바뀌었다 — 로컬 사본을 남기고 서버 것을 받는다
	KeepBoth,
}

/// 파일 하나를 어떻게 할까. l = 로컬 내용(없으면 None) · b = 마지막으로 맞춘 판 · r = 서버의 지금 판
fn decide(l: Option<&str>, b: Option<&Known>, r: Option<&Remote>) -> Decision {
	let r_alive = r.filter(|r| !r.deleted);
	let r_sha = r_alive.map(|r| r.sha.as_str());
	let b_sha = b.map(|b| b.sha.as_str()).filter(|s| !s.is_empty());
	let changed_local = l != b_sha;
	let changed_remote = r.map_or(0, |r| r.rev) != b.map_or(0, |b| b.rev);
	match (changed_local, changed_remote) {
		(false, false) => Decision::Noop,
		(true, false) => if l.is_some() { Decision::Push } else { Decision::DeleteRemote },
		(false, true) => if r_alive.is_some() { Decision::Pull } else { Decision::DeleteLocal },
		(true, true) => {
			if l == r_sha { Decision::Adopt }
			else if l.is_none() { Decision::Pull } // 내가 지웠는데 서버가 바뀌었다 : 서버 것을 살린다
			else if r_alive.is_none() { Decision::Push } // 서버가 지웠는데 내가 고쳤다 : 내 것을 살린다
			else { Decision::KeepBoth }
		}
	}
}

/// 충돌 사본 이름 : `이름 (충돌 20261215-101500 PC).확장자`
fn conflict_name(key: &str, stamp: &str, device: &str, taken: &dyn Fn(&str) -> bool) -> String {
	let (dir, file) = key.rsplit_once('/').map(|(d, f)| (format!("{d}/"), f)).unwrap_or((String::new(), key));
	let (stem, ext) = match file.rfind('.') { Some(i) if i > 0 => (&file[..i], &file[i..]), _ => (file, "") };
	let dev: String = device.chars().filter(|c| c.is_alphanumeric() || *c == '-').take(20).collect();
	let mut n = 0;
	loop {
		let tail = if n == 0 { String::new() } else { format!(" {}", n + 1) };
		let k = format!("{dir}{stem} (충돌 {stamp} {dev}{tail}){ext}");
		if !taken(&k) { return k; }
		n += 1;
	}
}

// ── 동기화 : 로컬 훑기 ───────────────────────────────────────────

struct Local {
	path: PathBuf,
	sha: String,
	size: u64,
	mtime: i64,
}

fn mtime_ms(m: &std::fs::Metadata) -> i64 {
	m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64)
}

fn sha_file(p: &Path) -> std::io::Result<String> {
	let mut f = std::fs::File::open(p)?;
	let mut h = Sha256::new();
	let mut buf = vec![0u8; 1 << 20];
	loop {
		let n = f.read(&mut buf)?;
		if n == 0 { break; }
		h.update(&buf[..n]);
	}
	Ok(hex(&h.finalize()))
}
fn hex(b: &[u8]) -> String {
	b.iter().map(|x| format!("{x:02x}")).collect()
}

fn walk(dir: &Path, prefix: &str, out: &mut Vec<(String, PathBuf)>) {
	let Ok(rd) = std::fs::read_dir(dir) else { return };
	for e in rd.flatten() {
		let Ok(ft) = e.file_type() else { continue };
		let name = e.file_name().to_string_lossy().to_string();
		let key = format!("{prefix}/{name}");
		if ft.is_symlink() { continue; }
		if ft.is_dir() {
			if matches!(name.as_str(), ".git" | "node_modules") { continue; }
			// .decko 밑은 허락한 갈래만 내려간다 (깊이 1 의 이름으로 가른다)
			if prefix.matches('/').count() == 0 && name == ".decko" {
				walk_decko(&e.path(), &key, out);
				continue;
			}
			walk(&e.path(), &key, out);
		} else if ft.is_file() {
			out.push((key, e.path()));
		}
	}
}
fn walk_decko(dir: &Path, prefix: &str, out: &mut Vec<(String, PathBuf)>) {
	let Ok(rd) = std::fs::read_dir(dir) else { return };
	for e in rd.flatten() {
		let name = e.file_name().to_string_lossy().to_string();
		if !decko_ok(&name) { continue; }
		let Ok(ft) = e.file_type() else { continue };
		let key = format!("{prefix}/{name}");
		if ft.is_symlink() { continue; }
		if ft.is_dir() { walk(&e.path(), &key, out); } else if ft.is_file() { out.push((key, e.path())); }
	}
}

/// 덱 폴더들을 훑어 {키 → 로컬 파일}. 크기 · 수정 시각이 그대로면 지난 해시를 쓴다. 거른 것은 skipped 에 센다
fn scan(lib: &Path, decks: &[String], st: &mut State, skipped: &mut Vec<String>) -> BTreeMap<String, Local> {
	let mut out = BTreeMap::new();
	for d in decks {
		let mut files = Vec::new();
		walk(&lib.join(d), d, &mut files);
		for (key, path) in files {
			let Ok(md) = std::fs::metadata(&path) else { continue };
			if md.len() > MAX_FILE { skipped.push(key); continue; }
			if excluded(&key) { skipped.push(key); continue; }
			let (size, mt) = (md.len(), mtime_ms(&md));
			let h = match st.hashes.get(&key) {
				Some(h) if h.size == size && h.mtime == mt => h.clone(),
				_ => {
					let Ok(sha) = sha_file(&path) else { continue };
					let secret = size <= SCAN_TEXT && std::fs::read(&path).map(|b| has_secret(&b)).unwrap_or(false);
					let h = Hashed { size, mtime: mt, sha, secret };
					st.hashes.insert(key.clone(), h.clone());
					h
				}
			};
			if h.secret { skipped.push(key); continue; }
			out.insert(key, Local { path, sha: h.sha, size, mtime: mt });
		}
	}
	out
}

fn local_decks(lib: &Path) -> Vec<String> {
	let mut v: Vec<String> = std::fs::read_dir(lib).into_iter().flatten().flatten()
		.filter(|e| e.path().join("deck.json").is_file()).map(|e| e.file_name().to_string_lossy().to_string()).collect();
	v.sort();
	v
}

fn deck_of(key: &str) -> &str {
	key.split('/').next().unwrap_or("")
}

// ── 동기화 : 서버와 주고받기 ─────────────────────────────────────

struct Api {
	c: reqwest::Client,
	base: String,
	token: String,
}

/// 서버가 돌려준 오류 : status · 코드 · 본문
#[derive(Debug)]
struct ApiErr {
	status: u16,
	code: String,
	message: String,
	body: Value,
}

impl Api {
	fn url(&self, p: &str) -> String {
		format!("{}{}", self.base, p)
	}
	async fn check(res: reqwest::Response) -> Result<reqwest::Response, ApiErr> {
		if res.status().is_success() { return Ok(res); }
		let status = res.status().as_u16();
		let body: Value = res.json().await.unwrap_or(Value::Null);
		Err(ApiErr { status, code: body["error"].as_str().unwrap_or("").to_string(), message: body["message"].as_str().unwrap_or("서버 오류").to_string(), body })
	}
	fn net(e: reqwest::Error) -> ApiErr {
		ApiErr { status: 0, code: "offline".into(), message: format!("클라우드 서버에 연결하지 못했습니다 ({})", if e.is_timeout() { "시간 초과" } else { "네트워크" }), body: Value::Null }
	}
	/// 서버 쪽 일시 오류 · 끊김은 세 번까지 다시 해 본다
	async fn retry<T, F, Fut>(&self, mut f: F) -> Result<T, ApiErr> where F: FnMut() -> Fut, Fut: std::future::Future<Output = Result<T, ApiErr>> {
		let mut last = None;
		for i in 0..3u64 {
			match f().await {
				Ok(v) => return Ok(v),
				Err(e) if e.status == 0 || e.status >= 500 => { last = Some(e); tokio::time::sleep(Duration::from_millis(800 * (i + 1))).await; }
				Err(e) => return Err(e),
			}
		}
		Err(last.unwrap())
	}
	async fn json(&self, req: reqwest::RequestBuilder) -> Result<Value, ApiErr> {
		let res = req.bearer_auth(&self.token).send().await.map_err(Self::net)?;
		Ok(Self::check(res).await?.json().await.unwrap_or(Value::Null))
	}
	async fn changes(&self, since: i64) -> Result<Value, ApiErr> {
		self.json(self.c.get(self.url(&format!("/v1/sync/changes?since={since}&limit=1000")))).await
	}
	fn key_q(key: &str) -> String {
		percent_encoding::utf8_percent_encode(key, percent_encoding::NON_ALPHANUMERIC).to_string()
	}
	async fn put_small(&self, key: &str, bytes: Vec<u8>, sha: &str, base_rev: i64, mtime: i64) -> Result<Value, ApiErr> {
		self.retry(|| {
			let req = self.c.put(self.url(&format!("/v1/sync/files?key={}", Self::key_q(key)))).header("x-sha256", sha).header("x-base-rev", base_rev).header("x-mtime", mtime.max(0))
				.timeout(Duration::from_secs(300)).body(bytes.clone());
			async move { self.json(req).await }
		}).await
	}
	async fn put_big(&self, key: &str, path: &Path, size: u64, sha: &str, base_rev: i64, mtime: i64, progress: &(dyn Fn(u64) + Sync)) -> Result<Value, ApiErr> {
		let started = self.retry(|| self.json(self.c.post(self.url("/v1/sync/uploads")).json(&json!({ "key": key, "size": size, "sha256": sha, "baseRev": base_rev, "mtime": mtime.max(0) })))).await?;
		if started["unchanged"].as_bool() == Some(true) { return Ok(json!({ "rev": started["rev"], "sha256": sha, "size": size })); }
		let id = started["uploadId"].as_str().unwrap_or("").to_string();
		let part_size = started["partSize"].as_u64().unwrap_or(PART);
		// 이미 올라간 조각은 건너뛴다 (끊겼다 이어 올리기)
		let st = self.json(self.c.get(self.url(&format!("/v1/sync/uploads/{id}")))).await?;
		let have: BTreeSet<u64> = st["parts"].as_array().into_iter().flatten().filter_map(|p| p["n"].as_u64()).collect();
		let total = size.div_ceil(part_size);
		let mut f = std::fs::File::open(path).map_err(|e| ApiErr { status: 0, code: "io".into(), message: e.to_string(), body: Value::Null })?;
		for n in 1..=total {
			let off = (n - 1) * part_size;
			let len = part_size.min(size - off);
			if have.contains(&n) { progress(len); continue; }
			let mut buf = vec![0u8; len as usize];
			f.seek(SeekFrom::Start(off)).and_then(|_| f.read_exact(&mut buf)).map_err(|e| ApiErr { status: 0, code: "io".into(), message: e.to_string(), body: Value::Null })?;
			self.retry(|| {
				let req = self.c.put(self.url(&format!("/v1/sync/uploads/{id}/parts/{n}"))).timeout(Duration::from_secs(600)).body(buf.clone());
				async move { self.json(req).await }
			}).await?;
			progress(len);
		}
		// 올리는 동안 파일이 바뀌었으면 마무리하지 않는다 (다음 번에 새로 올린다)
		let md = std::fs::metadata(path).map_err(|e| ApiErr { status: 0, code: "io".into(), message: e.to_string(), body: Value::Null })?;
		if md.len() != size || mtime_ms(&md) != mtime {
			let _ = self.json(self.c.delete(self.url(&format!("/v1/sync/uploads/{id}")))).await;
			return Err(ApiErr { status: 0, code: "changed".into(), message: "올리는 중에 파일이 바뀌었습니다".into(), body: Value::Null });
		}
		self.retry(|| self.json(self.c.post(self.url(&format!("/v1/sync/uploads/{id}/complete"))))).await
	}
	async fn delete(&self, key: &str, base_rev: i64) -> Result<Value, ApiErr> {
		self.retry(|| self.json(self.c.delete(self.url(&format!("/v1/sync/files?key={}&base_rev={base_rev}", Self::key_q(key)))))).await
	}
	/// 내려받기 : 임시(.part)에 받고 해시를 확인한 뒤 제자리로. 받다 만 .part 는 Range 로 잇는다
	async fn download(&self, key: &str, dest: &Path, sha: &str, size: u64, progress: &(dyn Fn(u64) + Sync)) -> Result<(), ApiErr> {
		let io = |e: std::io::Error| ApiErr { status: 0, code: "io".into(), message: e.to_string(), body: Value::Null };
		if let Some(d) = dest.parent() { std::fs::create_dir_all(d).map_err(io)?; }
		let part = PathBuf::from(format!("{}.part", dest.display()));
		for attempt in 0..2 {
			let have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
			let have = if attempt == 0 && have < size { have } else { 0 };
			if have == 0 { let _ = std::fs::remove_file(&part); }
			let mut req = self.c.get(self.url(&format!("/v1/sync/files?key={}", Self::key_q(key)))).bearer_auth(&self.token).timeout(Duration::from_secs(1800));
			if have > 0 { req = req.header("range", format!("bytes={have}-")); }
			let res = Self::check(req.send().await.map_err(Self::net)?).await?;
			let resumed = res.status().as_u16() == 206;
			let mut f = std::fs::OpenOptions::new().create(true).write(true).append(resumed).truncate(!resumed).open(&part).map_err(io)?;
			let mut res = res;
			while let Some(chunk) = res.chunk().await.map_err(Self::net)? {
				f.write_all(&chunk).map_err(io)?;
				progress(chunk.len() as u64);
			}
			drop(f);
			if sha_file(&part).map_err(io)? == sha {
				std::fs::rename(&part, dest).map_err(io)?;
				return Ok(());
			}
			let _ = std::fs::remove_file(&part); // 이어 받은 것이 어긋났다 : 처음부터 한 번 더
		}
		Err(ApiErr { status: 0, code: "checksum".into(), message: "받은 파일이 서버와 다릅니다".into(), body: Value::Null })
	}
}

// ── 동기화 : 한 번 돌리기 ─────────────────────────────────────────

#[derive(Serialize, Default)]
pub struct Report {
	pulled: u32,
	pushed: u32,
	#[serde(rename = "deletedLocal")]
	deleted_local: u32,
	#[serde(rename = "deletedRemote")]
	deleted_remote: u32,
	conflicts: Vec<String>,
	/// 비밀이 들었거나 너무 커서 올리지 않은 파일
	skipped: Vec<String>,
	#[serde(rename = "quotaExceeded")]
	quota_exceeded: bool,
	errors: Vec<String>,
	/// 치명 오류 : offline · unauthorized · no_subscription · expired
	error: Option<Value>,
	#[serde(rename = "remoteDecks")]
	remote_decks: Vec<Value>,
	at: i64,
}

static RUNNING: AtomicBool = AtomicBool::new(false);

fn emit(app: &AppHandle, phase: &str, done: u64, total: u64, file: &str) {
	let _ = app.emit("cloud-progress", json!({ "phase": phase, "done": done, "total": total, "file": file }));
}

fn remote_decks(st: &State) -> Vec<Value> {
	let mut m: BTreeMap<&str, (u64, u64)> = BTreeMap::new();
	for (k, r) in &st.remote {
		if r.deleted { continue; }
		let e = m.entry(deck_of(k)).or_default();
		e.0 += 1;
		e.1 += r.size;
	}
	m.into_iter().map(|(n, (f, b))| json!({ "name": n, "files": f, "bytes": b })).collect()
}

fn fatal(rep: &mut Report, e: &ApiErr) {
	let code = match (e.status, e.code.as_str()) {
		(0, _) => "offline",
		(401, _) => "unauthorized",
		(402, "expired") => "expired",
		(402, _) => "no_subscription",
		_ => "server",
	};
	rep.error = Some(json!({ "code": code, "message": e.message, "deleteAt": e.body["deleteAt"] }));
}

/// 덱 폴더 ↔ 클라우드. decks 가 None 이면 전체(저장 폴더의 모든 덱 + 서버에만 있는 덱), 아니면 고른 덱만.
/// 서버에 닿지 않거나 구독이 없어도 Err 가 아니라 보고서의 error 로 돌려준다 — 로컬 기능에는 아무 영향이 없다
#[tauri::command(async)]
pub async fn cloud_sync_run(app: AppHandle, library: String, decks: Option<Vec<String>>) -> Res<Report> {
	if RUNNING.swap(true, Ordering::SeqCst) {
		return Err("이미 동기화 중입니다".into());
	}
	let _guard = Flag(&RUNNING);
	let Some(s) = load_session() else { return Err("Google 계정이 연결되어 있지 않습니다".into()) };
	let lib = PathBuf::from(&library);
	if !lib.is_dir() { return Err("저장 폴더를 찾을 수 없습니다".into()); }
	let api = Api { c: http()?, base: s.server.clone(), token: s.token.clone() };
	let mut rep = Report { at: chrono::Utc::now().timestamp_millis(), ..Default::default() };
	let mut st = load_state(&s.user);

	// 1) 서버의 변경 피드
	emit(&app, "check", 0, 0, "");
	loop {
		match api.changes(st.cursor).await {
			Ok(v) => {
				for it in v["items"].as_array().into_iter().flatten() {
					let Some(k) = it["key"].as_str() else { continue };
					st.remote.insert(k.to_string(), Remote { sha: it["sha256"].as_str().unwrap_or("").into(), rev: it["rev"].as_i64().unwrap_or(0), size: it["size"].as_u64().unwrap_or(0), deleted: it["deleted"].as_bool().unwrap_or(false) });
				}
				st.cursor = v["cursor"].as_i64().unwrap_or(st.cursor);
				if v["hasMore"].as_bool() != Some(true) { break; }
			}
			Err(e) => {
				fatal(&mut rep, &e);
				if e.status == 401 { clear_session(); }
				rep.remote_decks = remote_decks(&st);
				save_state(&st);
				return Ok(rep);
			}
		}
	}
	rep.remote_decks = remote_decks(&st);

	// 2) 로컬 훑기 — 고른 덱 (전체면 저장 폴더의 모든 덱 + 서버에만 있는 덱)
	let names: Vec<String> = match decks {
		Some(d) => d.into_iter().filter(|n| !n.is_empty() && !n.contains(['/', '\\', ':']) && n != "." && n != "..").collect(),
		None => local_decks(&lib).into_iter().chain(st.remote.iter().filter(|(_, r)| !r.deleted).map(|(k, _)| deck_of(k).to_string())).collect::<BTreeSet<_>>().into_iter().filter(|n| !n.contains(['\\', ':']) && n != "." && n != "..").collect(),
	};
	let want: BTreeSet<&str> = names.iter().map(String::as_str).collect();
	let (lib2, names2) = (lib.clone(), names.clone());
	let (mut st, mut locals, skipped) = tokio::task::spawn_blocking(move || {
		let mut skipped = Vec::new();
		let l = scan(&lib2, &names2, &mut st, &mut skipped);
		(st, l, skipped)
	}).await.map_err(err)?;
	rep.skipped = skipped;

	// 3) 파일마다 판단
	let keys: BTreeSet<String> = locals.keys().cloned().chain(st.remote.keys().filter(|k| want.contains(deck_of(k))).cloned()).chain(st.base.keys().filter(|k| want.contains(deck_of(k))).cloned()).collect();
	let mut plan: Vec<(String, Decision)> = Vec::new();
	for k in keys {
		if !safe_key(&k) { continue; }
		let d = decide(locals.get(&k).map(|l| l.sha.as_str()), st.base.get(&k), st.remote.get(&k));
		if d != Decision::Noop { plan.push((k, d)); }
	}
	// 받기 · 지우기 먼저, 올리기는 나중 (용량이 막혀도 받기는 하도록)
	plan.sort_by_key(|(_, d)| match d { Decision::Adopt => 0, Decision::KeepBoth | Decision::Pull | Decision::DeleteLocal => 1, Decision::DeleteRemote => 2, _ => 3 });
	let total = plan.len() as u64;
	let mut done = 0u64;
	let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
	let device = device_name();
	let mut pushes: Vec<String> = Vec::new();

	for (key, d) in plan {
		emit(&app, "sync", done, total, &key);
		done += 1;
		let dest = lib.join(key.replace('/', std::path::MAIN_SEPARATOR_STR));
		let remote = st.remote.get(&key).cloned();
		match d {
			Decision::Noop => {}
			Decision::Adopt => {
				if let Some(r) = remote { st.base.insert(key, Known { sha: if r.deleted { String::new() } else { r.sha }, rev: r.rev, size: r.size }); }
			}
			Decision::Pull | Decision::KeepBoth => {
				let Some(r) = remote.filter(|r| !r.deleted) else { continue };
				// 받는 사이 사용자가 고친 파일은 건드리지 않는다 (다음 번에 다시 판단)
				let before = locals.get(&key).map(|l| (l.size, l.mtime));
				if d == Decision::KeepBoth {
					let copy = conflict_name(&key, &stamp, &device, &|k| lib.join(k.replace('/', std::path::MAIN_SEPARATOR_STR)).exists() || st.remote.contains_key(k));
					let cdest = lib.join(copy.replace('/', std::path::MAIN_SEPARATOR_STR));
					if std::fs::rename(&dest, &cdest).is_err() { rep.errors.push(format!("{key}: 충돌 사본을 만들지 못했습니다")); continue; }
					if let Some(l) = locals.remove(&key) {
						st.hashes.remove(&key);
						st.hashes.insert(copy.clone(), Hashed { size: l.size, mtime: l.mtime, sha: l.sha.clone(), secret: false });
						locals.insert(copy.clone(), Local { path: cdest, ..l });
					}
					rep.conflicts.push(copy.clone());
					pushes.push(copy);
				} else if let (Some((sz, mt)), Ok(md)) = (before, std::fs::metadata(&dest)) {
					if md.len() != sz || mtime_ms(&md) != mt { continue; }
				}
				let prog = |_: u64| {};
				match api.download(&key, &dest, &r.sha, r.size, &prog).await {
					Ok(()) => {
						if let Ok(md) = std::fs::metadata(&dest) { st.hashes.insert(key.clone(), Hashed { size: md.len(), mtime: mtime_ms(&md), sha: r.sha.clone(), secret: false }); }
						st.base.insert(key.clone(), Known { sha: r.sha, rev: r.rev, size: r.size });
						rep.pulled += 1;
					}
					Err(e) if e.status == 402 || e.status == 401 => { fatal(&mut rep, &e); break; }
					Err(e) if e.status == 0 && e.code == "offline" => { fatal(&mut rep, &e); break; }
					Err(e) => rep.errors.push(format!("{key}: {}", e.message)),
				}
			}
			Decision::DeleteLocal => {
				let _ = std::fs::remove_file(&dest);
				st.hashes.remove(&key);
				if let Some(r) = remote { st.base.insert(key, Known { sha: String::new(), rev: r.rev, size: 0 }); }
				rep.deleted_local += 1;
			}
			Decision::DeleteRemote => {
				let rev = st.base.get(&key).map_or(0, |b| b.rev);
				match api.delete(&key, rev).await {
					Ok(v) => {
						let nrev = v["rev"].as_i64().unwrap_or(rev + 1);
						st.remote.insert(key.clone(), Remote { sha: String::new(), rev: nrev, size: 0, deleted: true });
						st.base.insert(key, Known { sha: String::new(), rev: nrev, size: 0 });
						rep.deleted_remote += 1;
					}
					Err(e) if e.status == 409 => {} // 그 사이 서버가 바뀌었다 : 다음 번에 판단한다
					Err(e) if e.status == 401 || e.status == 402 || e.status == 0 => { fatal(&mut rep, &e); break; }
					Err(e) => rep.errors.push(format!("{key}: {}", e.message)),
				}
			}
			Decision::Push => pushes.push(key),
		}
		if done % 25 == 0 { save_state(&st); }
	}

	// 4) 올리기 (받다가 치명 오류가 났으면 건너뛴다)
	let total_push = pushes.len() as u64;
	if rep.error.is_none() {
		for (i, key) in pushes.iter().enumerate() {
			emit(&app, "upload", i as u64, total_push, key);
			let Some(l) = locals.get(key) else { continue };
			let base_rev = st.remote.get(key).map_or(0, |r| r.rev);
			let prog = |_: u64| {};
			let res = if l.size <= SINGLE {
				match std::fs::read(&l.path) {
					Ok(bytes) => { let sha = hex(&Sha256::digest(&bytes)); api.put_small(key, bytes, &sha, base_rev, l.mtime).await.map(|v| (v, sha)) }
					Err(e) => { rep.errors.push(format!("{key}: {e}")); continue; }
				}
			} else {
				api.put_big(key, &l.path, l.size, &l.sha, base_rev, l.mtime, &prog).await.map(|v| (v, l.sha.clone()))
			};
			match res {
				Ok((v, sha)) => {
					let rev = v["rev"].as_i64().unwrap_or(base_rev + 1);
					st.remote.insert(key.clone(), Remote { sha: sha.clone(), rev, size: l.size, deleted: false });
					st.base.insert(key.clone(), Known { sha, rev, size: l.size });
					rep.pushed += 1;
				}
				Err(e) if e.status == 413 && e.code == "quota_exceeded" => { rep.quota_exceeded = true; break; }
				Err(e) if e.status == 409 || e.code == "changed" => {} // 그 사이 바뀌었다 : 다음 번에 판단한다
				Err(e) if e.status == 401 || e.status == 402 || e.status == 0 => { fatal(&mut rep, &e); break; }
				Err(e) => rep.errors.push(format!("{key}: {}", e.message)),
			}
			if (i + 1) % 25 == 0 { save_state(&st); }
		}
	}
	// 올린 것도 서버 피드에 되돌아오므로, 다음 번에 내 변경이 다시 내려오지 않게 피드의 판과 맞춰 둔다 (decide 가 Adopt 로 거른다)
	save_state(&st);
	rep.remote_decks = remote_decks(&st);
	emit(&app, "done", total, total, "");
	Ok(rep)
}

#[cfg(test)]
mod tests {
	use super::*;

	fn k(sha: &str, rev: i64) -> Known { Known { sha: sha.into(), rev, size: 1 } }
	fn r(sha: &str, rev: i64, deleted: bool) -> Remote { Remote { sha: sha.into(), rev, size: 1, deleted } }

	#[test]
	fn decide_covers_each_case() {
		assert_eq!(decide(Some("a"), Some(&k("a", 1)), Some(&r("a", 1, false))), Decision::Noop);
		assert_eq!(decide(Some("b"), Some(&k("a", 1)), Some(&r("a", 1, false))), Decision::Push);
		assert_eq!(decide(Some("a"), Some(&k("a", 1)), Some(&r("c", 2, false))), Decision::Pull);
		assert_eq!(decide(Some("b"), Some(&k("a", 1)), Some(&r("c", 2, false))), Decision::KeepBoth);
		assert_eq!(decide(Some("c"), Some(&k("a", 1)), Some(&r("c", 2, false))), Decision::Adopt);
		// 새 파일 · 새 서버 파일
		assert_eq!(decide(Some("a"), None, None), Decision::Push);
		assert_eq!(decide(None, None, Some(&r("a", 1, false))), Decision::Pull);
		// 지우기
		assert_eq!(decide(None, Some(&k("a", 1)), Some(&r("a", 1, false))), Decision::DeleteRemote);
		assert_eq!(decide(Some("a"), Some(&k("a", 1)), Some(&r("", 2, true))), Decision::DeleteLocal);
		// 내가 지웠는데 서버가 바뀜 → 서버 것을 살린다 / 서버가 지웠는데 내가 고침 → 내 것을 살린다
		assert_eq!(decide(None, Some(&k("a", 1)), Some(&r("c", 2, false))), Decision::Pull);
		assert_eq!(decide(Some("b"), Some(&k("a", 1)), Some(&r("", 2, true))), Decision::Push);
		// 양쪽이 지움
		assert_eq!(decide(None, Some(&k("a", 1)), Some(&r("", 2, true))), Decision::Adopt);
		// 이미 지운 것을 다시 지우려 하지 않는다
		assert_eq!(decide(None, Some(&k("", 2)), Some(&r("", 2, true))), Decision::Noop);
	}

	#[test]
	fn secrets_and_private_names_are_excluded() {
		for n in ["덱/.env", "덱/.env.local", "덱/key.pem", "덱/id_rsa", "덱/my-api-key.txt", "덱/secrets.json", "덱/credentials.json", "덱/.git/config", "덱/x.html.part", "덱/.decko/settings.json", "덱/.decko/run/a", "덱/.decko/sessions/s/.env", "덱/auth.json", "덱/access_token.txt"] {
			assert!(excluded(n), "{n}");
		}
		for n in ["덱/deck.json", "덱/slides/s1.html", "덱/assets/로고.png", "덱/.decko/talk.json", "덱/.decko/attach/1-a.png", "덱/.decko/sessions/s/log.json", "덱/.decko/pins.json", "덱/tokens.css"] {
			assert!(!excluded(n), "{n}");
		}
		assert!(has_secret(b"ANTHROPIC=sk-ant-api03-xxxx"));
		assert!(has_secret(b"-----BEGIN OPENSSH PRIVATE KEY-----"));
		assert!(has_secret(b"k=AIzaSyA12345678901234567890123456789012"));
		assert!(has_secret(b"AKIAABCDEFGHIJKLMNOP"));
		assert!(!has_secret("<h1>슬라이드</h1>".as_bytes()));
		assert!(!has_secret(&[0xff, 0xfe, 0x00]));
	}

	#[test]
	fn server_keys_cannot_escape_the_library() {
		for bad in ["", "a", "/a/b", "../a/b", "a/../b", "a//b", "a\\b", "C:/x/y", "a/b\n", "덱/.env"] {
			assert!(!safe_key(bad), "{bad:?}");
		}
		assert!(safe_key("내 덱/slides/s 1.html"));
	}

	#[test]
	fn conflict_names_keep_extension_and_do_not_collide() {
		let none = |_: &str| false;
		assert_eq!(conflict_name("덱/slides/s1.html", "20261215-101500", "MY PC!", &none), "덱/slides/s1 (충돌 20261215-101500 MYPC).html");
		assert_eq!(conflict_name("덱/README", "t", "d", &none), "덱/README (충돌 t d)");
		let first = "덱/a (충돌 t d).json";
		assert_eq!(conflict_name("덱/a.json", "t", "d", &|x| x == first), "덱/a (충돌 t d 2).json");
	}

	#[test]
	fn scan_hashes_skips_and_reuses_cache() {
		let dir = std::env::temp_dir().join(format!("decko-cloud-test-{}", uuid::Uuid::new_v4()));
		let deck = dir.join("덱");
		std::fs::create_dir_all(deck.join("slides")).unwrap();
		std::fs::create_dir_all(deck.join(".git")).unwrap();
		std::fs::create_dir_all(deck.join(".decko/run")).unwrap();
		std::fs::create_dir_all(deck.join(".decko/attach")).unwrap();
		std::fs::write(deck.join("deck.json"), "{}").unwrap();
		std::fs::write(deck.join("slides/s1.html"), "hi").unwrap();
		std::fs::write(deck.join(".git/HEAD"), "x").unwrap();
		std::fs::write(deck.join(".decko/run/x"), "x").unwrap();
		std::fs::write(deck.join(".decko/attach/a.txt"), "memo").unwrap();
		std::fs::write(deck.join(".env"), "A=1").unwrap();
		std::fs::write(deck.join("notes.md"), "key sk-ant-abcdef").unwrap();
		let mut st = State::default();
		let mut skipped = Vec::new();
		let m = scan(&dir, &["덱".to_string()], &mut st, &mut skipped);
		assert_eq!(m.keys().cloned().collect::<Vec<_>>(), vec!["덱/.decko/attach/a.txt", "덱/deck.json", "덱/slides/s1.html"]);
		assert_eq!(m["덱/slides/s1.html"].sha, hex(&Sha256::digest(b"hi")));
		skipped.sort();
		assert_eq!(skipped, vec!["덱/.env", "덱/notes.md"]);
		assert_eq!(st.hashes.len(), 4); // 비밀 파일도 해시는 캐시한다 (다시 읽지 않도록)
		let m2 = scan(&dir, &["덱".to_string()], &mut st, &mut Vec::new());
		assert_eq!(m2.len(), 3);
		assert_eq!(local_decks(&dir), vec!["덱"]);
		let _ = std::fs::remove_dir_all(&dir);
	}

	#[test]
	fn api_path_whitelist_is_enforced() {
		let run = |p: &str| tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(cloud_api("GET".into(), p.into(), None));
		for bad in ["/auth/token", "/v1/sync/files?key=x", "/v1/../auth", "https://evil/v1/me", "v1/me"] {
			assert_eq!(run(bad).unwrap_err(), "허용하지 않는 주소입니다", "{bad}");
		}
	}
}
