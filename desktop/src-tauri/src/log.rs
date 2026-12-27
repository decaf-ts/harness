//! The one log every reader shares.
//!
//! Every line that reaches the opening window, the log file or the clipboard
//! passes [`mask`] once here. Streams that arrive in chunks keep a partial line
//! until its newline, so a secret cut between two reads is still masked as a
//! whole.
//!
//! The file lives at `${XDG_STATE_HOME:-~/.local/state}/decaf-harness/log/desktop.log`
//! with mode `0600`, at most [`MAX_FILE_BYTES`] (5 MB); the start before is kept
//! as `desktop.1.log` and the file rotates to that name when it grows past the
//! limit.

use serde::Serialize;
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

/// Largest size of the current log file, in bytes.
pub const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;
/// Name of the file that keeps the previous start or the rotation.
pub const ROTATED_FILE_NAME: &str = "desktop.1.log";

/// One masked line, as every reader receives it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LogLine {
    /// `info` or `error`.
    pub level: String,
    /// Masked text of the line.
    pub text: String,
}

impl LogLine {
    /// Builds an info line.
    pub fn info(text: impl Into<String>) -> Self {
        Self {
            level: "info".into(),
            text: text.into(),
        }
    }

    /// Builds an error line.
    pub fn error(text: impl Into<String>) -> Self {
        Self {
            level: "error".into(),
            text: text.into(),
        }
    }
}

/// One log for the shell: masks each line once and fans it out to every reader.
pub struct Logger {
    path: PathBuf,
    max_bytes: u64,
    file: File,
    size: u64,
    lines: Vec<LogLine>,
    partials: HashMap<String, String>,
}

impl Logger {
    /// Opens the log at `path`, keeping a log of a previous start as
    /// [`ROTATED_FILE_NAME`] beside it, and creates it with mode `0600`.
    pub fn open(path: &Path, max_bytes: u64) -> io::Result<Self> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        if path.exists() {
            let rotated = path.with_file_name(ROTATED_FILE_NAME);
            if rotated.exists() {
                let _ = fs::remove_file(&rotated);
            }
            let _ = fs::rename(path, &rotated);
        }
        let file = open_private(path)?;
        Ok(Self {
            path: path.to_path_buf(),
            max_bytes,
            file,
            size: 0,
            lines: Vec::new(),
            partials: HashMap::new(),
        })
    }

    /// Path of the current log file.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Takes one chunk of a stream, buffers a cut line and returns every line
    /// completed by this chunk, masked.
    pub fn feed(&mut self, stream: &str, chunk: &str) -> Vec<LogLine> {
        let mut buffer = self.partials.remove(stream).unwrap_or_default();
        buffer.push_str(chunk);
        let mut completed = Vec::new();
        while let Some(position) = buffer.find('\n') {
            let raw: String = buffer.drain(..=position).collect();
            completed.push(raw.trim_end_matches(['\n', '\r']).to_string());
        }
        if !buffer.is_empty() {
            self.partials.insert(stream.to_string(), buffer);
        }
        completed
            .into_iter()
            .map(|line| self.record(level_for(&line).to_string(), mask(&line)))
            .collect()
    }

    /// Emits what a stream left without a newline, masked.
    pub fn finish_stream(&mut self, stream: &str) -> Option<LogLine> {
        let rest = self.partials.remove(stream)?;
        let line = rest.trim_end_matches(['\n', '\r']);
        if line.is_empty() {
            return None;
        }
        Some(self.record(level_for(line).to_string(), mask(line)))
    }

    /// Records a whole line of the shell itself, masked.
    pub fn log(&mut self, level: &str, text: &str) -> LogLine {
        self.record(level.to_string(), mask(text))
    }

    /// Every masked line recorded since the start, in order.
    pub fn lines(&self) -> Vec<LogLine> {
        self.lines.clone()
    }

    /// Text given to the clipboard: every masked line, one per row.
    pub fn clipboard_text(&self) -> String {
        self.lines
            .iter()
            .map(|line| line.text.as_str())
            .collect::<Vec<_>>()
            .join("\n")
    }

    fn record(&mut self, level: String, text: String) -> LogLine {
        let line = LogLine { level, text };
        self.lines.push(line.clone());
        self.write(&line.text);
        line
    }

    fn write(&mut self, text: &str) {
        let mut bytes = format!("{text}\n").into_bytes();
        if bytes.len() as u64 > self.max_bytes {
            let cap = self.max_bytes.saturating_sub(1) as usize;
            bytes.truncate(cap);
            bytes.push(b'\n');
        }
        if self.size + bytes.len() as u64 > self.max_bytes && self.size > 0 {
            self.rotate();
        }
        if self.file.write_all(&bytes).is_ok() {
            self.size += bytes.len() as u64;
            let _ = self.file.flush();
        }
    }

    fn rotate(&mut self) {
        let rotated = self.path.with_file_name(ROTATED_FILE_NAME);
        let _ = self.file.flush();
        if rotated.exists() {
            let _ = fs::remove_file(&rotated);
        }
        let _ = fs::rename(&self.path, &rotated);
        if let Ok(file) = open_private(&self.path) {
            self.file = file;
            self.size = 0;
        }
    }
}

