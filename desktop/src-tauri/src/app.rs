//! Wiring of the desktop shell: windows, tray, the pipeline from preparation
//! to the server, and the splash commands.
//!
//! The rules live in `log`, `linux`, `messages`, `provision`, `server`, `tray`,
//! `window` and `instance`; this module only connects them to Tauri and keeps
//! the state of the running app.

use crate::instance::InstanceGuard;
use crate::linux::folders::Folders;
use crate::linux::{autostart, bus, clipboard, environment, space};
use crate::log::{self, LogLine, Logger};
use crate::messages::localize_reason;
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
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::webview::{DownloadEvent, PermissionKind, PermissionResponse};
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Url, WebviewUrl, WebviewWindowBuilder, Window,
    WindowEvent,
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
    pending_origin: Option<Url>,
    quitting: bool,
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
            // A hidden start shows the main window only after this first
            // settings line (the real server prints ready before settings).
            let pending = state.lock_inner().pending_origin.take();
            if let Some(origin) = pending {
                if let Err(error) = open_main_window(app, origin) {
                    fail(app, generation, format!("Could not open the main window: {error}"));
                    return;
                }
                if let Some(splash) = app.get_webview_window("splash") {
                    let _ = splash.destroy();
                }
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
            if let Some(splash) = app.get_webview_window("splash") {
                let _ = splash.destroy();
            }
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
    let (hidden, close_to_tray) = {
        let inner = state.lock_inner();
        (inner.hidden, inner.close_to_tray)
    };
    let tray_present = state.tray_present();
    let hide = tray::starts_hidden(hidden, close_to_tray, tray_present);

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
        let load = origin.as_str().to_string();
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
    if !hide {
        let _ = window.show();
        let _ = window.set_focus();
    }
    Ok(())
}

fn build_tray(app: &AppHandle, locale_pt: bool) -> tauri::Result<()> {
    let (open_label, quit_label) = if locale_pt {
        ("Abrir", "Sair")
    } else {
        ("Open", "Quit")
    };
    let open_item = MenuItem::with_id(app, "open", open_label, true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", quit_label, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_item, &quit_item])?;
    let icon = Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Decaf Harness")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_any_window(app),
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
        inner.server.take()
    };
    crate::instance::mark_quitting(&state.folders);
    for label in ["main", "splash"] {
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
            pending_origin: None,
            quitting: false,
        }),
        session_bus,
        tray_bus,
        exe,
        guard,
    };
    app.manage(state);
    let handle = app.handle().clone();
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
    if let WindowEvent::CloseRequested { api, .. } = event {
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
