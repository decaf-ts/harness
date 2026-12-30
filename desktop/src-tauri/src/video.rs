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
//!
//! The shell remembers that it was the one that wrote the variable and removes
//! it before every relaunch (`clear_self_set`), because the relaunched process
//! inherits this process's environment: without that, turning the switch on
//! would still inherit the value the shell wrote for "off" and never apply
//! until a full Quit and a fresh launch. A value the person set survives.

use crate::linux::folders::Folders;
use std::ffi::OsStr;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

/// Variable that turns WebKit's DMABUF renderer off.
pub const DISABLE_DMABUF_RENDERER: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";

/// Stored `GeneralSettings` row under the persistence root: the fs adapter
/// folder `fs`, the `harness_general_settings` table and the `general` row.
///
/// `fs` is not the alias configured at bootstrap (`"harness"`, passed to
/// `DecafCoreModule.bootPersistence` by `src/backend/server/bootstrap.ts`):
/// decaf drops that alias and `FilesystemAdapter` defaults it to `"fs"`.
/// Verified on disk: `.harness/data/fs/harness_general_settings/general.json`.
/// If a decaf upgrade honors the configured alias, the path becomes
/// `<persistence root>/harness/harness_general_settings/general.json`; this
/// constant would then miss the stored `true`, the shell would default to off,
/// and turning video acceleration on would silently never apply.
const SETTINGS_ROW: &str = "fs/harness_general_settings/general.json";

/// Whether this process wrote `WEBKIT_DISABLE_DMABUF_RENDERER` itself, so a
/// relaunch can tell its own value from one the person set.
static SELF_SET: AtomicBool = AtomicBool::new(false);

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
        SELF_SET.store(true, Ordering::SeqCst);
    }
}

/// Removes the variable before every relaunch when this process was the one
/// that set it, so the new process starts from the person's environment and
/// the stored "on" takes effect. A value the person set is left alone.
pub fn clear_self_set() {
    clear_self_set_with(&SELF_SET, |key| {
        // SAFETY: the variable holds the value `apply` wrote; the windows are
        // hidden, the server stopped and the process ends after the relaunch.
        std::env::remove_var(key);
    });
}

/// Removes the variable through `remove` when `self_set` says the shell wrote
/// it and clears `self_set`; returns whether it removed it. The remover is
/// caller-provided so a test does not change the process environment.
pub fn clear_self_set_with(self_set: &AtomicBool, mut remove: impl FnMut(&'static str)) -> bool {
    if !self_set.swap(false, Ordering::SeqCst) {
        return false;
    }
    remove(DISABLE_DMABUF_RENDERER);
    true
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
    use std::collections::BTreeMap;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::AtomicU32;

    fn apply_in(acceleration: bool, env: &mut BTreeMap<String, String>, self_set: &AtomicBool) {
        let existing = env.get(DISABLE_DMABUF_RENDERER).cloned();
        let choice = apply_with(
            acceleration,
            existing.as_deref().map(OsStr::new),
            |key, value| {
                env.insert(key.to_string(), value.to_string());
            },
        );
        if choice.is_some() {
            self_set.store(true, Ordering::SeqCst);
        }
    }

    fn restart(env: &mut BTreeMap<String, String>, self_set: &AtomicBool) {
        clear_self_set_with(self_set, |key| {
            env.remove(key);
        });
    }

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

    #[test]
    fn turning_acceleration_on_applies_through_the_restart() {
        let mut env = BTreeMap::new();
        let self_set = AtomicBool::new(false);
        // First start, stored off: the shell disables DMABUF in its own process.
        apply_in(false, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("1"));
        assert!(self_set.load(Ordering::SeqCst));

        // Confirm -> relaunch: the shell drops its own value before the new
        // process is spawned.
        restart(&mut env, &self_set);
        assert!(!env.contains_key(DISABLE_DMABUF_RENDERER));
        assert!(!self_set.load(Ordering::SeqCst));

        // New process, stored on: the variable stays unset, acceleration on.
        apply_in(true, &mut env, &self_set);
        assert!(!env.contains_key(DISABLE_DMABUF_RENDERER));

        // A later restart of an "on" process keeps it on.
        restart(&mut env, &self_set);
        apply_in(true, &mut env, &self_set);
        assert!(!env.contains_key(DISABLE_DMABUF_RENDERER));

        // Turning it off again still applies through the restart.
        restart(&mut env, &self_set);
        apply_in(false, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("1"));
    }

    #[test]
    fn a_person_value_survives_the_restart() {
        let mut env = BTreeMap::new();
        env.insert(DISABLE_DMABUF_RENDERER.to_string(), "0".to_string());
        let self_set = AtomicBool::new(false);
        apply_in(false, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
        assert!(!self_set.load(Ordering::SeqCst));
        assert!(!clear_self_set_with(&self_set, |key| {
            env.remove(key);
        }));
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));

        // Next start, stored on: the person's value is still left alone.
        apply_in(true, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
        assert!(!clear_self_set_with(&self_set, |key| {
            env.remove(key);
        }));
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
    }
}
