// Decko 백엔드 — 화면(React)이 부르는 명령과 슬라이드를 내주는 deck:// 프로토콜.
//
// 목차
//   AppState            열린 프로젝트(id → 폴더) · 감시기 · 실행 중인 Claude
//   deck:// 프로토콜     슬라이드 HTML 에 런타임(rt.js)을 끼워 내준다 · <id>@<커밋> 이면 그 판의 파일을 git 에서 꺼낸다
//   명령                 fs · project · vcs · claude · image · ppt 모듈에 있다 · 쪽 목록 그림 저장소는 thumbcache.rs
//   팀 협업              collab.rs — 「설정 › 협업」을 켜면 브라우저 팀원에게 화면 · 슬라이드 · 상태를 내주는 서버 (기본 꺼짐)
//   추가 기능            extension.rs: 확장 꾸러미(.deckox) 받기 · 깔기 · 지우기 · 묶기. 코드는 화면이 격리해서 돌린다 (src/lib/extHost.ts)
//   바깥 제어            control.rs — 앱 밖 Claude Code 가 CLI(cli.rs · 같은 실행 파일에 인자를 주어 부른다)로 앱을 부리는 통로
//   덱 창 여러 개        windows.rs — 덱마다 창 하나 · 한 덱은 한 창에만 · 마지막 창이 닫히면 끈다

mod audience;
mod branch;
pub mod cli;
mod claude;
mod cloud;
mod collab;
mod control;
mod deckmerge;
mod engine;
mod extension;
mod fonts;
mod fsx;
mod grab;
mod imagegen;
mod invite;
pub mod legacy;
mod mcp;
mod metafile;
mod p2p;
mod party;
mod peers;
mod project;
mod ppt_activity;
mod product_signals;
mod pptsnap;
mod runner;
mod sync;
mod thumbcache;
mod vcs;
mod trash;
mod trust;
mod tunnel;
mod usage;
mod watch;
mod windows;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;
use tauri::http::{Response, StatusCode};

/// 슬라이드마다 끼워 넣는 런타임. 핫 리로드 · 핀 위치 찾기 · 직접 편집 · PPTX 좌표 뽑기를 맡는다.
const RUNTIME_JS: &str = include_str!("../runtime/rt.js");
/// 라이브 요소(live/*.html)마다 끼워 넣는 런타임. 그림 뜨기 · 썸네일에서 멈추기 · 쪽 넘김 키 넘기기를 맡는다.
const LIVE_JS: &str = include_str!("../runtime/live.js");
/// 라이브 문서가 쓰는 그래픽 라이브러리 (2026.12.02) — `<deck>/_lib/<이름>` 으로 내준다.
/// 라이브 문서는 바깥 주소를 열지 못해(live_csp) CDN 에서 받을 수 없다. 앱이 실어 오프라인 · 협업에서도 같게 돈다.
/// three.js 는 three.core 까지 한 파일로 묶었고(esbuild · ESM), three-addons.js 는 자주 쓰는 부가 기능을 `three` 를 밖에 둔 채 묶었다
const LIBS: [(&str, &str); 3] = [
	("three.js", include_str!("../runtime/lib/three.js")),        // three 0.187.0 · MIT
	("three-addons.js", include_str!("../runtime/lib/three-addons.js")), // OrbitControls · EffectComposer · RenderPass · UnrealBloomPass · OutputPass · RoundedBoxGeometry · mergeGeometries
	("d3.js", include_str!("../runtime/lib/d3.js")),              // d3 7.9.2 · ISC · 전역 d3 (UMD)
];

#[derive(Default)]
pub struct AppState {
	/// 프로젝트 id → 폴더. deck:// 주소의 첫 마디가 이 id 다.
	pub projects: Mutex<HashMap<String, PathBuf>>,
	/// 프로젝트 id → 폴더 감시와 그것을 연 수. 닫을 때마다 하나씩 빼고 0 이 되어야 감시를 내린다 (project_open · project_close).
	/// 2026.12.02 : 같은 폴더는 같은 id 라, 처음 화면 카드가 미리보기를 그리고 닫으면(Home.tsx) 화면에 연 덱의 감시까지 내려갔다.
	/// 그러면 Claude 가 슬라이드를 고쳐도 무대 · 쪽 목록이 옛 모습에 머물렀다
	pub watchers: Mutex<HashMap<String, (watch::Handle, usize)>>,
	/// 대화 턴 id → 실행 중인 claude 의 pid. 멈출 때 프로세스 트리째 끈다.
	pub runs: Mutex<HashMap<String, u32>>,
}

