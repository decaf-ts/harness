//! Rules of the main window (criteria 25 to 27, 31, 32, 33).
//!
//! Pure decisions for navigation and new windows, webview permissions and the
//! download name; the Tauri wiring that calls them lives in `app`.

use std::path::{Path, PathBuf};
use tauri::Url;

/// What to do with a navigation or a new window request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NavDecision {
    /// Stay in the window.
    Allow,
    /// Open in the person's browser and leave the window where it is.
    OpenExternal,
    /// Refuse.
    Block,
}

/// Classified kind of a webview permission request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Permission {
    /// Microphone.
    Microphone,
    /// Camera.
    Camera,
    /// Notices of the system.
    Notifications,
    /// Any other permission.
    Other,
}

/// Answer to a permission request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PermissionAnswer {
    /// Granted.
    Allow,
    /// Refused.
    Deny,
    /// Let the webview decide.
    Default,
}

/// What to do with a new window request (`target="_blank"`, `window.open`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NewWindowDecision {
    /// Open in the person's browser and leave the app where it is.
    OpenExternal,
    /// Begin no window and leave the page where it is.
    Ignore,
}

/// Whether `url` is a `blob:` address whose inner origin is the app's own.
pub fn is_app_blob(url: &Url, app_origin: &Url) -> bool {
    let Some(inner) = url.as_str().strip_prefix("blob:") else {
        return false;
    };
    Url::parse(inner)
        .map(|inner| is_app_origin(&inner, app_origin))
        .unwrap_or(false)
}

/// Whether `url` may load in a frame or in the page without leaving the app:
/// the app's own origin, `about:blank`, `about:srcdoc`, or a `blob:` of the
/// app's own origin (generated visuals, document and PDF previews, downloads
/// made by the page).
pub fn stays_in_the_app(url: &Url, app_origin: &Url) -> bool {
    if is_app_origin(url, app_origin) {
        return true;
    }
    match url.scheme() {
        "about" => matches!(url.path(), "blank" | "srcdoc"),
        "blob" => is_app_blob(url, app_origin),
        _ => false,
    }
}

/// Decides a navigation from the main window or any frame of the page.
///
/// The app's own origin, `about:blank`, `about:srcdoc` and a `blob:` whose
/// inner origin is the app's stay where they are. An outside `http`, `https`
/// or `mailto` address goes to the browser of the person only after a click
/// (`is_user_gesture`); without a gesture (a frame that redirects by itself)
/// it is refused. Everything else is refused.
pub fn navigation_decision(target: &Url, app_origin: &Url, is_user_gesture: bool) -> NavDecision {
    if stays_in_the_app(target, app_origin) {
        return NavDecision::Allow;
    }
    match target.scheme() {
        "http" | "https" | "mailto" if is_user_gesture => NavDecision::OpenExternal,
        _ => NavDecision::Block,
    }
}

/// Decides a new window request. A new window of the app's own origin is
/// ignored: the page the person is in is never replaced by it, and no library
/// window is opened. An outside `http`, `https` or `mailto` address opens in
/// the person's browser only after a click; anything else is refused.
pub fn new_window_decision(target: &Url, app_origin: &Url, is_user_gesture: bool) -> NewWindowDecision {
    if is_app_origin(target, app_origin) {
        return NewWindowDecision::Ignore;
    }
    match target.scheme() {
        "http" | "https" | "mailto" if is_user_gesture => NewWindowDecision::OpenExternal,
        _ => NewWindowDecision::Ignore,
    }
}

/// Answer to a webview permission request: the microphone and the notices of
/// the system are granted to the app's own page, the camera never, and all of
/// them are refused to any other page.
pub fn permission_answer(kind: Permission, page_is_app: bool) -> PermissionAnswer {
    match kind {
        Permission::Microphone => {
            if page_is_app {
                PermissionAnswer::Allow
            } else {
                PermissionAnswer::Deny
            }
        }
        Permission::Camera => PermissionAnswer::Deny,
        Permission::Notifications => {
            if page_is_app {
                PermissionAnswer::Allow
            } else {
                PermissionAnswer::Deny
            }
        }
        Permission::Other => PermissionAnswer::Default,
    }
}

/// Where a download suggested with `suggested` goes inside `dir`, without
/// writing over an existing file.
///
/// The suggested name loses any path; a taken name gets ` (1)`, ` (2)` and so
/// on before its extension.
pub fn unique_download_path(dir: &Path, suggested: &str) -> PathBuf {
    let cleaned: String = suggested
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .chars()
        .filter(|c| !c.is_control())
        .collect();
    let name = match cleaned.trim() {
        "" | "." | ".." => "download".to_string(),
        other => other.to_string(),
    };
    let (stem, extension) = match name.split_once('.') {
        Some((base, rest)) if !base.is_empty() => (base.to_string(), format!(".{rest}")),
        _ => (name.clone(), String::new()),
    };
    let mut candidate = dir.join(format!("{stem}{extension}"));
    let mut counter = 1;
    while candidate.exists() {
        candidate = dir.join(format!("{stem} ({counter}){extension}"));
        counter += 1;
    }
    candidate
}

