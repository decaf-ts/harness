//! One instance of the app (criterion 23).
//!
//! Every launch takes `instance.lock` of door 2, with or without a session bus:
//! the lock is the single owner of the instance place, and the server keeps the
//! descriptor open until it ends, so a new launch waits for an old server that
//! is still closing instead of writing the same data beside it. When the place
//! is taken, the session bus only serves to show the window of the first
//! instance; without a bus, or when the first has none, a message is printed and
//! the launch ends with code 0.

use crate::linux::bus::{self, session_bus_available};
use crate::linux::folders::Folders;
use crate::linux::process::is_process_alive;
use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::os::fd::{AsRawFd, RawFd};
use std::time::{Duration, Instant};

/// How long a launch waits for a lock held by an old server whose app is gone
/// or by an app that is already quitting.
const STALE_LOCK_WAIT: Duration = Duration::from_secs(35);
/// Text written in the lock file when the app begins an orderly quit.
const QUITTING_MARKER: &str = "quitting";

/// Result of taking the instance place.
pub enum InstancePlace {
    /// This process is the first; the file stays locked while the guard lives.
    First(InstanceGuard),
    /// Another process (or the server it left closing) holds the lock.
    AlreadyRunning {
        /// Process id written in the lock file.
        pid: Option<u32>,
    },
    /// The lock file could not be opened; the app must not go on as first.
    Unavailable {
        /// Why the lock file could not be opened.
        reason: String,
    },
}

/// Keeps the lock file open (and locked) for the life of the process.
pub struct InstanceGuard {
    file: File,
}

impl InstanceGuard {
    /// Descriptor of the lock file, passed to the server so the lock stays held
    /// until the server ends.
    pub fn raw_fd(&self) -> RawFd {
        self.file.as_raw_fd()
    }
}

/// Takes the instance place through `instance.lock`. Used on every launch.
pub fn take_place(folders: &Folders) -> InstancePlace {
    if let Some(parent) = folders.instance_lock.parent() {
        if let Err(error) = std::fs::create_dir_all(parent) {
            return InstancePlace::Unavailable {
                reason: error.to_string(),
            };
        }
    }
    let mut file = match OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(&folders.instance_lock)
    {
        Ok(file) => file,
        Err(error) => {
            return InstancePlace::Unavailable {
                reason: error.to_string(),
            }
        }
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
                    std::thread::sleep(Duration::from_millis(20));
                }
            }
            Err(_) => break,
        }
    }
    if !locked {
        let owner = read_owner(&mut file);
        let pid = match owner {
            LockOwner::Pid(pid) => Some(pid),
            LockOwner::Quitting | LockOwner::Unknown => None,
        };
        let wait = match owner {
            LockOwner::Quitting => true,
            LockOwner::Pid(pid) => !is_process_alive(pid),
            LockOwner::Unknown => false,
        };
        if wait {
            // The app that took the lock is gone or quitting, but its server
            // may still be stopping with the lock descriptor inherited. Wait
            // for it, then start normally as the first instance. If another
            // launch of the same close takes the place first, read the new
            // owner and leave at once so it can show its window.
            let deadline = Instant::now() + STALE_LOCK_WAIT;
            while Instant::now() < deadline {
                std::thread::sleep(Duration::from_millis(100));
                if let Ok(()) = file.try_lock() {
                    locked = true;
                    break;
                }
                match read_owner(&mut file) {
                    LockOwner::Pid(owner) if is_process_alive(owner) => {
                        return InstancePlace::AlreadyRunning { pid: Some(owner) };
                    }
                    _ => {}
                }
            }
        }
        if !locked {
            let latest = read_owner(&mut file);
            let pid = match latest {
                LockOwner::Pid(pid) => Some(pid),
                _ => pid,
            };
            return InstancePlace::AlreadyRunning { pid };
        }
    }
    let _ = file.set_len(0);
    let _ = file.seek(SeekFrom::Start(0));
    let _ = writeln!(file, "{}", std::process::id());
    let _ = file.flush();
    InstancePlace::First(InstanceGuard { file })
}

enum LockOwner {
    Pid(u32),
    Quitting,
    Unknown,
}

fn read_owner(file: &mut File) -> LockOwner {
    let mut text = String::new();
    let _ = file.seek(SeekFrom::Start(0));
    let _ = file.read_to_string(&mut text);
    let trimmed = text.trim();
    if trimmed == QUITTING_MARKER {
        return LockOwner::Quitting;
    }
    match trimmed.parse::<u32>() {
        Ok(pid) => LockOwner::Pid(pid),
        Err(_) => LockOwner::Unknown,
    }
}

/// Marks the lock as quitting at once, before windows close and the server
/// begins its stop, so another launch waits for this app instead of showing a
/// window that is about to disappear.
pub fn mark_quitting(folders: &Folders) {
    if let Ok(mut file) = OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(&folders.instance_lock)
    {
        let _ = writeln!(file, "{QUITTING_MARKER}");
        let _ = file.flush();
    }
}

