//! Close-to-tray rules (criteria 34, 35 and C43).
//!
//! The same table decides what closing the window does and whether a start
//! with `--hidden` stays in the tray: hide only when close to tray is on and
//! the desktop shows tray icons; every other pair ends the app (or shows the
//! window at start).

/// What closing the last window does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CloseAction {
    /// The app stays in the tray.
    Hide,
    /// The app ends.
    Quit,
}

/// Decides what closing the window does for the pair of choices.
pub fn close_action(close_to_tray: bool, tray_present: bool) -> CloseAction {
    if close_to_tray && tray_present {
        CloseAction::Hide
    } else {
        CloseAction::Quit
    }
}

/// Whether the app started with `--hidden` stays in the tray with no window.
pub fn starts_hidden(hidden_arg: bool, close_to_tray: bool, tray_present: bool) -> bool {
    hidden_arg && close_to_tray && tray_present
}

/// Whether the desktop shows tray icons: a StatusNotifier watcher owns a name
/// on the session bus.
pub fn tray_present() -> bool {
    let Ok(connection) = zbus::blocking::Connection::session() else {
        return false;
    };
    ["org.kde.StatusNotifierWatcher", "org.freedesktop.StatusNotifierWatcher"]
        .iter()
        .any(|name| {
            connection
                .call_method(
                    Some("org.freedesktop.DBus"),
                    "/org/freedesktop/DBus",
                    Some("org.freedesktop.DBus"),
                    "NameHasOwner",
                    &(name,),
                )
                .ok()
                .and_then(|reply| reply.body().deserialize::<bool>().ok())
                .unwrap_or(false)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hides_only_when_it_can_come_back() {
        let table = [
            (true, true, CloseAction::Hide),
            (true, false, CloseAction::Quit),
            (false, true, CloseAction::Quit),
            (false, false, CloseAction::Quit),
        ];
        for (close_to_tray, tray_present, expected) in table {
            assert_eq!(close_action(close_to_tray, tray_present), expected);
        }

        let hidden = [
            (true, true, true, true),
            (true, true, false, false),
            (true, false, true, false),
            (true, false, false, false),
            (false, true, true, false),
            (false, true, false, false),
            (false, false, true, false),
            (false, false, false, false),
        ];
        for (hidden_arg, close_to_tray, tray_present, expected) in hidden {
            assert_eq!(starts_hidden(hidden_arg, close_to_tray, tray_present), expected);
        }
    }
}