pub fn run() {
	tauri::Builder::default()
		// 맨 먼저 — 앱이 떠 있을 때 두 번째로 켜진 것(초대 링크를 눌렀을 때)은 링크만 떠 있는 앱에 넘기고 곧바로 꺼진다 (collab.rs links_opened)
		.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| windows::focus_any(app)))
		.plugin(tauri_plugin_deep_link::init())
		.plugin(tauri_plugin_opener::init())
		.plugin(tauri_plugin_dialog::init())
		.plugin(tauri_plugin_updater::Builder::new().build())
		.plugin(tauri_plugin_process::init())
		.manage(AppState::default())
		.manage(control::Control::new())
		.manage(collab::Collab::default())
		.manage(runner::Runners::default())
		.manage(party::Party::default())
		.manage(ppt_activity::Activity::default())
		.manage(product_signals::Signals::default())
		.manage(p2p::P2p::default())
		.manage(collab::JoinLinks::default())
		.manage(windows::Windows::default())
		// 앱 창이 닫히면 — 쥔 덱을 놓고, 그 창이 띄운 보는 사람 화면을 닫고(남으면 다른 모니터에 쪽 하나가 꽉 찬 채 앱이 꺼지지 않는다), 마지막 창이면 앱을 끈다
		.on_window_event(windows::on_event)
		.setup(|app| {
			// 옛 이름(ClaudePPT)으로 남은 덱을 뒤에서 옮긴다 (legacy.rs)
			legacy::sweep();
			// 초대 링크(decko://…)로 켜졌거나, 떠 있는 동안 링크가 눌렸다 — 설치 프로그램이 Windows 에 decko: 를 이 앱으로 적어 둔다 (tauri.conf.json)
			{
				use tauri_plugin_deep_link::DeepLinkExt;
				let h = app.handle().clone();
				app.deep_link().on_open_url(move |e| collab::links_opened(&h, e.urls().into_iter().map(|u| u.to_string())));
				if let Ok(Some(urls)) = app.deep_link().get_current() {
					collab::links_opened(app.handle(), urls.into_iter().map(|u| u.to_string()));
				}
			}
			// 통로를 못 열어도 앱은 그대로 쓴다 — 바깥 제어만 안 된다
			if let Err(e) = control::start(app.handle()) {
				eprintln!("제어 통로를 열지 못했다: {e}");
			}
			// 앱을 새 판으로 올렸으면 깔린 에이전트 스킬도 이 판으로 맞춘다 — 파일 몇 개를 쓰는 일이라 창이 뜨는 것을 막지 않게 따로
			let h = app.handle().clone();
			std::thread::spawn(move || control::refresh_skills(&h));
			Ok(())
		})
		.register_asynchronous_uri_scheme_protocol("deck", |ctx, req, responder| {
			let app = ctx.app_handle().clone();
			// Range — 비디오 · 오디오는 건너뛰기 · 이어 읽기를 조각 요청(206)으로 한다. 없으면 통째로
			let range = req.headers().get("range").and_then(|v| v.to_str().ok()).map(str::to_string);
			std::thread::spawn(move || responder.respond(serve(&app, req.uri().path(), range.as_deref())));
		})
		.invoke_handler(tauri::generate_handler![
			cloud::cloud_status,
			cloud::cloud_library,
			cloud::cloud_plan,
			cloud::cloud_redeem_voucher,
			cloud::cloud_billing,
			cloud::cloud_billing_discard_draft,
			cloud::cloud_upgrade_preview,
			cloud::cloud_upgrade,
			cloud::cloud_run,
			cloud::cloud_disconnect,
			cloud::cloud_restore,
			party::party_status,
			ppt_activity::ppt_usage_status,
			ppt_activity::ppt_usage_set,
			ppt_activity::ppt_usage_ping,
			product_signals::ppt_signal_status,
			product_signals::ppt_signal_set,
			product_signals::ppt_signal_event,
			party::party_sign_in,
			party::party_cancel,
			party::party_sign_out,
			fsx::fs_read_text,
			fsx::clip_text,
			fsx::fs_write_text,
			fsx::fs_write_base64,
			fsx::fs_exists,
			fsx::fs_list,
			fsx::fs_remove_attach,
			fsx::fs_write_bytes,
			fsx::abs_read_bytes,
			fsx::abs_copy_in,
			fsx::abs_write_bytes,
			project::app_paths,
			project::settings_load,
			project::settings_save,
			project::project_open,
			project::project_close,
			project::library_list,
			project::pack_deck,
			project::unpack_deck,
			project::reveal,
			project::open_pdf,
			audience::monitors_list,
			audience::audience_open,
			audience::audience_close,
			windows::window_open,
			windows::window_holder,
			windows::window_claim,
			windows::window_others,
			windows::window_decks,
			trash::deck_trash,
			trash::trash_list,
			trash::trash_restore,
			trash::trash_purge,
			vcs::vcs_init,
			legacy::deck_upgrade,
			vcs::vcs_commit,
			vcs::vcs_work_prepare,
			vcs::vcs_work_bring,
			vcs::vcs_work_finish,
			vcs::vcs_holds,
			vcs::vcs_hold_retry,
			vcs::vcs_hold_take,
			vcs::vcs_hold_drop,
			branch::vcs_where,
			branch::vcs_sians,
			branch::vcs_sian_new,
			branch::vcs_sian_open,
			branch::vcs_sian_merge,
			branch::vcs_sian_update,
			branch::vcs_sian_drop,
			branch::vcs_graph,
			branch::vcs_fork,
			branch::vcs_fork_send,
			branch::vcs_fork_fetch,
			vcs::vcs_log,
			vcs::vcs_tag,
			vcs::vcs_restore,
			trust::trust_state,
			trust::trust_rename,
			trust::trust_edit,
			trust::trust_recovery,
			trust::trust_recover,
			trust::trust_cosign,
			trust::trust_pending_drop,
			sync::sync_status,
			sync::sync_export,
			sync::sync_import,
			sync::sync_approve,
			sync::sync_catch_up,
			sync::sync_join,
			sync::sync_admit,
			sync::sync_mailbox_set,
			sync::sync_mailbox_run,
			sync::sync_open,
			peers::sync_peers_run,
			claude::claude_detect,
			claude::engine_models,
			claude::claude_run,
			claude::claude_stop,
			usage::claude_usage,
			imagegen::tools_detect,
			imagegen::image_generate,
			pptsnap::ppt_snapshot,
			pptsnap::ppt_pdf,
			metafile::metafile_png,
			fonts::font_index,
			fonts::font_install,
			fonts::font_install_files,
			thumbcache::thumb_cached,
			thumbcache::thumb_store,
			control::remote_ready,
			control::remote_reply,
			control::remote_info,
			control::remote_set_enabled,
			control::skill_install,
			control::skill_list,
			control::skill_remove,
			collab::collab_start,
			collab::collab_stop,
			collab::collab_info,
			collab::collab_publish,
			collab::collab_reply,
			collab::collab_view,
			collab::collab_link_new,
			collab::collab_link_remove,
			collab::collab_kick,
			collab::collab_lock,
			collab::collab_role,
			collab::collab_roster_changed,
			collab::collab_limit,
			collab::collab_tunnel,
			collab::collab_tools,
			collab::collab_join,
			collab::collab_lan,
			collab::join_links_take,
			collab::claude_run_remote,
			runner::runner_start,
			runner::runner_stop,
			runner::runner_list,
			extension::ext_root,
			extension::ext_list,
			extension::ext_stage,
			extension::ext_accept,
			extension::ext_discard,
			extension::ext_remove,
			extension::ext_pack,
		])
		.build(tauri::generate_context!())
		.expect("앱을 띄우지 못했다")
		.run(|app, e| {
			if let tauri::RunEvent::Exit = e {
				control::forget();
				collab::farewell(app);
			}
		});
}

