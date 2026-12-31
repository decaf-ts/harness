//! Wiring of the desktop shell: windows, tray, the pipeline from preparation
//! to the server, and the splash commands.
//!
//! The rules live in `log`, `linux`, `messages`, `provision`, `server`, `tray`,
//! `window` and `instance`; this module only connects them to Tauri and keeps
//! the state of the running app.

use crate::deliver::{Delivery, DeliveryResult};
use crate::hotkey::{HotkeyManager, KeyAction};
use crate::instance::InstanceGuard;
use crate::linux::folders::Folders;
use crate::linux::session::SessionKind;
use crate::linux::{autostart, bus, clipboard, environment, space};
use crate::log::{self, LogLine, Logger};
use crate::messages::localize_reason;
use crate::orb::{self, DisplayMode, Monitor as OrbMonitor, OrbPhase, VoiceConfig, ORB_SIZE, PANEL_HEIGHT, PANEL_WIDTH};
use crate::provision::{self, ProvisionEvent, ProvisionLayout, RuntimeConfig};
use crate::server::{self, ServerEvent, ServerHandle, ServerSpec};
use crate::tray::{self, CloseAction};
use crate::window::{self, NavDecision, NewWindowDecision, Permission, PermissionAnswer};
use serde_json::json;
use std::panic::AssertUnwindSafe;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::webview::{Cookie, DownloadEvent, PermissionKind, PermissionResponse};
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, Window, WindowEvent,
};
use webkit2gtk::glib::prelude::Cast;
use webkit2gtk::{NavigationPolicyDecisionExt, PolicyDecisionExt, URIRequestExt, WebContextExt, WebViewExt};

const READY_TIMEOUT: Duration = Duration::from_secs(60);
/// Seconds the server gives itself to finish an orderly stop after its input
/// closes (`desktop/server/start.mjs`, criterion 12).
const SERVER_STOP_LIMIT_SECS: u64 = 20;
/// Time the app waits for the server after its input closes: the server's own
/// limit plus a margin, so the app never kills it before its last cleanup can
/// finish.
const QUIT_GRACE: Duration = Duration::from_secs(SERVER_STOP_LIMIT_SECS + 5);
const SPLASH_WIDTH: f64 = 440.0;
const SPLASH_HEIGHT: f64 = 300.0;
const SPLASH_HEIGHT_EXPANDED: f64 = 500.0;
/// First size of the main window: the onboarding shows its stacked brand at
/// 900 px high; a smaller screen keeps what fits in its free area.
const MAIN_WIDTH: f64 = 1280.0;
const MAIN_HEIGHT: f64 = 900.0;
const TRAY_ID: &str = "decaf-harness";
/// Dark page background of the kit (dark `--dcf-harness-bg`, `#18191a`): the
/// window paints it before its page is drawn, so no white flash shows.
/// The shell cannot know the theme the person chose before the page is drawn
/// (the choice lives in the page storage), so the main window is always dark.
const PAGE_DARK: Color = Color(24, 25, 26, 255);
/// The same dark colour with zero alpha for the opening window: GTK paints no
/// default white behind it, and the transparent corners of the window keep
/// following the radius of the card.
const SPLASH_BACKGROUND: Color = Color(24, 25, 26, 0);

/// Folders and files the app was packaged with.
#[derive(Debug, Clone)]
pub struct Resources {
    /// Root folder of the packaged files.
    pub root: PathBuf,
    /// `pack/` with `pack.json`, `server/` and `client/`.
    pub pack: PathBuf,
    /// `runtime.json`.
    pub runtime_json: PathBuf,
    /// Packaged `bwrap`.
    pub bwrap: PathBuf,
}

/// Finds the packaged resources: the environment override, the installed
/// `/usr/lib/decaf-harness` beside `/usr/bin/decaf-harness`, the folder of the
/// executable (`staging`), or (in debug builds only) the `desktop/` folder of
/// the repository. The release program never carries the folder of the build
/// computer.
pub fn resolve_resources() -> Resources {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(value) = std::env::var_os("DECAF_HARNESS_RESOURCES") {
        candidates.push(PathBuf::from(value));
    }
    if let Ok(exe) = std::env::current_exe() {
        let exe = exe.canonicalize().unwrap_or(exe);
        if let Some(dir) = exe.parent() {
            if dir.file_name().map(|name| name == "bin").unwrap_or(false) {
                if let Some(prefix) = dir.parent() {
                    candidates.push(prefix.join("lib").join("decaf-harness"));
                }
            }
            candidates.push(dir.to_path_buf());
        }
    }
    #[cfg(debug_assertions)]
    {
        if let Ok(exe) = std::env::current_exe() {
            if let Some(src_tauri) = exe
                .parent()
                .and_then(|dir| dir.parent())
                .and_then(|dir| dir.parent())
            {
                candidates.push(src_tauri.join(".."));
            }
        }
        if let Ok(cwd) = std::env::current_dir() {
            candidates.push(cwd.join("desktop"));
        }
    }
    let root = candidates
        .into_iter()
        .find(|dir| dir.join("runtime.json").is_file() || dir.join("pack").is_dir())
        .unwrap_or_else(|| PathBuf::from("/usr/lib/decaf-harness"));
    Resources {
        pack: root.join("pack"),
        runtime_json: root.join("runtime.json"),
        bwrap: root.join("bwrap"),
        root,
    }
}

/// Phase of the app.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    /// Downloading, copying or installing.
    Preparing,
    /// Starting the server, waiting for `ready`.
    Starting,
    /// The main window is open.
    Open,
    /// The opening window shows a failure.
    Failed,
}

/// The two check marks of the close items of the tray.
#[derive(Clone)]
struct TrayChecks {
    minimize: CheckMenuItem<tauri::Wry>,
    quit: CheckMenuItem<tauri::Wry>,
}

/// One drag of the orb in flight; the polling thread stops when the flag is set.
struct DragState {
    stop: Arc<AtomicBool>,
}

struct Inner {
    phase: Phase,
    step: &'static str,
    progress: f32,
    locale_pt: bool,
    close_to_tray: bool,
    start_with_computer: bool,
    settings_seen: bool,
    tray_shown: bool,
    prepares: bool,
    /// Whether the start is still a hidden one; a second launch, "Open" in
    /// the tray or "Try again" turns it into a normal start.
    hidden: bool,
    reason: String,
    last_error: String,
    server: Option<ServerHandle>,
    cancel: Arc<AtomicBool>,
    generation: u64,
    /// Generation whose main window was already shown by `page_ready` or its limit.
    page_shown: u64,
    pending_origin: Option<Url>,
    quitting: bool,
    /// Origin of the server whose port `ready` announced.
    origin: Option<Url>,
    /// Whether the server is up and its page reachable.
    server_ready: bool,
    /// The voice settings last sent by the server (door 2).
    voice: VoiceConfig,
    /// Phase of the dictation reported by the orb page.
    voice_phase: OrbPhase,
    /// Hidden by the Show/Hide choice of the panel until the next app start.
    orb_hidden: bool,
    /// Current logical size of the orb window.
    orb_size: (f64, f64),
    /// The global key of the voice plugin.
    hotkey: HotkeyManager,
    /// One drag of the orb in flight.
    drag: Option<DragState>,
    /// Whether the panel window is on screen.
    panel_visible: bool,
    /// Bumped on every focus and hide, so a late blur timer does nothing.
    panel_blur_seq: u64,
    /// Row the panel must open when its page is ready.
    panel_row: Option<String>,
}

/// State of the running shell.
pub struct AppState {
    folders: Folders,
    resources: Resources,
    runtime: Option<RuntimeConfig>,
    layout: ProvisionLayout,
    logger: Mutex<Logger>,
    inner: Mutex<Inner>,
    session_bus: bool,
    tray_bus: Option<bus::TrayBus>,
    exe: Option<PathBuf>,
    guard: Option<InstanceGuard>,
    delivery: Mutex<Delivery>,
    tray_checks: Mutex<Option<TrayChecks>>,
}

impl AppState {
    fn lock_inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|poison| poison.into_inner())
    }

    fn lock_logger(&self) -> MutexGuard<'_, Logger> {
        self.logger.lock().unwrap_or_else(|poison| poison.into_inner())
    }

    fn tray_present(&self) -> bool {
        self.session_bus
            && self
                .tray_bus
                .as_ref()
                .map(bus::TrayBus::present)
                .unwrap_or(false)
    }
}

/// Whether the interface language of the system is Portuguese.
fn locale_is_pt() -> bool {
    crate::locale::is_portuguese(&crate::locale::interface_language())
}

/// Emits one event to the opening window.
fn emit_splash(app: &AppHandle, payload: serde_json::Value) {
    let _ = app.emit_to("splash", "splash-event", payload);
}

fn splash_step(app: &AppHandle, step: &'static str) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.lock_inner();
        inner.step = step;
    }
    emit_splash(app, json!({"type": "step", "step": step}));
}

fn splash_progress(app: &AppHandle, value: f32) {
    let state = app.state::<AppState>();
    let clamped = {
        let mut inner = state.lock_inner();
        let next = inner.progress.max(value.clamp(0.0, 1.0));
        if !inner.prepares {
            return;
        }
        inner.progress = next;
        next
    };
    emit_splash(app, json!({"type": "progress", "value": clamped}));
}

