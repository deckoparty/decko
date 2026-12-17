// 덱 창 여러 개 (2026.12.02) — PowerPoint 처럼 덱마다 창 하나. 한 창에서 Claude 가 도는 동안 다른 창에서 다른 덱을 연다.
//
// 창마다 화면(React)이 따로 돌아 덱 상태 · 되돌리기 · 대화가 섞이지 않는다. 앱 전체에 하나뿐인 일
// (바깥 CLI 통로 · 협업 서버에 다시 붙기 · 초대 링크 · 업데이트)은 main 창 화면만 맡는다 (App.tsx · windows.ts).
//
//   main      처음 켜지는 창. 다른 덱 창이 남아 있는 동안 닫으면 숨기기만 한다 — 위의 일을 계속 맡는다
//   deck-<n>  「새 창」으로 연 창. 앱 명령 권한은 main 과 같다 (capabilities/default.json) — 앱 자신의 화면만 뜨는 창이다
//
// 한 덱은 한 창에만 연다 — 두 창이 같은 덱을 고치면 서로의 저장 · Claude 결과를 덮는다. 어느 창이 어느 덱을 쥐었는지 여기 적어 두고,
// 다른 창이 쥔 덱을 열려 하면 그 창을 앞으로 가져온다. 마지막으로 보이는 창이 닫히면 숨긴 main 까지 함께 끈다.

use crate::{err, Res};
use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent};

#[derive(Default)]
pub struct Windows {
	/// 창 이름 → 그 창이 연 덱 폴더. 견줄 때는 same 으로
	held: Mutex<HashMap<String, String>>,
	next: AtomicU32,
}

/// 앱 화면이 뜨는 창인가 — 공유 덱 창(join-*) · 보는 사람 화면(audience)은 아니다
pub fn is_app(label: &str) -> bool {
	label == "main" || label.starts_with("deck-")
}

