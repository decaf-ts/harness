//! First start and new versions (criteria 15 to 20, 41).
//!
//! When `app/<id>` is not complete: check the free space, download the pinned
//! Node, verify its SHA-256, copy the pack into a staging folder, run `npm ci`
//! with the packed lock and only then rename the folder to its final name.
//! Leftovers of an interrupted start are removed first; the npm cache keeps
//! what was already downloaded.
//!
//! The rules live here with the side effects behind plain arguments (the HTTP
//! address from the runtime config, the free-space probe, the event sink) so a
//! test drives the whole sequence against a local server and a fake archive.

use crate::linux::folders::Folders;
use crate::linux::process::dies_with_parent;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

/// Free space the first start asks for before downloading anything.
pub const MIN_FREE_BYTES: u64 = 1_000_000_000;

/// Runtime pins read from `desktop/runtime.json` (door 4 and 8).
#[derive(Debug, Clone, Deserialize)]
pub struct RuntimeConfig {
    /// Pinned Node distribution.
    pub node: NodeRuntime,
    /// Arguments of `npm ci`.
    #[serde(default)]
    pub npm: NpmRuntime,
}

/// Pinned Node archive.
#[derive(Debug, Clone, Deserialize)]
pub struct NodeRuntime {
    /// Node version, e.g. `24.24.0`.
    pub version: String,
    /// Platform tag, e.g. `linux-x64`.
    #[serde(default)]
    pub platform: String,
    /// Download address.
    pub url: String,
    /// Archive file name.
    pub file: String,
    /// SHA-256 of the archive, lowercase hex.
    pub sha256: String,
}

/// Arguments of `npm ci`.
#[derive(Debug, Clone, Deserialize)]
pub struct NpmRuntime {
    /// Command line after the npm program, e.g. `["ci", "--omit=dev", ...]`.
    #[serde(rename = "ciArgs", default = "default_ci_args")]
    pub ci_args: Vec<String>,
}

impl Default for NpmRuntime {
    fn default() -> Self {
        Self {
            ci_args: default_ci_args(),
        }
    }
}

fn default_ci_args() -> Vec<String> {
    ["ci", "--omit=dev", "--omit=optional", "--ignore-scripts"]
        .iter()
        .map(|value| value.to_string())
        .collect()
}

/// Reads `runtime.json`.
pub fn read_runtime(path: &Path) -> Result<RuntimeConfig, ProvisionError> {
    let text = fs::read_to_string(path)
        .map_err(|error| ProvisionError(format!("Cannot read {}: {error}", path.display())))?;
    serde_json::from_str(&text)
        .map_err(|error| ProvisionError(format!("Cannot read {}: {error}", path.display())))
}

/// `pack/pack.json`.
#[derive(Debug, Clone, Deserialize)]
pub struct PackInfo {
    /// Content id of the pack.
    pub id: String,
    /// Version of the harness in the pack.
    #[serde(default)]
    pub version: String,
}

/// Reads `pack/pack.json`.
pub fn read_pack(pack_dir: &Path) -> Result<PackInfo, ProvisionError> {
    let path = pack_dir.join("pack.json");
    let text = fs::read_to_string(&path)
        .map_err(|error| ProvisionError(format!("Cannot read {}: {error}", path.display())))?;
    serde_json::from_str(&text)
        .map_err(|error| ProvisionError(format!("Cannot read {}: {error}", path.display())))
}

/// Error of the preparation, already worded for the opening window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProvisionError(pub String);

impl std::fmt::Display for ProvisionError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl std::error::Error for ProvisionError {}

/// The folders the preparation writes into.
#[derive(Debug, Clone)]
pub struct ProvisionLayout {
    /// Data root, where the free space is measured.
    pub data_root: PathBuf,
    /// `app/`, one folder per pack id.
    pub app: PathBuf,
    /// `runtime/`, the unpacked Node.
    pub runtime: PathBuf,
    /// npm cache (`cache/npm`).
    pub npm_cache: PathBuf,
    /// Kept downloads (`cache/downloads`).
    pub downloads: PathBuf,
    /// `app/current`.
    pub current_file: PathBuf,
}

impl ProvisionLayout {
    /// Builds the layout from the folders of door 2.
    pub fn from_folders(folders: &Folders) -> Self {
        let data_root = folders
            .app
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| folders.app.clone());
        Self {
            data_root,
            app: folders.app.clone(),
            runtime: folders.runtime.clone(),
            npm_cache: folders.npm.clone(),
            downloads: folders.downloads.clone(),
            current_file: folders.app.join("current"),
        }
    }
}

/// Events the preparation sends to the opening window.
#[derive(Debug, Clone, PartialEq)]
pub enum ProvisionEvent {
    /// One of the five step names, lowered: `preparing`, `node`, `packages`,
    /// `server`, `opening`.
    Step(&'static str),
    /// Progress between 0 and 1.
    Progress(f32),
    /// One line of output for the log.
    Log(String),
}

/// Name of the file inside `app/<id>` that records which Node folder of
/// `runtime/` that code uses.
pub const NODE_MARKER: &str = ".node-runtime";

/// Time the installation of packages may take before it is stopped.
pub const NPM_TIMEOUT: Duration = Duration::from_secs(600);

/// The prepared code, ready to start.
#[derive(Debug, Clone)]
pub struct Prepared {
    /// Pack id of the code in `code_dir`.
    pub id: String,
    /// Version of the harness in the pack.
    pub version: String,
    /// `app/<id>`.
    pub code_dir: PathBuf,
    /// `app/<id>/server`.
    pub server_dir: PathBuf,
    /// `app/<id>/server/start.mjs`.
    pub start_script: PathBuf,
    /// `bin` folder of the app's Node.
    pub node_bin: PathBuf,
    /// `runtime/<node stem>` folder of the app's Node.
    pub node_root: PathBuf,
    /// Whether this start did the preparation (progress bar).
    pub prepared: bool,
}

/// The Node folder name recorded in `app/<id>`, when it is there.
pub fn node_marker(app: &Path, id: &str) -> Option<String> {
    fs::read_to_string(app.join(id).join(NODE_MARKER))
        .ok()
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty())
}

