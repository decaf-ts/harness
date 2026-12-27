//! Wiring of the desktop shell: windows, tray, the pipeline from preparation
//! to the server, and the splash commands.
//!
//! The rules live in `log`, `provision`, `server`, `tray`, `window`, `linux`
//! and `instance`; this module only connects them to Tauri and keeps the state
//! of the running app.

use crate::linux::folders::Folders;
use crate::linux::{autostart, environment};
use crate::log::{self, Logger};
use crate::provision::{self, ProvisionEvent, ProvisionLayout, RuntimeConfig};
use crate::server::{self, ServerEvent, ServerHandle, ServerSpec};
use crate::tray::{self, CloseAction};
use crate::window::{self, NavDecision, Permission, PermissionAnswer};
use serde_json::json;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::{DownloadEvent, NewWindowResponse, PermissionKind, PermissionResponse};
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Url, WebviewUrl, WebviewWindowBuilder, Window,
    WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

const READY_TIMEOUT: Duration = Duration::from_secs(60);
const SPLASH_WIDTH: f64 = 440.0;
const SPLASH_HEIGHT: f64 = 300.0;
const SPLASH_HEIGHT_EXPANDED: f64 = 500.0;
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
/// executable (`staging`), or the `desktop/` folder of the repository.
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
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."));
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
    tray_present: bool,
    prepares: bool,
    reason: String,
    last_error: String,
    server: Option<ServerHandle>,
    cancel: Arc<AtomicBool>,
    generation: u64,
}

/// State of the running shell.
pub struct AppState {
    folders: Folders,
    resources: Resources,
    runtime: Option<RuntimeConfig>,
    layout: ProvisionLayout,
    logger: Mutex<Logger>,
    inner: Mutex<Inner>,
    hidden_arg: bool,
}

/// Locale of the system: Portuguese when the message locale says so.
fn locale_is_pt() -> bool {
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(value) = std::env::var(key) {
            if value.trim().is_empty() {
                continue;
            }
            return value.to_lowercase().starts_with("pt");
        }
    }
    false
}

/// Emits one event to the opening window.
fn emit_splash(app: &AppHandle, payload: serde_json::Value) {
    let _ = app.emit_to("splash", "splash-event", payload);
}

fn splash_step(app: &AppHandle, step: &'static str) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.inner.lock().unwrap();
        inner.step = step;
    }
    emit_splash(app, json!({"type": "step", "step": step}));
}

fn splash_progress(app: &AppHandle, value: f32) {
    let state = app.state::<AppState>();
    let clamped = {
        let mut inner = state.inner.lock().unwrap();
        let next = inner.progress.max(value.clamp(0.0, 1.0));
        if !inner.prepares {
            return;
        }
        inner.progress = next;
        next
    };
    emit_splash(app, json!({"type": "progress", "value": clamped}));
}

/// Sends one line through the log (masked once) to every reader.
fn push_log(app: &AppHandle, level: &str, text: &str) {
    let state = app.state::<AppState>();
    let line = {
        let mut logger = state.logger.lock().unwrap();
        logger.log(level, text)
    };
    emit_splash(app, json!({"type": "log", "lines": [line]}));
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
        let inner = state.inner.lock().unwrap();
        (
            inner.locale_pt,
            inner.prepares,
            inner.step,
            inner.progress,
            inner.phase,
            inner.reason.clone(),
        )
    };
    let lines = state.logger.lock().unwrap().lines();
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
    let inner = state.inner.lock().unwrap();
    inner.generation == generation && !inner.cancel.load(Ordering::SeqCst)
}

fn fail(app: &AppHandle, generation: u64, reason: String) {
    let state = app.state::<AppState>();
    {
        let mut inner = state.inner.lock().unwrap();
        if inner.generation != generation {
            return;
        }
        inner.phase = Phase::Failed;
        inner.reason = reason.clone();
        inner.step = "preparing";
    }
    let already_logged = {
        let logger = state.logger.lock().unwrap();
        logger.lines().last().map(|line| line.text == reason).unwrap_or(false)
    };
    if !already_logged {
        push_log(app, "error", &reason);
    }
    if app.get_webview_window("splash").is_none() {
        let folders = state.folders.clone();
        let _ = build_splash_window(app, &folders);
    }
    emit_splash(app, json!({"type": "failed", "reason": reason}));
}