/// Monitors in logical pixels, with the index of the primary one when found.
fn orb_monitors(app: &AppHandle) -> (Vec<OrbMonitor>, Option<usize>) {
    let primary = app.primary_monitor().ok().flatten();
    let available = app.available_monitors().ok().unwrap_or_default();
    let monitors: Vec<OrbMonitor> = available
        .iter()
        .map(|monitor| OrbMonitor {
            x: monitor.position().x as f64,
            y: monitor.position().y as f64,
            width: monitor.size().width as f64,
            height: monitor.size().height as f64,
            scale: monitor.scale_factor(),
        })
        .collect();
    let primary_index = primary
        .as_ref()
        .and_then(|wanted| {
            available.iter().position(|monitor| {
                monitor.position().x == wanted.position().x
                    && monitor.position().y == wanted.position().y
                    && monitor.size().width == wanted.size().width
                    && monitor.size().height == wanted.size().height
                    && (monitor.scale_factor() - wanted.scale_factor()).abs() < 1e-9
            })
        })
        .or(if monitors.is_empty() { None } else { Some(0) });
    (monitors, primary_index)
}

/// Script that sends the orb page its opacity, display and key.
fn orb_payload_script(config: &VoiceConfig) -> String {
    let display = match config.display {
        DisplayMode::Floating => "floating",
        DisplayMode::Docked => "docked",
    };
    let payload = json!({
        "opacity": config.opacity,
        "display": display,
        "shortcut": config.shortcut,
        "shortcutMode": config.shortcut_mode,
        "alwaysOnTop": config.always_on_top,
    });
    format!(
        "if (window.__harnessOrb && window.__harnessOrb.setConfig) window.__harnessOrb.setConfig({payload});"
    )
}

/// Places and shows/hides the orb from the voice settings and phase, with the
/// whole window (at its current width) inside its monitor.
fn orb_refresh(app: &AppHandle) {
    let state = app.state::<AppState>();
    let (config, phase, hidden, server_ready, size) = {
        let inner = state.lock_inner();
        (
            inner.voice.clone(),
            inner.voice_phase,
            inner.orb_hidden,
            inner.server_ready,
            inner.orb_size,
        )
    };
    let Some(window) = app.get_webview_window("orb") else {
        return;
    };
    let _ = window.set_always_on_top(config.always_on_top);
    let _ = window.eval(orb_payload_script(&config));
    let (monitors, primary) = orb_monitors(app);
    match config.display {
        DisplayMode::Floating => {
            if !monitors.is_empty() || (config.x.is_some() && config.y.is_some()) {
                let (x, y) = orb::floating_window_position(&config, size.0, &monitors, primary);
                let _ = window.set_position(LogicalPosition::new(x, y));
            }
        }
        DisplayMode::Docked => {
            let index = primary.unwrap_or(0).min(monitors.len().saturating_sub(1));
            if let Some(monitor) = monitors.get(index) {
                let (x, y) = orb::docked_position(size.0, size.1, monitor);
                let _ = window.set_position(LogicalPosition::new(x, y));
            }
        }
    }
    let visible = config.enabled
        && server_ready
        && orb::visible_by_display_and_phase(config.display, phase, hidden);
    if visible {
        let _ = window.show();
    } else {
        let _ = window.hide();
    }
}

/// Opens the orb window on `/desktop/orb.html` of the local page. The window
/// never takes the focus.
fn open_orb_window(app: &AppHandle, origin: Url) -> tauri::Result<()> {
    if app.get_webview_window("orb").is_some() {
        orb_refresh(app);
        return Ok(());
    }
    let state = app.state::<AppState>();
    let folders = state.folders.clone();
    let config = state.lock_inner().voice.clone();
    let locale = crate::locale::interface_language();
    let mut url = origin.clone();
    url.set_path("/desktop/orb.html");
    url.query_pairs_mut().append_pair("locale", &locale);
    let origin_perm = origin.clone();
    let window = WebviewWindowBuilder::new(app, "orb", WebviewUrl::External(url))
        .title("Decaf Harness Microphone")
        .inner_size(ORB_SIZE, ORB_SIZE)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(config.always_on_top)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        .visible(false)
        .background_color(Color(0, 0, 0, 0))
        .data_directory(folders.webview.clone())
        .on_permission_request(move |webview, kind| {
            let page_is_app = webview
                .url()
                .map(|url| window::is_app_origin(&url, &origin_perm))
                .unwrap_or(false);
            let kind = match kind {
                PermissionKind::Microphone => Permission::Microphone,
                PermissionKind::Camera => Permission::Camera,
                PermissionKind::Notifications => Permission::Notifications,
                _ => Permission::Other,
            };
            match window::permission_answer(kind, page_is_app) {
                PermissionAnswer::Allow => PermissionResponse::Allow,
                PermissionAnswer::Deny => PermissionResponse::Deny,
                PermissionAnswer::Default => PermissionResponse::Default,
            }
        })
        .build()?;
    let _ = window;
    orb_refresh(app);
    Ok(())
}

/// Closes the orb window and stops a drag in flight.
fn close_orb_window(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.lock_inner();
        if let Some(drag) = inner.drag.take() {
            drag.stop.store(true, Ordering::SeqCst);
        }
        inner.voice_phase = OrbPhase::Idle;
        inner.orb_size = (ORB_SIZE, ORB_SIZE);
    }
    if let Some(window) = app.get_webview_window("orb") {
        let _ = window.destroy();
    }
}

/// Stops everything the voice plugin keeps alive: the key, the orb and the panel.
fn stop_voice_runtime(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.lock_inner();
        inner.hotkey.release();
        if let Some(drag) = inner.drag.take() {
            drag.stop.store(true, Ordering::SeqCst);
        }
        inner.voice_phase = OrbPhase::Idle;
        inner.orb_size = (ORB_SIZE, ORB_SIZE);
        inner.server_ready = false;
        inner.origin = None;
        inner.panel_visible = false;
        inner.panel_row = None;
        inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
    }
    for label in ["orb", "panel"] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.destroy();
        }
    }
}

/// Places the panel near the top right of the main monitor.
fn place_panel_window(app: &AppHandle, window: &WebviewWindow) {
    let (monitors, primary) = orb_monitors(app);
    let index = primary.unwrap_or(0).min(monitors.len().saturating_sub(1));
    if let Some(monitor) = monitors.get(index) {
        let (x, y) = orb::panel_position(monitor);
        let _ = window.set_position(LogicalPosition::new(x, y));
    }
}

/// Opens the panel window at `row` (`voice` or `settings`) from the tray.
fn open_panel(app: &AppHandle, row: &str) {
    let state = app.state::<AppState>();
    let origin = match state.lock_inner().origin.clone() {
        Some(origin) => origin,
        None => return,
    };
    if let Some(window) = app.get_webview_window("panel") {
        place_panel_window(app, &window);
        {
            let mut inner = state.lock_inner();
            inner.panel_visible = true;
            inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
        }
        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit_to("panel", "panel-open", json!({"row": row}));
        return;
    }
    let folders = state.folders.clone();
    let mut url = origin.clone();
    url.set_path("/desktop/panel");
    url.query_pairs_mut().append_pair("open", row);
    let origin_perm = origin.clone();
    let built = WebviewWindowBuilder::new(app, "panel", WebviewUrl::External(url))
        .title("Decaf Harness")
        .inner_size(PANEL_WIDTH, PANEL_HEIGHT)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .background_color(Color(0, 0, 0, 0))
        .data_directory(folders.webview.clone())
        .on_permission_request(move |webview, kind| {
            let page_is_app = webview
                .url()
                .map(|url| window::is_app_origin(&url, &origin_perm))
                .unwrap_or(false);
            let kind = match kind {
                PermissionKind::Microphone => Permission::Microphone,
                PermissionKind::Camera => Permission::Camera,
                PermissionKind::Notifications => Permission::Notifications,
                _ => Permission::Other,
            };
            match window::permission_answer(kind, page_is_app) {
                PermissionAnswer::Allow => PermissionResponse::Allow,
                PermissionAnswer::Deny => PermissionResponse::Deny,
                PermissionAnswer::Default => PermissionResponse::Default,
            }
        })
        .build();
    match built {
        Ok(window) => {
            place_panel_window(app, &window);
            {
                let mut inner = state.lock_inner();
                inner.panel_visible = true;
                inner.panel_row = Some(row.to_string());
                inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
            }
            let _ = window.show();
            let _ = window.set_focus();
        }
        Err(error) => {
            push_log(app, "error", &format!("Could not open the voice panel: {error}"));
        }
    }
}

/// Hides the panel at once and cancels any pending blur timer.
fn hide_panel_now(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.lock_inner();
        inner.panel_visible = false;
        inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
    }
    if let Some(window) = app.get_webview_window("panel") {
        let _ = window.hide();
    }
}