/// Whether `app/<id>` is complete: its server start file, the recorded Node
/// folder name, and that Node binary present in `runtime`.
pub fn is_complete(app: &Path, runtime: &Path, id: &str) -> bool {
    let dir = app.join(id);
    if !dir.join("server").join("start.mjs").is_file() {
        return false;
    }
    match node_marker(app, id) {
        Some(stem) => runtime.join(stem).join("bin").join("node").is_file(),
        None => false,
    }
}

/// Id written in `app/current`, the version that last answered.
pub fn current_id(layout: &ProvisionLayout) -> Option<String> {
    fs::read_to_string(&layout.current_file)
        .ok()
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty())
}

/// Writes the id that last answered into `app/current`.
pub fn mark_current(layout: &ProvisionLayout, id: &str) -> io::Result<()> {
    fs::create_dir_all(&layout.app)?;
    let temp = layout.app.join(format!(".current-{}", std::process::id()));
    fs::write(&temp, format!("{id}\n"))?;
    fs::rename(&temp, &layout.current_file)
}

/// Removes the code folders other than `keep_id`, after the new one answered.
///
/// An older folder is first renamed to a hidden `.removing-*` name in the same
/// call, so the code that answered disappears at once and `app/current` never
/// names a version beside a stale folder; the large delete runs behind a
/// thread and a hidden leftover is removed at the next start.
pub fn remove_older(layout: &ProvisionLayout, keep_id: &str) {
    let Ok(entries) = fs::read_dir(&layout.app) else {
        return;
    };
    let mut trash: Vec<PathBuf> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            if name.starts_with(".removing-") && entry.path().is_dir() {
                trash.push(entry.path());
            }
            continue;
        }
        if name == "current" || name == keep_id {
            continue;
        }
        let path = entry.path();
        if path.is_dir() {
            let hidden = layout
                .app
                .join(format!(".removing-{}-{}", name, std::process::id()));
            if fs::rename(&path, &hidden).is_ok() {
                trash.push(hidden);
            } else {
                let _ = fs::remove_dir_all(&path);
            }
        }
    }
    if trash.is_empty() {
        return;
    }
    if std::thread::Builder::new()
        .name("remove-older".into())
        .spawn(move || {
            for path in trash {
                let _ = fs::remove_dir_all(path);
            }
        })
        .is_err()
    {
        // The thread could not start: the hidden folders stay for the next start.
    }
}

/// The complete folder of the previous version (`app/current`), used when a
/// new version cannot be prepared. It keeps the Node folder recorded inside
/// that folder when it was prepared, never the Node of the failed new version.
pub fn fallback_current(layout: &ProvisionLayout, failed_id: &str, version: &str) -> Option<Prepared> {
    let id = current_id(layout)?;
    if id == failed_id || !is_complete(&layout.app, &layout.runtime, &id) {
        return None;
    }
    let stem = node_marker(&layout.app, &id)?;
    let code_dir = layout.app.join(&id);
    Some(prepared_at(
        layout,
        &id,
        version.to_string(),
        code_dir,
        false,
        &stem,
    ))
}

