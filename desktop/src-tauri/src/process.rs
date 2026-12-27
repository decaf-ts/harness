//! Helpers around the child processes the shell starts.
//!
//! Linux sends `SIGKILL` to a child when its parent dies (`PR_SET_PDEATHSIG`):
//! the server and the installer end with the shell even when it is killed with
//! `SIGKILL`.

use std::os::unix::process::CommandExt;
use std::process::Command;

/// Makes every child started with `command` receive `SIGKILL` when this
/// process ends, however it ends.
pub fn configure_child(command: &mut Command) {
    // SAFETY: `pre_exec` runs only `prctl`, an async-signal-safe syscall.
    unsafe {
        command.pre_exec(|| {
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
            Ok(())
        });
    }
}