/// Hides the panel 300 ms after it lost the focus, unless it regained it.
fn schedule_panel_hide(app: &AppHandle, generation: u64) {
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(300));
        let state = handle.state::<AppState>();
        let should = {
            let inner = state.lock_inner();
            inner.panel_blur_seq == generation && inner.panel_visible && !inner.quitting
        };
        if !should {
            return;
        }
        let hide_app = handle.clone();
        let _ = handle.run_on_main_thread(move || {
            let state = hide_app.state::<AppState>();
            let still = {
                let inner = state.lock_inner();
                inner.panel_blur_seq == generation && inner.panel_visible && !inner.quitting
            };
            if !still {
                return;
            }
            if let Some(window) = hide_app.get_webview_window("panel") {
                let _ = window.hide();
            }
            let mut inner = state.lock_inner();
            inner.panel_visible = false;
            inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
        });
    });
}

/// Marks the two close items of the tray for the stored choice.
fn update_tray_checks(app: &AppHandle, close_to_tray: bool) {
    let state = app.state::<AppState>();
    let checks = state
        .tray_checks
        .lock()
        .ok()
        .and_then(|guard| guard.clone());
    if let Some(checks) = checks {
        let _ = checks.minimize.set_checked(close_to_tray);
        let _ = checks.quit.set_checked(!close_to_tray);
    }
}

/// Opens `desktop.log` once with the default program.
fn open_log_file(app: &AppHandle) {
    let state = app.state::<AppState>();
    let path = state.folders.log.clone();
    if let Err(error) = std::process::Command::new("xdg-open").arg(&path).spawn() {
        push_log(app, "error", &format!("Could not open the log file: {error}"));
    }
}

/// Prefix of the account session cookie of the server
/// (`src/backend/server/auth/cookies.ts`).
const SESSION_COOKIE_PREFIX: &str = "harness_session_";

/// Header value with the account session cookies of the window, joined for the request.
fn session_cookie_header(cookies: &[Cookie<'static>]) -> Option<String> {
    let parts: Vec<String> = cookies
        .iter()
        .filter(|cookie| cookie.name().starts_with(SESSION_COOKIE_PREFIX))
        .map(|cookie| format!("{}={}", cookie.name(), cookie.value()))
        .collect();
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("; "))
    }
}

/// Request that saves `closeToTray`, carrying the session cookie of the window when there is one.
fn close_to_tray_request(
    client: &reqwest::blocking::Client,
    origin: &Url,
    value: bool,
    cookie: Option<&str>,
) -> reqwest::blocking::RequestBuilder {
    let url = format!("{}/api/general-settings", origin.as_str().trim_end_matches('/'));
    let request = client
        .put(url)
        .header("content-type", "application/json")
        .body(json!({"closeToTray": value}).to_string());
    match cookie {
        Some(cookie) => request.header("cookie", cookie),
        None => request,
    }
}

/// Saves `closeToTray` for one of the two close items; a failed save keeps
/// the previous mark.
fn save_close_to_tray(app: &AppHandle, value: bool) {
    let state = app.state::<AppState>();
    let origin = state.lock_inner().origin.clone();
    let previous = state.lock_inner().close_to_tray;
    let Some(origin) = origin else {
        update_tray_checks(app, previous);
        return;
    };
    let handle = app.clone();
    std::thread::spawn(move || {
        let cookie = handle
            .get_webview_window("main")
            .and_then(|window| window.cookies_for_url(origin.clone()).ok())
            .and_then(|cookies| session_cookie_header(&cookies));
        let sent = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .and_then(|client| {
                close_to_tray_request(&client, &origin, value, cookie.as_deref()).send()
            });
        let state = handle.state::<AppState>();
        let ok = matches!(&sent, Ok(answer) if answer.status().is_success());
        if ok {
            {
                let mut inner = state.lock_inner();
                inner.close_to_tray = value;
            }
            let mark_app = handle.clone();
            let _ = handle.run_on_main_thread(move || update_tray_checks(&mark_app, value));
        } else {
            let error = match sent {
                Ok(answer) => format!("the server answered {}", answer.status()),
                Err(error) => error.to_string(),
            };
            push_log(&handle, "error", &format!("Could not save the close choice: {error}"));
            let mark_app = handle.clone();
            let _ = handle.run_on_main_thread(move || update_tray_checks(&mark_app, previous));
        }
    });
}

/// Menu "Restart server": stops the server in order and starts it again,
/// showing the main window when it is ready.
fn restart_server(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.lock_inner();
        if inner.quitting {
            return;
        }
        inner.hidden = false;
    }
    begin_pipeline(app.clone(), true);
}

/// Menu "Restart": ends this process after its server stopped in order and
/// launches it again; the instance lock makes the new launch wait and start
/// as the single instance.
fn restart_instance(app: &AppHandle) {
    let state = app.state::<AppState>();
    let handle = {
        let mut inner = state.lock_inner();
        if inner.quitting {
            return;
        }
        inner.quitting = true;
        inner.cancel.store(true, Ordering::SeqCst);
        inner.hotkey.release();
        if let Some(drag) = inner.drag.take() {
            drag.stop.store(true, Ordering::SeqCst);
        }
        inner.server.take()
    };
    crate::instance::mark_quitting(&state.folders);
    for label in ["main", "splash", "orb", "panel"] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.hide();
        }
    }
    let app_exit = app.clone();
    std::thread::spawn(move || {
        if let Some(mut server) = handle {
            server.shutdown(QUIT_GRACE);
        }
        // Every relaunch of the app goes through here: drop the value the
        // shell wrote for WebKit so the new process starts from the person's
        // environment and a stored "on" applies.
        crate::video::clear_self_set();
        app_exit.restart();
    });
}

/// Sends one line through the log (masked once) to every reader and returns the
/// masked line.
fn push_log(app: &AppHandle, level: &str, text: &str) -> LogLine {
    let state = app.state::<AppState>();
    let line = state.lock_logger().log(level, text);
    emit_splash(app, json!({"type": "log", "lines": [line.clone()]}));
    line
}

fn build_splash_window(app: &AppHandle, folders: &Folders) -> tauri::Result<()> {
    if app.get_webview_window("splash").is_some() {
        return Ok(());
    }
    WebviewWindowBuilder::new(app, "splash", WebviewUrl::App("index.html".into()))
        .title("Decaf Harness")
        .inner_size(SPLASH_WIDTH, SPLASH_HEIGHT)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .background_color(SPLASH_BACKGROUND)
        .center()
        .data_directory(folders.webview.clone())
        .build()?;
    Ok(())
}

/// Sends the whole current state to a freshly loaded opening window.
fn emit_snapshot(app: &AppHandle) {
    let state = app.state::<AppState>();
    let (locale_pt, prepares, step, progress, phase, reason) = {
        let inner = state.lock_inner();
        (
            inner.locale_pt,
            inner.prepares,
            inner.step,
            inner.progress,
            inner.phase,
            inner.reason.clone(),
        )
    };
    let lines = state.lock_logger().lines();
    let locale = if locale_pt { "pt" } else { "en" };
    emit_splash(
        app,
        json!({"type": "start", "locale": locale, "prepares": prepares}),
    );
    emit_splash(app, json!({"type": "step", "step": step}));
    // The progress is sent with or without log lines: the first start keeps
    // the bar at its value while the install runs, before any line arrives.
    if prepares {
        emit_splash(app, json!({"type": "progress", "value": progress}));
    }
    if !lines.is_empty() {
        emit_splash(app, json!({"type": "log", "lines": lines}));
    }
    if phase == Phase::Failed {
        emit_splash(app, json!({"type": "failed", "reason": reason}));
    }
}

fn is_current(app: &AppHandle, generation: u64) -> bool {
    let state = app.state::<AppState>();
    let inner = state.lock_inner();
    inner.generation == generation && !inner.cancel.load(Ordering::SeqCst)
}

/// Shows a failure state. The reason is masked where it enters (the same
/// owner as the log) before the window or the log keeps it, and shown in the
/// language of the window.
fn fail(app: &AppHandle, generation: u64, reason: String) {
    let state = app.state::<AppState>();
    let locale_pt = {
        let inner = state.lock_inner();
        if inner.generation != generation {
            return;
        }
        inner.locale_pt
    };
    let masked = log::mask(&reason);
    let already_logged = {
        let logger = state.lock_logger();
        logger.lines().last().map(|line| line.text == masked).unwrap_or(false)
    };
    if !already_logged {
        push_log(app, "error", &masked);
    }
    let display = localize_reason(&masked, locale_pt);
    {
        let mut inner = state.lock_inner();
        if inner.generation != generation {
            return;
        }
        inner.phase = Phase::Failed;
        inner.reason = display.clone();
        inner.last_error = masked;
        inner.step = "preparing";
        inner.pending_origin = None;
    }
    if app.get_webview_window("splash").is_none() {
        let folders = state.folders.clone();
        let _ = build_splash_window(app, &folders);
    }
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.show();
    }
    emit_splash(app, json!({"type": "failed", "reason": display}));
}

fn start_pipeline(app: AppHandle) {
    begin_pipeline(app, false);
}

