//! One instance of the app (criterion 23).
//!
//! With a session bus, `tauri-plugin-single-instance` takes the D-Bus name; a
//! second launch calls back into the first (which shows its window) and ends
//! with code 0. Without a session bus the plugin cannot run, so the first
//! process holds `instance.lock` of door 2 and a second launch prints a message
//! and ends without starting a server.

use crate::linux::folders::Folders;
use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};

/// Result of taking the instance place without a session bus.
pub enum InstancePlace {
    /// This process is the first; the file stays locked while the guard lives.
    First(InstanceGuard),
    /// Another process holds the lock; its pid when it could be read.
    AlreadyRunning {
        /// Process id written in the lock file.
        pid: Option<u32>,
    },
}

/// Keeps the lock file open (and locked) for the life of the process.
pub struct InstanceGuard {
    _file: File,
}

/// Whether a session bus is reachable.
pub fn session_bus_available() -> bool {
    zbus::blocking::Connection::session().is_ok()
}

/// Takes the instance place through `instance.lock`; used when there is no
/// session bus.
pub fn guard_without_bus(folders: &Folders) -> InstancePlace {
    if let Some(parent) = folders.instance_lock.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let mut file = match OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(&folders.instance_lock)
    {
        Ok(file) => file,
        Err(_) => return InstancePlace::First(InstanceGuard { _file: lock_dummy() }),
    };
    // A transient `WouldBlock` can come from a child forked by another thread
    // before its `exec` closes the inherited descriptor; retry briefly so a
    // live holder is still reported while a fork window is not.
    let mut locked = false;
    for attempt in 0..25 {
        match file.try_lock() {
            Ok(()) => {
                locked = true;
                break;
            }
            Err(std::fs::TryLockError::WouldBlock) => {
                if attempt < 24 {
                    std::thread::sleep(std::time::Duration::from_millis(20));
                }
            }
            Err(_) => break,
        }
    }
    if locked {
        let _ = file.set_len(0);
        let _ = file.seek(SeekFrom::Start(0));
        let _ = writeln!(file, "{}", std::process::id());
        let _ = file.flush();
        InstancePlace::First(InstanceGuard { _file: file })
    } else {
        let mut text = String::new();
        let _ = file.seek(SeekFrom::Start(0));
        let _ = file.read_to_string(&mut text);
        let pid = text.trim().parse::<u32>().ok();
        InstancePlace::AlreadyRunning { pid }
    }
}

fn lock_dummy() -> File {
    OpenOptions::new()
        .read(true)
        .open("/dev/null")
        .unwrap_or_else(|_| panic!("cannot open /dev/null"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-instance-{}-{tag}-{n}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn one_holder_at_a_time() {
        let dir = temp_dir("lock");
        let folders = Folders::from_env(|_| None, &dir);
        let guard = match guard_without_bus(&folders) {
            InstancePlace::First(guard) => guard,
            InstancePlace::AlreadyRunning { .. } => panic!("first must take the place"),
        };
        match guard_without_bus(&folders) {
            InstancePlace::AlreadyRunning { pid } => assert_eq!(pid, Some(std::process::id())),
            InstancePlace::First(_) => panic!("second must not take the place"),
        }
        drop(guard);
        match guard_without_bus(&folders) {
            InstancePlace::First(_) => {}
            InstancePlace::AlreadyRunning { .. } => panic!("third must take the place after the first ended"),
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
