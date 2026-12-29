//! The Linux session: X11 or Wayland, and the window class in front.
//!
//! The paste key and the clipboard selections depend on the session; the
//! terminal classes are compared by whole window class name, never by a
//! substring, so `postman` and `rustdesk` stay ordinary editors.

/// The display session the app runs on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionKind {
    /// X11: clipboard, primary selection, paste key and global hotkey work.
    X11,
    /// Wayland: the text is copied to the clipboard only; no paste key.
    Wayland,
}

impl SessionKind {
    /// Reads `XDG_SESSION_TYPE`; anything other than Wayland is treated as X11.
    pub fn current() -> Self {
        Self::from_value(std::env::var("XDG_SESSION_TYPE").ok().as_deref())
    }

    /// Classifies one session type value.
    pub fn from_value(value: Option<&str>) -> Self {
        match value.map(str::trim).map(str::to_ascii_lowercase).as_deref() {
            Some("wayland") => SessionKind::Wayland,
            _ => SessionKind::X11,
        }
    }

    /// Whether the session allows the paste key and the primary selection.
    pub fn supports_paste(self) -> bool {
        matches!(self, SessionKind::X11)
    }

    /// Whether the session allows a global hotkey.
    pub fn supports_hotkeys(self) -> bool {
        matches!(self, SessionKind::X11)
    }
}

/// Terminal classes whose paste chord is `Shift+Insert`.
const TERMINAL_CLASSES: &[&str] = &[
    "gnome-terminal",
    "gnome-terminal-server",
    "alacritty",
    "kitty",
    "xterm",
    "terminator",
    "konsole",
    "urxvt",
    "rxvt",
    "org.wezfurlong.wezterm",
    "wezterm",
    "foot",
    "tilix",
    "st",
    "xfce4-terminal",
    "mate-terminal",
    "rio",
    "contour",
    "warp",
];

/// Whether one whole window class is a terminal.
pub fn terminal_by_whole_name(name: &str) -> bool {
    let candidate = name.trim().to_ascii_lowercase();
    !candidate.is_empty() && TERMINAL_CLASSES.contains(&candidate.as_str())
}

/// Whether a `WM_CLASS` property value (instance and class separated by NUL
/// bytes) belongs to a terminal. Every token is a whole name.
pub fn is_terminal_class(raw: &str) -> bool {
    raw.split('\0')
        .map(str::trim)
        .filter(|token| !token.is_empty())
        .any(terminal_by_whole_name)
}

/// Root pointer position on X11, when it can be read.
pub fn pointer_position() -> Option<(i32, i32)> {
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::ConnectionExt;
    let (conn, screen_num) = x11rb::connect(None).ok()?;
    let root = conn.setup().roots.get(screen_num)?.root;
    let reply = conn.query_pointer(root).ok()?.reply().ok()?;
    Some((reply.root_x as i32, reply.root_y as i32))
}

/// `WM_CLASS` of the active top-level window on X11, when it can be read.
pub fn active_window_class() -> Option<String> {
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{AtomEnum, ConnectionExt};

    let (conn, screen_num) = x11rb::connect(None).ok()?;
    let roots = &conn.setup().roots;
    if screen_num >= roots.len() {
        return None;
    }
    let root = roots[screen_num].root;
    let atom = conn.intern_atom(false, b"_NET_ACTIVE_WINDOW").ok()?;
    let atom_reply = atom.reply().ok()?;
    let prop = conn
        .get_property(false, root, atom_reply.atom, AtomEnum::WINDOW, 0, 1)
        .ok()?;
    let prop_reply = prop.reply().ok()?;
    if prop_reply.value.len() < 4 {
        return None;
    }
    let bytes: [u8; 4] = prop_reply.value[0..4].try_into().ok()?;
    let win_id = u32::from_ne_bytes(bytes);
    if win_id == 0 {
        return None;
    }
    let class = conn
        .get_property(false, win_id, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 1024)
        .ok()?;
    let class_reply = class.reply().ok()?;
    let value = String::from_utf8_lossy(&class_reply.value).to_string();
    if value.trim_matches('\0').trim().is_empty() {
        None
    } else {
        Some(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_type_is_wayland_only_when_said() {
        assert_eq!(SessionKind::from_value(Some("wayland")), SessionKind::Wayland);
        assert_eq!(SessionKind::from_value(Some(" Wayland ")), SessionKind::Wayland);
        assert_eq!(SessionKind::from_value(Some("x11")), SessionKind::X11);
        assert_eq!(SessionKind::from_value(None), SessionKind::X11);
        assert!(!SessionKind::Wayland.supports_paste());
        assert!(!SessionKind::Wayland.supports_hotkeys());
        assert!(SessionKind::X11.supports_paste());
    }

    #[test]
    fn terminal_by_whole_name() {
        use super::terminal_by_whole_name as is_terminal_name;
        for name in ["gnome-terminal-server", "kitty", "org.wezfurlong.wezterm", "xterm"] {
            assert!(is_terminal_name(name), "{name} must be a terminal");
            assert!(is_terminal_class(&format!("{name}\0{name}\0")), "{name} WM_CLASS");
        }
        for name in ["code", "firefox", "postman", "rustdesk"] {
            assert!(!is_terminal_name(name), "{name} must not be a terminal");
            assert!(!is_terminal_class(&format!("{name}\0{name}\0")), "{name} WM_CLASS");
        }
        // Whole names: a word that merely contains a class name is no terminal.
        assert!(!is_terminal_class("postman\0Postman\0"));
        assert!(!is_terminal_class("rustdesk\0RustDesk\0"));
        assert!(is_terminal_class("gnome-terminal-server\0Gnome-terminal\0"));
    }
}
