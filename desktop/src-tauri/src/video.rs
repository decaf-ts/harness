//! Video acceleration of the desktop app (`GeneralSettings.videoAcceleration`).
//!
//! WebKitGTK reads `WEBKIT_DISABLE_DMABUF_RENDERER` and
//! `WEBKIT_DISABLE_COMPOSITING_MODE` only when it creates its first view, which
//! happens before the Node server runs and before any setting line can arrive.
//! The shell therefore reads the stored general settings row from the
//! persistence folder before building the first webview:
//! `WEBKIT_DISABLE_DMABUF_RENDERER=1` is set always, whatever the choice, so
//! the app works with no terminal variable of its own; `WEBKIT_DISABLE_COMPOSITING_MODE=1`
//! is set only when the choice is off (the default, also for a missing or
//! unreadable row), and left alone when it is on. Each variable is handled on
//! its own: a value the person already set for one wins and the other is still
//! set.
//!
//! The shell remembers which variables it wrote itself and removes them before
//! every relaunch (`clear_self_set`), because the relaunched process inherits
//! this process's environment: without that, turning the switch on would still
//! inherit the compositing value the shell wrote for "off" and never apply
//! until a full Quit and a fresh launch. A value the person set survives.

use crate::linux::folders::Folders;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

/// Variable that turns WebKit's DMABUF renderer off; set for either choice.
pub const DISABLE_DMABUF_RENDERER: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";

/// Variable that turns WebKit's GL compositing mode off; set only when video
/// acceleration is off.
pub const DISABLE_COMPOSITING_MODE: &str = "WEBKIT_DISABLE_COMPOSITING_MODE";

/// Variables the shell sets, in order.
const DISABLE_VARS: [&str; 2] = [DISABLE_DMABUF_RENDERER, DISABLE_COMPOSITING_MODE];

/// Whether each variable of `DISABLE_VARS` is set only when video acceleration
/// is off; `DISABLE_DMABUF_RENDERER` is always set.
const OFF_ONLY: [bool; 2] = [false, true];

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

/// Whether this process wrote each variable of `DISABLE_VARS` itself, so a
/// relaunch can tell its own values from ones the person set.
static SELF_SET: [AtomicBool; 2] = [AtomicBool::new(false), AtomicBool::new(false)];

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

/// Value the shell sets for variable `variable` (position in `DISABLE_VARS`) for
/// the stored choice, or `None` when the variable must be left as it is: the
/// person already set that variable, or it applies only to the off choice and
/// acceleration is on.
pub fn webkit_disable_value(variable: usize, video_acceleration: bool, already_set: bool) -> Option<&'static str> {
    let needed = !OFF_ONLY[variable] || !video_acceleration;
    if needed && !already_set {
        Some("1")
    } else {
        None
    }
}

/// Applies the stored video acceleration choice to this process before its
/// first webview exists.
pub fn apply(folders: &Folders) {
    let acceleration = stored_video_acceleration(folders);
    for (index, key) in DISABLE_VARS.iter().enumerate() {
        let already_set = std::env::var_os(key).is_some();
        if let Some(value) = webkit_disable_value(index, acceleration, already_set) {
            // SAFETY: called once at start, before any webview or other thread
            // reads the environment.
            std::env::set_var(key, value);
            SELF_SET[index].store(true, Ordering::SeqCst);
        }
    }
}

/// Removes the variables before every relaunch when this process was the one
/// that set them, so the new process starts from the person's environment and
/// the stored "on" takes effect. A value the person set is left alone.
pub fn clear_self_set() {
    clear_self_set_with(&SELF_SET, |key| {
        // SAFETY: the variable holds the value `apply` wrote; the windows are
        // hidden, the server stopped and the process ends after the relaunch.
        std::env::remove_var(key);
    });
}

