//! The one global key of the voice plugin (criteria 8 to 13, C9-C15).
//!
//! The key of `VoiceSettings.shortcut` is held for the whole computer while the
//! voice plugin is on and the session is X11. Press and release reach the orb
//! page as two different events; a key repeat (a second Pressed without a
//! Release) is ignored. Changing the key releases the old one before holding
//! the new one, with no restart. Another program holding the key is an error
//! the panel shows; the app goes on.

use global_hotkey::hotkey::HotKey;
use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
use std::str::FromStr;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

/// Press or release of the configured global key.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyAction {
    /// The key went down.
    Press,
    /// The key went up.
    Release,
}

impl KeyAction {
    /// The name the orb page hears (`press` or `release`).
    pub fn as_str(self) -> &'static str {
        match self {
            KeyAction::Press => "press",
            KeyAction::Release => "release",
        }
    }
}

/// Turns key states into press/release events, dropping auto-repeats.
#[derive(Debug, Default)]
pub struct KeyTracker {
    down: bool,
}

impl KeyTracker {
    /// Feeds one state and returns the event only when the state really changed.
    pub fn feed(&mut self, state: HotKeyState) -> Option<KeyAction> {
        match state {
            HotKeyState::Pressed => {
                if self.down {
                    None
                } else {
                    self.down = true;
                    Some(KeyAction::Press)
                }
            }
            HotKeyState::Released => {
                if self.down {
                    self.down = false;
                    Some(KeyAction::Release)
                } else {
                    None
                }
            }
        }
    }

    /// Forgets the current state, so the next press is reported even after a
    /// key that went up while the app did not see it.
    pub fn reset(&mut self) {
        self.down = false;
    }
}

/// Holds the one global key and reports registration failures.
pub struct HotkeyManager {
    manager: Option<GlobalHotKeyManager>,
    current: Option<HotKey>,
    init_error: Option<String>,
    last_error: Option<String>,
    active_id: Arc<AtomicU32>,
}

impl HotkeyManager {
    /// Creates the manager; a missing display leaves it unavailable, not fatal.
    pub fn new() -> Self {
        let (manager, init_error) = match GlobalHotKeyManager::new() {
            Ok(manager) => (Some(manager), None),
            Err(error) => (
                None,
                Some(format!(
                    "Global hotkeys are unavailable: the hotkey manager failed to initialize: {error}"
                )),
            ),
        };
        Self {
            manager,
            current: None,
            init_error: init_error.clone(),
            last_error: init_error,
            active_id: Arc::new(AtomicU32::new(0)),
        }
    }

    /// Whether a key is currently held.
    pub fn is_held(&self) -> bool {
        self.current.is_some()
    }

    /// Why the key is not held, when it is not; `None` while the key works.
    pub fn error(&self) -> Option<String> {
        self.last_error.clone()
    }

    /// Releases the key in use, if any.
    pub fn release(&mut self) {
        if let Some(key) = self.current.take() {
            if let Some(manager) = &self.manager {
                let _ = manager.unregister(key);
            }
        }
        self.active_id.store(0, Ordering::SeqCst);
        if self.init_error.is_none() {
            self.last_error = None;
        } else {
            self.last_error = self.init_error.clone();
        }
    }

    /// Releases the old key and holds `key` (`F1` to `F24`); empty releases only.
    pub fn set_key(&mut self, key: Option<&str>) -> Result<(), String> {
        self.release();
        let Some(raw) = key.map(str::trim).filter(|value| !value.is_empty()) else {
            return Ok(());
        };
        let Some(manager) = &self.manager else {
            let reason = self
                .init_error
                .clone()
                .unwrap_or_else(|| "Global hotkeys are unavailable".to_string());
            self.last_error = Some(reason.clone());
            return Err(reason);
        };
        if !is_function_key(raw) {
            let reason = format!("Invalid hotkey '{raw}': expected F1 to F24");
            self.last_error = Some(reason.clone());
            return Err(reason);
        }
        let parsed = HotKey::from_str(raw).map_err(|error| {
            let reason = format!("Invalid hotkey '{raw}': {error}");
            self.last_error = Some(reason.clone());
            reason
        })?;
        if let Err(error) = manager.register(parsed) {
            let reason = format!("Failed to register hotkey '{raw}': {error}");
            self.last_error = Some(reason.clone());
            return Err(reason);
        }
        self.active_id.store(parsed.id(), Ordering::SeqCst);
        self.current = Some(parsed);
        self.last_error = None;
        Ok(())
    }

    /// Starts the thread that turns key events into press/release actions.
    /// Call once per process; events of a key that is no longer held are dropped.
    pub fn start_listener<F>(&self, sink: F)
    where
        F: Fn(KeyAction) + Send + 'static,
    {
        let active_id = self.active_id.clone();
        std::thread::spawn(move || {
            let receiver = GlobalHotKeyEvent::receiver();
            let mut tracker = KeyTracker::default();
            loop {
                match receiver.try_recv() {
                    Ok(event) => {
                        let expected = active_id.load(Ordering::SeqCst);
                        if expected == 0 || event.id() != expected {
                            tracker.reset();
                            continue;
                        }
                        if let Some(action) = tracker.feed(event.state()) {
                            sink(action);
                        }
                    }
                    Err(_) => {
                        if active_id.load(Ordering::SeqCst) == 0 {
                            tracker.reset();
                        }
                        std::thread::sleep(Duration::from_millis(10));
                    }
                }
            }
        });
    }
}

/// Whether `raw` is one of F1 to F24, the only keys the settings accept.
fn is_function_key(raw: &str) -> bool {
    let Some(number) = raw.strip_prefix('F') else {
        return false;
    };
    if number.is_empty() || number.starts_with('0') || !number.chars().all(|ch| ch.is_ascii_digit()) {
        return false;
    }
    matches!(number.parse::<u8>(), Ok(1..=24))
}

impl Default for HotkeyManager {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn press_and_release_are_apart() {
        let mut tracker = KeyTracker::default();
        assert_eq!(tracker.feed(HotKeyState::Pressed), Some(KeyAction::Press));
        // A repeat while the key stays down is not a second press.
        assert_eq!(tracker.feed(HotKeyState::Pressed), None);
        assert_eq!(tracker.feed(HotKeyState::Released), Some(KeyAction::Release));
        assert_eq!(tracker.feed(HotKeyState::Released), None);
        assert_eq!(tracker.feed(HotKeyState::Pressed), Some(KeyAction::Press));
        assert_eq!(tracker.feed(HotKeyState::Released), Some(KeyAction::Release));
    }

    #[test]
    fn invalid_keys_are_refused_with_a_reason() {
        let mut manager = HotkeyManager::new();
        let result = manager.set_key(Some("Ctrl+F8"));
        assert!(result.is_err());
        assert!(manager.error().unwrap_or_default().contains("Ctrl+F8"));
        assert!(!manager.is_held());
    }
}