fn begin_pipeline(app: AppHandle, reload_main: bool) {
    stop_voice_runtime(&app);
    let state = app.state::<AppState>();
    let old = {
        let mut inner = state.lock_inner();
        inner.server.take()
    };
    if reload_main {
        let folders = state.folders.clone();
        if app.get_webview_window("splash").is_none() {
            let _ = build_splash_window(&app, &folders);
        }
        if let Some(splash) = app.get_webview_window("splash") {
            let _ = splash.show();
        }
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.destroy();
        }
    }
    let (generation, prepares) = {
        let mut inner = state.lock_inner();
        inner.generation += 1;
        let generation = inner.generation;
        inner.page_shown = 0;
        inner.phase = Phase::Preparing;
        inner.step = "preparing";
        inner.progress = 0.0;
        inner.reason.clear();
        inner.last_error.clear();
        inner.pending_origin = None;
        inner.cancel = Arc::new(AtomicBool::new(false));
        let prepares = provision::read_pack(&state.resources.pack)
            .map(|pack| {
                !provision::is_complete(&state.layout.app, &state.layout.runtime, &pack.id)
            })
            .unwrap_or(true);
        inner.prepares = prepares;
        (generation, prepares)
    };
    let locale_pt = state.lock_inner().locale_pt;
    emit_splash(
        &app,
        json!({
            "type": "start",
            "locale": if locale_pt { "pt" } else { "en" },
            "prepares": prepares,
        }),
    );
    let thread_app = app.clone();
    let panic_app = app.clone();
    std::thread::spawn(move || {
        if let Some(mut handle) = old {
            handle.shutdown(QUIT_GRACE);
        }
        if !is_current(&thread_app, generation) {
            return;
        }
        let result = std::panic::catch_unwind(AssertUnwindSafe(|| {
            run_pipeline(thread_app, generation);
        }));
        if result.is_err() {
            fail(
                &panic_app,
                generation,
                "The desktop could not start the server (internal error).".into(),
            );
        }
    });
}

fn run_pipeline(app: AppHandle, generation: u64) {
    let state = app.state::<AppState>();
    if !is_current(&app, generation) {
        return;
    }
    let runtime = match &state.runtime {
        Some(runtime) => runtime.clone(),
        None => {
            fail(
                &app,
                generation,
                format!(
                    "The desktop runtime file is missing or invalid: {}",
                    state.resources.runtime_json.display()
                ),
            );
            return;
        }
    };
    let cancel = state.lock_inner().cancel.clone();
    let pack = match provision::read_pack(&state.resources.pack) {
        Ok(pack) => pack,
        Err(error) => {
            fail(&app, generation, error.0);
            return;
        }
    };

    let prepared = {
        let app_events = app.clone();
        let mut on_event = move |event: ProvisionEvent| {
            if !is_current(&app_events, generation) {
                return;
            }
            match event {
                ProvisionEvent::Step(step) => splash_step(&app_events, step),
                ProvisionEvent::Progress(value) => splash_progress(&app_events, value),
                ProvisionEvent::Log(line) => {
                    push_log(&app_events, log::level_for(&line), &line);
                }
            }
        };
        let result = provision::prepare(
            &state.layout,
            &state.resources.pack,
            &runtime,
            &mut on_event,
            &|path| space::free_bytes(path),
            &cancel,
        );
        match result {
            Ok(prepared) => prepared,
            Err(error) => {
                if error.0 == "Cancelled" {
                    return;
                }
                if let Some(older) =
                    provision::fallback_current(&state.layout, &pack.id, &pack.version)
                {
                    push_log(
                        &app,
                        "error",
                        &format!(
                            "The new version could not be prepared ({}); starting the previous version {}.",
                            error.0, older.id
                        ),
                    );
                    older
                } else {
                    fail(&app, generation, error.0);
                    return;
                }
            }
        }
    };

    if !is_current(&app, generation) {
        return;
    }

    splash_step(&app, "server");
    let base_env = environment::current_env();
    let fallback_path = base_env
        .get("PATH")
        .cloned()
        .unwrap_or_else(|| "/usr/local/bin:/usr/bin:/bin".to_string());
    let login_path = environment::login_shell_path(
        base_env.get("SHELL").map(String::as_str),
        environment::LOGIN_SHELL_TIMEOUT,
        &fallback_path,
    );
    let server_env = environment::server_env(
        &base_env,
        &state.folders,
        &state.resources.bwrap,
        &prepared.node_bin,
        &login_path,
    );
    let keep_fds = state
        .guard
        .as_ref()
        .map(|guard| vec![guard.raw_fd()])
        .unwrap_or_default();
    let spec = ServerSpec {
        program: prepared.node_bin.join("node"),
        args: vec![prepared.start_script.display().to_string()],
        env: server_env,
        cwd: state.folders.work.clone(),
        ready_timeout: READY_TIMEOUT,
        keep_fds,
    };
    let sink_app = app.clone();
    let sink_id = prepared.id.clone();
    let sink: server::EventSink = Arc::new(move |event| {
        handle_server_event(&sink_app, generation, &sink_id, event);
    });
    let handle = match server::start(&spec, sink) {
        Ok(handle) => handle,
        Err(error) => {
            fail(&app, generation, format!("Could not start the server: {error}"));
            return;
        }
    };
    {
        let mut inner = state.lock_inner();
        if inner.generation != generation || inner.cancel.load(Ordering::SeqCst) {
            drop(inner);
            let mut handle = handle;
            handle.shutdown(QUIT_GRACE);
            return;
        }
        inner.server = Some(handle);
    }
}

fn handle_server_event(app: &AppHandle, generation: u64, prepared_id: &str, event: ServerEvent) {
    let state = app.state::<AppState>();
    if !is_current(app, generation) {
        return;
    }
    match event {
        ServerEvent::Settings {
            close_to_tray,
            start_with_computer,
        } => {
            let locale_pt = {
                let mut inner = state.lock_inner();
                inner.close_to_tray = close_to_tray;
                inner.start_with_computer = start_with_computer;
                inner.settings_seen = true;
                inner.locale_pt
            };
            let folders = state.folders.clone();
            match state.exe.clone() {
                Some(exe) => {
                    if let Err(error) = autostart::apply(&folders, &exe, start_with_computer) {
                        push_log(
                            app,
                            "error",
                            &format!("Could not update the start with the computer entry: {error}"),
                        );
                    }
                }
                None => {
                    push_log(
                        app,
                        "error",
                        "Could not find the program for the autostart entry: current_exe failed",
                    );
                }
            }
            let _ = locale_pt;
            update_tray_checks(app, close_to_tray);
            // A hidden start shows the main window only after this first
            // settings line (the real server prints ready before settings).
            let pending = state.lock_inner().pending_origin.take();
            if let Some(origin) = pending {
                if let Err(error) = open_main_window(app, origin) {
                    fail(app, generation, format!("Could not open the main window: {error}"));
                    return;
                }
                wait_page_ready(app, generation);
            }
        }
        ServerEvent::Voice(config) => {
            let enabled = config.enabled;
            let shortcut = config.shortcut.clone();
            let origin = state.lock_inner().origin.clone();
            let (server_ready, session) = {
                let inner = state.lock_inner();
                (inner.server_ready, SessionKind::current())
            };
            {
                let mut inner = state.lock_inner();
                inner.voice = config;
            }
            if enabled && server_ready && session.supports_hotkeys() {
                let key = shortcut.clone();
                let result = state.lock_inner().hotkey.set_key(Some(&key));
                if let Err(reason) = result {
                    push_log(app, "error", &reason);
                }
            } else {
                state.lock_inner().hotkey.release();
            }
            if enabled && server_ready {
                match origin {
                    Some(origin) => {
                        if let Err(error) = open_orb_window(app, origin) {
                            push_log(app, "error", &format!("Could not open the orb window: {error}"));
                        } else {
                            orb_refresh(app);
                        }
                    }
                    None => close_orb_window(app),
                }
            } else {
                close_orb_window(app);
            }
        }
        ServerEvent::Stderr(line) => {
            let logged = push_log(app, log::level_for(&line), &line);
            if logged.level == "error" {
                let mut inner = state.lock_inner();
                inner.last_error = logged.text;
            }
        }
        ServerEvent::Stdout(line) => {
            push_log(app, "info", &line);
        }
        ServerEvent::Ready(port) => {
            let origin = match Url::parse(&format!("http://127.0.0.1:{port}")) {
                Ok(origin) => origin,
                Err(error) => {
                    fail(app, generation, format!("Bad server port {port}: {error}"));
                    return;
                }
            };
            {
                let mut inner = state.lock_inner();
                inner.phase = Phase::Open;
                inner.step = "opening";
                inner.origin = Some(origin.clone());
                inner.server_ready = true;
            }
            splash_step(app, "opening");
            splash_progress(app, 1.0);
            // Hide the older folder before `app/current` names the new one:
            // no reader sees the new current beside a stale code folder.
            provision::remove_older(&state.layout, prepared_id);
            let _ = provision::mark_current(&state.layout, prepared_id);
            provision::remove_unused_nodes(&state.layout, prepared_id);
            let wait_for_settings = {
                let mut inner = state.lock_inner();
                if inner.hidden && !inner.settings_seen {
                    inner.pending_origin = Some(origin.clone());
                    true
                } else {
                    false
                }
            };
            if wait_for_settings {
                return;
            }
            if let Err(error) = open_main_window(app, origin) {
                fail(app, generation, format!("Could not open the main window: {error}"));
                return;
            }
            wait_page_ready(app, generation);
        }
        ServerEvent::EndedBeforeReady { code } => {
            let last = state.lock_inner().last_error.clone();
            let reason = if last.is_empty() {
                match code {
                    Some(code) => format!("The server ended before it was ready (code {code})."),
                    None => "The server ended before it was ready.".to_string(),
                }
            } else {
                last
            };
            fail(app, generation, reason);
        }
        ServerEvent::Timeout => {
            let last = state.lock_inner().last_error.clone();
            let reason = if last.is_empty() {
                "The server did not answer in 60 s.".to_string()
            } else {
                format!("The server did not answer in 60 s: {last}")
            };
            fail(app, generation, reason);
        }
        ServerEvent::Ended { code } => {
            {
                let mut inner = state.lock_inner();
                inner.server = None;
                if inner.quitting {
                    return;
                }
                if inner.phase != Phase::Open {
                    return;
                }
                inner.prepares = false;
                inner.progress = 0.0;
                inner.pending_origin = None;
            }
            let last = state.lock_inner().last_error.clone();
            let reason = if !last.is_empty() {
                format!("The server ended: {last}")
            } else {
                match code {
                    Some(code) => format!("The server ended (code {code})."),
                    None => "The server ended.".to_string(),
                }
            };
            stop_voice_runtime(app);
            // The opening window exists before the main one goes away: Tauri
            // ends the app when its last window is destroyed.
            fail(app, generation, reason);
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.destroy();
            }
        }
    }
}