/// Whether the lock is free now or its holder has begun quitting. Used after
/// asking a first instance to show itself, to catch the short race in which
/// that instance started quitting while the request was in flight.
pub fn lock_is_closing_or_free(folders: &Folders) -> bool {
    let Ok(mut file) = OpenOptions::new()
        .read(true)
        .write(true)
        .open(&folders.instance_lock)
    else {
        return true;
    };
    match file.try_lock() {
        Ok(()) => true,
        Err(std::fs::TryLockError::WouldBlock) => {
            matches!(read_owner(&mut file), LockOwner::Quitting)
        }
        Err(_) => false,
    }
}

/// Tells the first instance to show its window: over the session bus when it
/// owns the single-instance name, otherwise prints where it is.
pub fn show_or_report(args: &[String], cwd: &std::path::Path, pid: Option<u32>) {
    if session_bus_available() && bus::show_first_instance(args, cwd) {
        return;
    }
    match pid {
        Some(pid) => eprintln!(
            "Decaf Harness is already running (pid {pid}); there is no session bus to show its window."
        ),
        None => eprintln!(
            "Decaf Harness is already running; there is no session bus to show its window."
        ),
    }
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
        let guard = match take_place(&folders) {
            InstancePlace::First(guard) => guard,
            _ => panic!("first must take the place"),
        };
        match take_place(&folders) {
            InstancePlace::AlreadyRunning { pid } => assert_eq!(pid, Some(std::process::id())),
            _ => panic!("second must not take the place"),
        }
        assert!(guard.raw_fd() >= 0);
        drop(guard);
        match take_place(&folders) {
            InstancePlace::First(_) => {}
            _ => panic!("third must take the place after the first ended"),
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn waits_for_a_lock_left_by_a_dead_app() {
        let dir = temp_dir("stale");
        let folders = Folders::from_env(|_| None, &dir);
        std::fs::create_dir_all(folders.instance_lock.parent().unwrap()).unwrap();
        let mut held = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(&folders.instance_lock)
            .unwrap();
        held.try_lock().unwrap();
        writeln!(held, "2147483646").unwrap();
        held.flush().unwrap();
        let handle = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(held);
        });
        let start = Instant::now();
        let place = take_place(&folders);
        handle.join().unwrap();
        assert!(
            matches!(place, InstancePlace::First(_)),
            "a new launch takes the place once the old server ends"
        );
        assert!(start.elapsed() >= Duration::from_millis(250));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn waits_for_a_lock_left_by_a_quitting_app() {
        let dir = temp_dir("quitting");
        let folders = Folders::from_env(|_| None, &dir);
        std::fs::create_dir_all(folders.instance_lock.parent().unwrap()).unwrap();
        let mut held = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(&folders.instance_lock)
            .unwrap();
        held.try_lock().unwrap();
        writeln!(held, "{QUITTING_MARKER}").unwrap();
        held.flush().unwrap();
        assert!(lock_is_closing_or_free(&folders));
        let handle = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(held);
        });
        let start = Instant::now();
        let place = take_place(&folders);
        handle.join().unwrap();
        assert!(
            matches!(place, InstancePlace::First(_)),
            "a new launch takes the place once the quitting app ends"
        );
        assert!(start.elapsed() >= Duration::from_millis(250));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_wait_that_sees_a_live_owner_stops_at_once() {
        let dir = temp_dir("live-owner");
        let folders = Folders::from_env(|_| None, &dir);
        std::fs::create_dir_all(folders.instance_lock.parent().unwrap()).unwrap();
        let mut held = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(&folders.instance_lock)
            .unwrap();
        held.try_lock().unwrap();
        writeln!(held, "{QUITTING_MARKER}").unwrap();
        held.flush().unwrap();
        let lock_path = folders.instance_lock.clone();
        let handle = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(250));
            let mut owner = OpenOptions::new()
                .write(true)
                .truncate(true)
                .open(&lock_path)
                .unwrap();
            writeln!(owner, "{}", std::process::id()).unwrap();
            owner.flush().unwrap();
            std::thread::sleep(Duration::from_millis(500));
            drop(held);
        });
        let start = Instant::now();
        let place = take_place(&folders);
        let elapsed = start.elapsed();
        handle.join().unwrap();
        match place {
            InstancePlace::AlreadyRunning { pid } => {
                assert_eq!(pid, Some(std::process::id()));
            }
            _ => panic!("a live new owner must be reported without waiting the stale lock"),
        }
        assert!(
            elapsed < Duration::from_secs(2),
            "the third launch waited {elapsed:?} instead of leaving for the new owner"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_lock_that_cannot_be_opened_is_not_first() {
        let dir = temp_dir("unavailable");
        let blocker = dir.join("not-a-folder");
        std::fs::write(&blocker, "file").unwrap();
        let mut folders = Folders::from_env(|_| None, &dir);
        folders.instance_lock = blocker.join("instance.lock");
        match take_place(&folders) {
            InstancePlace::Unavailable { .. } => {}
            _ => panic!("a lock that cannot be opened must not let the app go on as first"),
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