/// Removes Node folders of `runtime/` and Node archives of `downloads/` that no
/// kept code uses. `keep_id` is the code that answered.
pub fn remove_unused_nodes(layout: &ProvisionLayout, keep_id: &str) {
    let Some(stem) = node_marker(&layout.app, keep_id) else {
        return;
    };
    if let Ok(entries) = fs::read_dir(&layout.runtime) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name != stem {
                let path = entry.path();
                if path.is_dir() {
                    let _ = fs::remove_dir_all(path);
                } else {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }
    let keep_archive = format!("{stem}.tar.xz");
    if let Ok(entries) = fs::read_dir(&layout.downloads) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name != keep_archive && name.ends_with(".tar.xz") {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

/// Folder name of the unpacked Node archive, e.g. `node-v24.24.0-linux-x64`.
pub fn node_stem(node: &NodeRuntime) -> String {
    node.file
        .strip_suffix(".tar.xz")
        .unwrap_or(&node.file)
        .to_string()
}

fn prepared_at(
    layout: &ProvisionLayout,
    id: &str,
    version: String,
    code_dir: PathBuf,
    prepared: bool,
    node_stem: &str,
) -> Prepared {
    let server_dir = code_dir.join("server");
    let node_root = layout.runtime.join(node_stem);
    let node_bin = node_root.join("bin");
    Prepared {
        id: id.to_string(),
        version,
        start_script: server_dir.join("start.mjs"),
        server_dir,
        code_dir,
        node_bin,
        node_root,
        prepared,
    }
}

fn sha256_file(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let source = entry.path();
        let target = to.join(entry.file_name());
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            let link = fs::read_link(&source)?;
            crate::linux::file::symlink(&link, &target)?;
        } else if file_type.is_dir() {
            copy_dir(&source, &target)?;
        } else {
            fs::copy(&source, &target)?;
            crate::linux::file::copy_mode(&source, &target)?;
        }
    }
    Ok(())
}

fn last_line(text: &str) -> String {
    text.lines()
        .rev()
        .find(|line| !line.trim().is_empty())
        .unwrap_or("")
        .trim()
        .to_string()
}

/// Prepares the packed code for its first start, or returns the folder that
/// is already complete.
///
/// `events` receives the steps, the progress and the output lines; `free_space`
/// is asked before the first request; `cancel` stops the work when the person
/// closes the window.
pub fn prepare(
    layout: &ProvisionLayout,
    pack_dir: &Path,
    runtime: &RuntimeConfig,
    events: &mut dyn FnMut(ProvisionEvent),
    free_space: &dyn Fn(&Path) -> u64,
    cancel: &AtomicBool,
) -> Result<Prepared, ProvisionError> {
    events(ProvisionEvent::Step("preparing"));
    let pack = read_pack(pack_dir)?;
    let final_dir = layout.app.join(&pack.id);
    let stem = node_stem(&runtime.node);
    if is_complete(&layout.app, &layout.runtime, &pack.id) {
        let recorded = node_marker(&layout.app, &pack.id).unwrap_or_else(|| stem.clone());
        return Ok(prepared_at(
            layout,
            &pack.id,
            pack.version,
            final_dir,
            false,
            &recorded,
        ));
    }

    // Leftovers of an earlier start that ended mid-way.
    if let Ok(entries) = fs::read_dir(&layout.app) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with(".staging-") || name.starts_with(".removing-") {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
    }
    if let Ok(entries) = fs::read_dir(&layout.downloads) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.ends_with(".part") {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
    if let Ok(entries) = fs::read_dir(&layout.runtime) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.ends_with(".staging") {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
    }

    // Space first: before any request.
    let available = free_space(&layout.data_root);
    if available < MIN_FREE_BYTES {
        return Err(ProvisionError(format!(
            "The first start needs at least 1 GB of free space in {} (only {} MB free).",
            layout.data_root.display(),
            available / 1_000_000
        )));
    }

    events(ProvisionEvent::Step("node"));
    events(ProvisionEvent::Progress(0.05));

    fs::create_dir_all(&layout.downloads)
        .map_err(|error| ProvisionError(format!("Cannot create the downloads folder: {error}")))?;
    fs::create_dir_all(&layout.runtime)
        .map_err(|error| ProvisionError(format!("Cannot create the runtime folder: {error}")))?;
    fs::create_dir_all(&layout.app)
        .map_err(|error| ProvisionError(format!("Cannot create the app folder: {error}")))?;

    let archive = layout.downloads.join(&runtime.node.file);
    let expected = runtime.node.sha256.to_ascii_lowercase();
    let mut have_archive = false;
    if archive.exists() {
        if sha256_file(&archive).map(|sum| sum == expected).unwrap_or(false) {
            have_archive = true;
        } else {
            let _ = fs::remove_file(&archive);
        }
    }
    if !have_archive {
        download(
            &runtime.node.url,
            &archive,
            &runtime.node.file,
            events,
            cancel,
        )
        .map_err(ProvisionError)?;
    } else {
        events(ProvisionEvent::Progress(0.5));
    }

    if cancel.load(Ordering::SeqCst) {
        return Err(ProvisionError("Cancelled".into()));
    }

    let actual = sha256_file(&archive)
        .map_err(|error| ProvisionError(format!("Cannot read the Node archive to check its checksum: {error}")))?;
    if actual != expected {
        let _ = fs::remove_file(&archive);
        return Err(ProvisionError(format!(
            "The Node archive failed the checksum check (expected {expected}, got {actual}); the file was deleted."
        )));
    }

    let node_root = layout.runtime.join(&stem);
    let node_bin = node_root.join("bin");
    if !node_bin.join("node").is_file() {
        let staging_parent = layout.runtime.join(format!("{stem}.staging"));
        let _ = fs::remove_dir_all(&staging_parent);
        fs::create_dir_all(&staging_parent)
            .map_err(|error| ProvisionError(format!("Cannot create the runtime staging folder: {error}")))?;
        let mut command = Command::new("tar");
        command
            .arg("-xJf")
            .arg(&archive)
            .arg("-C")
            .arg(&staging_parent);
        dies_with_parent(&mut command);
        let output = command
            .stdin(Stdio::null())
            .output()
            .map_err(|error| ProvisionError(format!("Could not unpack Node: {error}")))?;
        if !output.status.success() {
            let _ = fs::remove_dir_all(&staging_parent);
            return Err(ProvisionError(format!(
                "Could not unpack Node: {}",
                last_line(&String::from_utf8_lossy(&output.stderr))
            )));
        }
        let inner = staging_parent.join(&stem);
        if !inner.join("bin/node").is_file() {
            let _ = fs::remove_dir_all(&staging_parent);
            return Err(ProvisionError(format!(
                "The Node archive does not contain {}",
                inner.join("bin/node").display()
            )));
        }
        let _ = fs::remove_dir_all(&node_root);
        fs::rename(&inner, &node_root).map_err(|error| {
            ProvisionError(format!("Cannot move the unpacked Node into place: {error}"))
        })?;
        let _ = fs::remove_dir_all(&staging_parent);
    }
    events(ProvisionEvent::Progress(0.5));

    if cancel.load(Ordering::SeqCst) {
        return Err(ProvisionError("Cancelled".into()));
    }

    events(ProvisionEvent::Step("packages"));
    let staging = layout
        .app
        .join(format!(".staging-{}-{}", pack.id, std::process::id()));
    let _ = fs::remove_dir_all(&staging);
    if let Err(error) = copy_dir(pack_dir, &staging) {
        let _ = fs::remove_dir_all(&staging);
        return Err(ProvisionError(format!("Cannot copy the pack into place: {error}")));
    }

    let server_staging = staging.join("server");
    let npm_program = node_bin.join("npm");
    events(ProvisionEvent::Progress(0.6));
    if let Err(error) = run_npm(
        &npm_program,
        &runtime.npm.ci_args,
        &server_staging,
        &node_bin,
        &layout.npm_cache,
        events,
        cancel,
    ) {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    events(ProvisionEvent::Progress(0.9));

    if cancel.load(Ordering::SeqCst) {
        let _ = fs::remove_dir_all(&staging);
        return Err(ProvisionError("Cancelled".into()));
    }

    fs::write(staging.join(NODE_MARKER), format!("{stem}\n"))
        .map_err(|error| ProvisionError(format!("Cannot record the Node folder of the pack: {error}")))?;

    // A damaged folder of the same pack id is replaced only once the new copy
    // is complete in staging.
    if final_dir.exists() && !is_complete(&layout.app, &layout.runtime, &pack.id) {
        let _ = fs::remove_dir_all(&final_dir);
    }
    match fs::rename(&staging, &final_dir) {
        Ok(()) => {}
        Err(error) => {
            let _ = fs::remove_dir_all(&staging);
            if !is_complete(&layout.app, &layout.runtime, &pack.id) {
                return Err(ProvisionError(format!(
                    "Cannot give the prepared folder its final name: {error}"
                )));
            }
        }
    }

    Ok(prepared_at(
        layout,
        &pack.id,
        pack.version,
        final_dir,
        true,
        &stem,
    ))
}

struct NpmState {
    error_lines: Vec<String>,
    last_line: Option<String>,
    network: bool,
    code: Option<String>,
}

const NETWORK_CODES: [&str; 12] = [
    "ECONNREFUSED",
    "ENOTFOUND",
    "EAI_AGAIN",
    "EAI_FAIL",
    "ETIMEDOUT",
    "ECONNRESET",
    "ECONNABORTED",
    "EHOSTUNREACH",
    "EHOSTDOWN",
    "ENETUNREACH",
    "ENETDOWN",
    "ERR_SOCKET_TIMEOUT",
];

fn process_npm_line(state: &mut NpmState, line: &str, events: &mut dyn FnMut(ProvisionEvent)) {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return;
    }
    events(ProvisionEvent::Log(trimmed.to_string()));
    let lower = trimmed.to_ascii_lowercase();
    if NETWORK_CODES.iter().any(|code| lower.contains(&code.to_ascii_lowercase())) {
        state.network = true;
    }
    let boilerplate = lower.contains("a complete log of this run")
        || lower.contains("log files were not related")
        || lower.contains("for a full report");
    let error_text = trimmed
        .strip_prefix("npm error ")
        .or_else(|| trimmed.strip_prefix("npm ERR! "))
        .map(str::trim);
    if let Some(rest) = error_text {
        if let Some(code) = rest.strip_prefix("code ") {
            state.code = Some(code.trim().to_string());
        }
        if !boilerplate && state.error_lines.len() < 4 {
            state.error_lines.push(rest.to_string());
        }
    }
    if !boilerplate {
        state.last_line = Some(trimmed.to_string());
    }
}

impl NpmState {
    fn detail(&self, code: Option<i32>) -> String {
        if !self.error_lines.is_empty() {
            let joined = self.error_lines.join("; ");
            if joined.chars().count() > 500 {
                let mut short: String = joined.chars().take(497).collect();
                short.push_str("...");
                return short;
            }
            return joined;
        }
        if let Some(line) = &self.last_line {
            return line.clone();
        }
        match code {
            Some(code) => format!("npm ended with code {code}"),
            None => "npm ended without a message".into(),
        }
    }
}

fn run_npm(
    program: &Path,
    args: &[String],
    cwd: &Path,
    node_bin: &Path,
    npm_cache: &Path,
    events: &mut dyn FnMut(ProvisionEvent),
    cancel: &AtomicBool,
) -> Result<(), ProvisionError> {
    let mut npm = Command::new(program);
    npm.args(args).current_dir(cwd);
    let mut npm_path = node_bin.display().to_string();
    if let Some(existing) = std::env::var_os("PATH") {
        npm_path.push(':');
        npm_path.push_str(&existing.to_string_lossy());
    }
    npm.env("PATH", &npm_path)
        .env("npm_config_cache", npm_cache)
        .env("npm_config_update_notifier", "false")
        .env("npm_config_fund", "false")
        .env("npm_config_audit", "false");
    dies_with_parent(&mut npm);
    let mut child = npm
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| {
            ProvisionError(format!(
                "Installing packages for the first start failed: cannot run npm ({error})."
            ))
        })?;
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    let mut readers = Vec::new();
    if let Some(stderr) = child.stderr.take() {
        let tx = tx.clone();
        readers.push(std::thread::spawn(move || {
            let mut reader = BufReader::new(stderr);
            let mut bytes = Vec::new();
            loop {
                bytes.clear();
                match reader.read_until(b'\n', &mut bytes) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        let line = String::from_utf8_lossy(&bytes)
                            .trim_end_matches(['\n', '\r'])
                            .to_string();
                        if tx.send(line).is_err() {
                            break;
                        }
                    }
                }
            }
        }));
    }
    if let Some(stdout) = child.stdout.take() {
        let tx = tx.clone();
        readers.push(std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut bytes = Vec::new();
            loop {
                bytes.clear();
                match reader.read_until(b'\n', &mut bytes) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        let line = String::from_utf8_lossy(&bytes)
                            .trim_end_matches(['\n', '\r'])
                            .to_string();
                        if tx.send(line).is_err() {
                            break;
                        }
                    }
                }
            }
        }));
    }
    drop(tx);
    let mut state = NpmState {
        error_lines: Vec::new(),
        last_line: None,
        network: false,
        code: None,
    };
    let deadline = Instant::now() + NPM_TIMEOUT;
    let status = loop {
        match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(line) => process_npm_line(&mut state, &line, events),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {}
        }
        if cancel.load(Ordering::SeqCst) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(ProvisionError("Cancelled".into()));
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err(ProvisionError(format!(
                "Installing packages for the first start failed: npm did not finish within {} seconds.",
                NPM_TIMEOUT.as_secs()
            )));
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {}
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(ProvisionError(format!(
                    "Installing packages for the first start failed: cannot wait for npm ({error})."
                )));
            }
        }
    };
    // Let the readers hand over the final lines before the process result is
    // judged.
    let drain_deadline = Instant::now() + Duration::from_secs(1);
    loop {
        let left = drain_deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            break;
        }
        match rx.recv_timeout(left.min(Duration::from_millis(100))) {
            Ok(line) => process_npm_line(&mut state, &line, events),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    if status.success() {
        for reader in readers {
            if reader.is_finished() {
                let _ = reader.join();
            }
        }
        return Ok(());
    }
    let detail = state.detail(status.code());
    let mut message = format!("Installing packages for the first start failed: {detail}");
    if !message.ends_with('.') {
        message.push('.');
    }
    if state.network {
        message.push_str(" The first start needs internet to download the packages.");
    }
    Err(ProvisionError(message))
}

