//! Environment of the harness server (criterion 21).
//!
//! The person's `HARNESS__`, `PERSISTENCE__`, `PLUGINS__`, `LLM__` and
//! `LOGGING__` variables are dropped; everything else stays, proxies included.
//! The server folders of door 2 are set, `SANDBOX_BWRAP__PROGRAM` names the
//! packaged `bwrap`, and `PATH` is the one of the login shell followed by the
//! folder of the app's Node. The shell does not set `HARNESS__HOME`: the
//! app's own default folder travels as a start option to the home owner.

use super::folders::Folders;
use super::process::{dies_with_parent, new_session};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

/// Prefixes of the variable groups removed from the server's environment.
pub const STRIPPED_GROUPS: [&str; 5] = ["HARNESS__", "PERSISTENCE__", "PLUGINS__", "LLM__", "LOGGING__"];

/// Time a login shell has to answer with its `PATH`.
pub const LOGIN_SHELL_TIMEOUT: Duration = Duration::from_secs(5);

const PATH_MARKER: &str = "__DECAF_LOGIN_PATH__";
const PATH_END: &str = "__END__";

/// The base environment `server_env` starts from.
pub type BaseEnv = BTreeMap<String, String>;

/// Collects the process environment. A variable that is not UTF-8 is turned
/// into text in place of failing the whole start.
pub fn current_env() -> BaseEnv {
    std::env::vars_os()
        .map(|(key, value)| {
            (
                key.to_string_lossy().into_owned(),
                value.to_string_lossy().into_owned(),
            )
        })
        .collect()
}

/// Builds the environment of the server: `base` without the five variable
/// groups, with the folders of door 2, the packaged `bwrap` and the `PATH`.
///
/// `login_path` is the `PATH` of the login shell; `node_bin` is the `bin`
/// folder of the app's Node.
pub fn server_env(
    base: &BaseEnv,
    folders: &Folders,
    bwrap: &Path,
    node_bin: &Path,
    login_path: &str,
) -> BaseEnv {
    let mut env: BaseEnv = base
        .iter()
        .filter(|(key, _)| !STRIPPED_GROUPS.iter().any(|prefix| key.starts_with(prefix)))
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect();
    env.insert("PERSISTENCE__ROOT".into(), folders.db.display().to_string());
    env.insert(
        "SANDBOX_BWRAP__PROGRAM".into(),
        bwrap.display().to_string(),
    );
    let node = node_bin.display().to_string();
    let path = if login_path.is_empty() {
        node
    } else {
        format!("{login_path}:{node}")
    };
    env.insert("PATH".into(), path);
    env
}