/// deck://localhost/<id>[@<커밋>]/<경로>
fn serve(app: &tauri::AppHandle, raw: &str, range: Option<&str>) -> Response<Vec<u8>> {
	let path = percent_decode(raw);
	let path = path.trim_start_matches('/');
	if path == "__rt.js" {
		return forever(ok("text/javascript", RUNTIME_JS.as_bytes().to_vec()));
	}
	let (head, rel) = path.split_once('/').unwrap_or((path, ""));
	let (id, rev) = match head.split_once('@') {
		Some((i, r)) => (i, Some(r)),
		None => (head, None),
	};
	let Some(root) = app.state::<AppState>().projects.lock().unwrap().get(id).cloned() else {
		return status(StatusCode::NOT_FOUND);
	};
	if let Some(name) = rel.strip_prefix("_lib/") {
		return match lib_of(name) {
			Some(js) => keep(ok("text/javascript", js.as_bytes().to_vec())),
			None => status(StatusCode::NOT_FOUND),
		};
	}
	// 슬라이드 안 스크립트가 ..\ · %5C · 절대 경로로 프로젝트 밖 파일을 읽지 못하게 — fs 명령과 같은 검사를 쓴다
	let Ok(full) = fsx::inside(&root.to_string_lossy(), rel) else { return status(StatusCode::FORBIDDEN) };
	// 비디오 · 오디오 — 파일을 통째로 읽지 않고 요청한 조각만 (2026.12.01 「삽입 › 미디어」). 수백 MB 영상도 쪽을 열 때 몇 MB 만 읽는다
	if rev.is_none() && is_media(rel) {
		return serve_media(&full, mime_of(rel), range);
	}
	let bytes = match rev {
		Some(r) => vcs::show_file(&root, r, &rel.replace('\\', "/")),
		None => std::fs::read(full).ok(),
	};
	let Some(mut bytes) = bytes else { return status(StatusCode::NOT_FOUND) };
	let mime = mime_of(rel);
	// 지난 판(<id>@<커밋>)의 파일은 커밋으로 내용이 정해져 바뀌지 않는다. 오래 캐시해 판 비교가 파일마다 git 을 다시 띄우지 않게 (2026.12.03).
	// 비교 중에는 고칠 때마다 모든 쪽의 지난 판을 다시 견주고(store refreshCompare), 비교 렌즈 · 지난 판 미리보기도 같은 파일을 거듭 읽는다.
	// HTML 은 빼고 늘 새로 내준다: 붙인 런타임 주소(rt_src)가 앱 판마다 달라, 캐시에 남은 옛 쪽이 업데이트 뒤에 옛 런타임을 부른다
	let hold = |r: Response<Vec<u8>>| if rev.is_some() { forever(r) } else { r };
	// 라이브 요소 — 슬라이드 안 <iframe src="../live/…"> 로 들어가는 웹 문서. 스크립트가 돈다 (2026.12.02)
	if mime == "text/html" && is_live(rel) {
		let mut r = ok(mime, inject_live(&bytes));
		let hd = r.headers_mut();
		hd.insert("Content-Security-Policy", tauri::http::HeaderValue::from_str(&live_csp("'self' data: blob:")).unwrap());
		hd.insert("Referrer-Policy", tauri::http::HeaderValue::from_static("no-referrer"));
		return r;
	}
	if mime == "text/html" {
		let nonce = uuid::Uuid::new_v4().simple().to_string();
		bytes = inject_runtime(&bytes, &nonce);
		let mut r = ok(mime, bytes);
		let hd = r.headers_mut();
		hd.insert("Content-Security-Policy", tauri::http::HeaderValue::from_str(&slide_csp("'self' data: blob:", &nonce)).unwrap());
		// 쪽 주소(협업에서는 덱 열쇠가 들어 있다)가 바깥 그림 요청의 Referer 로 나가지 않게
		hd.insert("Referrer-Policy", tauri::http::HeaderValue::from_static("no-referrer"));
		return r;
	}
	hold(if mime.starts_with("font/") { keep(ok(mime, bytes)) } else { ok(mime, bytes) })
}

