//! Life of the harness server (door 3, criteria 22, 24, 44, C48).
//!
//! Standard output carries one JSON object per line: `ready` with the port the
//! server bound and `settings` with the two desktop choices. Everything else is
//! log (standard error). The server starts with `start.mjs`, its standard input
//! stays open, and the end of that input means close.
//!
//! Before `ready`, a process that ends at once or a wait longer than the ready
//! timeout is a failure with the last error line; after `ready`, a process that
//! ends by itself reports `Ended`.

use crate::process::configure_child;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// A line the shell reads on standard output (door 3).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "event", rename_all = "lowercase")]
pub enum ShellLine {
    /// Server bound `port`.
    Ready {
        /// Port the server really bound.
        port: u16,
    },
    /// The two desktop choices of `GeneralSettings`.
    Settings {
        /// Close to tray (door 5).
        #[serde(rename = "closeToTray")]
        close_to_tray: bool,
        /// Start with the computer (door 5).
        #[serde(rename = "startWithComputer")]
        start_with_computer: bool,
    },
}

/// Parses one line of standard output; `None` when it is not a shell line.
pub fn parse_line(line: &str) -> Option<ShellLine> {
    serde_json::from_str(line.trim()).ok()
}

/// What the shell hears from the server process.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ServerEvent {
    /// The server is up on this port.
    Ready(u16),
    /// The two desktop choices.
    Settings {
        /// Close to tray.
        close_to_tray: bool,
        /// Start with the computer.
        start_with_computer: bool,
    },
    /// One line of standard error.
    Stderr(String),
    /// A line of standard output that is not a shell line.
    Stdout(String),
    /// The process ended before `ready`.
    EndedBeforeReady {
        /// Exit code when known.
        code: Option<i32>,
    },
    /// The process ended after `ready`.
    Ended {
        /// Exit code when known.
        code: Option<i32>,
    },
    /// No `ready` in time; the process was ended.
    Timeout,
}

/// How to start the server.
#[derive(Debug, Clone)]
pub struct ServerSpec {
    /// Node binary of the app.
    pub program: PathBuf,
    /// Arguments, usually `[start.mjs]`.
    pub args: Vec<String>,
    /// Clean environment of the server.
    pub env: BTreeMap<String, String>,
    /// Current folder (the `work` folder of door 2).
    pub cwd: PathBuf,
    /// Time allowed between start and `ready`.
    pub ready_timeout: Duration,
}

/// Sink that receives every [`ServerEvent`].
pub type EventSink = Arc<dyn Fn(ServerEvent) + Send + Sync + 'static>;

/// Handle of a running server process.
pub struct ServerHandle {
    stdin: Option<ChildStdin>,
    ready: Arc<AtomicBool>,
    finished: Arc<AtomicBool>,
    kill: Arc<AtomicBool>,
    pid: u32,
}

impl ServerHandle {
    /// Whether the server printed `ready`.
    pub fn is_ready(&self) -> bool {
        self.ready.load(Ordering::SeqCst)
    }

    /// Whether the process has ended.
    pub fn is_finished(&self) -> bool {
        self.finished.load(Ordering::SeqCst)
    }

    /// Process id of the server.
    pub fn pid(&self) -> u32 {
        self.pid
    }

    /// Closes standard input: the server ends its turns, commands and itself.
    pub fn close_input(&mut self) {
        self.stdin.take();
    }

    /// Asks the monitor to kill the process.
    pub fn kill(&mut self) {
        self.kill.store(true, Ordering::SeqCst);
    }

    /// Closes standard input and waits up to `grace` for an orderly end, then
    /// kills the process.
    pub fn shutdown(&mut self, grace: Duration) {
        self.close_input();
        let deadline = Instant::now() + grace;
        while Instant::now() < deadline {
            if self.finished.load(Ordering::SeqCst) {
                return;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        self.kill();
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline && !self.finished.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(25));
        }
    }
}

impl Drop for ServerHandle {
    fn drop(&mut self) {
        self.stdin.take();
    }
}