/// Ends the login shell and its process group. The reader is not joined: a
/// program the profile left in the background closes the pipe when it ends.
fn stop_shell(child: &mut Child) {
    // SAFETY: signal 0 checks whether the group still exists.
    let alive = unsafe { libc::kill(-(child.id() as i32), 0) } == 0;
    if alive {
        // SAFETY: kills the process group created for this shell.
        unsafe {
            libc::kill(-(child.id() as i32), libc::SIGKILL);
        }
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// Asks the interactive login shell for its `PATH`, waiting at most `timeout`.
///
/// A shell that does not answer in time, cannot be started or prints no marker
/// gives `fallback_path`; a greeting printed before the marker is ignored. The
/// call returns as soon as the marker is printed, even when a profile left a
/// program in the background holding standard output open. An interactive login
/// shell in a session of its own picks up the tools written at the end of
/// `.bashrc`, and no terminal signal reaches it.
pub fn login_shell_path(shell: Option<&str>, timeout: Duration, fallback_path: &str) -> String {
    let shell = shell.filter(|value| !value.is_empty()).unwrap_or("/bin/sh");
    let script = format!("printf '{PATH_MARKER}%s{PATH_END}\\n' \"$PATH\"");
    let mut command = Command::new(shell);
    command.arg("-i").arg("-l").arg("-c").arg(&script);
    dies_with_parent(&mut command);
    new_session(&mut command);
    let mut child = match command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(child) => child,
        Err(_) => return fallback_path.to_string(),
    };
    let mut stdout = match child.stdout.take() {
        Some(stdout) => stdout,
        None => {
            stop_shell(&mut child);
            return fallback_path.to_string();
        }
    };
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        let mut buffer = String::new();
        let mut bytes = [0u8; 4096];
        loop {
            match stdout.read(&mut bytes) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    buffer.push_str(&String::from_utf8_lossy(&bytes[..n]));
                    let done = extract_marker_path(&buffer).is_some();
                    if tx.send(buffer.clone()).is_err() || done {
                        break;
                    }
                }
            }
        }
    });
    let deadline = Instant::now() + timeout;
    let mut collected = String::new();
    loop {
        if let Some(path) = extract_marker_path(&collected) {
            stop_shell(&mut child);
            return path;
        }
        let now = Instant::now();
        if now >= deadline {
            stop_shell(&mut child);
            return fallback_path.to_string();
        }
        match child.try_wait() {
            Ok(Some(_)) => {
                // The shell ended; take what is already buffered, then answer.
                let drain_until = (Instant::now() + Duration::from_millis(100)).min(deadline);
                while Instant::now() < drain_until {
                    match rx.recv_timeout(Duration::from_millis(10)) {
                        Ok(chunk) => collected = chunk,
                        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                }
                let found = extract_marker_path(&collected);
                stop_shell(&mut child);
                return found.unwrap_or_else(|| fallback_path.to_string());
            }
            Ok(None) => {}
            Err(_) => {
                stop_shell(&mut child);
                return fallback_path.to_string();
            }
        }
        let wait = deadline.saturating_duration_since(Instant::now()).min(Duration::from_millis(20));
        match rx.recv_timeout(wait) {
            Ok(chunk) => collected = chunk,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                let found = extract_marker_path(&collected);
                stop_shell(&mut child);
                return found.unwrap_or_else(|| fallback_path.to_string());
            }
        }
    }
}

