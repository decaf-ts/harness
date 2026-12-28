//! Session bus helpers that are only of Linux: whether a bus is reachable,
//! whether a tray host owns a StatusNotifier name, and showing the window of
//! the first instance.

use std::path::Path;

/// Names a desktop's tray host owns on the session bus.
pub const WATCHER_NAMES: [&str; 2] = ["org.kde.StatusNotifierWatcher", "org.freedesktop.StatusNotifierWatcher"];

/// D-Bus name the single-instance plugin takes (identifier + `.SingleInstance`).
const SINGLE_INSTANCE_NAME: &str = "io.github.decaf-ts.harness.SingleInstance";

/// Whether a session bus is reachable.
pub fn session_bus_available() -> bool {
    zbus::blocking::Connection::session().is_ok()
}

fn name_has_owner(connection: &zbus::blocking::Connection, name: &str) -> bool {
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
}

/// Whether the desktop shows tray icons: a StatusNotifier watcher owns a name
/// on the session bus.
pub fn tray_present() -> bool {
    session_connection()
        .map(|connection| tray_present_on(&connection))
        .unwrap_or(false)
}

pub fn session_connection() -> Option<zbus::blocking::Connection> {
    zbus::blocking::Connection::session().ok()
}

pub fn tray_present_on(connection: &zbus::blocking::Connection) -> bool {
    WATCHER_NAMES
        .iter()
        .any(|name| name_has_owner(connection, name))
}

/// One kept session-bus connection for tray presence and its changes.
#[derive(Clone)]
pub struct TrayBus {
    connection: zbus::blocking::Connection,
}

impl TrayBus {
    /// Opens the one connection; `None` when there is no session bus.
    pub fn connect() -> Option<Self> {
        session_connection().map(|connection| Self { connection })
    }

    /// Whether a tray host is present now, on the kept connection.
    pub fn present(&self) -> bool {
        tray_present_on(&self.connection)
    }

    /// Reports the current presence and then every change, following
    /// `NameOwnerChanged` on the same connection (no polling, no new
    /// connection per check).
    pub fn watch<F>(&self, mut on_change: F)
    where
        F: FnMut(bool),
    {
        let mut last = self.present();
        on_change(last);
        let rule = match zbus::MatchRule::builder()
            .msg_type(zbus::message::Type::Signal)
            .sender("org.freedesktop.DBus")
            .and_then(|rule| rule.interface("org.freedesktop.DBus"))
            .and_then(|rule| rule.member("NameOwnerChanged"))
        {
            Ok(rule) => rule.build(),
            Err(_) => return,
        };
        let Ok(mut messages) =
            zbus::blocking::MessageIterator::for_match_rule(rule, &self.connection, Some(16))
        else {
            return;
        };
        for message in &mut messages {
            let Ok(message) = message else {
                break;
            };
            let Some(signal) = zbus::fdo::NameOwnerChanged::from_message(message) else {
                continue;
            };
            let Ok(args) = signal.args() else {
                continue;
            };
            if !WATCHER_NAMES.contains(&args.name().as_str()) {
                continue;
            }
            let present = self.present();
            if present != last {
                last = present;
                on_change(present);
            }
        }
    }
}

/// Tells the first instance, over the session bus, to show its window.
/// Returns whether a first instance answered.
pub fn show_first_instance(args: &[String], cwd: &Path) -> bool {
    let Ok(connection) = zbus::blocking::Connection::session() else {
        return false;
    };
    if !name_has_owner(&connection, SINGLE_INSTANCE_NAME) {
        return false;
    }
    let path = format!("/{}", SINGLE_INSTANCE_NAME.replace('.', "/").replace('-', "_"));
    let cwd = cwd.to_string_lossy().to_string();
    connection
        .call_method(
            Some(SINGLE_INSTANCE_NAME),
            path.as_str(),
            Some("org.SingleInstance.DBus"),
            "ExecuteCallback",
            &(args.to_vec(), cwd),
        )
        .is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_single_instance_path_is_a_dbus_object_path() {
        let path = format!("/{}", SINGLE_INSTANCE_NAME.replace('.', "/").replace('-', "_"));
        assert_eq!(path, "/io/github/decaf_ts/harness/SingleInstance");
        assert!(path.chars().all(|c| c.is_ascii_alphanumeric() || c == '/' || c == '_'));
    }

    #[test]
    fn watcher_names_are_well_known_bus_names() {
        for name in WATCHER_NAMES {
            assert!(name.contains('.') && !name.starts_with('.') && !name.ends_with('.'));
        }
    }
}