/// Starts the server and watches it.
///
/// The child is spawned and waited on in one long-lived thread: on Linux
/// `PR_SET_PDEATHSIG` fires when the thread that spawned the child ends, so
/// the thread that starts it also waits for it.
pub fn start(spec: &ServerSpec, sink: EventSink) -> std::io::Result<ServerHandle> {
    let ready = Arc::new(AtomicBool::new(false));
    let finished = Arc::new(AtomicBool::new(false));
    let kill = Arc::new(AtomicBool::new(false));
    let (tx, rx) = std::sync::mpsc::sync_channel::<Result<(Option<ChildStdin>, u32), String>>(1);
    let spec = spec.clone();
    let ready_thread = ready.clone();
    let finished_thread = finished.clone();
    let kill_thread = kill.clone();
    std::thread::spawn(move || {
        let mut command = Command::new(&spec.program);
        command
            .args(&spec.args)
            .current_dir(&spec.cwd)
            .env_clear()
            .envs(&spec.env);
        configure_child(&mut command);
        let mut child = match command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
        {
            Ok(child) => child,
            Err(error) => {
                let _ = tx.send(Err(error.to_string()));
                return;
            }
        };
        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let pid = child.id();
        if let Some(stdout) = stdout {
            let sink = sink.clone();
            let ready = ready_thread.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    match parse_line(&line) {
                        Some(ShellLine::Ready { port }) => {
                            ready.store(true, Ordering::SeqCst);
                            sink(ServerEvent::Ready(port));
                        }
                        Some(ShellLine::Settings {
                            close_to_tray,
                            start_with_computer,
                        }) => sink(ServerEvent::Settings {
                            close_to_tray,
                            start_with_computer,
                        }),
                        None => {
                            if !line.trim().is_empty() {
                                sink(ServerEvent::Stdout(line));
                            }
                        }
                    }
                }
            });
        }
        if let Some(stderr) = stderr {
            let sink = sink.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines().map_while(Result::ok) {
                    sink(ServerEvent::Stderr(line));
                }
            });
        }
        let _ = tx.send(Ok((stdin, pid)));
        monitor(
            child,
            ready_thread,
            finished_thread,
            kill_thread,
            spec.ready_timeout,
            sink,
        );
    });
    match rx.recv() {
        Ok(Ok((stdin, pid))) => Ok(ServerHandle {
            stdin,
            ready,
            finished,
            kill,
            pid,
        }),
        Ok(Err(message)) => Err(std::io::Error::other(message)),
        Err(_) => Err(std::io::Error::other("the server thread ended before starting")),
    }
}