/// 글꼴 · 내장 그래픽 라이브러리는 잠깐 캐시해도 된다 (2026.12.02).
/// 모두 no-store 로 내주니 쪽 창을 새로 읽을 때마다(쪽 목록 그림 · 되돌리기 · 서식 다시 읽기) 2MB 한글 글꼴 · three.js 를 처음부터 다시 받아,
/// 그동안 글이 대신 글꼴로 그려지고(서식을 바꿔 끼우면 1.7초 · WebView2 실측) 「다 그려졌다」 답이 늦었다.
/// 글꼴 파일을 같은 이름으로 덮어쓰는 일은 드물고, 그래도 10분이면 새로 읽는다 — 쪽 HTML · CSS · 그림은 그대로 no-store
fn keep(mut r: Response<Vec<u8>>) -> Response<Vec<u8>> {
	r.headers_mut().insert("Cache-Control", tauri::http::HeaderValue::from_static("max-age=600"));
	r
}

/// 런타임은 내용 해시를 주소에 달아(rt_src) 내용이 바뀌면 주소도 바뀐다. 그래서 오래 캐시해도 옛 판이 남지 않는다 (2026.12.03).
/// no-store 일 때는 쪽 창을 열 때마다(무대 · 쪽 목록 그림 · 굽기) 561KB 를 다시 받고 다시 컴파일했다. 쪽 30장 덱을 열면 17MB 였다.
/// 캐시에 남아야 웹뷰가 컴파일한 코드도 재사용한다
fn forever(mut r: Response<Vec<u8>>) -> Response<Vec<u8>> {
	r.headers_mut().insert("Cache-Control", tauri::http::HeaderValue::from_static("public, max-age=31536000, immutable"));
	r
}