fn main_window_size(work_area: Option<(u32, u32, f64)>) -> (f64, f64) {
    match work_area {
        Some((width, height, scale)) if width > 0 && height > 0 && scale > 0.0 => {
            let logical_width = (width as f64 / scale).floor();
            let logical_height = (height as f64 / scale).floor();
            (MAIN_WIDTH.min(logical_width), MAIN_HEIGHT.min(logical_height))
        }
        _ => (MAIN_WIDTH, MAIN_HEIGHT),
    }
}

fn open_main_window(app: &AppHandle, origin: Url) -> tauri::Result<()> {
    if let Some(existing) = app.get_webview_window("main") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }
    let state = app.state::<AppState>();
    let folders = state.folders.clone();
    let downloads_dir = folders.user_downloads.clone();
    // A restart asked from the page reopens the app at the same path and query;
    // the server port may differ between starts, so only that part is kept.
    let load_target = crate::window::take_return_page(&state.folders.return_page)
        .and_then(|path| origin.join(&path).ok())
        .unwrap_or_else(|| origin.clone());

    let origin_perm = origin.clone();
    let work_area = app.primary_monitor().ok().flatten().map(|monitor| {
        let area = monitor.work_area();
        (
            area.size.width,
            area.size.height,
            monitor.scale_factor(),
        )
    });
    let (width, height) = main_window_size(work_area);
    let window = WebviewWindowBuilder::new(
        app,
        "main",
        WebviewUrl::External(Url::parse("about:blank").expect("about:blank parses")),
    )
    .title("Decaf Harness")
    .inner_size(width, height)
    .min_inner_size(640.0, 480.0)
    .center()
    .visible(false)
    .background_color(PAGE_DARK)
    .data_directory(folders.webview.clone())
    .on_download(move |_webview, event| {
        match event {
            DownloadEvent::Requested { destination, .. } => {
                let suggested = destination
                    .file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_else(|| "download".to_string());
                *destination = window::unique_download_path(&downloads_dir, &suggested);
            }
            DownloadEvent::Finished { path, success: true, .. } => {
                if let Some(path) = path.as_deref() {
                    let _ = window::place_download(&downloads_dir, path);
                }
            }
            _ => {}
        }
        true
    })
    .on_permission_request(move |webview, kind| {
        let page_is_app = webview
            .url()
            .map(|url| window::is_app_origin(&url, &origin_perm))
            .unwrap_or(false);
        let kind = match kind {
            PermissionKind::Microphone => Permission::Microphone,
            PermissionKind::Camera => Permission::Camera,
            PermissionKind::Notifications => Permission::Notifications,
            _ => Permission::Other,
        };
        match window::permission_answer(kind, page_is_app) {
            PermissionAnswer::Allow => PermissionResponse::Allow,
            PermissionAnswer::Deny => PermissionResponse::Deny,
            PermissionAnswer::Default => PermissionResponse::Default,
        }
    })
    .build()?;

    // WebKitGTK calls the navigation decision for every frame and for new
    // windows; Tauri's handler sees only the address, so the rules are applied
    // on WebKit's own decision, where the gesture and the frame scheme are
    // known. The policy is attached before the app page is loaded.
    let policy_origin = origin.clone();
    let preferred_languages = crate::locale::preferred_languages();
    window.with_webview(move |platform| {
        let webview = platform.inner();
        let origin = policy_origin;
        let load = load_target.as_str().to_string();
        // The interface language reaches the page before it loads: `navigator.languages`
        // follows the message locale, never the regional format of the computer.
        let preferred: Vec<&str> = preferred_languages.iter().map(String::as_str).collect();
        if let Some(context) = webview.context() {
            context.set_preferred_languages(&preferred);
        }
        // Tauri installs its own `decide-policy` handler at creation (one that
        // sees only the address) and it stops the signal for navigation
        // actions. Remove the handlers of that signal and connect ours, so
        // every navigation and new-window request is decided here with its
        // scheme, origin and user gesture.
        {
            use webkit2gtk::glib::gobject_ffi::{
                g_signal_handlers_disconnect_matched, g_signal_lookup, GObject, G_SIGNAL_MATCH_ID,
            };
            use webkit2gtk::glib::prelude::StaticType;
            use webkit2gtk::glib::translate::{IntoGlib, ToGlibPtr};
            let ptr: *mut webkit2gtk::ffi::WebKitWebView = webview.to_glib_none().0;
            let instance = ptr as *mut GObject;
            for signal in [b"decide-policy\0".as_slice(), b"create\0".as_slice()] {
                let signal_id = unsafe {
                    g_signal_lookup(
                        signal.as_ptr() as *const i8,
                        webkit2gtk::WebView::static_type().into_glib(),
                    )
                };
                if signal_id != 0 {
                    unsafe {
                        g_signal_handlers_disconnect_matched(
                            instance,
                            G_SIGNAL_MATCH_ID,
                            signal_id,
                            0,
                            std::ptr::null_mut(),
                            std::ptr::null_mut(),
                            std::ptr::null_mut(),
                        );
                    }
                }
            }
        }
        let decide_origin = origin.clone();
        webview.connect_decide_policy(move |_webview, decision, decision_type| {
            use webkit2gtk::PolicyDecisionType;
            match decision_type {
                PolicyDecisionType::NavigationAction | PolicyDecisionType::NewWindowAction => {
                    let Some(policy) =
                        decision.downcast_ref::<webkit2gtk::NavigationPolicyDecision>()
                    else {
                        return false;
                    };
                    let Some(action) = policy.navigation_action() else {
                        return false;
                    };
                    let Some(request) = action.request() else {
                        return false;
                    };
                    let Some(uri) = request.uri() else {
                        return false;
                    };
                    let Ok(url) = Url::parse(uri.as_str()) else {
                        decision.ignore();
                        return true;
                    };
                    let gesture = action.is_user_gesture();
                    if decision_type == PolicyDecisionType::NavigationAction {
                        match window::navigation_decision(&url, &decide_origin, gesture) {
                            NavDecision::Allow => decision.use_(),
                            NavDecision::OpenExternal => {
                                let _ = tauri_plugin_opener::open_url(
                                    url.as_str(),
                                    None::<&str>,
                                );
                                decision.ignore();
                            }
                            NavDecision::Block => decision.ignore(),
                        }
                    } else {
                        match window::new_window_decision(&url, &decide_origin, gesture) {
                            NewWindowDecision::OpenExternal => {
                                let _ = tauri_plugin_opener::open_url(
                                    url.as_str(),
                                    None::<&str>,
                                );
                                decision.ignore();
                            }
                            NewWindowDecision::Ignore => decision.ignore(),
                        }
                    }
                    true
                }
                _ => false,
            }
        });
        let create_origin = origin.clone();
        webview.connect_create(move |_webview, action| {
            let url = action
                .request()
                .and_then(|request| request.uri())
                .and_then(|uri| Url::parse(uri.as_str()).ok());
            if let Some(url) = url {
                match window::new_window_decision(&url, &create_origin, action.is_user_gesture()) {
                    NewWindowDecision::OpenExternal => {
                        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowDecision::Ignore => {}
                }
            }
            None
        });
        // The policy is in place before the app page is requested: loading
        // from here (not right after `build`) guarantees the order.
        webview.load_uri(&load);
    })?;
    // The window stays hidden until the page says `page_ready` or its limit passes.
    Ok(())
}