fn monitor(
    mut child: Child,
    ready: Arc<AtomicBool>,
    finished: Arc<AtomicBool>,
    kill: Arc<AtomicBool>,
    ready_timeout: Duration,
    sink: EventSink,
) {
    let deadline = Instant::now() + ready_timeout;
    let mut timed_out = false;
    loop {
        if kill.load(Ordering::SeqCst) {
            let _ = child.kill();
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                finished.store(true, Ordering::SeqCst);
                let code = status.code();
                if ready.load(Ordering::SeqCst) {
                    sink(ServerEvent::Ended { code });
                } else if timed_out {
                    sink(ServerEvent::Timeout);
                } else {
                    sink(ServerEvent::EndedBeforeReady { code });
                }
                return;
            }
            Ok(None) => {
                if !ready.load(Ordering::SeqCst) && Instant::now() >= deadline && !timed_out {
                    timed_out = true;
                    let _ = child.kill();
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(_) => {
                finished.store(true, Ordering::SeqCst);
                if ready.load(Ordering::SeqCst) {
                    sink(ServerEvent::Ended { code: None });
                } else if timed_out {
                    sink(ServerEvent::Timeout);
                } else {
                    sink(ServerEvent::EndedBeforeReady { code: None });
                }
                return;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;
    use std::sync::mpsc;
    use std::sync::atomic::AtomicU32;

    fn temp_dir(tag: &str) -> PathBuf {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-server-{}-{tag}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn spec(dir: &Path, script: &str, timeout: Duration) -> ServerSpec {
        let path = dir.join("fake-start.mjs");
        fs::write(&path, script).unwrap();
        ServerSpec {
            program: PathBuf::from("node"),
            args: vec![path.display().to_string()],
            env: std::env::vars().collect(),
            cwd: dir.to_path_buf(),
            ready_timeout: timeout,
        }
    }

    fn collect(rx: &mpsc::Receiver<ServerEvent>, count: usize, wait: Duration) -> Vec<ServerEvent> {
        let mut events = Vec::new();
        let deadline = Instant::now() + wait;
        while events.len() < count && Instant::now() < deadline {
            match rx.recv_timeout(Duration::from_millis(50)) {
                Ok(event) => events.push(event),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        events
    }

    #[test]
    fn fails_without_ready() {
        // A server that never prints ready on standard output is ended at the
        // timeout. A ready-looking line on standard error opens nothing.
        let dir = temp_dir("timeout");
        let (tx, rx) = mpsc::channel();
        let sink: EventSink = Arc::new(move |event| {
            let _ = tx.send(event);
        });
        let script = "process.stderr.write(JSON.stringify({event:'ready',port:17480}) + '\\n');\n\
                      process.stderr.write('still starting\\n');\n\
                      setInterval(() => {}, 1000);\n";
        let handle = start(&spec(&dir, script, Duration::from_millis(800)), sink).unwrap();
        let pid = handle.pid();
        let events = collect(&rx, 3, Duration::from_secs(8));
        assert!(events.contains(&ServerEvent::Stderr("still starting".into())));
        assert!(!events.iter().any(|event| matches!(event, ServerEvent::Ready(_))));
        assert!(events.contains(&ServerEvent::Timeout), "events: {events:?}");
        assert!(!handle.is_ready());
        assert!(handle.is_finished());
        let gone = Instant::now() + Duration::from_secs(2);
        while Instant::now() < gone {
            // SAFETY: signal 0 only checks whether the pid exists.
            if unsafe { libc::kill(pid as i32, 0) } != 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        assert_ne!(unsafe { libc::kill(pid as i32, 0) }, 0, "the timed-out server is gone");

        // A server that ends at once is noticed at once and its last error line
        // is the failure reason.
        let (tx, rx) = mpsc::channel();
        let sink: EventSink = Arc::new(move |event| {
            let _ = tx.send(event);
        });
        let script = "process.stderr.write('boom: bad configuration\\n');\nprocess.exit(3);\n";
        let _handle = start(&spec(&dir, script, Duration::from_secs(60)), sink).unwrap();
        let events = collect(&rx, 2, Duration::from_secs(3));
        assert!(events.contains(&ServerEvent::Stderr("boom: bad configuration".into())));
        assert!(events.contains(&ServerEvent::EndedBeforeReady { code: Some(3) }), "events: {events:?}");

        // "Try again" starts another server: ready, settings, end of input.
        let (tx, rx) = mpsc::channel();
        let sink: EventSink = Arc::new(move |event| {
            let _ = tx.send(event);
        });
        let script = "console.log(JSON.stringify({event:'settings',closeToTray:false,startWithComputer:true}));\n\
                      console.log(JSON.stringify({event:'ready',port:17480}));\n\
                      process.stdin.resume();\n\
                      process.stdin.on('end', () => process.exit(0));\n";
        let mut handle = start(&spec(&dir, script, Duration::from_secs(5)), sink).unwrap();
        let events = collect(&rx, 2, Duration::from_secs(3));
        assert_eq!(
            events,
            vec![
                ServerEvent::Settings {
                    close_to_tray: false,
                    start_with_computer: true
                },
                ServerEvent::Ready(17480),
            ]
        );
        assert!(handle.is_ready());
        handle.close_input();
        let end = collect(&rx, 1, Duration::from_secs(3));
        assert_eq!(end, vec![ServerEvent::Ended { code: Some(0) }]);

        let _ = fs::remove_dir_all(&dir);
    }
}