fn open_private(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(path)?;
    let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    Ok(file)
}

/// Level of one line: `error` when it looks like an error, else `info`.
pub fn level_for(line: &str) -> &'static str {
    let lower = line.to_ascii_lowercase();
    if lower.contains("error") || lower.contains("failed") || lower.contains("fatal") || lower.contains("exception") {
        "error"
    } else {
        "info"
    }
}

/// Masks the secrets of one line. Safe to call on text already masked.
pub fn mask(text: &str) -> String {
    let step1 = mask_url_credentials(text);
    let step2 = mask_authorization(&step1);
    let step3 = mask_named_secrets(&step2);
    mask_prefixed_keys(&step3)
}

const MASK: &str = "***";

fn mask_url_credentials(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < bytes.len() {
        let scheme_pos = text[i..].find("://").map(|p| i + p);
        if let Some(pos) = scheme_pos {
            out.push_str(&text[i..pos + 3]);
            let start = pos + 3;
            let end = text[start..]
                .find(|c: char| c == '/' || c == '?' || c == '#' || c.is_whitespace())
                .map(|p| start + p)
                .unwrap_or(bytes.len());
            let authority = &text[start..end];
            if let Some(at) = authority.rfind('@') {
                let userinfo = &authority[..at];
                if let Some(colon) = userinfo.find(':') {
                    out.push_str(&userinfo[..=colon]);
                    out.push_str(MASK);
                    out.push_str(&authority[at..]);
                    i = end;
                    continue;
                }
            }
            out.push_str(authority);
            i = end;
            continue;
        }
        out.push_str(&text[i..]);
        break;
    }
    out
}

fn mask_authorization(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let mut out = String::with_capacity(text.len());
    let mut cursor = 0;
    let mut search = 0;
    while let Some(found) = lower[search..].find("bearer") {
        let pos = search + found;
        let after = pos + "bearer".len();
        let boundary_before = pos == 0 || !lower.as_bytes()[pos - 1].is_ascii_alphanumeric();
        let mut value_start = after;
        while value_start < text.len() && text.as_bytes()[value_start] == b' ' {
            value_start += 1;
        }
        let has_space = value_start > after;
        if !boundary_before || !has_space {
            search = after;
            continue;
        }
        let window_start = pos.saturating_sub(48);
        let has_header = lower[window_start..pos].contains("authorization");
        if !has_header {
            search = after;
            continue;
        }
        let value_end = text[value_start..]
            .find(|c: char| c.is_whitespace() || c == '"' || c == '\'' || c == ',' || c == ';')
            .map(|p| value_start + p)
            .unwrap_or(text.len());
        if value_end <= value_start {
            search = after;
            continue;
        }
        out.push_str(&text[cursor..value_start]);
        out.push_str(MASK);
        cursor = value_end;
        search = value_end;
    }
    out.push_str(&text[cursor..]);
    out
}

fn is_named_secret(key: &str) -> bool {
    let upper = key.to_ascii_uppercase();
    let upper = upper.trim_start_matches('_');
    upper == "KEY"
        || upper == "TOKEN"
        || upper == "SECRET"
        || upper == "PASSWORD"
        || upper.ends_with("_KEY")
        || upper.ends_with("_TOKEN")
        || upper.ends_with("_SECRET")
        || upper.ends_with("_PASSWORD")
        || upper.ends_with("AUTHTOKEN")
        || upper.ends_with("_AUTH")
}

