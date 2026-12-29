//! Dictation delivery: clipboard, wait, paste key (criteria 1 to 7, C1-C8).
//!
//! One clipboard owner lives for the whole app, so the selection survives the
//! paste and can still be read seconds later. On X11 the text is written to the
//! clipboard and to PRIMARY; after 100 ms the paste chord goes to the program
//! in front (`Shift+Insert` for a terminal, `Ctrl+V` otherwise). On Wayland only
//! the clipboard is written and the answer says why nothing was pasted.

use crate::linux::session::{active_window_class, is_terminal_class, SessionKind};
use arboard::Clipboard;
#[cfg(target_os = "linux")]
use arboard::SetExtLinux;
use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use serde::Serialize;
use std::thread::sleep;
use std::time::Duration;

/// Time between writing the selections and sending the paste chord.
pub const PASTE_DELAY: Duration = Duration::from_millis(100);

/// The paste chord of the target window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PasteKey {
    /// Terminals: `Shift+Insert`.
    ShiftInsert,
    /// Every other program: `Ctrl+V`.
    CtrlV,
}

/// What the orb page shows after a delivery.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DeliveryResult {
    /// The text reached the clipboard.
    pub clipboard: bool,
    /// The paste chord was sent to the program in front.
    pub pasted: bool,
    /// Why it was not pasted, when it was not.
    pub reason: Option<String>,
}

/// The paste key for a target window class; terminals get `Shift+Insert`.
pub fn paste_key_for_class(class: Option<&str>) -> PasteKey {
    if class.map(is_terminal_class).unwrap_or(false) {
        PasteKey::ShiftInsert
    } else {
        PasteKey::CtrlV
    }
}

/// Removes control characters from a text. With `terminal`, every line break
/// becomes one space and outer spaces are trimmed, so a command never runs.
pub fn clean_text(text: &str, terminal: bool) -> String {
    let mut cleaned = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\r' {
            // CRLF is one line break, as is a lone CR.
            if chars.peek() == Some(&'\n') {
                chars.next();
            }
            cleaned.push('\n');
        } else if ch == '\n' {
            cleaned.push('\n');
        } else if ch == '\t' {
            cleaned.push('\t');
        } else if ch.is_control() {
            // Other control characters (ESC, C0, DEL, C1) never reach a target.
        } else {
            cleaned.push(ch);
        }
    }
    if !terminal {
        return cleaned;
    }
    let mut out = String::with_capacity(cleaned.len());
    let mut in_break = false;
    for ch in cleaned.chars() {
        if ch == '\n' {
            if !in_break {
                out.push(' ');
                in_break = true;
            }
        } else {
            in_break = false;
            out.push(ch);
        }
    }
    out.trim().to_string()
}

/// The operations a delivery performs; tests replace them with a recorder.
pub trait DeliveryBackend {
    /// Ensures a long-lived clipboard and writes the clipboard selection.
    fn write_clipboard(&mut self, text: &str) -> Result<(), String>;
    /// Writes the PRIMARY selection (X11 only).
    fn write_primary(&mut self, text: &str) -> Result<(), String>;
    /// Sends the paste chord to the program in front.
    fn send_paste(&mut self, key: PasteKey) -> Result<(), String>;
    /// Waits before the paste chord.
    fn wait(&mut self, duration: Duration);
}

/// Performs one delivery through `backend`, cleaning the text for the target.
pub fn perform_delivery<B: DeliveryBackend + ?Sized>(
    backend: &mut B,
    text: &str,
    session: SessionKind,
    terminal: bool,
) -> DeliveryResult {
    let cleaned = clean_text(text, terminal);
    if let Err(error) = backend.write_clipboard(&cleaned) {
        let reason = format!("Clipboard set_text failed: {error}");
        return DeliveryResult {
            clipboard: false,
            pasted: false,
            reason: Some(reason),
        };
    }
    if session.supports_paste() {
        if let Err(error) = backend.write_primary(&cleaned) {
            let reason = format!("Clipboard primary selection failed: {error}");
            return DeliveryResult {
                clipboard: false,
                pasted: false,
                reason: Some(reason),
            };
        }
        backend.wait(PASTE_DELAY);
        let key = if terminal { PasteKey::ShiftInsert } else { PasteKey::CtrlV };
        match backend.send_paste(key) {
            Ok(()) => DeliveryResult {
                clipboard: true,
                pasted: true,
                reason: None,
            },
            Err(error) => DeliveryResult {
                clipboard: true,
                pasted: false,
                reason: Some(format!("Paste failed: {error}")),
            },
        }
    } else {
        DeliveryResult {
            clipboard: true,
            pasted: false,
            reason: Some("Session does not support auto-paste".to_string()),
        }
    }
}