fn build_tray(app: &AppHandle, locale_pt: bool) -> tauri::Result<()> {
    let labels = tray::tray_labels(locale_pt);
    let label = |id: &str| -> &'static str {
        labels
            .iter()
            .find(|(item, _)| *item == id)
            .map(|(_, text)| *text)
            .unwrap_or("")
    };
    let close_to_tray = app.state::<AppState>().lock_inner().close_to_tray;
    let show_item = MenuItem::with_id(app, "show-window", label("show-window"), true, None::<&str>)?;
    let voice_item = MenuItem::with_id(app, "voice-capture", label("voice-capture"), true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, "settings", label("settings"), true, None::<&str>)?;
    let close_min_item = CheckMenuItem::with_id(
        app,
        "close-minimize",
        label("close-minimize"),
        true,
        close_to_tray,
        None::<&str>,
    )?;
    let close_exit_item = CheckMenuItem::with_id(
        app,
        "close-exit",
        label("close-exit"),
        true,
        !close_to_tray,
        None::<&str>,
    )?;
    let logs_item = MenuItem::with_id(app, "show-logs", label("show-logs"), true, None::<&str>)?;
    let restart_server_item = MenuItem::with_id(
        app,
        "restart-server",
        label("restart-server"),
        true,
        None::<&str>,
    )?;
    let restart_item = MenuItem::with_id(app, "restart", label("restart"), true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", label("quit"), true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &voice_item,
            &settings_item,
            &close_min_item,
            &close_exit_item,
            &logs_item,
            &restart_server_item,
            &restart_item,
            &quit_item,
        ],
    )?;
    {
        let state = app.state::<AppState>();
        let mut checks = state.tray_checks.lock().ok();
        if let Some(slot) = checks.as_mut() {
            **slot = Some(TrayChecks {
                minimize: close_min_item.clone(),
                quit: close_exit_item.clone(),
            });
        }
    }
    let icon = Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Decaf Harness")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show-window" => show_any_window(app),
            "voice-capture" => open_panel(app, "voice"),
            "settings" => open_panel(app, "settings"),
            "close-minimize" => save_close_to_tray(app, true),
            "close-exit" => save_close_to_tray(app, false),
            "show-logs" => open_log_file(app),
            "restart-server" => restart_server(app),
            "restart" => restart_instance(app),
            "quit" => quit_app(app),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

/// Makes the tray icon follow the tray host on the session bus: creates it
/// when the host appears and removes it when the host goes away. A hidden
/// window stays hidden: a window the person hid never comes back by itself,
/// and "Open" in the tray or a second launch shows it.
fn apply_tray(app: &AppHandle, present: bool) {
    let state = app.state::<AppState>();
    let shown = state.lock_inner().tray_shown;
    if present && !shown {
        let locale_pt = state.lock_inner().locale_pt;
        if build_tray(app, locale_pt).is_ok() {
            state.lock_inner().tray_shown = true;
        }
    } else if shown {
        // Keep the one indicator object and toggle its visibility: dropping
        // and recreating it on Linux collides with the exported indicator
        // path and leaves a dead menu when the tray host comes back.
        if let Some(tray) = app.tray_by_id(&tauri::tray::TrayIconId::new(TRAY_ID)) {
            let _ = tray.set_visible(present);
        }
    }
}

fn start_tray_watch(app: AppHandle) {
    let Some(tray_bus) = app.state::<AppState>().tray_bus.clone() else {
        return;
    };
    std::thread::spawn(move || {
        tray_bus.watch(move |present| {
            let handle = app.clone();
            let for_closure = app.clone();
            let _ = handle.run_on_main_thread(move || apply_tray(&for_closure, present));
        });
    });
}

/// Shows the window the app already has (the main one when open, else the
/// opening one). On a hidden start, a second launch or "Open" in the tray
/// turns it into a normal start: the opening window appears until the main
/// one is ready, and the main window shows in the end.
pub fn show_any_window(app: &AppHandle) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.lock_inner();
        if inner.quitting {
            return;
        }
        inner.hidden = false;
    }
    let target = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("splash"));
    if let Some(window) = target {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return;
    }
    let folders = state.folders.clone();
    if build_splash_window(app, &folders).is_ok() {
        if let Some(splash) = app.get_webview_window("splash") {
            let _ = splash.unminimize();
            let _ = splash.show();
            let _ = splash.set_focus();
        }
    }
}

/// Ends the app with its server: hides the windows at once, marks the lock
/// quitting, closes the server's input, gives it longer than its own 20 s
/// stop limit to end what it started, then kills it. A second quit is ignored.
pub fn quit_app(app: &AppHandle) {
    let state = app.state::<AppState>();
    let handle = {
        let mut inner = state.lock_inner();
        if inner.quitting {
            return;
        }
        inner.quitting = true;
        inner.cancel.store(true, Ordering::SeqCst);
        inner.hotkey.release();
        if let Some(drag) = inner.drag.take() {
            drag.stop.store(true, Ordering::SeqCst);
        }
        inner.panel_visible = false;
        inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
        inner.server.take()
    };
    crate::instance::mark_quitting(&state.folders);
    for label in ["main", "splash", "orb", "panel"] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.hide();
        }
    }
    if let Some(mut handle) = handle {
        let app_exit = app.clone();
        std::thread::spawn(move || {
            handle.shutdown(QUIT_GRACE);
            app_exit.exit(0);
        });
    } else {
        app.exit(0);
    }
}

/// The opening window registered its listener: sends the current state.
#[tauri::command]
pub fn splash_ready(app: AppHandle) {
    emit_snapshot(&app);
}

/// Resizes the opening window when the details box opens or closes.
#[tauri::command]
pub fn splash_set_expanded(app: AppHandle, expanded: bool) {
    if let Some(window) = app.get_webview_window("splash") {
        let height = if expanded {
            SPLASH_HEIGHT_EXPANDED
        } else {
            SPLASH_HEIGHT
        };
        let _ = window.set_size(LogicalSize::new(SPLASH_WIDTH, height));
    }
}

/// Copies every masked line of the log to the clipboard through GTK (the
/// clipboard of the toolkit the window already links, no external program).
#[tauri::command]
pub fn splash_copy(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let text = state.lock_logger().clipboard_text();
    let (tx, rx) = std::sync::mpsc::channel();
    let handle = app.clone();
    handle
        .run_on_main_thread(move || {
            let _ = tx.send(clipboard::copy(&text));
        })
        .map_err(|error| error.to_string())?;
    match rx.recv_timeout(Duration::from_secs(5)) {
        Ok(result) => result,
        Err(_) => Err("The clipboard did not answer.".into()),
    }
}

/// Starts the pipeline again from the failure state. A hidden start that
/// failed becomes a normal start, so the main window is shown when it works.
#[tauri::command]
pub fn splash_retry(app: AppHandle) {
    let blocked = {
        let state = app.state::<AppState>();
        let mut inner = state.lock_inner();
        let blocked = inner.phase != Phase::Failed || inner.quitting;
        if !blocked {
            inner.hidden = false;
        }
        blocked
    };
    if blocked {
        return;
    }
    start_pipeline(app);
}

/// Close button of the opening window: the app ends with download and server.
#[tauri::command]
pub fn splash_close(app: AppHandle) {
    quit_app(&app);
}

/// Restarts the server and reloads the page of the main window (desktop only):
/// the home owner copies and verifies the chosen global folder at this start.
#[tauri::command]
pub fn restart_app(app: AppHandle) {
    let state = app.state::<AppState>();
    if state.lock_inner().quitting {
        return;
    }
    begin_pipeline(app, true);
}

/// Restarts the app at the page the main window is on now: keeps only the path
/// and query, stops the server in order as the tray "Restart" does and
/// relaunches the app, which reopens the main window at that page. Only the
/// main window of the app origin may call it.
#[tauri::command]
pub fn restart_app_at(view: WebviewWindow, app: AppHandle, path: String) -> Result<(), String> {
    if view.label() != "main" {
        return Err("Only the main window may restart the app".into());
    }
    let state = app.state::<AppState>();
    let (origin, quitting) = {
        let inner = state.lock_inner();
        (inner.origin.clone(), inner.quitting)
    };
    if quitting {
        return Ok(());
    }
    let origin = origin.ok_or_else(|| "The app page is not ready".to_string())?;
    let page_is_app = view
        .url()
        .map(|url| crate::window::is_app_origin(&url, &origin))
        .unwrap_or(false);
    if !page_is_app {
        return Err("Only the app page may restart the app".into());
    }
    let next = crate::window::in_app_path(&path)
        .ok_or_else(|| "The page path is not an app path".to_string())?;
    crate::window::store_return_page(&state.folders.return_page, &next)
        .map_err(|error| format!("Could not keep the page for the restart: {error}"))?;
    restart_instance(&app);
    Ok(())
}

/// What a `page_ready` report does to the main window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PageReadyOutcome {
    /// Show the main window and close the splash.
    Show,
    /// The start is hidden in the tray: close the splash and keep the window hidden.
    KeepHidden,
}

/// Longest the shell waits for `page_ready` after the page began to load.
const PAGE_READY_LIMIT: Duration = Duration::from_secs(10);

/// Whether this generation still has to show the main window once.
fn should_show_page(generation: u64, shown: u64) -> bool {
    generation != shown
}

/// Rules of a `page_ready` report: only the main window at the app origin, once for each start,
/// and a hidden start stays hidden.
fn page_ready_rules(
    window: &str,
    page_is_app: bool,
    hidden_start: bool,
    close_to_tray: bool,
    tray_present: bool,
) -> Result<PageReadyOutcome, &'static str> {
    if window != "main" {
        return Err("Only the main window may report ready");
    }
    if !page_is_app {
        return Err("Only the app page may report ready");
    }
    Ok(if tray::starts_hidden(hidden_start, close_to_tray, tray_present) {
        PageReadyOutcome::KeepHidden
    } else {
        PageReadyOutcome::Show
    })
}