/// 런타임 주소. 해시는 처음 한 번만 센다
pub(crate) fn rt_src() -> &'static str {
	static SRC: std::sync::OnceLock<String> = std::sync::OnceLock::new();
	SRC.get_or_init(|| {
		use sha2::{Digest, Sha256};
		let h = Sha256::digest(RUNTIME_JS.as_bytes());
		format!("/__rt.js?v={}", h[..6].iter().map(|b| format!("{b:02x}")).collect::<String>())
	})
}

/// 슬라이드 문서 정책. connect 는 로컬 덱(`'self' data: blob:`)과 협업(`'none'`)만 다르다.
/// script-src 는 이번에 붙인 런타임만 — 쪽 HTML 의 스크립트 · 이벤트 속성은 앱으로 편집 메시지를 보내지 못한다.
pub(crate) fn slide_csp(connect: &str, nonce: &str) -> String {
	format!("script-src 'nonce-{nonce}'; connect-src {connect}; form-action 'none'; object-src 'none'; base-uri 'self'")
}

/// 앱이 실은 라이브러리 하나 (LIBS)
pub(crate) fn lib_of(name: &str) -> Option<&'static str> {
	LIBS.iter().find(|(n, _)| *n == name).map(|(_, js)| *js)
}

/// 라이브 요소 문서인지 — 덱 폴더 맨 위 live/ 아래 HTML 만. 슬라이드(slides/)는 늘 스크립트가 막힌다
pub(crate) fn is_live(rel: &str) -> bool {
	let rel = rel.trim_start_matches('/').replace('\\', "/");
	rel.starts_with("live/") && !rel.contains("..")
}

/// 라이브 요소 문서 정책. 스크립트는 돌되(인라인 · eval 포함 — 셰이더 · 그래픽 라이브러리를 한 파일에 담는다)
/// - sandbox: 앱 창 이름 없는 출처로 돈다 (iframe 속성이 빠져도 이 머리가 건다)
/// - default-src: 그림 · 글꼴 · 미디어도 덱 안 파일과 data: · blob: 만 — 바깥 주소로 덱 내용을 흘리지 못한다
/// - frame-src 'none': 더 안쪽 창을 띄우지 못한다
/// connect 는 슬라이드와 같이 로컬 덱(`'self' data: blob:`) · 협업(`'none'`, collab.rs 가 바꾼다)만 다르다.
pub(crate) fn live_csp(connect: &str) -> String {
	format!(
		"sandbox allow-scripts; default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'self' 'unsafe-inline' data:; worker-src 'self' blob:; connect-src {connect}; frame-src 'none'; form-action 'none'; object-src 'none'; base-uri 'self'"
	)
}

/// 라이브 런타임은 문서의 어떤 스크립트보다 먼저 돌아야 한다 (requestAnimationFrame 을 감싼다) — <head> 바로 뒤, 없으면 맨 앞
fn inject_live(html: &[u8]) -> Vec<u8> {
	let text = String::from_utf8_lossy(html);
	let tag = format!("<script data-decko-live>{LIVE_JS}</script>");
	let lower = text.to_ascii_lowercase();
	let at = lower.find("<head").and_then(|h| lower[h..].find('>').map(|e| h + e + 1))
		.or_else(|| lower.find("<html").and_then(|h| lower[h..].find('>').map(|e| h + e + 1)))
		.unwrap_or(0);
	format!("{}{}{}", &text[..at], tag, &text[at..]).into_bytes()
}

