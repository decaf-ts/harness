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
    let Ok(connection) = zbus::blocking::Connection::session() else {
        return false;
    };
    WATCHER_NAMES.iter().any(|name| name_has_owner(&connection, name))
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
