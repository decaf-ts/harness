//! Start with the computer (criterion 33 and 35).
//!
//! Writes `${XDG_CONFIG_HOME:-~/.config}/autostart/decaf-harness.desktop`
//! whose `Exec` starts the app with `--hidden`, and removes it when the choice
//! is off. Follows the folder of door 2, which honors `XDG_CONFIG_HOME`.

use super::folders::Folders;
use std::fs;
use std::io;
use std::path::Path;

/// Name of the autostart entry.
pub const ENTRY_NAME: &str = "decaf-harness.desktop";

/// Quotes one `Exec` argument the way the desktop entry specification asks.
fn quote_exec(argument: &str) -> String {
    let needs_quotes = argument.is_empty()
        || argument
            .chars()
            .any(|c| " \t\n\r\"'\\><~|&;$*?#()`".contains(c));
    let escaped = argument.replace('%', "%%");
    if needs_quotes {
        let quoted = escaped
            .replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('$', "\\$")
            .replace('`', "\\`");
        format!("\"{quoted}\"")
    } else {
        escaped
    }
}

/// The content of the autostart entry for `exe`. `TryExec` keeps the desktop
/// from offering the entry after the package is removed.
pub fn entry(exe: &Path) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nVersion=1.0\nName=Decaf Harness\nComment=Decaf Harness startup script\nTryExec={}\nExec={} --hidden\nStartupNotify=false\nTerminal=false\n",
        exe.display(),
        quote_exec(&exe.display().to_string())
    )
}

/// Path of the entry inside the person's autostart folder.
pub fn entry_path(folders: &Folders) -> std::path::PathBuf {
    folders.autostart.join(ENTRY_NAME)
}

/// Turns the entry on or off; a missing entry when turning off is not an error.
pub fn apply(folders: &Folders, exe: &Path, enabled: bool) -> io::Result<()> {
    let path = entry_path(folders);
    if enabled {
        fs::create_dir_all(&folders.autostart)?;
        fs::write(&path, entry(exe))?;
    } else {
        match fs::remove_file(&path) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("decaf-harness-autostart-{}-{tag}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn writes_and_removes_the_entry() {
        let dir = temp_dir("entry");
        let home = dir.join("home");
        let folders = Folders::from_env(|key| (key == "XDG_CONFIG_HOME").then(|| "/config".to_string()), &home);
        assert_eq!(folders.autostart, PathBuf::from("/config/autostart"));

        let exe = Path::new("/usr/bin/decaf-harness");
        let text = entry(exe);
        assert!(text.contains("Name=Decaf Harness"));
        assert!(text.contains("Exec=/usr/bin/decaf-harness --hidden"));
        assert!(text.contains("TryExec=/usr/bin/decaf-harness\n"));

        // The desktop entry rules escape $ and the backtick inside quotes.
        let special = entry(Path::new("/home/a b/$x/`y`/app"));
        assert!(special.contains("TryExec=/home/a b/$x/`y`/app\n"));
        assert!(
            special.contains("Exec=\"/home/a b/\\$x/\\`y\\`/app\" --hidden"),
            "got: {special}"
        );

        let local = Folders::from_env(|_| None, &dir);
        apply(&local, exe, true).unwrap();
        let path = entry_path(&local);
        assert_eq!(path, dir.join(".config/autostart/decaf-harness.desktop"));
        let on = fs::read_to_string(&path).unwrap();
        assert!(on.contains("Exec=/usr/bin/decaf-harness --hidden"));
        apply(&local, exe, true).unwrap();
        apply(&local, exe, false).unwrap();
        assert!(!path.exists());
        apply(&local, exe, false).unwrap();

        let _ = fs::remove_dir_all(&dir);
    }
}
