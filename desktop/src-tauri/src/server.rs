//! Life of the harness server (door 3, criteria 22, 24, 44, C48).
//!
//! Standard output carries one JSON object per line: `ready` with the port the
//! server bound, `settings` with the two desktop choices and `voice` with the
//! voice settings and plugin state. Everything else is log (standard error). The server starts with `start.mjs`, its standard input
//! stays open, and the end of that input means close.
//!
//! The server is never sent a death signal: when the shell ends, however it
//! ends, the operating system closes standard input and the server has the 20 s
//! of criterion 12 to stop its turns, its commands and itself. A keep-alive
//! descriptor (the instance lock) stays open in the server so a new launch
//! waits for an old server that is still closing.
//!
//! Before `ready`, a process that ends at once or a wait longer than the ready
//! timeout is a failure with the last error line; after `ready`, a process that
//! ends by itself reports `Ended`.

use crate::linux::process::inherit_fds;
use crate::orb::{DisplayMode, VoiceConfig};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::io::{BufRead, BufReader};
use std::os::fd::RawFd;
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// A line the shell reads on standard output (door 3).
#[derive(Debug, Clone, PartialEq, Deserialize)]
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
    /// The voice settings and whether the plugin is on (door 2).
    Voice {
        /// Whether the voice plugin is on.
        enabled: bool,
        /// Key that starts and ends a dictation.
        shortcut: String,
        /// `toggle` or `hold`.
        #[serde(rename = "shortcutMode")]
        shortcut_mode: String,
        /// Display of the orb.
        display: DisplayMode,
        /// Opacity of the orb, 0.2 to 1.
        opacity: f64,
        /// Whether the orb stays above other windows.
        #[serde(rename = "alwaysOnTop")]
        always_on_top: bool,
        /// Stored horizontal place; `null` is no place.
        x: Option<f64>,
        /// Stored vertical place; `null` is no place.
        y: Option<f64>,
    },
}

/// Parses one line of standard output; `None` when it is not a shell line.
pub fn parse_line(line: &str) -> Option<ShellLine> {
    serde_json::from_str(line.trim()).ok()
}

/// What the shell hears from the server process.
#[derive(Debug, Clone, PartialEq)]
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
    /// The voice settings and plugin state.
    Voice(VoiceConfig),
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
    /// Descriptors kept open across `exec` (the instance lock).
    pub keep_fds: Vec<RawFd>,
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
    /// kills the process. Criterion 12 gives the server 20 s.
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
/// The server has no death signal: its standard input is its life. The reader
/// threads finish before `Ended` (or the variant with the same meaning) is told,
/// so the last error line always arrives first; an invalid UTF-8 byte in the
/// output is replaced instead of ending the read.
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
        inherit_fds(&mut command, spec.keep_fds.clone());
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
        let mut readers: Vec<JoinHandle<()>> = Vec::new();
        if let Some(stdout) = stdout {
            let sink = sink.clone();
            let ready = ready_thread.clone();
            readers.push(std::thread::spawn(move || {
                let mut reader = BufReader::new(stdout);
                let mut bytes = Vec::new();
                loop {
                    bytes.clear();
                    match reader.read_until(b'\n', &mut bytes) {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {
                            let line = String::from_utf8_lossy(&bytes)
                                .trim_end_matches(['\n', '\r'])
                                .to_string();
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
                                Some(ShellLine::Voice {
                                    enabled,
                                    shortcut,
                                    shortcut_mode,
                                    display,
                                    opacity,
                                    always_on_top,
                                    x,
                                    y,
                                }) => sink(ServerEvent::Voice(VoiceConfig {
                                    enabled,
                                    shortcut,
                                    shortcut_mode,
                                    display,
                                    opacity,
                                    always_on_top,
                                    x,
                                    y,
                                })),
                                None => {
                                    if !line.trim().is_empty() {
                                        sink(ServerEvent::Stdout(line));
                                    }
                                }
                            }
                        }
                    }
                }
            }));
        }
        if let Some(stderr) = stderr {
            let sink = sink.clone();
            readers.push(std::thread::spawn(move || {
                let mut reader = BufReader::new(stderr);
                let mut bytes = Vec::new();
                loop {
                    bytes.clear();
                    match reader.read_until(b'\n', &mut bytes) {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {
                            let line = String::from_utf8_lossy(&bytes)
                                .trim_end_matches(['\n', '\r'])
                                .to_string();
                            sink(ServerEvent::Stderr(line));
                        }
                    }
                }
            }));
        }
        let _ = tx.send(Ok((stdin, pid)));
        monitor(
            child,
            readers,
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

/// Waits a short moment for the output readers to drain the pipes of a process
/// that already ended, so its last lines are told before it is reported ended.
fn drain_readers(readers: Vec<JoinHandle<()>>) {
    let deadline = Instant::now() + Duration::from_secs(1);
    while !readers.iter().all(|reader| reader.is_finished()) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(5));
    }
    for reader in readers {
        if reader.is_finished() {
            let _ = reader.join();
        }
    }
}