/// Removes each variable through `remove` when `self_set` says the shell wrote
/// it and clears its flag; returns whether it removed any. The remover is
/// caller-provided so a test does not change the process environment.
pub fn clear_self_set_with(self_set: &[AtomicBool; 2], mut remove: impl FnMut(&'static str)) -> bool {
    let mut removed = false;
    for (index, flag) in self_set.iter().enumerate() {
        if flag.swap(false, Ordering::SeqCst) {
            remove(DISABLE_VARS[index]);
            removed = true;
        }
    }
    removed
}

/// Applies the choice through caller-provided `is_set` and `set`, for a test
/// that must not change the process environment; returns whether it set any
/// variable.
pub fn apply_with(
    video_acceleration: bool,
    mut is_set: impl FnMut(&'static str) -> bool,
    mut set: impl FnMut(&'static str, &'static str),
) -> bool {
    let mut wrote = false;
    for (index, key) in DISABLE_VARS.iter().enumerate() {
        if let Some(value) = webkit_disable_value(index, video_acceleration, is_set(key)) {
            set(key, value);
            wrote = true;
        }
    }
    wrote
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::AtomicU32;

    fn index_of(key: &str) -> usize {
        DISABLE_VARS.iter().position(|name| *name == key).unwrap()
    }

    fn apply_in(acceleration: bool, env: &mut BTreeMap<String, String>, self_set: &[AtomicBool; 2]) {
        let existing: Vec<(&'static str, bool)> = DISABLE_VARS
            .iter()
            .map(|key| (*key, env.contains_key(*key)))
            .collect();
        let mut written: Vec<&'static str> = Vec::new();
        apply_with(
            acceleration,
            |key| existing.iter().find(|(name, _)| *name == key).unwrap().1,
            |key, value| {
                env.insert(key.to_string(), value.to_string());
                written.push(key);
            },
        );
        for key in written {
            self_set[index_of(key)].store(true, Ordering::SeqCst);
        }
    }

    fn restart(env: &mut BTreeMap<String, String>, self_set: &[AtomicBool; 2]) {
        clear_self_set_with(self_set, |key| {
            env.remove(key);
        });
    }

    fn fresh_self_set() -> [AtomicBool; 2] {
        [AtomicBool::new(false), AtomicBool::new(false)]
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
    fn off_sets_both_variables_unless_the_person_already_did() {
        let mut seen = Vec::new();
        assert!(apply_with(false, |_| false, |key, value| seen.push((key, value))));
        assert_eq!(
            seen,
            vec![
                (DISABLE_DMABUF_RENDERER, "1"),
                (DISABLE_COMPOSITING_MODE, "1"),
            ]
        );

        let mut untouched = Vec::new();
        assert!(!apply_with(false, |_| true, |key, value| untouched.push((key, value))));
        assert!(untouched.is_empty(), "a person's value is left alone");

        // Each variable is decided on its own: one set by the person does not
        // keep the other from being set.
        let mut mixed = Vec::new();
        assert!(apply_with(
            false,
            |key| key == DISABLE_DMABUF_RENDERER,
            |key, value| mixed.push((key, value)),
        ));
        assert_eq!(mixed, vec![(DISABLE_COMPOSITING_MODE, "1")]);
        let mut mixed = Vec::new();
        assert!(apply_with(
            false,
            |key| key == DISABLE_COMPOSITING_MODE,
            |key, value| mixed.push((key, value)),
        ));
        assert_eq!(mixed, vec![(DISABLE_DMABUF_RENDERER, "1")]);
    }

    #[test]
    fn on_sets_only_dmabuf_unless_the_person_already_did() {
        let mut seen = Vec::new();
        assert!(apply_with(true, |_| false, |key, value| seen.push((key, value))));
        assert_eq!(seen, vec![(DISABLE_DMABUF_RENDERER, "1")]);

        let mut untouched = Vec::new();
        assert!(!apply_with(true, |_| true, |key, value| untouched.push((key, value))));
        assert!(untouched.is_empty(), "a person's value is left alone");

        let mut mixed = Vec::new();
        assert!(!apply_with(
            true,
            |key| key == DISABLE_DMABUF_RENDERER,
            |key, value| mixed.push((key, value)),
        ));
        assert!(mixed.is_empty(), "compositing is left alone when acceleration is on");

        let mut mixed = Vec::new();
        assert!(apply_with(
            true,
            |key| key == DISABLE_COMPOSITING_MODE,
            |key, value| mixed.push((key, value)),
        ));
        assert_eq!(mixed, vec![(DISABLE_DMABUF_RENDERER, "1")]);
    }

    #[test]
    fn turning_acceleration_on_applies_through_the_restart() {
        let mut env = BTreeMap::new();
        let self_set = fresh_self_set();
        // First start, stored off: the shell disables DMABUF and compositing in
        // its own process.
        apply_in(false, &mut env, &self_set);
        for key in DISABLE_VARS {
            assert_eq!(env.get(key).map(String::as_str), Some("1"));
        }
        assert!(self_set.iter().all(|flag| flag.load(Ordering::SeqCst)));

        // Confirm -> relaunch: the shell drops its own values before the new
        // process is spawned.
        restart(&mut env, &self_set);
        for key in DISABLE_VARS {
            assert!(!env.contains_key(key));
        }
        assert!(self_set.iter().all(|flag| !flag.load(Ordering::SeqCst)));

        // New process, stored on: DMABUF is still disabled, compositing stays
        // unset, acceleration on.
        apply_in(true, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("1"));
        assert!(!env.contains_key(DISABLE_COMPOSITING_MODE));
        assert!(self_set[index_of(DISABLE_DMABUF_RENDERER)].load(Ordering::SeqCst));
        assert!(!self_set[index_of(DISABLE_COMPOSITING_MODE)].load(Ordering::SeqCst));

        // A later restart of an "on" process drops the DMABUF value and the
        // next start sets it again, compositing never set.
        restart(&mut env, &self_set);
        assert!(!env.contains_key(DISABLE_DMABUF_RENDERER));
        apply_in(true, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("1"));
        assert!(!env.contains_key(DISABLE_COMPOSITING_MODE));

        // Turning it off again still applies through the restart.
        restart(&mut env, &self_set);
        apply_in(false, &mut env, &self_set);
        for key in DISABLE_VARS {
            assert_eq!(env.get(key).map(String::as_str), Some("1"));
        }
    }

    #[test]
    fn a_person_dmabuf_value_survives_the_restart() {
        let mut env = BTreeMap::new();
        env.insert(DISABLE_DMABUF_RENDERER.to_string(), "0".to_string());
        let self_set = fresh_self_set();
        apply_in(false, &mut env, &self_set);
        // The person's variable is left alone; the other one is set.
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
        assert_eq!(env.get(DISABLE_COMPOSITING_MODE).map(String::as_str), Some("1"));
        assert!(!self_set[index_of(DISABLE_DMABUF_RENDERER)].load(Ordering::SeqCst));
        assert!(self_set[index_of(DISABLE_COMPOSITING_MODE)].load(Ordering::SeqCst));
        // The restart drops only the variable the shell set.
        assert!(clear_self_set_with(&self_set, |key| {
            env.remove(key);
        }));
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
        assert!(!env.contains_key(DISABLE_COMPOSITING_MODE));

        // Next start, stored on: the person's value is still left alone and
        // compositing stays unset.
        apply_in(true, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
        assert!(!env.contains_key(DISABLE_COMPOSITING_MODE));
        assert!(!clear_self_set_with(&self_set, |key| {
            env.remove(key);
        }));
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("0"));
    }

    #[test]
    fn a_person_compositing_value_survives_the_restart() {
        let mut env = BTreeMap::new();
        env.insert(DISABLE_COMPOSITING_MODE.to_string(), "0".to_string());
        let self_set = fresh_self_set();
        apply_in(false, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("1"));
        assert_eq!(env.get(DISABLE_COMPOSITING_MODE).map(String::as_str), Some("0"));
        assert!(clear_self_set_with(&self_set, |key| {
            env.remove(key);
        }));
        assert!(!env.contains_key(DISABLE_DMABUF_RENDERER));
        assert_eq!(env.get(DISABLE_COMPOSITING_MODE).map(String::as_str), Some("0"));

        // Stored on: only DMABUF is set again; the person's compositing value
        // is left alone.
        apply_in(true, &mut env, &self_set);
        assert_eq!(env.get(DISABLE_DMABUF_RENDERER).map(String::as_str), Some("1"));
        assert_eq!(env.get(DISABLE_COMPOSITING_MODE).map(String::as_str), Some("0"));
    }
}