/// 같은 폴더인지 견줄 꼴 — Windows 경로는 대소문자 · 빗금 방향 · 끝 빗금이 달라도 같은 폴더다
fn same(dir: &str) -> String {
	dir.replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

fn front(app: &AppHandle, label: &str) {
	if let Some(w) = app.get_webview_window(label) {
		let _ = w.show();
		let _ = w.unminimize();
		let _ = w.set_focus();
	}
}

/// 다른 창이 쥔 덱이면 그 창 이름
fn holder(st: &Windows, dir: &str, me: &str) -> Option<String> {
	let d = same(dir);
	st.held.lock().unwrap().iter().find(|(l, x)| l.as_str() != me && same(x) == d).map(|(l, _)| l.clone())
}

/// 앱이 앞으로 가져올 창 — 보이는 앱 창 하나, 없으면 숨긴 main 을 다시 보인다 (단일 실행 · 초대 링크)
pub fn focus_any(app: &AppHandle) {
	let label = app
		.webview_windows()
		.into_iter()
		.find(|(l, w)| is_app(l) && w.is_visible().unwrap_or(false))
		.map(|(l, _)| l)
		.unwrap_or_else(|| "main".into());
	front(app, &label);
}

/// 새 창을 연다. dir 이 있으면 그 덱을 연 창, 없으면 처음 화면.
/// 그 덱을 이미 다른 창이 열었으면 그 창을, 처음 화면인데 숨긴 main 이 있으면 main 을 다시 보인다. 돌려주는 것은 앞에 온 창 이름.
/// async 여야 한다 — Windows 에서 동기 명령 안에서 창을 만들면 화면 스레드를 서로 기다리며 앱이 멈춘다 (2026.12.02 실측)
#[tauri::command]
pub async fn window_open(app: AppHandle, window: Window, state: State<'_, Windows>, dir: Option<String>) -> Res<String> {
	if let Some(d) = &dir {
		if let Some(l) = holder(&state, d, "") {
			front(&app, &l);
			return Ok(l);
		}
	}
	if dir.is_none() {
		if let Some(m) = app.get_webview_window("main") {
			if !m.is_visible().unwrap_or(true) {
				front(&app, "main");
				return Ok("main".into());
			}
		}
	}
	let label = format!("deck-{}", state.next.fetch_add(1, Ordering::Relaxed) + 1);
	// 연 창 조금 아래 · 오른쪽에 겹쳐 — 같은 자리에 똑같은 창이 뜨면 새 창이 열렸는지 모른다
	let scale = window.scale_factor().unwrap_or(1.0);
	let at = window.outer_position().ok().map(|p| p.to_logical::<f64>(scale));
	let init = format!("window.__DECKO_OPEN__ = {};", serde_json::to_string(&dir).map_err(err)?);
	let mut b = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
		.title("Decko")
		.inner_size(1440.0, 900.0)
		.min_inner_size(1080.0, 660.0)
		.decorations(false)
		.background_color(tauri::window::Color(0x1c, 0x1c, 0x1e, 0xff))
		.initialization_script(&init);
	b = match at {
		Some(p) => b.position(p.x + 32.0, p.y + 32.0),
		None => b.center(),
	};
	// 창이 뜨기 전에 쥐어 둔다 — 두 번 누르면 같은 덱 창이 둘 뜨지 않게
	if let Some(d) = &dir {
		state.held.lock().unwrap().insert(label.clone(), d.clone());
	}
	if let Err(e) = b.build() {
		state.held.lock().unwrap().remove(&label);
		return Err(err(e));
	}
	Ok(label)
}

/// 이 창이 덱을 열기 전에 묻는다 — 다른 창이 쥐었으면 그 창을 앞으로 가져오고 그 이름을 돌려준다
#[tauri::command]
pub fn window_holder(app: AppHandle, window: Window, state: State<Windows>, dir: String) -> Option<String> {
	let l = holder(&state, &dir, window.label())?;
	front(&app, &l);
	Some(l)
}

/// 이 창이 덱을 열었다(dir) · 닫았다(None)
#[tauri::command]
pub fn window_claim(window: Window, state: State<Windows>, dir: Option<String>) {
	let mut held = state.held.lock().unwrap();
	match dir {
		Some(d) => held.insert(window.label().to_string(), d),
		None => held.remove(window.label()),
	};
}

pub(crate) fn owns(state: &Windows, label: &str, dir: &str) -> bool {
	is_app(label) && state.held.lock().ok().is_some_and(|held| held.get(label).is_some_and(|d| d == dir))
}

/// 이 창 말고 떠 있는 앱 창 수 — main 을 닫을 때 숨길지(남은 창이 있다) 앱을 끌지 고른다
#[tauri::command]
pub fn window_others(app: AppHandle, window: Window) -> usize {
	app.webview_windows().keys().filter(|l| is_app(l) && l.as_str() != window.label()).count()
}

/// 다른 창들이 연 덱 폴더 — 업데이트로 다시 켤 때 그 창들도 다시 연다 (updater.ts)
#[tauri::command]
pub fn window_decks(window: Window, state: State<Windows>) -> Vec<String> {
	state.held.lock().unwrap().iter().filter(|(l, _)| l.as_str() != window.label()).map(|(_, d)| d.clone()).collect()
}

/// 창 사건 — 앱 창이 닫히면 쥔 덱을 놓고, 그 창이 띄운 보는 사람 화면을 닫고, 보이는 창이 하나도 안 남으면 앱을 끈다
pub fn on_event(w: &Window, e: &WindowEvent) {
	let label = w.label().to_string();
	if !is_app(&label) {
		return;
	}
	let app = w.app_handle();
	if matches!(e, WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed) {
		crate::audience::owner_closed(app, &label);
		if let Some(party) = app.try_state::<crate::party::Party>() {
			party.checkout.suppress_parent_close(&label);
		}
	}
	if !matches!(e, WindowEvent::Destroyed) {
		return;
	}
	app.state::<Windows>().held.lock().unwrap().remove(&label);
	let shown = app.webview_windows().iter().any(|(l, x)| *l != label && is_app(l) && x.is_visible().unwrap_or(false));
	if !shown {
		app.exit(0);
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn same_folder_ignores_case_and_slashes() {
		assert_eq!(same("D:/Decks/Talk/"), same("d:\\decks\\talk"));
		assert_ne!(same("D:/Decks/Talk"), same("D:/Decks/Talk 2"));
	}

	#[test]
	fn only_app_screens_count_as_windows() {
		assert!(is_app("main") && is_app("deck-3"));
		assert!(!is_app("audience") && !is_app("join-abc"));
	}

	#[test]
	fn a_deck_held_by_another_window_is_found() {
		let st = Windows::default();
		st.held.lock().unwrap().insert("deck-1".into(), "D:/a".into());
		assert_eq!(holder(&st, "d:\\A", "main").as_deref(), Some("deck-1"));
		assert_eq!(holder(&st, "D:/a", "deck-1"), None, "제 창이 쥔 것은 다른 창이 아니다");
		assert_eq!(holder(&st, "D:/b", "main"), None);
	}
}