/// Shows the main window and closes the splash once for each start generation.
fn show_main_window_once(app: &AppHandle, generation: u64) {
    let state = app.state::<AppState>();
    let outcome = {
        let mut inner = state.lock_inner();
        if inner.generation != generation || inner.cancel.load(Ordering::SeqCst) {
            return;
        }
        if !should_show_page(generation, inner.page_shown) {
            return;
        }
        let tray_present = state.tray_present();
        let outcome = match page_ready_rules(
            "main",
            true,
            inner.hidden,
            inner.close_to_tray,
            tray_present,
        ) {
            Ok(outcome) => outcome,
            Err(_) => return,
        };
        inner.page_shown = generation;
        outcome
    };
    if outcome == PageReadyOutcome::Show {
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.show();
            let _ = main.set_focus();
        }
    }
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.destroy();
    }
}

/// Shows the main window and closes the splash when `page_ready` does not arrive in the limit.
fn wait_page_ready(app: &AppHandle, generation: u64) {
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(PAGE_READY_LIMIT);
        let show = handle.clone();
        let _ = handle.run_on_main_thread(move || show_main_window_once(&show, generation));
    });
}

/// Reports that the page is painted and ready to be shown. Only the main window of the app origin
/// may call it; the shell then shows the window and closes the splash, unless the start is hidden.
#[tauri::command]
pub fn page_ready(view: WebviewWindow, app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let (origin, generation, hidden, close_to_tray) = {
        let inner = state.lock_inner();
        (
            inner.origin.clone(),
            inner.generation,
            inner.hidden,
            inner.close_to_tray,
        )
    };
    let origin = origin.ok_or_else(|| "The app page is not ready".to_string())?;
    let page_is_app = view
        .url()
        .map(|url| crate::window::is_app_origin(&url, &origin))
        .unwrap_or(false);
    page_ready_rules(
        view.label(),
        page_is_app,
        hidden,
        close_to_tray,
        state.tray_present(),
    )
    .map_err(str::to_string)?;
    show_main_window_once(&app, generation);
    Ok(())
}

