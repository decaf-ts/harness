//! Child process setup that is only of Linux.
//!
//! `PR_SET_PDEATHSIG` sends `SIGKILL` to a child when the thread that spawned
//! it ends; kept for the installer, `tar` and the login shell, never for the
//! server (the server ends by its standard input and has 20 s to stop what it
//! started). `setsid` starts a new session so terminal signals do not reach the
//! login shell. An inherited descriptor keeps a lock held by a child.

use std::os::fd::RawFd;
use std::os::unix::process::CommandExt;
use std::process::Command;

/// Makes the child receive `SIGKILL` when the parent thread ends.
pub fn dies_with_parent(command: &mut Command) {
    // SAFETY: `pre_exec` runs only `prctl`, an async-signal-safe syscall.
    unsafe {
        command.pre_exec(|| {
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
            Ok(())
        });
    }
}

/// Starts the child in a new session (`setsid`) so a terminal does not send it
/// `SIGSTOP`/`SIGHUP`; the session leader is the child's own process group.
pub fn new_session(command: &mut Command) {
    // SAFETY: `setsid` is async-signal-safe.
    unsafe {
        command.pre_exec(|| {
            if libc::setsid() == -1 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
}

/// Whether a process with `pid` exists (`kill(pid, 0)`).
pub fn is_process_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    // SAFETY: signal 0 only checks whether the pid exists.
    let result = unsafe { libc::kill(pid as i32, 0) };
    if result == 0 {
        return true;
    }
    // EPERM means the process exists but belongs to another user.
    std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM)
}

/// Leaves `fds` open across `exec`, so a child keeps the instance lock held
/// until the child ends.
pub fn inherit_fds(command: &mut Command, fds: Vec<RawFd>) {
    // SAFETY: `fcntl` is async-signal-safe.
    unsafe {
        command.pre_exec(move || {
            for fd in &fds {
                let flags = libc::fcntl(*fd, libc::F_GETFD);
                if flags >= 0 {
                    libc::fcntl(*fd, libc::F_SETFD, flags & !libc::FD_CLOEXEC);
                }
            }
            Ok(())
        });
    }
}