fn mask_named_secrets(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'=' {
            let mut key_start = i;
            while key_start > 0 {
                let c = bytes[key_start - 1];
                if c.is_ascii_alphanumeric() || c == b'_' {
                    key_start -= 1;
                } else {
                    break;
                }
            }
            let key = &text[key_start..i];
            if !key.is_empty() && is_named_secret(key) {
                let mut value_start = i + 1;
                let quote = if value_start < bytes.len() && (bytes[value_start] == b'"' || bytes[value_start] == b'\'') {
                    let q = bytes[value_start];
                    value_start += 1;
                    Some(q)
                } else {
                    None
                };
                let value_end = if let Some(q) = quote {
                    text[value_start..]
                        .find(q as char)
                        .map(|p| value_start + p)
                        .unwrap_or(bytes.len())
                } else {
                    text[value_start..]
                        .find(|c: char| c.is_whitespace() || c == '&' || c == ';' || c == ',')
                        .map(|p| value_start + p)
                        .unwrap_or(bytes.len())
                };
                if value_end > value_start {
                    out.push_str(&text[i..value_start]);
                    out.push_str(MASK);
                    i = value_end;
                    continue;
                }
            }
        }
        let ch = text[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn is_key_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_' || c == '-'
}

fn mask_prefixed_keys(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < text.len() {
        let rest = &text[i..];
        let prefix = if rest.starts_with("sk-") {
            Some("sk-")
        } else if rest.starts_with("ghp_") {
            Some("ghp_")
        } else {
            None
        };
        if let Some(prefix) = prefix {
            let boundary = out
                .chars()
                .next_back()
                .map(|c| !c.is_ascii_alphanumeric() && c != '_')
                .unwrap_or(true);
            let token_rest = &rest[prefix.len()..];
            let token_len: usize = token_rest.chars().take_while(|c| is_key_char(*c)).map(|c| c.len_utf8()).sum();
            if boundary && token_len >= 8 {
                out.push_str(MASK);
                i += prefix.len() + token_len;
                continue;
            }
        }
        let ch = rest.chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-log-{}-{tag}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn masks_once_for_every_reader() {
        let dir = temp_dir("masks");
        let path = dir.join("desktop.log");
        let mut logger = Logger::open(&path, MAX_FILE_BYTES).unwrap();

        let cases: [(&str, &str); 6] = [
            ("Authorization: Bearer abc", "abc"),
            ("//registry/:_authToken=abc", "abc"),
            ("https://user:abc@example.com/path", "abc"),
            ("API_KEY=abc", "abc"),
            ("token is sk-abcdef1234567890 here", "abcdef1234567890"),
            ("token is ghp_abcdef1234567890 here", "abcdef1234567890"),
        ];
        let mut screen = Vec::new();
        for (line, secret) in cases {
            screen.extend(logger.feed("stderr", &format!("{line}\n")));
            let last = screen.last().unwrap();
            assert!(!last.text.contains(secret), "secret leaked in {:?}", last.text);
        }

        // A key cut between two reads of the same stream is still masked whole.
        logger.feed("stdout", "API_KEY=sec");
        let cut = logger.feed("stdout", "ret-value\n");
        screen.extend(cut.clone());
        assert_eq!(cut.len(), 1);
        assert!(!cut[0].text.contains("secret"), "cut secret leaked: {:?}", cut[0].text);

        // The name that only starts with TOKEN stays as it is.
        let kept = logger.feed("stdout", "TOKENIZER_PATH=/x\n");
        screen.extend(kept);
        assert_eq!(screen.last().unwrap().text, "TOKENIZER_PATH=/x");

        let file_text = fs::read_to_string(&path).unwrap();
        let file_lines: Vec<String> = file_text.lines().map(String::from).collect();
        let screen_lines: Vec<String> = screen.iter().map(|l| l.text.clone()).collect();
        let clipboard_lines: Vec<String> = logger.clipboard_text().lines().map(String::from).collect();
        assert_eq!(screen_lines, file_lines);
        assert_eq!(screen_lines, clipboard_lines);
        assert!(!file_text.contains("abc"));
        assert!(!file_text.contains("sec"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_the_file_small_and_private() {
        assert_eq!(MAX_FILE_BYTES, 5 * 1024 * 1024);
        assert_eq!(ROTATED_FILE_NAME, "desktop.1.log");

        let dir = temp_dir("size");
        let path = dir.join("desktop.log");
        fs::write(&path, "previous start\n").unwrap();
        let mut logger = Logger::open(&path, 400).unwrap();

        let rotated = dir.join(ROTATED_FILE_NAME);
        assert_eq!(fs::read_to_string(&rotated).unwrap(), "previous start\n");

        for n in 0..80 {
            logger.feed("stderr", &format!("line {n:03} 012345678901234567890123456789\n"));
        }

        let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        assert!(fs::metadata(&path).unwrap().len() <= 400);
        assert!(fs::metadata(&path).unwrap().len() > 0);
        let rotated_mode = fs::metadata(&rotated).unwrap().permissions().mode() & 0o777;
        assert_eq!(rotated_mode, 0o600);
        let rotated_text = fs::read_to_string(&rotated).unwrap();
        assert!(rotated_text.contains("line "), "rotation kept earlier lines");

        let _ = fs::remove_dir_all(&dir);
    }
}