/// 런타임 스크립트는 파일에 쓰지 않고 내줄 때만 붙인다 — Claude 가 고치는 원본을 깨끗하게 두고,
/// 직접 편집으로 다시 쓸 때도 섞여 들어가지 않게. nonce 는 이 응답의 CSP 와 같다.
fn inject_runtime(html: &[u8], nonce: &str) -> Vec<u8> {
	let text = String::from_utf8_lossy(html);
	let tag = format!(r#"<script nonce="{nonce}" src="{}"></script>"#, rt_src());
	let lower = text.to_ascii_lowercase();
	match lower.rfind("</body>") {
		Some(at) => format!("{}{}{}", &text[..at], tag, &text[at..]).into_bytes(),
		None => format!("{text}{tag}").into_bytes(),
	}
}

fn mime_of(rel: &str) -> &'static str {
	let ext = rel.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
	match ext.as_str() {
		"html" | "htm" => "text/html",
		"css" => "text/css",
		"js" | "mjs" => "text/javascript",
		"json" => "application/json",
		"svg" => "image/svg+xml",
		"png" => "image/png",
		"jpg" | "jpeg" => "image/jpeg",
		"gif" => "image/gif",
		"webp" => "image/webp",
		"woff2" => "font/woff2",
		"woff" => "font/woff",
		"ttf" => "font/ttf",
		"otf" => "font/otf",
		"mp4" | "m4v" => "video/mp4",
		"webm" => "video/webm",
		"mov" => "video/quicktime",
		"mp3" => "audio/mpeg",
		"m4a" | "aac" => "audio/mp4",
		"wav" => "audio/wav",
		"ogg" | "oga" => "audio/ogg",
		_ => "application/octet-stream",
	}
}

fn is_media(rel: &str) -> bool {
	let m = mime_of(rel);
	m.starts_with("video/") || m.starts_with("audio/")
}

/// 한 번에 내주는 가장 큰 조각 — 「bytes=0-」처럼 끝을 열어 두면 브라우저가 필요한 만큼 이어서 다시 묻는다
const MEDIA_CHUNK: u64 = 4 * 1024 * 1024;

/// 「bytes=a-b」 · 「bytes=a-」 · 「bytes=-n」(끝에서 n) → 포함 범위 [a, b]. 파일 밖이면 None (416)
fn parse_range(h: &str, len: u64) -> Option<(u64, u64)> {
	let spec = h.trim().strip_prefix("bytes=")?.split(',').next()?.trim();
	let (a, b) = spec.split_once('-')?;
	if len == 0 {
		return None;
	}
	let (start, end) = if a.is_empty() {
		let n: u64 = b.parse().ok()?;
		(len.saturating_sub(n), len - 1)
	} else {
		let s: u64 = a.parse().ok()?;
		let e = if b.is_empty() { (s + MEDIA_CHUNK - 1).min(len - 1) } else { b.parse::<u64>().ok()?.min(len - 1) };
		(s, e)
	};
	(start <= end && start < len).then_some((start, end))
}

fn serve_media(full: &std::path::Path, mime: &str, range: Option<&str>) -> Response<Vec<u8>> {
	use std::io::{Read, Seek, SeekFrom};
	let Ok(mut f) = std::fs::File::open(full) else { return status(StatusCode::NOT_FOUND) };
	let len = f.metadata().map(|m| m.len()).unwrap_or(0);
	let base = |s: StatusCode| {
		Response::builder()
			.status(s)
			.header("Content-Type", mime)
			.header("Accept-Ranges", "bytes")
			.header("Cache-Control", "no-store")
			.header("Access-Control-Allow-Origin", "*")
	};
	let Some(h) = range else {
		let mut body = Vec::with_capacity(len as usize);
		return match f.read_to_end(&mut body) {
			Ok(_) => base(StatusCode::OK).body(body).unwrap(),
			Err(_) => status(StatusCode::INTERNAL_SERVER_ERROR),
		};
	};
	let Some((start, end)) = parse_range(h, len) else {
		return base(StatusCode::RANGE_NOT_SATISFIABLE).header("Content-Range", format!("bytes */{len}")).body(Vec::new()).unwrap();
	};
	let mut body = vec![0u8; (end - start + 1) as usize];
	if f.seek(SeekFrom::Start(start)).is_err() || f.read_exact(&mut body).is_err() {
		return status(StatusCode::INTERNAL_SERVER_ERROR);
	}
	base(StatusCode::PARTIAL_CONTENT).header("Content-Range", format!("bytes {start}-{end}/{len}")).body(body).unwrap()
}

#[cfg(test)]
mod range_tests {
	use super::{MEDIA_CHUNK, parse_range};

	#[test]
	fn ranges() {
		assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
		assert_eq!(parse_range("bytes=900-", 1000), Some((900, 999)));
		assert_eq!(parse_range("bytes=-100", 1000), Some((900, 999)));
		assert_eq!(parse_range("bytes=0-5000", 1000), Some((0, 999)), "끝이 파일 밖이면 파일 끝까지");
		assert_eq!(parse_range("bytes=0-", MEDIA_CHUNK * 3), Some((0, MEDIA_CHUNK - 1)), "끝을 열면 한 조각만");
		assert_eq!(parse_range("bytes=1000-", 1000), None, "파일 밖에서 시작하면 416");
		assert_eq!(parse_range("bytes=5-2", 1000), None);
		assert_eq!(parse_range("items=0-1", 1000), None);
		assert_eq!(parse_range("bytes=0-1", 0), None);
	}
}

