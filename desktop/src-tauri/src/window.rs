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

/// Decides a navigation from the main window: the app's own origin stays in
/// the window; another `http`, `https` or `mailto` address goes to the
/// browser of the person; everything else is refused.
pub fn navigation_decision(target: &Url, app_origin: &Url) -> NavDecision {
    if target.scheme() == app_origin.scheme()
        && target.host_str() == app_origin.host_str()
        && target.port_or_known_default() == app_origin.port_or_known_default()
    {
        return NavDecision::Allow;
    }
    match target.scheme() {
        "http" | "https" | "mailto" => NavDecision::OpenExternal,
        _ => NavDecision::Block,
    }
}

/// Answer to a webview permission request: the microphone is granted to the
/// app's own page, the camera never, and both are refused to any other page.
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
    fn links_go_out() {
        let app = origin();
        assert_eq!(
            navigation_decision(&Url::parse("http://127.0.0.1:17480/workspace").unwrap(), &app),
            NavDecision::Allow
        );
        assert_eq!(
            navigation_decision(&Url::parse("https://example.com/page").unwrap(), &app),
            NavDecision::OpenExternal
        );
        assert_eq!(
            navigation_decision(&Url::parse("http://example.com/page").unwrap(), &app),
            NavDecision::OpenExternal
        );
        assert_eq!(
            navigation_decision(&Url::parse("mailto:person@example.com").unwrap(), &app),
            NavDecision::OpenExternal
        );
        assert_eq!(
            navigation_decision(&Url::parse("file:///etc/passwd").unwrap(), &app),
            NavDecision::Block
        );
        assert_eq!(
            navigation_decision(&Url::parse("javascript:alert(1)").unwrap(), &app),
            NavDecision::Block
        );
        assert_eq!(
            navigation_decision(&Url::parse("http://127.0.0.1:17481/").unwrap(), &app),
            NavDecision::OpenExternal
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
        let _ = fs::remove_dir_all(&dir);
    }
}