fn extract_marker_path(output: &str) -> Option<String> {
    let mut found = None;
    for line in output.lines() {
        if let Some(start) = line.find(PATH_MARKER) {
            let rest = &line[start + PATH_MARKER.len()..];
            if let Some(end) = rest.find(PATH_END) {
                let value = rest[..end].trim();
                if !value.is_empty() {
                    found = Some(value.to_string());
                }
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-env-{}-{tag}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn script(dir: &Path, name: &str, body: &str) -> PathBuf {
        let path = dir.join(name);
        fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        crate::linux::file::set_mode(&path, 0o755).unwrap();
        path
    }

    #[test]
    fn drops_the_groups_of_the_server() {
        let home = Path::new("/home/person");
        let folders = Folders::from_env(|_| None, home);
        let mut base = BaseEnv::new();
        base.insert("HARNESS__PORT".into(), "9999".into());
        base.insert("HARNESS__LLM__PROVIDER".into(), "x".into());
        base.insert("PERSISTENCE__ROOT".into(), "/other".into());
        base.insert("PERSISTENCE__ADAPTER".into(), "ram".into());
        base.insert("PLUGINS__ENABLED__0".into(), "a".into());
        base.insert("LLM__MODEL".into(), "m".into());
        base.insert("LOGGING__LEVEL".into(), "debug".into());
        base.insert("HTTP_PROXY".into(), "http://proxy:3128".into());
        base.insert("HTTPS_PROXY".into(), "http://proxy:3128".into());
        base.insert("NO_PROXY".into(), "localhost".into());
        base.insert("HOME".into(), "/home/person".into());
        base.insert("LANG".into(), "pt_BR.UTF-8".into());
        base.insert("TOKENIZER_PATH".into(), "/x".into());

        let env = server_env(
            &base,
            &folders,
            Path::new("/usr/lib/decaf-harness/bwrap"),
            Path::new("/data/decaf-harness/runtime/node/bin"),
            "/usr/local/bin:/usr/bin",
        );

        for key in [
            "HARNESS__PORT",
            "HARNESS__LLM__PROVIDER",
            "PERSISTENCE__ADAPTER",
            "PLUGINS__ENABLED__0",
            "LLM__MODEL",
            "LOGGING__LEVEL",
        ] {
            assert!(!env.contains_key(key), "{key} must be dropped");
        }
        assert_eq!(env.get("HTTP_PROXY").map(String::as_str), Some("http://proxy:3128"));
        assert_eq!(env.get("HTTPS_PROXY").map(String::as_str), Some("http://proxy:3128"));
        assert_eq!(env.get("NO_PROXY").map(String::as_str), Some("localhost"));
        assert_eq!(env.get("HOME").map(String::as_str), Some("/home/person"));
        assert_eq!(env.get("LANG").map(String::as_str), Some("pt_BR.UTF-8"));
        assert_eq!(env.get("TOKENIZER_PATH").map(String::as_str), Some("/x"));
        assert!(
            !env.contains_key("HARNESS__HOME"),
            "the shell gives the app default through the start option, not HARNESS__HOME"
        );
        assert_eq!(
            env.get("PERSISTENCE__ROOT").map(String::as_str),
            Some("/home/person/.local/share/decaf-harness/db")
        );
        assert_eq!(
            env.get("SANDBOX_BWRAP__PROGRAM").map(String::as_str),
            Some("/usr/lib/decaf-harness/bwrap")
        );
        assert_eq!(
            env.get("PATH").map(String::as_str),
            Some("/usr/local/bin:/usr/bin:/data/decaf-harness/runtime/node/bin")
        );
    }

    #[test]
    fn path_of_the_login_shell() {
        let dir = temp_dir("login");
        let fallback = "/fallback/bin";

        let good = script(
            &dir,
            "good.sh",
            "if [ \"$1\" != \"-i\" ] || [ \"$2\" != \"-l\" ] || [ \"$3\" != \"-c\" ]; then echo 'wrong shell flags' >&2; exit 1; fi\n\
             if [ \"$$\" != \"$(ps -o sid= -p $$ | tr -d ' ')\" ]; then echo 'not a session leader' >&2; exit 1; fi\n\
             echo 'Welcome to the shell'; echo '__DECAF_LOGIN_PATH__/good/bin:/usr/bin__END__'",
        );
        let value = login_shell_path(good.to_str(), Duration::from_secs(2), fallback);
        assert_eq!(value, "/good/bin:/usr/bin");
        assert!(!value.contains("Welcome"));

        let greeting_only = script(&dir, "greeting.sh", "echo 'Hello there'");
        let value = login_shell_path(greeting_only.to_str(), Duration::from_secs(2), fallback);
        assert_eq!(value, fallback);

        let slow = script(&dir, "slow.sh", "sleep 6");
        let start = Instant::now();
        let value = login_shell_path(slow.to_str(), Duration::from_millis(300), fallback);
        assert_eq!(value, fallback);
        assert!(start.elapsed() < Duration::from_secs(3), "slow shell is killed at the timeout");

        // A profile that leaves a program in the background holding stdout open
        // does not delay the answer.
        let background = script(
            &dir,
            "background.sh",
            "echo '__DECAF_LOGIN_PATH__/bg/bin__END__'; (sleep 30 &) ; exit 0",
        );
        let start = Instant::now();
        let value = login_shell_path(background.to_str(), Duration::from_millis(800), fallback);
        assert_eq!(value, "/bg/bin");
        assert!(
            start.elapsed() < Duration::from_secs(2),
            "a background profile program delayed the startup by {:?}",
            start.elapsed()
        );

        let value = login_shell_path(Some("/nonexistent/shell-for-test"), Duration::from_millis(200), fallback);
        assert_eq!(value, fallback);

        let value = login_shell_path(Some(""), Duration::from_millis(400), "/bin:/usr/bin:/fallback-not-used");
        assert!(!value.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_non_utf8_variable_does_not_panic() {
        use std::ffi::OsString;
        use std::os::unix::ffi::OsStringExt;
        let key = "DECAF_HARNESS_TEST_NON_UTF8";
        let value = OsString::from_vec(vec![0x66, 0xff, 0xfe, 0x6f]);
        std::env::set_var(key, value);
        let env = current_env();
        std::env::remove_var(key);
        let found = env
            .iter()
            .find(|(name, _)| name.as_str() == key)
            .map(|(_, value)| value.clone());
        assert_eq!(found.as_deref(), Some("f\u{fffd}\u{fffd}o"));
    }
}