fn ok(mime: &str, body: Vec<u8>) -> Response<Vec<u8>> {
	Response::builder()
		.header("Content-Type", format!("{mime}; charset=utf-8"))
		.header("Cache-Control", "no-store")
		.header("Access-Control-Allow-Origin", "*")
		.body(body)
		.unwrap()
}

fn status(s: StatusCode) -> Response<Vec<u8>> {
	Response::builder().status(s).body(Vec::new()).unwrap()
}

pub(crate) fn percent_decode(s: &str) -> String {
	let b = s.as_bytes();
	let mut out = Vec::with_capacity(b.len());
	let mut i = 0;
	while i < b.len() {
		if b[i] == b'%' && i + 2 < b.len() {
			if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
				out.push(v);
				i += 3;
				continue;
			}
		}
		out.push(b[i]);
		i += 1;
	}
	String::from_utf8_lossy(&out).into_owned()
}

/// 창 없이 자식 프로세스를 띄운다 (Windows 에서 콘솔 창이 번쩍이지 않게).
pub fn hidden(cmd: &mut std::process::Command) -> &mut std::process::Command {
	#[cfg(windows)]
	{
		use std::os::windows::process::CommandExt;
		cmd.creation_flags(0x0800_0000);
	}
	cmd
}

pub type Res<T> = Result<T, String>;

pub fn err<E: std::fmt::Display>(e: E) -> String {
	e.to_string()
}

/// 앱 명령은 main 창만 부른다 (build.rs · capabilities/default.json) — 공유 덱 창이 앱 자신의 주소로 옮겨 가도 막힌다
#[cfg(test)]
mod acl_tests {
	use tauri::ipc::{CallbackFn, InvokeBody};
	use tauri::test::{INVOKE_KEY, get_ipc_response, mock_builder};
	use tauri::webview::InvokeRequest;

	fn call(cmd: &str, url: &str) -> InvokeRequest {
		InvokeRequest { cmd: cmd.into(), callback: CallbackFn(0), error: CallbackFn(1), url: url.parse().unwrap(), body: InvokeBody::default(), headers: Default::default(), invoke_key: INVOKE_KEY.into() }
	}

	/// The mock handlers have the same ACL names but touch no account, file or network.
	#[tauri::command]
	fn runner_list() -> u32 { 1 }

	#[tauri::command]
	fn cloud_plan() -> u32 { 1 }

	#[tauri::command]
	fn cloud_redeem_voucher() -> u32 { 1 }

	#[tauri::command]
	fn cloud_billing() -> u32 { 1 }

	#[tauri::command]
	fn cloud_billing_discard_draft() -> u32 { 1 }

	#[tauri::command]
	fn cloud_upgrade_preview() -> u32 { 1 }

	#[tauri::command]
	fn cloud_upgrade() -> u32 { 1 }

	#[tauri::command]
	fn party_status() -> u32 { 1 }

	#[tauri::command]
	fn ppt_usage_ping() -> u32 { 1 }

	#[tauri::command]
	fn ppt_usage_set() -> u32 { 1 }

	#[tauri::command]
	fn ppt_usage_status() -> u32 { 1 }

	#[tauri::command]
	fn ppt_signal_status() -> u32 { 1 }

	#[tauri::command]
	fn ppt_signal_set() -> u32 { 1 }

	#[tauri::command]
	fn ppt_signal_event() -> u32 { 1 }