fn download(
    url: &str,
    archive: &Path,
    file_name: &str,
    events: &mut dyn FnMut(ProvisionEvent),
    cancel: &AtomicBool,
) -> Result<(), String> {
    let part = archive.with_file_name(format!("{file_name}.part"));
    let _ = fs::remove_file(&part);
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| format!("The first start needs internet to download Node: {error}"))?;
    let mut response = client.get(url).send().map_err(|error| {
        format!("The first start needs internet to download Node from {url}: {error}")
    })?;
    if !response.status().is_success() {
        return Err(format!(
            "The first start needs internet to download Node from {url}: the server answered {}",
            response.status()
        ));
    }
    let total = response.content_length().unwrap_or(0);
    let mut file = File::create(&part).map_err(|error| format!("Cannot write the Node download: {error}"))?;
    let mut done: u64 = 0;
    let mut buffer = [0u8; 64 * 1024];
    let result: Result<(), String> = loop {
        if cancel.load(Ordering::SeqCst) {
            break Err("Cancelled".into());
        }
        match response.read(&mut buffer) {
            Ok(0) => break Ok(()),
            Ok(read) => {
                if let Err(error) = file.write_all(&buffer[..read]) {
                    break Err(format!("Cannot write the Node download: {error}"));
                }
                done += read as u64;
                if total > 0 {
                    let fraction = (done as f32 / total as f32).clamp(0.0, 1.0);
                    events(ProvisionEvent::Progress(0.05 + 0.45 * fraction));
                }
            }
            Err(error) => {
                break Err(format!(
                    "The first start needs internet to download Node from {url}: {error}"
                ))
            }
        }
    };
    if let Err(message) = result {
        drop(file);
        let _ = fs::remove_file(&part);
        return Err(message);
    }
    drop(file);
    fs::rename(&part, archive).map_err(|error| {
        let _ = fs::remove_file(&part);
        format!("Cannot keep the Node download: {error}")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::atomic::AtomicUsize;
    use std::sync::Arc;
    use std::thread::JoinHandle;

    struct Temp {
        root: PathBuf,
    }

    impl Temp {
        fn new(tag: &str) -> Self {
            static COUNTER: AtomicUsize = AtomicUsize::new(0);
            let n = COUNTER.fetch_add(1, Ordering::SeqCst);
            let root = std::env::temp_dir().join(format!("decaf-harness-provision-{}-{tag}-{n}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(&root).unwrap();
            Self { root }
        }
    }

    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    struct TestServer {
        port: u16,
        hits: Arc<AtomicUsize>,
        stop: Arc<AtomicBool>,
        thread: Option<JoinHandle<()>>,
    }

    impl TestServer {
        fn start(body: Vec<u8>, order_file: Option<PathBuf>) -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let port = listener.local_addr().unwrap().port();
            listener.set_nonblocking(true).unwrap();
            let hits = Arc::new(AtomicUsize::new(0));
            let stop = Arc::new(AtomicBool::new(false));
            let hits_thread = hits.clone();
            let stop_thread = stop.clone();
            let thread = std::thread::spawn(move || {
                while !stop_thread.load(Ordering::SeqCst) {
                    match listener.accept() {
                        Ok((mut stream, _)) => {
                            hits_thread.fetch_add(1, Ordering::SeqCst);
                            if let Some(path) = &order_file {
                                let mut file = fs::OpenOptions::new().append(true).create(true).open(path).unwrap();
                                writeln!(file, "download").unwrap();
                            }
                            use std::io::{Read as _, Write as _};
                            let mut buffer = [0u8; 4096];
                            let _ = stream.read(&mut buffer);
                            let header = format!(
                                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                                body.len()
                            );
                            let _ = stream.write_all(header.as_bytes());
                            let _ = stream.write_all(&body);
                            let _ = stream.flush();
                        }
                        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                            std::thread::sleep(Duration::from_millis(5));
                        }
                        Err(_) => break,
                    }
                }
            });
            Self {
                port,
                hits,
                stop,
                thread: Some(thread),
            }
        }

        fn hits(&self) -> usize {
            self.hits.load(Ordering::SeqCst)
        }
    }

    impl Drop for TestServer {
        fn drop(&mut self) {
            self.stop.store(true, Ordering::SeqCst);
            let _ = std::net::TcpStream::connect(("127.0.0.1", self.port));
            if let Some(thread) = self.thread.take() {
                let _ = thread.join();
            }
        }
    }

    fn layout(root: &Path) -> ProvisionLayout {
        ProvisionLayout {
            data_root: root.join("data"),
            app: root.join("data/app"),
            runtime: root.join("data/runtime"),
            npm_cache: root.join("cache/npm"),
            downloads: root.join("cache/downloads"),
            current_file: root.join("data/app/current"),
        }
    }

    fn write_script(path: &Path, body: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, body).unwrap();
        crate::linux::file::set_mode(path, 0o755).unwrap();
    }

    /// Builds a fake Node archive whose `bin/npm` runs `npm_body`.
    fn make_node_archive_with_npm(root: &Path, npm_body: &str) -> (PathBuf, String) {
        let stem = "node-v24.24.0-linux-x64";
        let tree = root.join("node-tree").join(stem);
        write_script(&tree.join("bin/node"), "#!/bin/sh\nexit 0\n");
        write_script(&tree.join("bin/npm"), npm_body);
        let archive = root.join("node-v24.24.0-linux-x64.tar.xz");
        let status = Command::new("tar")
            .arg("-cJf")
            .arg(&archive)
            .arg("-C")
            .arg(root.join("node-tree"))
            .arg(stem)
            .status()
            .unwrap();
        assert!(status.success(), "tar -cJf works");
        let sha = sha256_file(&archive).unwrap();
        (archive, sha)
    }

    /// Builds a fake Node archive whose `bin/npm` records its call in `order`.
    fn make_node_archive(root: &Path, order: &Path, final_dir: &Path) -> (PathBuf, String) {
        let npm_script = format!(
            "#!/bin/sh\nprintf 'npm\\n' >> '{}'\nif [ -d '{}' ]; then printf 'final-present\\n' >> '{}'; else printf 'final-absent\\n' >> '{}'; fi\nexit 0\n",
            order.display(),
            final_dir.display(),
            order.display(),
            order.display()
        );
        make_node_archive_with_npm(root, &npm_script)
    }

    fn make_pack(root: &Path, id: &str) -> PathBuf {
        let pack = root.join("pack");
        fs::create_dir_all(pack.join("server")).unwrap();
        fs::create_dir_all(pack.join("client")).unwrap();
        fs::write(
            pack.join("pack.json"),
            format!("{{\"id\":\"{id}\",\"version\":\"0.5.0\"}}"),
        )
        .unwrap();
        fs::write(pack.join("server/start.mjs"), "console.log('start');\n").unwrap();
        fs::write(pack.join("server/package.json"), "{\"name\":\"pack\",\"version\":\"0.5.0\"}\n").unwrap();
        fs::write(
            pack.join("server/package-lock.json"),
            "{\"name\":\"pack\",\"lockfileVersion\":3,\"packages\":{}}\n",
        )
        .unwrap();
        fs::write(pack.join("client/index.html"), "<!doctype html>\n").unwrap();
        pack
    }

    fn runtime_for(port: u16, sha: String) -> RuntimeConfig {
        RuntimeConfig {
            node: NodeRuntime {
                version: "24.24.0".into(),
                platform: "linux-x64".into(),
                url: format!("http://127.0.0.1:{port}/node-v24.24.0-linux-x64.tar.xz"),
                file: "node-v24.24.0-linux-x64.tar.xz".into(),
                sha256: sha,
            },
            npm: NpmRuntime::default(),
        }
    }

    #[test]
    fn renames_only_at_the_end() {
        let temp = Temp::new("order");
        let lay = layout(&temp.root);
        let order = temp.root.join("order.txt");
        let pack = make_pack(&temp.root, "packid-1");
        let final_dir = lay.app.join("packid-1");
        let (archive_path, sha) = make_node_archive(&temp.root, &order, &final_dir);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, Some(order.clone()));
        let runtime = runtime_for(server.port, sha);

        let mut events = Vec::new();
        let cancel = AtomicBool::new(false);
        let prepared = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |event| events.push(event),
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap();

        let lines: Vec<String> = fs::read_to_string(&order)
            .unwrap()
            .lines()
            .map(String::from)
            .collect();
        assert_eq!(lines, vec!["download", "npm", "final-absent"]);
        assert!(prepared.prepared);
        assert_eq!(prepared.id, "packid-1");
        assert!(final_dir.join("server/start.mjs").is_file());
        assert!(prepared.start_script.is_file());
        assert!(prepared.node_bin.join("node").is_file());
        assert!(!lay.app.join(format!(".staging-packid-1-{}", std::process::id())).exists());
        assert!(events.contains(&ProvisionEvent::Step("node")));
        assert!(events.contains(&ProvisionEvent::Step("packages")));

        // A later start asks the network for nothing.
        let again = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap();
        assert!(!again.prepared);
        assert_eq!(server.hits(), 1);
    }

    #[test]
    fn refuses_a_wrong_checksum() {
        let temp = Temp::new("checksum");
        let lay = layout(&temp.root);
        let order = temp.root.join("order.txt");
        let pack = make_pack(&temp.root, "packid-bad");
        let final_dir = lay.app.join("packid-bad");
        let (archive_path, sha) = make_node_archive(&temp.root, &order, &final_dir);
        let mut body = fs::read(&archive_path).unwrap();
        let middle = body.len() / 2;
        body[middle] ^= 0x01;
        let server = TestServer::start(body, Some(order.clone()));
        let runtime = runtime_for(server.port, sha);

        let cancel = AtomicBool::new(false);
        let error = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap_err();
        assert!(error.0.contains("checksum"), "error names checksum: {error}");
        let ran: Vec<String> = fs::read_to_string(&order)
            .unwrap_or_default()
            .lines()
            .map(String::from)
            .collect();
        assert_eq!(ran, vec!["download"], "npm never ran");
        assert!(!final_dir.exists());
        assert!(!lay.downloads.join(&runtime.node.file).exists(), "bad archive deleted");
        assert!(!lay.runtime.join("node-v24.24.0-linux-x64/bin/node").exists(), "archive never unpacked");
    }

    #[test]
    fn recovers_from_each_step() {
        let temp = Temp::new("recover");
        let lay = layout(&temp.root);
        let order = temp.root.join("order.txt");
        let pack = make_pack(&temp.root, "packid-2");
        let final_dir = lay.app.join("packid-2");
        let (archive_path, sha) = make_node_archive(&temp.root, &order, &final_dir);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, Some(order.clone()));
        let runtime = runtime_for(server.port, sha);

        // Leftovers: part of a download, a staging copy with a partial install,
        // and a half-unpacked Node.
        fs::create_dir_all(&lay.downloads).unwrap();
        fs::write(lay.downloads.join("node-v24.24.0-linux-x64.tar.xz.part"), "partial").unwrap();
        let staging = lay.app.join(".staging-packid-2-999");
        fs::create_dir_all(staging.join("server/node_modules/pkg")).unwrap();
        fs::write(staging.join("server/package.json"), "{}").unwrap();
        let node_staging = lay.runtime.join("node-v24.24.0-linux-x64.staging");
        fs::create_dir_all(node_staging.join("node-v24.24.0-linux-x64/bin")).unwrap();
        fs::write(node_staging.join("node-v24.24.0-linux-x64/bin/node"), "half").unwrap();

        let cancel = AtomicBool::new(false);
        let prepared = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap();
        assert!(prepared.prepared);
        assert!(final_dir.join("server/start.mjs").is_file());
        assert!(!lay.downloads.join("node-v24.24.0-linux-x64.tar.xz.part").exists());
        assert!(!staging.exists());
        assert!(!node_staging.exists());
        assert!(lay.runtime.join("node-v24.24.0-linux-x64/bin/node").is_file());
        assert_eq!(server.hits(), 1);
    }

    #[test]
    fn asks_for_space_first() {
        let temp = Temp::new("space");
        let lay = layout(&temp.root);
        let order = temp.root.join("order.txt");
        let pack = make_pack(&temp.root, "packid-3");
        let final_dir = lay.app.join("packid-3");
        let (archive_path, sha) = make_node_archive(&temp.root, &order, &final_dir);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, None);
        let runtime = runtime_for(server.port, sha);

        let cancel = AtomicBool::new(false);
        let error = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 999_000_000,
            &cancel,
        )
        .unwrap_err();
        assert!(error.0.contains("1 GB"), "names the space needed: {error}");
        assert_eq!(server.hits(), 0, "no request before the space check");
        assert!(!final_dir.exists());

        let prepared = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 1_000_000_000,
            &cancel,
        )
        .unwrap();
        assert!(prepared.prepared);
        assert_eq!(server.hits(), 1);
    }

    fn mark_node(lay: &ProvisionLayout, id: &str, stem: &str) {
        let dir = lay.app.join(id);
        fs::create_dir_all(dir.join("server")).unwrap();
        fs::write(dir.join("server/start.mjs"), "start\n").unwrap();
        fs::write(dir.join(NODE_MARKER), format!("{stem}\n")).unwrap();
        write_script(&lay.runtime.join(stem).join("bin/node"), "#!/bin/sh\nexit 0\n");
    }

    #[test]
    fn keeps_the_older_folder_until_the_new_answers() {
        let temp = Temp::new("fallback");
        let lay = layout(&temp.root);
        let old = lay.app.join("old-id");
        mark_node(&lay, "old-id", "node-old");
        mark_current(&lay, "old-id").unwrap();
        let fallback = fallback_current(&lay, "new-id", "0.5.0").unwrap();
        assert_eq!(fallback.id, "old-id");
        assert!(!fallback.prepared);
        // The fallback runs with the Node recorded in the old folder, not the
        // Node of the new version that failed to prepare.
        write_script(&lay.runtime.join("node-new/bin/node"), "#!/bin/sh\nexit 0\n");
        let fallback = fallback_current(&lay, "new-id", "0.5.0").unwrap();
        assert_eq!(fallback.node_bin, lay.runtime.join("node-old/bin"));
        assert_eq!(fallback.node_root, lay.runtime.join("node-old"));

        let newer = lay.app.join("new-id");
        mark_node(&lay, "new-id", "node-new");
        mark_current(&lay, "new-id").unwrap();
        remove_older(&lay, "new-id");
        assert!(newer.exists());
        assert!(!old.exists());
    }

    #[test]
    fn complete_means_start_and_the_recorded_node() {
        let temp = Temp::new("complete");
        let lay = layout(&temp.root);
        let dir = lay.app.join("packid");
        fs::create_dir_all(dir.join("server")).unwrap();
        fs::write(dir.join("server/start.mjs"), "start\n").unwrap();
        assert!(!is_complete(&lay.app, &lay.runtime, "packid"), "no marker is not complete");
        fs::write(dir.join(NODE_MARKER), "node-v24.24.0-linux-x64\n").unwrap();
        assert!(
            !is_complete(&lay.app, &lay.runtime, "packid"),
            "a marker without that Node folder is not complete"
        );
        write_script(&lay.runtime.join("node-v24.24.0-linux-x64/bin/node"), "#!/bin/sh\n");
        assert!(is_complete(&lay.app, &lay.runtime, "packid"));

        // Fallback refuses an old folder whose recorded Node is missing.
        mark_current(&lay, "packid").unwrap();
        fs::remove_file(lay.runtime.join("node-v24.24.0-linux-x64/bin/node")).unwrap();
        assert!(fallback_current(&lay, "other-id", "0.5.0").is_none());
    }

    #[test]
    fn a_damaged_folder_of_the_same_pack_is_prepared_again() {
        let temp = Temp::new("damaged");
        let lay = layout(&temp.root);
        let order = temp.root.join("order.txt");
        let pack = make_pack(&temp.root, "packid-1");
        let final_dir = lay.app.join("packid-1");
        fs::create_dir_all(final_dir.join("server")).unwrap();
        fs::write(final_dir.join("server/start.mjs"), "damaged without marker\n").unwrap();
        let (archive_path, sha) = make_node_archive(&temp.root, &order, &final_dir);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, None);
        let runtime = runtime_for(server.port, sha);
        let cancel = AtomicBool::new(false);
        let prepared = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap();
        assert!(prepared.prepared);
        assert_eq!(
            node_marker(&lay.app, "packid-1").as_deref(),
            Some("node-v24.24.0-linux-x64")
        );
        assert!(is_complete(&lay.app, &lay.runtime, "packid-1"));
        assert_eq!(
            fs::read_to_string(final_dir.join("server/start.mjs")).unwrap(),
            "console.log('start');\n"
        );
    }

    #[test]
    fn removes_node_folders_and_archives_no_code_uses() {
        let temp = Temp::new("cleanup");
        let lay = layout(&temp.root);
        mark_node(&lay, "keep-id", "node-keep");
        fs::create_dir_all(lay.runtime.join("node-old/bin")).unwrap();
        fs::write(lay.runtime.join("node-old/bin/node"), "old").unwrap();
        fs::create_dir_all(&lay.downloads).unwrap();
        fs::write(lay.downloads.join("node-keep.tar.xz"), "keep").unwrap();
        fs::write(lay.downloads.join("node-old.tar.xz"), "old").unwrap();
        remove_unused_nodes(&lay, "keep-id");
        assert!(lay.runtime.join("node-keep/bin/node").is_file());
        assert!(!lay.runtime.join("node-old").exists());
        assert!(lay.downloads.join("node-keep.tar.xz").is_file());
        assert!(!lay.downloads.join("node-old.tar.xz").exists());
    }

    #[test]
    fn npm_lines_arrive_while_npm_runs() {
        let temp = Temp::new("stream");
        let lay = layout(&temp.root);
        let pack = make_pack(&temp.root, "packid-stream");
        let npm_body = "#!/bin/sh\necho 'first line from npm'\nsleep 0.6\necho 'second line from npm'\nexit 0\n";
        let (archive_path, sha) = make_node_archive_with_npm(&temp.root, npm_body);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, None);
        let runtime = runtime_for(server.port, sha);
        let cancel = AtomicBool::new(false);
        let start = Instant::now();
        let mut first_log_at: Option<Duration> = None;
        let prepared = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |event| {
                if let ProvisionEvent::Log(line) = event {
                    if line.contains("first line from npm") && first_log_at.is_none() {
                        first_log_at = Some(start.elapsed());
                    }
                }
            },
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap();
        let total = start.elapsed();
        assert!(prepared.prepared);
        let first = first_log_at.expect("first line logged");
        assert!(
            first + Duration::from_millis(250) < total,
            "npm lines arrived only at the end: first={first:?} total={total:?}"
        );
    }

    #[test]
    fn npm_failure_keeps_its_error_lines_and_names_internet_only_for_network() {
        let temp = Temp::new("npmfail");
        let pack = make_pack(&temp.root, "packid-fail");
        let cancel = AtomicBool::new(false);

        // A non-network failure: the reason is the npm error, not the log path,
        // and it does not say internet is needed.
        let lay = layout(&temp.root.join("a"));
        let npm_body = "#!/bin/sh\necho 'npm error code EUSAGE' >&2\necho 'npm error Missing script: dev' >&2\necho 'npm error A complete log of this run can be found in: /tmp/npm.log' >&2\nexit 1\n";
        let (archive_path, sha) = make_node_archive_with_npm(&temp.root.join("a"), npm_body);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, None);
        let runtime = runtime_for(server.port, sha);
        let error = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap_err();
        assert!(error.0.contains("Missing script"), "reason keeps npm error: {error}");
        assert!(!error.0.contains("complete log"), "log path is not the reason: {error}");
        assert!(!error.0.contains("needs internet"), "no internet claim: {error}");
        assert!(!lay.app.join("packid-fail").exists());

        // A network failure names internet.
        let root2 = temp.root.join("b");
        fs::create_dir_all(&root2).unwrap();
        let lay2 = layout(&root2);
        let npm_body = "#!/bin/sh\necho 'npm error code ECONNREFUSED' >&2\necho 'npm error FetchError: request failed, reason: connect ECONNREFUSED' >&2\necho 'npm error A complete log of this run can be found in: /tmp/npm.log' >&2\nexit 1\n";
        let (archive_path, sha) = make_node_archive_with_npm(&root2, npm_body);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, None);
        let runtime = runtime_for(server.port, sha);
        let error = prepare(
            &lay2,
            &pack,
            &runtime,
            &mut |_| {},
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap_err();
        assert!(error.0.contains("ECONNREFUSED"), "reason has code: {error}");
        assert!(error.0.contains("needs internet"), "network failure names internet: {error}");
        assert!(!error.0.contains("complete log"), "log path is not the reason: {error}");
    }

    #[test]
    fn npm_is_stopped_when_the_person_closes_the_window() {
        let temp = Temp::new("npmcancel");
        let lay = layout(&temp.root);
        let pack = make_pack(&temp.root, "packid-cancel");
        let npm_body = "#!/bin/sh\necho 'npm started'\nsleep 30\n";
        let (archive_path, sha) = make_node_archive_with_npm(&temp.root, npm_body);
        let body = fs::read(&archive_path).unwrap();
        let server = TestServer::start(body, None);
        let runtime = runtime_for(server.port, sha);
        let cancel = AtomicBool::new(false);
        let start = Instant::now();
        let error = prepare(
            &lay,
            &pack,
            &runtime,
            &mut |event| {
                if let ProvisionEvent::Log(line) = event {
                    if line.contains("npm started") {
                        cancel.store(true, Ordering::SeqCst);
                    }
                }
            },
            &|_| 2_000_000_000,
            &cancel,
        )
        .unwrap_err();
        assert_eq!(error.0, "Cancelled");
        assert!(start.elapsed() < Duration::from_secs(5), "npm was stopped promptly");
        assert!(!lay.app.join("packid-cancel").exists());
        assert!(!lay.app.join(format!(".staging-packid-cancel-{}", std::process::id())).exists());
    }
}