/// The real clipboard and keyboard of the person, with one clipboard owner kept
/// for the whole life of the app.
pub struct SystemBackend {
    clipboard: Option<Clipboard>,
}

impl SystemBackend {
    /// Builds the backend; the clipboard is opened at the first delivery and
    /// kept from then on.
    pub fn new() -> Self {
        Self { clipboard: None }
    }

    fn clipboard(&mut self) -> Result<&mut Clipboard, String> {
        if self.clipboard.is_none() {
            self.clipboard = Clipboard::new().ok();
        }
        self.clipboard
            .as_mut()
            .ok_or_else(|| "Clipboard init failed".to_string())
    }
}

impl Default for SystemBackend {
    fn default() -> Self {
        Self::new()
    }
}

impl DeliveryBackend for SystemBackend {
    fn write_clipboard(&mut self, text: &str) -> Result<(), String> {
        let clipboard = self.clipboard()?;
        clipboard.set_text(text).map_err(|error| error.to_string())
    }

    fn write_primary(&mut self, text: &str) -> Result<(), String> {
        #[cfg(target_os = "linux")]
        {
            let clipboard = self.clipboard()?;
            clipboard
                .set()
                .clipboard(arboard::LinuxClipboardKind::Primary)
                .text(text)
                .map_err(|error| error.to_string())
        }
        #[cfg(not(target_os = "linux"))]
        {
            let _ = text;
            Ok(())
        }
    }

    fn send_paste(&mut self, key: PasteKey) -> Result<(), String> {
        let mut enigo = Enigo::new(&Settings::default()).map_err(|error| error.to_string())?;
        match key {
            PasteKey::ShiftInsert => enigo
                .key(Key::Shift, Direction::Press)
                .and_then(|_| enigo.key(Key::Insert, Direction::Click))
                .and_then(|_| enigo.key(Key::Shift, Direction::Release))
                .map_err(|error| error.to_string()),
            PasteKey::CtrlV => enigo
                .key(Key::Control, Direction::Press)
                .and_then(|_| enigo.key(Key::Unicode('v'), Direction::Click))
                .and_then(|_| enigo.key(Key::Control, Direction::Release))
                .map_err(|error| error.to_string()),
        }
    }

    fn wait(&mut self, duration: Duration) {
        sleep(duration);
    }
}

/// One delivery service with one clipboard owner for the life of the app.
pub struct Delivery {
    backend: SystemBackend,
}

impl Delivery {
    /// Builds the delivery owner.
    pub fn new() -> Self {
        Self {
            backend: SystemBackend::new(),
        }
    }

    /// Delivers `text` to the program in front of the screen.
    pub fn deliver(&mut self, text: &str) -> DeliveryResult {
        let session = SessionKind::current();
        let terminal = paste_key_for_class(active_window_class().as_deref()) == PasteKey::ShiftInsert;
        perform_delivery(&mut self.backend, text, session, terminal)
    }
}

impl Default for Delivery {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct FakeBackend {
        events: RefCell<Vec<String>>,
        fail_clipboard: bool,
        fail_primary: bool,
        fail_paste: bool,
    }

    impl FakeBackend {
        fn ok() -> Self {
            Self {
                events: RefCell::new(Vec::new()),
                fail_clipboard: false,
                fail_primary: false,
                fail_paste: false,
            }
        }

        fn events(&self) -> Vec<String> {
            self.events.borrow().clone()
        }
    }