	#[test]
	fn only_local_app_windows_call_app_and_cloud_commands() {
		let app = mock_builder()
			.invoke_handler(tauri::generate_handler![runner_list, cloud_plan, cloud_redeem_voucher, cloud_billing, cloud_billing_discard_draft, cloud_upgrade_preview, cloud_upgrade,
				party_status, ppt_usage_ping, ppt_usage_set, ppt_usage_status,
				ppt_signal_status, ppt_signal_set, ppt_signal_event])
			.build(tauri::generate_context!(test = true))
			.unwrap();
		let main = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();
		let deck = tauri::WebviewWindowBuilder::new(&app, "deck-1", Default::default()).build().unwrap();
		let join = tauri::WebviewWindowBuilder::new(&app, "join-x", Default::default()).build().unwrap();
		let audience = tauri::WebviewWindowBuilder::new(&app, "audience", Default::default()).build().unwrap();
		let checkout = tauri::WebviewWindowBuilder::new(&app, "checkout-isolated", Default::default()).build().unwrap();
		let local = if cfg!(windows) { "http://tauri.localhost/" } else { "tauri://localhost/" };
		for cmd in ["runner_list", "cloud_plan", "cloud_redeem_voucher", "cloud_billing", "cloud_billing_discard_draft", "cloud_upgrade_preview", "cloud_upgrade",
			"party_status", "ppt_usage_ping", "ppt_usage_set", "ppt_usage_status",
			"ppt_signal_status", "ppt_signal_set", "ppt_signal_event"] {
			assert!(get_ipc_response(&main, call(cmd, local)).is_ok(), "{cmd} main");
			assert!(get_ipc_response(&deck, call(cmd, local)).is_ok(), "{cmd} deck");
			assert!(get_ipc_response(&join, call(cmd, local)).is_err(), "{cmd} join");
			assert!(get_ipc_response(&audience, call(cmd, local)).is_err(), "{cmd} audience");
			for origin in [local, "https://decko.party/checkout/", "https://checkout.paddle.com/"] {
				assert!(get_ipc_response(&checkout, call(cmd, origin)).is_err(), "{cmd} checkout {origin}");
			}
			assert!(get_ipc_response(&join, call(cmd, "http://abcdefghij0123456789.localhost:23456/")).is_err());
			assert!(get_ipc_response(&main, call(cmd, "http://10.0.0.5:47815/")).is_err());
		}
	}
}

#[cfg(test)]
mod slide_policy {
	use super::*;

	#[test]
	fn only_the_runtime_script_is_allowed() {
		let html = inject_runtime(b"<!doctype html><body><script>parent.postMessage(1)</script></body>", "abc");
		let s = String::from_utf8(html).unwrap();
		assert!(s.contains(&format!("<script nonce=\"abc\" src=\"{}\"></script></body>", rt_src())));
		assert!(rt_src().starts_with("/__rt.js?v=") && rt_src().len() == "/__rt.js?v=".len() + 12, "런타임 주소에 내용 해시가 붙는다");
		assert!(s.contains("<script>parent.postMessage(1)</script>"), "쪽 글의 스크립트 태그는 지우지 않는다. CSP 가 실행을 막는다");
		let csp = slide_csp("'self' data: blob:", "abc");
		assert!(csp.starts_with("script-src 'nonce-abc'"));
		assert!(csp.contains("connect-src 'self' data: blob:"));
		assert!(!csp.contains("unsafe-inline"));
		let collab = csp.replace("connect-src 'self' data: blob:", "connect-src 'none'");
		assert!(collab.contains("script-src 'nonce-abc'"));
		assert!(collab.contains("connect-src 'none'"));
	}

	#[test]
	fn live_documents_run_scripts_in_a_sandbox() {
		assert!(is_live("live/globe.html"));
		assert!(is_live("/live/a/b.html"));
		assert!(!is_live("slides/s1.html"), "슬라이드는 라이브가 아니다");
		assert!(!is_live("live/../slides/s1.html"));
		let csp = live_csp("'self' data: blob:");
		assert!(csp.starts_with("sandbox allow-scripts;"), "출처 없는 창으로");
		assert!(!csp.contains("allow-same-origin"));
		assert!(csp.contains("default-src 'self' data: blob:"), "바깥 그림 · 글꼴로 새지 않게");
		assert!(csp.contains("frame-src 'none'"));
		// 협업 서버가 같은 바꾸기로 연결을 막는다 (collab.rs)
		assert!(csp.replace("connect-src 'self' data: blob:", "connect-src 'none'").contains("connect-src 'none'"));
		let html = String::from_utf8(inject_live(b"<!doctype html><html><head><title>x</title></head><body><script>go()</script></body></html>")).unwrap();
		let rt = html.find("data-decko-live").unwrap();
		assert!(rt < html.find("<title>").unwrap() && rt < html.find("go()").unwrap(), "문서 스크립트보다 먼저");
		assert!(lib_of("three.js").is_some_and(|js| js.contains("WebGLRenderer")) && lib_of("d3.js").is_some() && lib_of("../rt.js").is_none());
		assert!(lib_of("three-addons.js").is_some_and(|js| js.contains("from\"three\"")), "부가 기능은 three 를 밖에 둔다 (importmap 으로 잇는다)");
		let bare = String::from_utf8(inject_live(b"<canvas></canvas><script>go()</script>")).unwrap();
		assert!(bare.starts_with("<script data-decko-live>"));
	}
}