fn start_pipeline(app: AppHandle) {
    let state = app.state::<AppState>();
    let (generation, prepares) = {
        let mut inner = state.inner.lock().unwrap();
        if let Some(mut handle) = inner.server.take() {
            handle.shutdown(Duration::from_secs(2));
        }
        inner.generation += 1;
        let generation = inner.generation;
        inner.phase = Phase::Preparing;
        inner.step = "preparing";
        inner.progress = 0.0;
        inner.reason.clear();
        inner.last_error.clear();
        inner.cancel = Arc::new(AtomicBool::new(false));
        let prepares = provision::read_pack(&state.resources.pack)
            .map(|pack| !provision::is_complete(&state.layout.app, &pack.id))
            .unwrap_or(true);
        inner.prepares = prepares;
        (generation, prepares)
    };
    let locale_pt = state.inner.lock().unwrap().locale_pt;
    emit_splash(
        &app,
        json!({
            "type": "start",
            "locale": if locale_pt { "pt" } else { "en" },
            "prepares": prepares,
        }),
    );
    let thread_app = app.clone();
    std::thread::spawn(move || {
        run_pipeline(thread_app, generation);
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
    let cancel = state.inner.lock().unwrap().cancel.clone();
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
                ProvisionEvent::Log(line) => push_log(&app_events, log::level_for(&line), &line),
            }
        };
        let result = provision::prepare(
            &state.layout,
            &state.resources.pack,
            &runtime,
            &mut on_event,
            &|path| provision::free_bytes(path),
            &cancel,
        );
        match result {
            Ok(prepared) => prepared,
            Err(error) => {
                if error.0 == "Cancelled" {
                    return;
                }
                let stem = provision::node_stem(&runtime.node);
                if let Some(older) =
                    provision::fallback_current(&state.layout, &pack.id, &pack.version, &stem)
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
    let spec = ServerSpec {
        program: prepared.node_bin.join("node"),
        args: vec![prepared.start_script.display().to_string()],
        env: server_env,
        cwd: state.folders.work.clone(),
        ready_timeout: READY_TIMEOUT,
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
        let mut inner = state.inner.lock().unwrap();
        if inner.generation != generation || inner.cancel.load(Ordering::SeqCst) {
            drop(inner);
            let mut handle = handle;
            handle.shutdown(Duration::from_secs(2));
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
            {
                let mut inner = state.inner.lock().unwrap();
                inner.close_to_tray = close_to_tray;
                inner.start_with_computer = start_with_computer;
            }
            let folders = state.folders.clone();
            match std::env::current_exe() {
                Ok(exe) => {
                    if let Err(error) = autostart::apply(&folders, &exe, start_with_computer) {
                        push_log(
                            app,
                            "error",
                            &format!("Could not update the start with the computer entry: {error}"),
                        );
                    }
                }
                Err(error) => {
                    push_log(
                        app,
                        "error",
                        &format!("Could not find the program for the autostart entry: {error}"),
                    );
                }
            }
        }
        ServerEvent::Stderr(line) => {
            {
                let mut inner = state.inner.lock().unwrap();
                inner.last_error = line.clone();
            }
            push_log(app, log::level_for(&line), &line);
        }
        ServerEvent::Stdout(line) => push_log(app, "info", &line),
        ServerEvent::Ready(port) => {
            let origin = match Url::parse(&format!("http://127.0.0.1:{port}")) {
                Ok(origin) => origin,
                Err(error) => {
                    fail(app, generation, format!("Bad server port {port}: {error}"));
                    return;
                }
            };
            {
                let mut inner = state.inner.lock().unwrap();
                inner.phase = Phase::Open;
                inner.step = "opening";
            }
            splash_step(app, "opening");
            splash_progress(app, 1.0);
            let _ = provision::mark_current(&state.layout, prepared_id);
            provision::remove_older(&state.layout, prepared_id);
            if let Err(error) = open_main_window(app, origin) {
                fail(app, generation, format!("Could not open the main window: {error}"));
                return;
            }
            if let Some(splash) = app.get_webview_window("splash") {
                let _ = splash.destroy();
            }
        }
        ServerEvent::EndedBeforeReady { code } => {
            let last = state.inner.lock().unwrap().last_error.clone();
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
            let last = state.inner.lock().unwrap().last_error.clone();
            let reason = if last.is_empty() {
                "The server did not answer in 60 s.".to_string()
            } else {
                format!("The server did not answer in 60 s: {last}")
            };
            fail(app, generation, reason);
        }
        ServerEvent::Ended { code } => {
            let (phase, last) = {
                let mut inner = state.inner.lock().unwrap();
                inner.server = None;
                (inner.phase, inner.last_error.clone())
            };
            if phase != Phase::Open {
                return;
            }
            let reason = if !last.is_empty() {
                format!("The server ended: {last}")
            } else {
                match code {
                    Some(code) => format!("The server ended (code {code})."),
                    None => "The server ended.".to_string(),
                }
            };
            {
                let mut inner = state.inner.lock().unwrap();
                inner.phase = Phase::Failed;
                inner.reason = reason.clone();
                inner.prepares = false;
                inner.progress = 0.0;
                inner.step = "preparing";
            }
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.destroy();
            }
            push_log(app, "error", &reason);
            let folders = state.folders.clone();
            let _ = build_splash_window(app, &folders);
            if let Some(splash) = app.get_webview_window("splash") {
                let _ = splash.show();
                emit_snapshot(app);
            }
        }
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
    let (hidden_arg, close_to_tray, tray_present) = {
        let inner = state.inner.lock().unwrap();
        (state.hidden_arg, inner.close_to_tray, inner.tray_present)
    };
    let hide = tray::starts_hidden(hidden_arg, close_to_tray, tray_present);

    let origin_nav = origin.clone();
    let origin_new = origin.clone();
    let origin_perm = origin.clone();
    let opener_nav = app.clone();
    let opener_new = app.clone();
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(origin.clone()))
        .title("Decaf Harness")
        .inner_size(1280.0, 800.0)
        .min_inner_size(640.0, 480.0)
        .center()
        .visible(false)
        .background_color(PAGE_DARK)
        .data_directory(folders.webview.clone())
        .on_navigation(move |url| match window::navigation_decision(url, &origin_nav) {
            NavDecision::Allow => true,
            NavDecision::OpenExternal => {
                let _ = opener_nav.opener().open_url(url.as_str(), None::<&str>);
                false
            }
            NavDecision::Block => false,
        })
        .on_new_window(move |url, _features| match window::navigation_decision(&url, &origin_new) {
            NavDecision::Allow => NewWindowResponse::Allow,
            NavDecision::OpenExternal => {
                let _ = opener_new.opener().open_url(url.as_str(), None::<&str>);
                NewWindowResponse::Deny
            }
            NavDecision::Block => NewWindowResponse::Deny,
        })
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
    TrayIconBuilder::with_id("decaf-harness")
        .icon(icon)
        .tooltip("Decaf Harness")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_any_window(app),
            "quit" => quit_app(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_any_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// Shows the window the app already has: the main one when open, else the
/// opening one.
pub fn show_any_window(app: &AppHandle) {
    let target = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("splash"));
    if let Some(window) = target {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Ends the app with its server.
pub fn quit_app(app: &AppHandle) {
    let handle = {
        let state = app.state::<AppState>();
        let mut inner = state.inner.lock().unwrap();
        inner.cancel.store(true, Ordering::SeqCst);
        inner.server.take()
    };
    if let Some(mut handle) = handle {
        handle.close_input();
        let app_exit = app.clone();
        std::thread::spawn(move || {
            handle.shutdown(Duration::from_secs(3));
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

/// Copies every masked line of the log to the clipboard.
#[tauri::command]
pub fn splash_copy(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let text = state.logger.lock().unwrap().clipboard_text();
    copy_to_clipboard(&text)
}

/// Starts the pipeline again from the failure state.
#[tauri::command]
pub fn splash_retry(app: AppHandle) {
    let blocked = {
        let state = app.state::<AppState>();
        let inner = state.inner.lock().unwrap();
        inner.phase != Phase::Failed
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

fn copy_to_clipboard(text: &str) -> Result<(), String> {
    let attempt = |program: &str, args: &[&str]| -> Result<(), String> {
        let mut command = std::process::Command::new(program);
        command
            .args(args)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        let mut child = command.spawn().map_err(|error| error.to_string())?;
        if let Some(mut stdin) = child.stdin.take() {
            use std::io::Write as _;
            stdin.write_all(text.as_bytes()).map_err(|error| error.to_string())?;
        }
        let status = child.wait().map_err(|error| error.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err(format!("{program} ended with an error"))
        }
    };
    if std::env::var_os("WAYLAND_DISPLAY").is_some() && attempt("wl-copy", &[]).is_ok() {
        return Ok(());
    }
    if std::env::var_os("DISPLAY").is_some()
        && attempt("xclip", &["-selection", "clipboard"]).is_ok()
    {
        return Ok(());
    }
    if attempt("wl-copy", &[]).is_ok() {
        return Ok(());
    }
    Err("No clipboard program is available".into())
}

/// Builds the state, the tray and the opening window, and starts the pipeline.
pub fn setup(app: &mut tauri::App, session_bus: bool) -> Result<(), Box<dyn std::error::Error>> {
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
    let tray_present = session_bus && tray::tray_present();
    let hidden_arg = std::env::args().any(|arg| arg == "--hidden");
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
            tray_present,
            prepares: true,
            reason: String::new(),
            last_error: String::new(),
            server: None,
            cancel: Arc::new(AtomicBool::new(false)),
            generation: 0,
        }),
        hidden_arg,
    };
    app.manage(state);
    let handle = app.handle().clone();
    if tray_present {
        let _ = build_tray(&handle, locale_pt);
    }
    build_splash_window(&handle, &folders)?;
    start_pipeline(handle);
    Ok(())
}

/// Close of the main window: hide when close to tray is on and a tray is
/// present, else quit. The opening window's close ends the app.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.label() == "main" {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            let (close_to_tray, tray_present) = {
                let inner = state.inner.lock().unwrap();
                (inner.close_to_tray, inner.tray_present)
            };
            api.prevent_close();
            if tray::close_action(close_to_tray, tray_present) == CloseAction::Hide {
                let _ = window.hide();
            } else {
                quit_app(app);
            }
        } else if window.label() == "splash" {
            api.prevent_close();
            quit_app(window.app_handle());
        }
    }
}