fn monitor(
    mut child: Child,
    readers: Vec<JoinHandle<()>>,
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
                let code = status.code();
                drain_readers(readers);
                finished.store(true, Ordering::SeqCst);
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
                drain_readers(readers);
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
    use std::sync::atomic::AtomicU32;
    use std::sync::mpsc;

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
            keep_fds: Vec::new(),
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
        while Instant::now() < gone && crate::linux::process::is_process_alive(pid) {
            std::thread::sleep(Duration::from_millis(25));
        }
        assert!(
            !crate::linux::process::is_process_alive(pid),
            "the timed-out server is gone"
        );

        // A server that ends at once is noticed at once and its last error line
        // comes before the end.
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

    #[test]
    fn the_last_error_line_always_comes_before_the_end() {
        let dir = temp_dir("order");
        for round in 0..20 {
            let (tx, rx) = mpsc::channel();
            let sink: EventSink = Arc::new(move |event| {
                let _ = tx.send(event);
            });
            let script = "process.stderr.write('last error line\\n');\nprocess.exit(1);\n";
            let _handle = start(&spec(&dir, script, Duration::from_secs(10)), sink).unwrap();
            let events = collect(&rx, 2, Duration::from_secs(3));
            let error_at = events
                .iter()
                .position(|event| matches!(event, ServerEvent::Stderr(line) if line == "last error line"));
            let end_at = events
                .iter()
                .position(|event| matches!(event, ServerEvent::EndedBeforeReady { .. }));
            assert!(error_at.is_some(), "round {round}: no error line in {events:?}");
            assert!(
                error_at < end_at,
                "round {round}: the end came before the last error line: {events:?}"
            );
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_invalid_byte_does_not_end_the_read() {
        let dir = temp_dir("lossy");
        let (tx, rx) = mpsc::channel();
        let sink: EventSink = Arc::new(move |event| {
            let _ = tx.send(event);
        });
        let script = "process.stderr.write(Buffer.from([0xff, 0xfe, 0x0a]));\n\
                      process.stderr.write('after the bad byte\\n');\n\
                      console.log(JSON.stringify({event:'ready',port:17480}));\n\
                      process.stdin.resume();\n\
                      process.stdin.on('end', () => process.exit(0));\n";
        let mut handle = start(&spec(&dir, script, Duration::from_secs(5)), sink).unwrap();
        let events = collect(&rx, 3, Duration::from_secs(3));
        assert!(
            events.iter().any(|event| matches!(event, ServerEvent::Stderr(line) if line.contains("after the bad byte"))),
            "the reader stopped at the invalid byte: {events:?}"
        );
        assert!(handle.is_ready());
        handle.close_input();
        let end = collect(&rx, 1, Duration::from_secs(3));
        assert_eq!(end, vec![ServerEvent::Ended { code: Some(0) }]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reads_the_voice_line() {
        let line = r#"{"event":"voice","enabled":true,"shortcut":"F8","shortcutMode":"toggle","display":"floating","opacity":0.9,"alwaysOnTop":true,"x":null,"y":null}"#;
        assert_eq!(
            parse_line(line),
            Some(ShellLine::Voice {
                enabled: true,
                shortcut: "F8".to_string(),
                shortcut_mode: "toggle".to_string(),
                display: DisplayMode::Floating,
                opacity: 0.9,
                always_on_top: true,
                x: None,
                y: None,
            })
        );
        let moved = r#"{"event":"voice","enabled":false,"shortcut":"F9","shortcutMode":"hold","display":"docked","opacity":0.5,"alwaysOnTop":false,"x":120,"y":80}"#;
        assert_eq!(
            parse_line(moved),
            Some(ShellLine::Voice {
                enabled: false,
                shortcut: "F9".to_string(),
                shortcut_mode: "hold".to_string(),
                display: DisplayMode::Docked,
                opacity: 0.5,
                always_on_top: false,
                x: Some(120.0),
                y: Some(80.0),
            })
        );
        // A wrong type is ignored instead of replacing good values with defaults.
        assert_eq!(
            parse_line(r#"{"event":"voice","enabled":true,"shortcut":"F8","shortcutMode":"toggle","display":"floating","opacity":"half","alwaysOnTop":true,"x":null,"y":null}"#),
            None
        );
        assert_eq!(
            parse_line(r#"{"event":"voice","enabled":true,"shortcut":"F8","shortcutMode":"toggle","display":"sideways","opacity":0.9,"alwaysOnTop":true,"x":null,"y":null}"#),
            None
        );
        assert_eq!(parse_line("not json"), None);
    }

    #[test]
    fn an_orderly_end_is_not_cut_short() {
        let dir = temp_dir("orderly");
        let marker = dir.join("marker.txt");
        let (tx, rx) = mpsc::channel();
        let sink: EventSink = Arc::new(move |event| {
            let _ = tx.send(event);
        });
        let script = format!(
            "import fs from 'node:fs';\n\
             console.log(JSON.stringify({{event:'ready',port:17480}}));\n\
             process.stdin.resume();\n\
             process.stdin.on('end', () => {{\n\
               fs.appendFileSync({:?}, 'eof\\n');\n\
               setTimeout(() => {{\n\
                 fs.appendFileSync({:?}, 'stopped\\n');\n\
                 process.exit(0);\n\
               }}, 600);\n\
             }});\n",
            marker.display().to_string(),
            marker.display().to_string()
        );
        let mut handle = start(&spec(&dir, &script, Duration::from_secs(5)), sink).unwrap();
        let _ready = collect(&rx, 1, Duration::from_secs(3));
        handle.shutdown(Duration::from_secs(20));
        let text = fs::read_to_string(&marker).unwrap_or_default();
        assert_eq!(text, "eof\nstopped\n", "the server was cut before it could stop");
        let _ = fs::remove_dir_all(&dir);
    }
}