    impl DeliveryBackend for FakeBackend {
        fn write_clipboard(&mut self, text: &str) -> Result<(), String> {
            self.events.borrow_mut().push(format!("clipboard:{text}"));
            if self.fail_clipboard {
                Err("refused".into())
            } else {
                Ok(())
            }
        }

        fn write_primary(&mut self, text: &str) -> Result<(), String> {
            self.events.borrow_mut().push(format!("primary:{text}"));
            if self.fail_primary {
                Err("refused".into())
            } else {
                Ok(())
            }
        }

        fn send_paste(&mut self, key: PasteKey) -> Result<(), String> {
            let name = match key {
                PasteKey::ShiftInsert => "Shift+Insert",
                PasteKey::CtrlV => "Ctrl+V",
            };
            self.events.borrow_mut().push(format!("paste:{name}"));
            if self.fail_paste {
                Err("no keyboard".into())
            } else {
                Ok(())
            }
        }

        fn wait(&mut self, duration: Duration) {
            self.events.borrow_mut().push(format!("wait:{}ms", duration.as_millis()));
        }
    }

    #[test]
    fn writes_both_selections_then_sends_the_key() {
        let mut backend = FakeBackend::ok();
        let result = perform_delivery(&mut backend, "hello", SessionKind::X11, false);
        assert_eq!(
            result,
            DeliveryResult {
                clipboard: true,
                pasted: true,
                reason: None
            }
        );
        assert_eq!(
            backend.events(),
            vec![
                "clipboard:hello".to_string(),
                "primary:hello".to_string(),
                format!("wait:{}ms", PASTE_DELAY.as_millis()),
                "paste:Ctrl+V".to_string(),
            ]
        );
        let mut terminal = FakeBackend::ok();
        let result = perform_delivery(&mut terminal, "ls", SessionKind::X11, true);
        assert!(result.pasted);
        assert_eq!(terminal.events().last().unwrap(), "paste:Shift+Insert");
    }

    #[test]
    fn wayland_only_copies() {
        let mut backend = FakeBackend::ok();
        let result = perform_delivery(&mut backend, "hello", SessionKind::Wayland, false);
        assert!(result.clipboard);
        assert!(!result.pasted);
        let reason = result.reason.unwrap_or_default();
        assert!(reason.contains("does not support auto-paste"), "{reason}");
        assert_eq!(backend.events(), vec!["clipboard:hello".to_string()]);
    }

    #[test]
    fn no_key_without_clipboard() {
        let mut backend = FakeBackend::ok();
        backend.fail_clipboard = true;
        let result = perform_delivery(&mut backend, "hello", SessionKind::X11, false);
        assert!(!result.clipboard);
        assert!(!result.pasted);
        assert!(result.reason.unwrap_or_default().contains("Clipboard"));
        assert!(
            backend.events().iter().all(|event| !event.starts_with("paste:")),
            "no key may be sent when the clipboard refuses the text: {:?}",
            backend.events()
        );
    }

    #[test]
    fn cleans_by_target() {
        assert_eq!(clean_text("ls\n", true), "ls");
        assert_eq!(clean_text("a\nb", true), "a b");
        assert_eq!(clean_text("a\nb", false), "a\nb");
        for control in ["\x1b", "\x03", "\x00"] {
            assert_eq!(clean_text(&format!("a{control}b"), true), "ab");
            assert_eq!(clean_text(&format!("a{control}b"), false), "ab");
        }
        assert_eq!(clean_text("a\r\nb", true), "a b");
        assert_eq!(clean_text("a\r\nb", false), "a\nb");
        assert_eq!(clean_text("a\rb", false), "a\nb");
        let mut backend = FakeBackend::ok();
        let result = perform_delivery(&mut backend, "ls\n\x1b", SessionKind::X11, true);
        assert!(result.pasted);
        assert_eq!(backend.events()[0], "clipboard:ls");
    }

    #[test]
    fn paste_key_uses_the_whole_window_class() {
        assert_eq!(paste_key_for_class(Some("kitty\0Kitty\0")), PasteKey::ShiftInsert);
        assert_eq!(paste_key_for_class(Some("postman\0Postman\0")), PasteKey::CtrlV);
        assert_eq!(paste_key_for_class(None), PasteKey::CtrlV);
    }
}