/// Puts a downloaded file into `dir` under a name that does not overwrite
/// another file already there, moving it from where WebKit saved it.
///
/// WebKitGTK can finish a download before Tauri's requested-download hook has
/// changed its destination, so the finished file is placed here as well.
pub fn place_download(dir: &Path, source: &Path) -> std::io::Result<PathBuf> {
    if source.parent() == Some(dir) {
        return Ok(source.to_path_buf());
    }
    let name = source
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "download".to_string());
    let target = unique_download_path(dir, &name);
    if source == target.as_path() {
        return Ok(target);
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)?;
    }
    match std::fs::rename(source, &target) {
        Ok(()) => Ok(target),
        Err(_) => {
            std::fs::copy(source, &target)?;
            let _ = std::fs::remove_file(source);
            Ok(target)
        }
    }
}

/// Whether `url` is the app's own origin.
pub fn is_app_origin(url: &Url, app_origin: &Url) -> bool {
    url.scheme() == app_origin.scheme()
        && url.host_str() == app_origin.host_str()
        && url.port_or_known_default() == app_origin.port_or_known_default()
}

/// Validates a path the page asks the app to reopen after a restart.
///
/// Only an in-app path stays: it begins with one `/`, carries no authority,
/// backslash, control or whitespace character nor fragment, and parses against
/// a neutral loopback base without changing its origin. The answer is the
/// path and query only, so a different server port after the restart does not
/// matter.
pub fn in_app_path(raw: &str) -> Option<String> {
    if raw.is_empty() || raw.len() > 2048 || !raw.starts_with('/') || raw.starts_with("//") {
        return None;
    }
    if raw
        .chars()
        .any(|c| c.is_control() || c.is_whitespace() || c == '\\' || c == '#')
    {
        return None;
    }
    let base = Url::parse("http://127.0.0.1").ok()?;
    let full = base.join(raw).ok()?;
    if full.scheme() != "http"
        || full.host_str() != Some("127.0.0.1")
        || full.port().is_some()
        || !full.username().is_empty()
        || full.password().is_some()
    {
        return None;
    }
    let path = full.path();
    if !path.starts_with('/') || path.starts_with("//") {
        return None;
    }
    Some(match full.query() {
        Some(query) => format!("{path}?{query}"),
        None => path.to_string(),
    })
}

/// Writes the page the main window must reopen at the next start.
pub fn store_return_page(file: &Path, page: &str) -> std::io::Result<()> {
    if let Some(parent) = file.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = file.with_extension("tmp");
    std::fs::write(&tmp, page)?;
    std::fs::rename(&tmp, file)
}