/// Starts dragging the orb: the thread follows the root pointer until
/// `orb_drag_end`. Only the orb window may call it.
#[tauri::command]
pub fn orb_drag_start(
    window: WebviewWindow,
    app: AppHandle,
    x: f64,
    y: f64,
) -> Result<(), String> {
    if window.label() != "orb" {
        return Err("Only the orb window may be dragged".into());
    }
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    // `(x, y)` is where the press happened inside the window: the pointer at
    // the cross window keeps the window where it was grabbed, so the orb moves
    // exactly by the pointer distance from the press.
    let offset = (
        -(x * scale).round() as i32,
        -(y * scale).round() as i32,
    );
    let stop = Arc::new(AtomicBool::new(false));
    {
        let state = app.state::<AppState>();
        let mut inner = state.lock_inner();
        if let Some(old) = inner.drag.take() {
            old.stop.store(true, Ordering::SeqCst);
        }
        inner.drag = Some(DragState { stop: stop.clone() });
    }
    let drag_app = app.clone();
    std::thread::spawn(move || {
        use x11rb::connection::Connection;
        use x11rb::protocol::xproto::ConnectionExt;
        let Ok((conn, screen_num)) = x11rb::connect(None) else {
            return;
        };
        let Some(root) = conn.setup().roots.get(screen_num).map(|screen| screen.root) else {
            return;
        };
        while !stop.load(Ordering::SeqCst) {
            if let Ok(cookie) = conn.query_pointer(root) {
                if let Ok(reply) = cookie.reply() {
                    if let Some(win) = drag_app.get_webview_window("orb") {
                        let px = reply.root_x as i32 + offset.0;
                        let py = reply.root_y as i32 + offset.1;
                        let _ = win.set_position(PhysicalPosition::new(px, py));
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(16));
        }
    });
    Ok(())
}

/// Ends a drag of the orb and answers its final logical position.
#[tauri::command]
pub fn orb_drag_end(window: WebviewWindow, app: AppHandle) -> Result<serde_json::Value, String> {
    if window.label() != "orb" {
        return Err("Only the orb window may be dragged".into());
    }
    let state = app.state::<AppState>();
    if let Some(drag) = state.lock_inner().drag.take() {
        drag.stop.store(true, Ordering::SeqCst);
    }
    let position = window.outer_position().map_err(|error| error.to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    Ok(json!({
        "x": position.x as f64 / scale,
        "y": position.y as f64 / scale,
    }))
}

/// Resizes the orb window around its horizontal center, kept inside its
/// monitor (floating), or at its bottom-center place (docked). At the idle orb
/// width a floating window returns to its stored place; during a drag the
/// window place is left to the drag.
#[tauri::command]
pub fn orb_resize(window: WebviewWindow, app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    if window.label() != "orb" {
        return Err("Only the orb window may be resized".into());
    }
    if !width.is_finite() || !height.is_finite() {
        return Err("The orb size must be finite".into());
    }
    let width = width.clamp(ORB_SIZE, 320.0);
    let height = height.clamp(ORB_SIZE, 80.0);
    let previous = window.outer_position().ok();
    window
        .set_size(LogicalSize::new(width, height))
        .map_err(|error| error.to_string())?;
    let (display, old_width, dragging, config) = {
        let state = app.state::<AppState>();
        let mut inner = state.lock_inner();
        let old_width = inner.orb_size.0;
        inner.orb_size = (width, height);
        (inner.voice.display, old_width, inner.drag.is_some(), inner.voice.clone())
    };
    // A drag owns the window place: a resize that lands mid-drag must not move
    // the window out from under the pointer.
    if dragging {
        return Ok(());
    }
    if display == DisplayMode::Docked {
        let (monitors, primary) = orb_monitors(&app);
        let index = primary.unwrap_or(0).min(monitors.len().saturating_sub(1));
        if let Some(monitor) = monitors.get(index) {
            let (x, y) = orb::docked_position(width, height, monitor);
            let _ = window.set_position(LogicalPosition::new(x, y));
        }
    } else if let Some(previous) = previous {
        let scale = window.scale_factor().unwrap_or(1.0);
        let (monitors, primary) = orb_monitors(&app);
        let (x, y) = if width <= ORB_SIZE {
            // The idle orb returns to its stored place after a wider pill.
            orb::floating_position(&config, &monitors, primary)
        } else {
            orb::resize_position(
                previous.x as f64 / scale,
                previous.y as f64 / scale,
                old_width,
                width,
                &monitors,
                primary,
            )
        };
        let _ = window.set_position(LogicalPosition::new(x, y));
    }
    Ok(())
}

/// Reports the phase of the dictation to the shell; in `docked` display the
/// window is shown only while it is active.
#[tauri::command]
pub fn orb_phase(window: WebviewWindow, app: AppHandle, phase: String) -> Result<(), String> {
    if window.label() != "orb" {
        return Err("Only the orb window may report its phase".into());
    }
    let parsed = OrbPhase::parse(&phase);
    {
        let state = app.state::<AppState>();
        state.lock_inner().voice_phase = parsed;
    }
    orb_refresh(&app);
    Ok(())
}

/// Delivers a transcript to the program in front. Only the orb window may
/// call this; any other window is refused and nothing is pasted.
#[tauri::command]
pub fn dictation_deliver(
    window: WebviewWindow,
    app: AppHandle,
    text: String,
) -> Result<DeliveryResult, String> {
    if window.label() != "orb" {
        return Err("Only the orb window may deliver a dictation".into());
    }
    let state = app.state::<AppState>();
    let mut delivery = state
        .delivery
        .lock()
        .map_err(|_| "The delivery service is unavailable".to_string())?;
    Ok(delivery.deliver(&text))
}

/// Tells the panel whether the microphone is on, where the orb is and
/// whether the global key is taken. Only the panel window may call it.
#[tauri::command]
pub fn voice_state(window: WebviewWindow, app: AppHandle) -> Result<serde_json::Value, String> {
    if window.label() != "panel" {
        return Err("Only the panel window may ask the voice state".into());
    }
    let state = app.state::<AppState>();
    let inner = state.lock_inner();
    let display = match inner.voice.display {
        DisplayMode::Floating => "floating",
        DisplayMode::Docked => "docked",
    };
    let key_error = inner.hotkey.error();
    Ok(json!({
        "enabled": inner.voice.enabled,
        "shortcut": inner.voice.shortcut,
        "shortcutMode": inner.voice.shortcut_mode,
        "display": display,
        "opacity": inner.voice.opacity,
        "alwaysOnTop": inner.voice.always_on_top,
        "x": inner.voice.x,
        "y": inner.voice.y,
        "orbHidden": inner.orb_hidden,
        "keyTaken": key_error.is_some(),
        "keyError": key_error,
    }))
}

/// Shows or hides the orb for the rest of this app start; the key goes on
/// working. Only the panel window may call it.
#[tauri::command]
pub fn orb_show(window: WebviewWindow, app: AppHandle, visible: bool) -> Result<(), String> {
    if window.label() != "panel" {
        return Err("Only the panel window may show or hide the orb".into());
    }
    {
        let state = app.state::<AppState>();
        state.lock_inner().orb_hidden = !visible;
    }
    orb_refresh(&app);
    Ok(())
}

/// Returns the tray row the panel must open, once its page is ready.
#[tauri::command]
pub fn panel_ready(window: WebviewWindow, app: AppHandle) -> Result<Option<String>, String> {
    if window.label() != "panel" {
        return Err("Only the panel window may report ready".into());
    }
    let state = app.state::<AppState>();
    let row = state.lock_inner().panel_row.take();
    Ok(row)
}

/// Hides the panel (Escape or the footer button).
#[tauri::command]
pub fn panel_close(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    if window.label() != "panel" {
        return Err("Only the panel window may close the panel".into());
    }
    hide_panel_now(&app);
    Ok(())
}

/// Builds the state, the tray and the opening window, and starts the pipeline.
pub fn setup(
    app: &mut tauri::App,
    session_bus: bool,
    guard: Option<InstanceGuard>,
) -> Result<(), Box<dyn std::error::Error>> {
    let folders = Folders::system();
    folders.create_all()?;
    // The current folder is the app's work folder (door 2); downloads that
    // WebKit saves before a destination is chosen land there, never in the
    // folder the app was launched from.
    let _ = std::env::set_current_dir(&folders.work);
    let logger = match Logger::open(&folders.log, log::MAX_FILE_BYTES) {
        Ok(logger) => logger,
        Err(_) => Logger::open(&std::env::temp_dir().join("decaf-harness-desktop.log"), log::MAX_FILE_BYTES)?,
    };
    let resources = resolve_resources();
    let runtime = provision::read_runtime(&resources.runtime_json).ok();
    let layout = ProvisionLayout::from_folders(&folders);
    let locale_pt = locale_is_pt();
    let hidden_arg = std::env::args().any(|arg| arg == "--hidden");
    let prepares = provision::read_pack(&resources.pack)
        .map(|pack| !provision::is_complete(&layout.app, &layout.runtime, &pack.id))
        .unwrap_or(true);
    // A hidden start without preparation makes no opening window: it shows the
    // main window only after the first settings, or the failure if it fails.
    let silent_hidden_start = hidden_arg && !prepares;
    let exe = std::env::current_exe().ok();
    let tray_bus = if session_bus {
        bus::TrayBus::connect()
    } else {
        None
    };
    let state = AppState {
        folders: folders.clone(),
        resources,
        runtime,
        layout,
        logger: Mutex::new(logger),
        inner: Mutex::new(Inner {
            phase: Phase::Preparing,
            step: "preparing",
            progress: 0.0,
            locale_pt,
            close_to_tray: true,
            start_with_computer: false,
            settings_seen: false,
            tray_shown: false,
            prepares,
            hidden: hidden_arg,
            reason: String::new(),
            last_error: String::new(),
            server: None,
            cancel: Arc::new(AtomicBool::new(false)),
            generation: 0,
            page_shown: 0,
            pending_origin: None,
            quitting: false,
            origin: None,
            server_ready: false,
            voice: VoiceConfig::default(),
            voice_phase: OrbPhase::Idle,
            orb_hidden: false,
            orb_size: (ORB_SIZE, ORB_SIZE),
            hotkey: HotkeyManager::new(),
            drag: None,
            panel_visible: false,
            panel_blur_seq: 0,
            panel_row: None,
        }),
        session_bus,
        tray_bus,
        exe,
        guard,
        delivery: Mutex::new(Delivery::new()),
        tray_checks: Mutex::new(None),
    };
    app.manage(state);
    let handle = app.handle().clone();
    {
        let key_app = handle.clone();
        handle
            .state::<AppState>()
            .lock_inner()
            .hotkey
            .start_listener(move |action: KeyAction| {
                let _ = key_app.emit_to("orb", "voice-key", json!({"action": action.as_str()}));
            });
    }
    if session_bus {
        if handle.state::<AppState>().tray_present()
            && build_tray(&handle, locale_pt).is_ok()
        {
            handle.state::<AppState>().lock_inner().tray_shown = true;
        }
        start_tray_watch(handle.clone());
    }
    if !silent_hidden_start {
        build_splash_window(&handle, &folders)?;
    }
    start_pipeline(handle);
    Ok(())
}

/// Close of the main window: hide when close to tray is on and a tray host is
/// present now, else quit. The opening window's close ends the app.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::Focused(focused) = event {
        if window.label() == "panel" {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            if *focused {
                let mut inner = state.lock_inner();
                inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
            } else {
                let generation = {
                    let mut inner = state.lock_inner();
                    let visible = inner.panel_visible && !inner.quitting;
                    inner.panel_blur_seq = inner.panel_blur_seq.wrapping_add(1);
                    if visible {
                        Some(inner.panel_blur_seq)
                    } else {
                        None
                    }
                };
                if let Some(generation) = generation {
                    schedule_panel_hide(app, generation);
                }
            }
        }
        return;
    }
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.label() == "orb" || window.label() == "panel" {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            api.prevent_close();
            if state.lock_inner().quitting {
                return;
            }
            if window.label() == "panel" {
                hide_panel_now(app);
            } else {
                let _ = window.hide();
            }
            return;
        }
        if window.label() == "main" {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            api.prevent_close();
            if state.lock_inner().quitting {
                return;
            }
            let close_to_tray = state.lock_inner().close_to_tray;
            let tray_present = state.tray_present();
            if tray_present && !state.lock_inner().tray_shown {
                let locale_pt = state.lock_inner().locale_pt;
                if build_tray(app, locale_pt).is_ok() {
                    state.lock_inner().tray_shown = true;
                }
            }
            if tray::close_action(close_to_tray, tray_present) == CloseAction::Hide {
                let _ = window.hide();
            } else {
                quit_app(app);
            }
        } else if window.label() == "splash" {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            api.prevent_close();
            if state.lock_inner().quitting {
                return;
            }
            quit_app(app);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn page_ready_rules_refuse_other_window_and_origin_and_keep_hidden_starts_hidden() {
        assert!(page_ready_rules("splash", true, false, false, false).is_err());
        assert!(page_ready_rules("main", false, false, false, false).is_err());
        assert_eq!(
            page_ready_rules("main", true, false, false, false).unwrap(),
            PageReadyOutcome::Show
        );
        assert_eq!(
            page_ready_rules("main", true, true, true, true).unwrap(),
            PageReadyOutcome::KeepHidden
        );
        // A hidden start with close to tray off and no tray host is a normal start.
        assert_eq!(
            page_ready_rules("main", true, true, false, false).unwrap(),
            PageReadyOutcome::Show
        );
        // Once for each start generation.
        assert!(should_show_page(7, 0));
        assert!(!should_show_page(7, 7));
        assert!(should_show_page(8, 7));
    }

    #[test]
    fn close_to_tray_sends_the_window_cookie() {
        let client = reqwest::blocking::Client::builder().build().unwrap();
        let origin = Url::parse("http://127.0.0.1:43123").unwrap();
        let cookies = vec![
            Cookie::new("harness_session_abc", "session-token"),
            Cookie::new("other", "ignored"),
            Cookie::new("harness_session_def", "second-token"),
        ];
        let header = session_cookie_header(&cookies).expect("a session cookie header");
        assert_eq!(
            header,
            "harness_session_abc=session-token; harness_session_def=second-token"
        );
        assert_eq!(session_cookie_header(&[Cookie::new("other", "ignored")]), None);
        let request = close_to_tray_request(&client, &origin, true, Some(&header))
            .build()
            .unwrap();
        assert_eq!(request.method(), reqwest::Method::PUT);
        assert_eq!(
            request.url().as_str(),
            "http://127.0.0.1:43123/api/general-settings"
        );
        assert_eq!(request.headers().get("cookie").unwrap(), header.as_str());
        assert_eq!(
            request.headers().get("content-type").unwrap(),
            "application/json"
        );
        let without = close_to_tray_request(&client, &origin, false, None)
            .build()
            .unwrap();
        assert!(without.headers().get("cookie").is_none());
    }

    #[test]
    fn quit_grace_outlives_the_server_stop_limit() {
        let server_stop_limit = Duration::from_secs(SERVER_STOP_LIMIT_SECS);
        assert_eq!(server_stop_limit, Duration::from_secs(20));
        assert_eq!(QUIT_GRACE, Duration::from_secs(25));
        assert!(
            QUIT_GRACE > server_stop_limit,
            "the app must give the server longer than its own stop limit"
        );
    }

    #[test]
    fn first_main_window_size_fits_the_work_area() {
        assert_eq!(main_window_size(None), (1280.0, 900.0));
        assert_eq!(main_window_size(Some((1920, 1080, 1.0))), (1280.0, 900.0));
        assert_eq!(main_window_size(Some((3840, 2160, 2.0))), (1280.0, 900.0));
        assert_eq!(main_window_size(Some((1366, 768, 1.0))), (1280.0, 768.0));
        assert_eq!(main_window_size(Some((1280, 1024, 1.0))), (1280.0, 900.0));
        assert_eq!(main_window_size(Some((800, 600, 1.0))), (800.0, 600.0));
    }
}
