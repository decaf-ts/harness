//! The one log every reader shares.
//!
//! Every line that reaches the opening window, the log file or the clipboard
//! passes [`mask`] once here, and only the masked text is kept: the failure
//! state shows the same text the log hides.
//!
//! The in-memory list keeps the last [`MAX_MEMORY_LINES`] lines, like the box
//! of the opening window. The file lives at
//! `${XDG_STATE_HOME:-~/.local/state}/decaf-harness/log/desktop.log` with mode
//! `0600`, at most [`MAX_FILE_BYTES`] (5 MB); the start before is kept as
//! `desktop.1.log`, and when the current file passes the limit it keeps its
//! newest part without touching the start before.

use crate::linux::file::{open_private, open_private_truncate};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// Largest size of the current log file, in bytes.
pub const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;
/// Name of the file that keeps the previous start.
pub const ROTATED_FILE_NAME: &str = "desktop.1.log";
/// Most lines kept in memory for the opening window and the clipboard.
pub const MAX_MEMORY_LINES: usize = 2000;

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
            let _ = crate::linux::file::set_mode(&rotated, 0o600);
        }
        let file = open_private(path)?;
        Ok(Self {
            path: path.to_path_buf(),
            max_bytes,
            file,
            size: 0,
            lines: Vec::new(),
        })
    }

    /// Path of the current log file.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Records a whole line of the shell or the server, masked, and returns the
    /// masked line every reader receives.
    pub fn log(&mut self, level: &str, text: &str) -> LogLine {
        self.record(level.to_string(), mask(text))
    }

    /// The last [`MAX_MEMORY_LINES`] masked lines, in order.
    pub fn lines(&self) -> Vec<LogLine> {
        self.lines.clone()
    }

    /// Text given to the clipboard: the kept masked lines, one per row.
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
        if self.lines.len() > MAX_MEMORY_LINES {
            let excess = self.lines.len() - MAX_MEMORY_LINES;
            self.lines.drain(..excess);
        }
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
            self.trim_current();
        }
        if self.file.write_all(&bytes).is_ok() {
            self.size += bytes.len() as u64;
            let _ = self.file.flush();
        }
    }

    /// Keeps the newest part of the current file when it passes the limit.
    /// `desktop.1.log`, the previous start, is left as it is.
    fn trim_current(&mut self) {
        let _ = self.file.flush();
        let Ok(existing) = fs::read(&self.path) else {
            return;
        };
        let keep = (self.max_bytes / 2) as usize;
        let mut start = existing.len().saturating_sub(keep);
        while start < existing.len() && (existing[start] & 0xC0) == 0x80 {
            start += 1;
        }
        let tail = &existing[start..];
        if let Ok(mut file) = open_private_truncate(&self.path) {
            if file.write_all(tail).is_ok() {
                let _ = file.flush();
                self.file = file;
                self.size = tail.len() as u64;
            }
        }
    }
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

/// Masks the secrets of one line. Safe to call on text already masked, and on
/// any text: no input can make it panic.
pub fn mask(text: &str) -> String {
    let step1 = mask_url_credentials(text);
    let step2 = mask_authorization_header(&step1);
    let step3 = mask_bearer_words(&step2);
    let step4 = mask_named_secrets(&step3);
    let step5 = mask_option_secrets(&step4);
    mask_prefixed_keys(&step5)
}

const MASK: &str = "***";

fn mask_url_credentials(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < bytes.len() {
        let scheme_pos = text[i..].find("://").map(|p| i + p);
        if let Some(pos) = scheme_pos {
            let cut = pos + 3;
            out.push_str(&text[i..cut]);
            let end = text[cut..]
                .find(|c: char| c == '/' || c == '?' || c == '#' || c.is_whitespace())
                .map(|p| cut + p)
                .unwrap_or(bytes.len());
            let authority = &text[cut..end];
            if let Some(at) = authority.rfind('@') {
                let userinfo = &authority[..at];
                if let Some(colon) = userinfo.find(':') {
                    out.push_str(&userinfo[..=colon]);
                    out.push_str(MASK);
                } else if !userinfo.is_empty() {
                    out.push_str(MASK);
                }
                out.push_str(&authority[at..]);
            } else {
                out.push_str(authority);
            }
            i = end;
            continue;
        }
        out.push_str(&text[i..]);
        break;
    }
    out
}

