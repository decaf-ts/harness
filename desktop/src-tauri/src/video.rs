//! Video acceleration of the desktop app (`GeneralSettings.videoAcceleration`).
//!
//! WebKitGTK reads `WEBKIT_DISABLE_DMABUF_RENDERER` only when it creates its
//! first view, which happens before the Node server runs and before any
//! setting line can arrive. The shell therefore reads the stored general
//! settings row from the persistence folder before building the first webview:
//! off (the default, also for a missing or unreadable row) sets
//! `WEBKIT_DISABLE_DMABUF_RENDERER=1`; on leaves the variable alone. A value
//! the person already set wins. `WEBKIT_DISABLE_COMPOSITING_MODE` is never
//! touched.

use crate::linux::folders::Folders;
use std::ffi::OsStr;
use std::path::Path;

/// Variable that turns WebKit's DMABUF renderer off.
pub const DISABLE_DMABUF_RENDERER: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";

/// Stored `GeneralSettings` row under the persistence root: the fs adapter
/// folder `fs`, the `harness_general_settings` table and the `general` row.
const SETTINGS_ROW: &str = "fs/harness_general_settings/general.json";

/// Reads `videoAcceleration` from the stored general settings row; off when the
/// row, the field or a readable value is absent.
pub fn stored_video_acceleration(folders: &Folders) -> bool {
    read_video_acceleration(&folders.db.join(SETTINGS_ROW)).unwrap_or(false)
}

fn read_video_acceleration(path: &Path) -> Option<bool> {
    let text = std::fs::read_to_string(path).ok()?;
    let payload: serde_json::Value = serde_json::from_str(&text).ok()?;
    payload.get("record")?.get("videoAcceleration")?.as_bool()
}

/// Value the shell sets for the stored choice, or `None` when the variable must
/// be left as it is: acceleration is on, or the person already set the variable.
pub fn dmabuf_disable_value(video_acceleration: bool, already_set: bool) -> Option<&'static str> {
    if video_acceleration || already_set {
        None
    } else {
        Some("1")
    }
}

/// Applies the stored video acceleration choice to this process before its
/// first webview exists.
pub fn apply(folders: &Folders) {
    let acceleration = stored_video_acceleration(folders);
    let already_set = std::env::var_os(DISABLE_DMABUF_RENDERER).is_some();
    if let Some(value) = dmabuf_disable_value(acceleration, already_set) {
        // SAFETY: called once at start, before any webview or other thread reads
        // the environment.
        std::env::set_var(DISABLE_DMABUF_RENDERER, value);
    }
}

/// Applies the choice through a caller-provided setter, for a test that must
/// not change the process environment.
pub fn apply_with(
    video_acceleration: bool,
    existing: Option<&OsStr>,
    mut set: impl FnMut(&'static str, &'static str),
) -> Option<&'static str> {
    let choice = dmabuf_disable_value(video_acceleration, existing.is_some());
    if let Some(value) = choice {
        set(DISABLE_DMABUF_RENDERER, value);
    }
    choice
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-video-{}-{tag}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn row(path: &Path, body: &str) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, body).unwrap();
    }

    #[test]
    fn reads_the_stored_choice_and_defaults_to_off() {
        let dir = temp_dir("row");
        let path = dir.join(SETTINGS_ROW);
        assert_eq!(read_video_acceleration(&path), None);
        row(&path, r#"{"id":{"type":"string","value":"general"},"record":{"id":"general","videoAcceleration":true}}"#);
        assert_eq!(read_video_acceleration(&path), Some(true));
        row(&path, r#"{"id":{"type":"string","value":"general"},"record":{"id":"general","videoAcceleration":false}}"#);
        assert_eq!(read_video_acceleration(&path), Some(false));
        // A row from before the field existed has no value: the default is off.
        row(&path, r#"{"id":{"type":"string","value":"general"},"record":{"id":"general"}}"#);
        assert_eq!(read_video_acceleration(&path), None);
        // A corrupt file is not an acceleration choice: off.
        row(&path, "{ not json");
        assert_eq!(read_video_acceleration(&path), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn off_sets_the_variable_unless_the_person_already_did() {
        let calls: Vec<(&str, &str)> = Vec::new();
        let mut seen = calls;
        let value = apply_with(false, None, |key, value| seen.push((key, value)));
        assert_eq!(value, Some("1"));
        assert_eq!(seen, vec![(DISABLE_DMABUF_RENDERER, "1")]);

        let mut untouched = Vec::new();
        assert_eq!(apply_with(true, None, |key, value| untouched.push((key, value))), None);
        assert_eq!(apply_with(false, Some(OsStr::new("0")), |key, value| untouched.push((key, value))), None);
        assert_eq!(apply_with(true, Some(OsStr::new("1")), |key, value| untouched.push((key, value))), None);
        assert!(untouched.is_empty(), "on, or a person's value, is left alone");
    }
}