/// Reads and removes the page stored for the next start; `None` when it is
/// absent or not an in-app path.
pub fn take_return_page(file: &Path) -> Option<String> {
    let raw = std::fs::read_to_string(file).ok();
    let _ = std::fs::remove_file(file);
    in_app_path(raw?.trim())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn origin() -> Url {
        Url::parse("http://127.0.0.1:17480").unwrap()
    }

    #[test]
    fn microphone_yes_camera_no() {
        assert_eq!(
            permission_answer(Permission::Microphone, true),
            PermissionAnswer::Allow
        );
        assert_eq!(permission_answer(Permission::Camera, true), PermissionAnswer::Deny);
        assert_eq!(
            permission_answer(Permission::Microphone, false),
            PermissionAnswer::Deny
        );
        assert_eq!(permission_answer(Permission::Camera, false), PermissionAnswer::Deny);
        assert_eq!(permission_answer(Permission::Other, true), PermissionAnswer::Default);
    }

    #[test]
    fn notifications_yes_to_the_app_no_to_another_page() {
        assert_eq!(
            permission_answer(Permission::Notifications, true),
            PermissionAnswer::Allow
        );
        assert_eq!(
            permission_answer(Permission::Notifications, false),
            PermissionAnswer::Deny
        );
    }

    #[test]
    fn links_go_out() {
        let app = origin();
        assert_eq!(
            navigation_decision(&Url::parse("http://127.0.0.1:17480/workspace").unwrap(), &app, false),
            NavDecision::Allow
        );
        // Previews and generated content stay inside: srcdoc, blank and blobs
        // made by the app.
        assert_eq!(
            navigation_decision(&Url::parse("about:blank").unwrap(), &app, false),
            NavDecision::Allow
        );
        assert_eq!(
            navigation_decision(&Url::parse("about:srcdoc").unwrap(), &app, false),
            NavDecision::Allow
        );
        assert_eq!(
            navigation_decision(
                &Url::parse("blob:http://127.0.0.1:17480/49a3d1aa-4d3e-4a41-9a64-8d8f7c6a5b4e").unwrap(),
                &app,
                false
            ),
            NavDecision::Allow
        );
        assert_eq!(
            navigation_decision(&Url::parse("blob:https://evil.example/uuid").unwrap(), &app, false),
            NavDecision::Block
        );
        assert_eq!(
            navigation_decision(&Url::parse("https://example.com/page").unwrap(), &app, true),
            NavDecision::OpenExternal
        );
        assert_eq!(
            navigation_decision(&Url::parse("https://example.com/page").unwrap(), &app, false),
            NavDecision::Block
        );
        assert_eq!(
            navigation_decision(&Url::parse("http://example.com/page").unwrap(), &app, true),
            NavDecision::OpenExternal
        );
        assert_eq!(
            navigation_decision(&Url::parse("mailto:person@example.com").unwrap(), &app, true),
            NavDecision::OpenExternal
        );
        assert_eq!(
            navigation_decision(&Url::parse("file:///etc/passwd").unwrap(), &app, true),
            NavDecision::Block
        );
        assert_eq!(
            navigation_decision(&Url::parse("javascript:alert(1)").unwrap(), &app, true),
            NavDecision::Block
        );
        assert_eq!(
            navigation_decision(&Url::parse("http://127.0.0.1:17481/").unwrap(), &app, true),
            NavDecision::OpenExternal
        );

        // A new window of the app is ignored and never replaces the page;
        // outside addresses need a click; nothing makes a second library window.
        assert_eq!(
            new_window_decision(&Url::parse("http://127.0.0.1:17480/workspace").unwrap(), &app, true),
            NewWindowDecision::Ignore
        );
        assert_eq!(
            new_window_decision(&Url::parse("https://example.com/page").unwrap(), &app, true),
            NewWindowDecision::OpenExternal
        );
        assert_eq!(
            new_window_decision(&Url::parse("https://example.com/page").unwrap(), &app, false),
            NewWindowDecision::Ignore
        );
        assert_eq!(
            new_window_decision(&Url::parse("about:blank").unwrap(), &app, true),
            NewWindowDecision::Ignore
        );
        assert_eq!(
            new_window_decision(&Url::parse("file:///etc/passwd").unwrap(), &app, true),
            NewWindowDecision::Ignore
        );
    }

    #[test]
    fn download_names_do_not_overwrite() {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-download-{}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();

        let first = unique_download_path(&dir, "../../report.txt");
        assert_eq!(first, dir.join("report.txt"));
        fs::write(&first, "one").unwrap();
        let second = unique_download_path(&dir, "report.txt");
        assert_eq!(second, dir.join("report (1).txt"));
        fs::write(&second, "two").unwrap();
        let third = unique_download_path(&dir, "report.txt");
        assert_eq!(third, dir.join("report (2).txt"));
        assert_eq!(fs::read_to_string(&first).unwrap(), "one");
        assert_eq!(fs::read_to_string(&second).unwrap(), "two");

        // A finished file outside the folder is moved in without overwriting.
        let elsewhere = std::env::temp_dir().join(format!("decaf-place-source-{}-{n}.txt", std::process::id()));
        fs::write(&elsewhere, "moved").unwrap();
        let placed = place_download(&dir, &elsewhere).unwrap();
        assert_eq!(placed, dir.join(format!("decaf-place-source-{}-{n}.txt", std::process::id())));
        assert_eq!(fs::read_to_string(&placed).unwrap(), "moved");
        assert!(!elsewhere.exists());

        // A file WebKit already saved inside the downloads folder keeps its
        // name; it is not renamed to "name (1)".
        let already = dir.join("already.pdf");
        fs::write(&already, "pdf").unwrap();
        let same = place_download(&dir, &already).unwrap();
        assert_eq!(same, already);
        assert!(!dir.join("already (1).pdf").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_only_in_app_paths() {
        assert_eq!(in_app_path("/settings/general"), Some("/settings/general".to_string()));
        assert_eq!(
            in_app_path("/settings/general?tab=desktop"),
            Some("/settings/general?tab=desktop".to_string())
        );
        assert_eq!(in_app_path("/workspace/abc%20def"), Some("/workspace/abc%20def".to_string()));
        for rejected in [
            "",
            "settings/general",
            "//evil.example/steal",
            "/\\evil",
            "/settings /general",
            "/settings/general#fragment",
            "/settings/general\n",
            "http://127.0.0.1:17480/settings",
            "https://example.com/settings",
        ] {
            let answer = in_app_path(rejected);
            assert!(answer.is_none(), "{rejected:?} answered {answer:?}");
        }
        // Normalized traversal stays on the app origin.
        assert_eq!(in_app_path("/../../settings"), Some("/settings".to_string()));
    }

    #[test]
    fn return_page_is_stored_validated_and_consumed_once() {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-return-{}-{n}", std::process::id()));
        let file = dir.join("return-page");
        assert_eq!(take_return_page(&file), None);
        store_return_page(&file, "/settings/general?tab=desktop").unwrap();
        assert_eq!(
            take_return_page(&file),
            Some("/settings/general?tab=desktop".to_string())
        );
        assert!(!file.exists());
        // A file a person or another program wrote is validated before it is used.
        store_return_page(&file, "https://evil.example/").unwrap();
        assert_eq!(take_return_page(&file), None);
        assert!(!file.exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