/// Mask the value after every word `bearer`, wherever it appears.
fn mask_bearer_words(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let mut out = String::with_capacity(text.len());
    let mut cursor = 0;
    let mut search = 0;
    while let Some(found) = lower[search..].find("bearer") {
        let pos = search + found;
        let after = pos + "bearer".len();
        let boundary_before = pos == 0 || !lower.as_bytes()[pos - 1].is_ascii_alphanumeric();
        if !boundary_before {
            search = after;
            continue;
        }
        let mut value_start = after;
        while value_start < text.len() && matches!(text.as_bytes()[value_start], b' ' | b'\t') {
            value_start += 1;
        }
        let has_separator = value_start > after;
        if !has_separator {
            search = after;
            continue;
        }
        let value_end = text[value_start..]
            .find(|c: char| c.is_whitespace() || c == '"' || c == '\'' || c == ',' || c == ';')
            .map(|p| value_start + p)
            .unwrap_or(text.len());
        if value_end <= value_start || value_end > text.len() {
            search = after;
            continue;
        }
        if value_start < cursor {
            search = value_end;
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

/// Mask the value of an `Authorization:` / `Authorization =` header, whatever
/// the scheme (`Basic`, `Bearer`, `Digest`, ...), and JSON `"authorization"`.
fn mask_authorization_header(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let mut out = String::with_capacity(text.len());
    let mut cursor = 0;
    let mut search = 0;
    while let Some(found) = lower[search..].find("authorization") {
        let pos = search + found;
        let after = pos + "authorization".len();
        let boundary_before = pos == 0 || !lower.as_bytes()[pos - 1].is_ascii_alphanumeric();
        let boundary_after = after >= lower.len() || !lower.as_bytes()[after].is_ascii_alphanumeric();
        if !boundary_before || !boundary_after {
            search = after;
            continue;
        }
        let mut at = after;
        let bytes = text.as_bytes();
        while at < bytes.len() && matches!(bytes[at], b' ' | b'\t') {
            at += 1;
        }
        if at < bytes.len() && matches!(bytes[at], b'"' | b'\'') {
            at += 1;
            while at < bytes.len() && matches!(bytes[at], b' ' | b'\t') {
                at += 1;
            }
        }
        if at >= bytes.len() || !matches!(bytes[at], b':' | b'=') {
            search = after;
            continue;
        }
        at += 1;
        while at < bytes.len() && matches!(bytes[at], b' ' | b'\t') {
            at += 1;
        }
        let quote = if at < bytes.len() && matches!(bytes[at], b'"' | b'\'') {
            let q = bytes[at];
            at += 1;
            Some(q)
        } else {
            None
        };
        let value_start = at;
        let value_end = match quote {
            Some(q) => text[value_start..]
                .find(q as char)
                .map(|p| value_start + p)
                .unwrap_or(text.len()),
            None => text[value_start..]
                .find([';', '}', '\n', ','])
                .map(|p| value_start + p)
                .unwrap_or(text.len()),
        };
        if value_end <= value_start {
            search = after;
            continue;
        }
        if value_start < cursor {
            search = value_end;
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
    let normalized: String = key
        .chars()
        .filter(|c| *c != '_' && *c != '-')
        .flat_map(|c| c.to_uppercase())
        .collect();
    if normalized.is_empty() {
        return false;
    }
    normalized == "KEY"
        || normalized == "TOKEN"
        || normalized == "SECRET"
        || normalized == "PASSWORD"
        || normalized == "PASSWD"
        || normalized == "PASSPHRASE"
        || normalized.ends_with("KEY")
        || normalized.ends_with("TOKEN")
        || normalized.ends_with("SECRET")
        || normalized.ends_with("PASSWORD")
        || normalized.ends_with("PASSWD")
        || normalized.ends_with("PASSPHRASE")
        || normalized.ends_with("AUTHTOKEN")
        || normalized.ends_with("AUTH")
}

fn is_generic_secret_name(key: &str) -> bool {
    let normalized: String = key
        .chars()
        .filter(|c| *c != '_' && *c != '-')
        .flat_map(|c| c.to_uppercase())
        .collect();
    matches!(
        normalized.as_str(),
        "KEY" | "TOKEN" | "SECRET" | "PASSWORD" | "PASSWD" | "PASSPHRASE" | "AUTH"
    )
}

fn is_key_char(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_' || c == b'-'
}

fn mask_named_secrets(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'=' || bytes[i] == b':' {
            let separator = bytes[i];
            let mut key_end = i;
            while key_end > 0 && matches!(bytes[key_end - 1], b' ' | b'\t') {
                key_end -= 1;
            }
            let mut key_quoted = false;
            if key_end > 0 && matches!(bytes[key_end - 1], b'"' | b'\'') {
                key_quoted = true;
                key_end -= 1;
                while key_end > 0 && bytes[key_end - 1] == b'\\' {
                    key_end -= 1;
                }
            }
            let mut key_start = key_end;
            while key_start > 0 && is_key_char(bytes[key_start - 1]) {
                key_start -= 1;
            }
            let key = &text[key_start..key_end];
            let mut cookie = false;
            let normalized_key: String = key
                .chars()
                .filter(|c| *c != '_' && *c != '-')
                .flat_map(|c| c.to_uppercase())
                .collect();
            if separator == b':' && matches!(normalized_key.as_str(), "COOKIE" | "SETCOOKIE") {
                cookie = true;
            }
            // When in doubt, mask: a bare `key`/`token`/`password`/`secret`
            // after a colon keeps its value only when an error word
            // immediately before it says the value is the failure reason
            // (`Unknown key: sessionId`), never in ordinary prose
            // (`refresh token: ...`, `the password: ...`).
            let mut reason_word = false;
            if separator == b':' && is_generic_secret_name(key) && !key_quoted {
                reason_word = preceded_by_error_word(text, key_start);
            }
            if !key.is_empty() && (cookie || (is_named_secret(key) && !reason_word)) {
                let mut value_start = i + 1;
                while value_start < bytes.len() && matches!(bytes[value_start], b' ' | b'\t') {
                    value_start += 1;
                }
                if cookie {
                    let value_end = text[value_start..]
                        .find('\n')
                        .map(|p| value_start + p)
                        .unwrap_or(bytes.len());
                    let end = trim_line_end(text, value_start, value_end);
                    if end > value_start {
                        out.push_str(&text[i..value_start]);
                        out.push_str(MASK);
                        i = end;
                        continue;
                    }
                }
                let mut prefix_end = value_start;
                let quote = if value_start < bytes.len()
                    && bytes[value_start] == b'\\'
                    && value_start + 1 < bytes.len()
                    && matches!(bytes[value_start + 1], b'"' | b'\'')
                {
                    prefix_end = value_start + 2;
                    Some((bytes[value_start + 1], true))
                } else if value_start < bytes.len()
                    && matches!(bytes[value_start], b'"' | b'\'')
                {
                    prefix_end = value_start + 1;
                    Some((bytes[value_start], false))
                } else {
                    None
                };
                let value_end = match quote {
                    Some((q, true)) => {
                        let mut found = None;
                        let mut pos = prefix_end;
                        while pos + 1 < bytes.len() {
                            if bytes[pos] == b'\\' && bytes[pos + 1] == q {
                                found = Some(pos);
                                break;
                            }
                            pos += 1;
                        }
                        found.unwrap_or(bytes.len())
                    }
                    Some((q, false)) => text[prefix_end..]
                        .find(q as char)
                        .map(|p| prefix_end + p)
                        .unwrap_or(bytes.len()),
                    None => text[prefix_end..]
                        .find(|c: char| {
                            c.is_whitespace()
                                || c == '&'
                                || c == ';'
                                || c == ','
                                || c == '}'
                                || c == ')'
                        })
                        .map(|p| prefix_end + p)
                        .unwrap_or(bytes.len()),
                };
                if value_end > prefix_end {
                    out.push_str(&text[i..prefix_end]);
                    out.push_str(MASK);
                    i = value_end;
                    continue;
                }
            }
        }
        let ch = match text[i..].chars().next() {
            Some(ch) => ch,
            None => break,
        };
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Error words that may introduce a bare `key:`/`token:` reason in natural
/// language (`Unknown key: sessionId`, `Invalid token: reason-word`). Any
/// other preceding word keeps the value masked.
const ERROR_WORDS: [&str; 17] = [
    "error",
    "unknown",
    "invalid",
    "missing",
    "bad",
    "wrong",
    "unexpected",
    "unrecognized",
    "unrecognised",
    "unsupported",
    "unreadable",
    "malformed",
    "absent",
    "required",
    "empty",
    "expired",
    "mismatched",
];

const ERROR_PHRASES: [&str; 5] = [
    "could not find",
    "not found",
    "no such",
    "does not exist",
    "failed to find",
];

fn ends_with_word(text: &str, word: &str) -> bool {
    if !text.ends_with(word) {
        return false;
    }
    let prefix_len = text.len() - word.len();
    prefix_len == 0 || {
        let c = text.as_bytes()[prefix_len - 1];
        !(c.is_ascii_alphanumeric() || c == b'\'')
    }
}

/// Whether an error word or a closed error phrase sits directly before a bare
/// secret name, separated only by whitespace. The severity label `Error:`
/// is also accepted directly before the key (`Error: key: workspaceId`); any
/// other colon-separated word (`invalid: token: ...`) is not adjacent and the
/// value masks. Time stamps and levels before the phrase do not change that:
/// only the words right before the key count.
fn preceded_by_error_word(text: &str, key_start: usize) -> bool {
    let mut before = &text[..key_start];
    if let Some(line_start) = before.rfind(['\n', '\r']) {
        before = &before[line_start + 1..];
    }
    let adjacent = before.trim_end_matches(|c: char| c.is_whitespace());
    if adjacent.is_empty() {
        return false;
    }
    let lower = adjacent.to_ascii_lowercase();
    if lower.ends_with(':') {
        let label = lower[..lower.len() - 1].trim_end();
        return ends_with_word(label, "error");
    }
    if ERROR_WORDS
        .iter()
        .any(|word| ends_with_word(&lower, word))
    {
        return true;
    }
    ERROR_PHRASES.iter().any(|phrase| {
        lower.ends_with(phrase) && ends_with_word(&lower, phrase)
    })
}

fn trim_line_end(text: &str, start: usize, end: usize) -> usize {
    let mut trimmed = end;
    while trimmed > start
        && matches!(text.as_bytes()[trimmed - 1], b'\r' | b' ' | b'\t')
    {
        trimmed -= 1;
    }
    trimmed
}

/// Masks the value of a secret option written as a separate word:
/// `--api-key value`, `--token value`.
fn mask_option_secrets(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'-'
            && (i == 0 || !(bytes[i - 1].is_ascii_alphanumeric() || bytes[i - 1] == b'-'))
        {
            let mut j = i;
            while j < bytes.len() && bytes[j] == b'-' && j - i < 2 {
                j += 1;
            }
            let key_start = j;
            while j < bytes.len() && is_key_char(bytes[j]) {
                j += 1;
            }
            let key = &text[key_start..j];
            if !key.is_empty() && is_named_secret(key) && j < bytes.len() && matches!(bytes[j], b' ' | b'\t') {
                let mut value_start = j;
                while value_start < bytes.len() && matches!(bytes[value_start], b' ' | b'\t') {
                    value_start += 1;
                }
                if value_start < bytes.len() && !matches!(bytes[value_start], b'\n' | b'\r') {
                    let mut prefix_end = value_start;
                    let quote = if value_start < bytes.len()
                        && matches!(bytes[value_start], b'"' | b'\'')
                    {
                        prefix_end = value_start + 1;
                        Some(bytes[value_start])
                    } else {
                        None
                    };
                    let value_end = match quote {
                        Some(q) => text[prefix_end..]
                            .find(q as char)
                            .map(|p| prefix_end + p)
                            .unwrap_or(bytes.len()),
                        None => text[prefix_end..]
                            .find(|c: char| {
                                c.is_whitespace()
                                    || c == '&'
                                    || c == ';'
                                    || c == ','
                                    || c == '}'
                                    || c == ')'
                            })
                            .map(|p| prefix_end + p)
                            .unwrap_or(bytes.len()),
                    };
                    if value_end > prefix_end {
                        out.push_str(&text[i..prefix_end]);
                        out.push_str(MASK);
                        i = value_end;
                        continue;
                    }
                }
            }
        }
        let ch = match text[i..].chars().next() {
            Some(ch) => ch,
            None => break,
        };
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

const KEY_PREFIXES: [(&str, usize); 10] = [
    ("github_pat_", 8),
    ("sk-", 8),
    ("ghp_", 8),
    ("gho_", 8),
    ("ghu_", 8),
    ("ghs_", 8),
    ("npm_", 20),
    ("xoxb-", 8),
    ("xoxp-", 8),
    ("AIza", 16),
];

fn mask_prefixed_keys(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < text.len() {
        let rest = &text[i..];
        let matched = KEY_PREFIXES
            .iter()
            .find(|(prefix, _)| rest.starts_with(prefix));
        if let Some((prefix, min_len)) = matched {
            let boundary = out
                .chars()
                .next_back()
                .map(|c| !c.is_ascii_alphanumeric() && c != '_' && c != '-')
                .unwrap_or(true);
            let token_rest = &rest[prefix.len()..];
            let token_len: usize = token_rest
                .chars()
                .take_while(|c| *c == '_' || *c == '-' || c.is_ascii_alphanumeric())
                .map(|c| c.len_utf8())
                .sum();
            if boundary && token_len >= *min_len {
                out.push_str(MASK);
                i += prefix.len() + token_len;
                continue;
            }
        }
        let ch = match rest.chars().next() {
            Some(ch) => ch,
            None => break,
        };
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

    fn log_line(logger: &mut Logger, line: &str) -> LogLine {
        logger.log(level_for(line), line)
    }

    #[test]
    fn masks_once_for_every_reader() {
        let dir = temp_dir("masks");
        let path = dir.join("desktop.log");
        let mut logger = Logger::open(&path, MAX_FILE_BYTES).unwrap();

        let cases: [(&str, &str); 25] = [
            ("Authorization: Bearer abc", "abc"),
            ("Authorization: Basic dXNlcjpwYXNz", "dXNlcjpwYXNz"),
            ("//registry/:_authToken=abc", "abc"),
            ("https://user:abc@example.com/path", "abc"),
            ("https://token@example.com/path", "token"),
            ("API_KEY=abc", "abc"),
            ("x-api-key: abc", "abc"),
            ("\"apiKey\":\"abc\"", "abc"),
            ("API_KEY: abc", "abc"),
            ("API_KEY = abc", "abc"),
            ("apiKey=abc", "abc"),
            ("proxy header Bearer abc", "abc"),
            ("token is sk-abcdef1234567890 here", "abcdef1234567890"),
            ("token is ghp_abcdef1234567890 here", "abcdef1234567890"),
            ("token is github_pat_11abcdefghijklmnop here", "11abcdefghijklmnop"),
            ("token is npm_abcdefghijklmnopqrstuvwxyz0123456789 here", "abcdefghijklmnopqrstuvwxyz0123456789"),
            (
                concat!("token is xox", "b-1234567890-abcdef here"),
                concat!("1234567890", "-abcdef"),
            ),
            ("token is AIzaSyabcdefghijklmnopqrstuvwxyz here", "Syabcdefghijklmnopqrstuvwxyz"),
            ("PASSWORD=hunter2", "hunter2"),
            ("client_secret: abc", "abc"),
            ("Cookie: session=abc-cookie", "abc-cookie"),
            ("PASSWD=abc-passwd", "abc-passwd"),
            ("run --api-key abc-option now", "abc-option"),
            ("run --token abc-opt-token now", "abc-opt-token"),
            ("{\\\"apiKey\\\":\\\"abc-escaped\\\"}", "abc-escaped"),
        ];
        let mut screen = Vec::new();
        for (line, secret) in cases {
            let logged = log_line(&mut logger, line);
            screen.push(logged.clone());
            assert!(
                !logged.text.contains(secret),
                "secret leaked in {:?}",
                logged.text
            );
        }

        // The name that only starts with TOKEN stays as it is.
        let kept = log_line(&mut logger, "TOKENIZER_PATH=/x");
        screen.push(kept.clone());
        assert_eq!(kept.text, "TOKENIZER_PATH=/x");

        // Reasons keep the word that explains the error, also with a time and
        // a level before them.
        for reason in [
            "Error: Unknown key: sessionId",
            "Error: key: workspaceId",
            "Unknown token: foo",
            "Invalid password: missing",
            "Error: bad auth: expired",
            "2026-12-27T23:04:00.000Z ERROR Error: Unknown key: sessionId",
            "23:04:00 WARN Invalid token: reason-word",
            "could not find key: sessionId",
        ] {
            assert_eq!(mask(reason), reason, "a reason was masked: {reason:?}");
        }
        // Any other word before a bare generic name masks the value.
        for (line, secret) in [
            ("OAuth refresh token: refresh-secret-12345", "refresh-secret-12345"),
            ("invalid: token: colon-secret", "colon-secret"),
            ("the password: pw-secret-999", "pw-secret-999"),
            ("2026-12-27T23:04:00.000Z ERROR OAuth refresh token: refresh-secret-12345", "refresh-secret-12345"),
            ("23:04:00 WARN the password: pw-secret-999", "pw-secret-999"),
            ("token: start-secret", "start-secret"),
            ("secret: value-secret", "value-secret"),
            ("key: value-key", "value-key"),
            ("unknown\nrefresh token: across-lines-secret", "across-lines-secret"),
        ] {
            let masked = mask(line);
            assert!(!masked.contains(secret), "secret leaked in {masked:?}");
        }
        assert_eq!(mask("Cookie: session=abc"), "Cookie: ***");
        assert_eq!(mask("run --api-key abc-option now"), "run --api-key *** now");
        assert_eq!(
            mask("{\\\"apiKey\\\":\\\"abc-escaped\\\"}"),
            "{\\\"apiKey\\\":\\\"***\\\"}"
        );
        let npm_config = log_line(&mut logger, "npm_config_registry=https://registry.npmjs.org");
        screen.push(npm_config.clone());
        assert!(npm_config.text.starts_with("npm_config_registry="), "got {:?}", npm_config.text);

        let file_text = fs::read_to_string(&path).unwrap();
        let file_lines: Vec<String> = file_text.lines().map(String::from).collect();
        let screen_lines: Vec<String> = screen.iter().map(|l| l.text.clone()).collect();
        let clipboard_lines: Vec<String> = logger.clipboard_text().lines().map(String::from).collect();
        assert_eq!(screen_lines, file_lines);
        assert_eq!(screen_lines, clipboard_lines);
        assert!(!file_text.contains("dXNlcjpwYXNz"));
        assert!(!file_text.contains("token@example.com"));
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
            log_line(&mut logger, &format!("line {n:03} 012345678901234567890123456789"));
        }

        let mode = crate::linux::file::mode(&path).unwrap();
        assert_eq!(mode, 0o600);
        assert!(fs::metadata(&path).unwrap().len() <= 400);
        assert!(fs::metadata(&path).unwrap().len() > 0);
        let rotated_mode = crate::linux::file::mode(&rotated).unwrap();
        assert_eq!(rotated_mode, 0o600);
        let rotated_text = fs::read_to_string(&rotated).unwrap();
        assert_eq!(
            rotated_text, "previous start\n",
            "the start before must survive the file passing its limit"
        );
        let current = fs::read_to_string(&path).unwrap();
        assert!(current.contains("line 079"), "the current file keeps its newest lines: {current}");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_only_the_last_lines_in_memory() {
        let dir = temp_dir("memory");
        let path = dir.join("desktop.log");
        let mut logger = Logger::open(&path, MAX_FILE_BYTES).unwrap();
        for n in 0..(MAX_MEMORY_LINES + 37) {
            log_line(&mut logger, &format!("row {n}"));
        }
        let lines = logger.lines();
        assert_eq!(lines.len(), MAX_MEMORY_LINES);
        assert_eq!(lines.first().unwrap().text, "row 37");
        assert_eq!(lines.last().unwrap().text, format!("row {}", MAX_MEMORY_LINES + 36));
        assert_eq!(logger.clipboard_text().lines().count(), MAX_MEMORY_LINES);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn any_text_masks_without_panic() {
        // Fixed samples in several scripts and with the masked words on
        // character boundaries that used to be cut by byte 48.
        let samples = [
            "🔥éàüñ日本語テスト text before bearer abc",
            "ãéíóúãéíóúãéíóúãéíóúãéíóúãéíóúãéíóú Authorization: Bearer secret",
            "Authorization: Basic dXNlcjpwYXNz",
            "Authorization: bearer",
            "Bearer",
            "bearer    ",
            "\"apiKey\" : \"v\"\"",
            "API_KEY===",
            "API_KEY=\"\"",
            "https://@host",
            "https://user@host",
            ":",
            "=",
            "token:",
            "sk-",
            "npm_",
            "🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂🙂Bearer 🙂",
            "a\u{0301}bearer\u{0301}b",
            "Error: Unknown key: sessionId",
            "Unknown token: foo",
            "unknown\nrefresh token: across-lines-secret",
            "OAuth refresh token: refresh-secret-12345",
            "the password: pw-secret-999",
            "Cookie: session=v",
            "run --api-key v now",
            "{\\\"apiKey\\\":\\\"v\\\"}",
        ];
        for sample in samples {
            let masked = mask(sample);
            assert_eq!(mask(&masked), masked, "masking must be stable on {sample:?}");
        }

        // Deterministic random text built from arbitrary bytes, including
        // invalid UTF-8 and bytes that are continuation-like.
        let mut state: u64 = 0x9e3779b97f4a7c15;
        let mut next = || {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            state
        };
        let words = ["bearer", "Bearer", "authorization", "Authorization:", "Basic", "apiKey", "\"apiKey\":\"", "API_KEY", "=", ":", " ", "\n", "sk-", "npm_", "AIza", "@", "://", "https://", "é", "🔥", "語", "\0"];
        for round in 0..3000 {
            let len = (next() % 60) as usize;
            let mut raw = Vec::with_capacity(len * 3);
            for _ in 0..len {
                if next() % 3 == 0 {
                    raw.extend_from_slice(words[(next() as usize) % words.len()].as_bytes());
                } else {
                    raw.push((next() % 256) as u8);
                }
            }
            let text = String::from_utf8_lossy(&raw).into_owned();
            let masked = mask(&text);
            assert!(masked.is_char_boundary(masked.len()), "round {round}: not valid text");
        }
    }
}
