//! Folders of the app (door 2).
//!
//! Data: `${XDG_DATA_HOME:-~/.local/share}/decaf-harness/{home,db,work,webview,runtime,app,instance.lock}`.
//! Cache: `${XDG_CACHE_HOME:-~/.cache}/decaf-harness/{npm,downloads}`.
//! State: `${XDG_STATE_HOME:-~/.local/state}/decaf-harness/{log/desktop.log,return-page}`
//! (`return-page` holds the path and query the main window reopens after a restart).
//! Config: `${XDG_CONFIG_HOME:-~/.config}/decaf-harness/desktop-home.json` (the app's own record of its global folder).
//! An XDG variable counts only when it is set to an absolute path; absent,
//! empty or relative falls back to the default under `$HOME`.

use std::path::{Path, PathBuf};

/// Every folder and file of the app, resolved once at start.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Folders {
    /// Default global folder of the harness (`HARNESS__HOME` is not fixed by the shell).
    pub home: PathBuf,
    /// Record of the app's own global folder choice, apart from a source run.
    pub home_record: PathBuf,
    /// `PERSISTENCE__ROOT`.
    pub db: PathBuf,
    /// Current folder of the server.
    pub work: PathBuf,
    /// WebKit data directory.
    pub webview: PathBuf,
    /// Downloaded Node and its files.
    pub runtime: PathBuf,
    /// Prepared code, one folder per pack id.
    pub app: PathBuf,
    /// File that holds the process id when there is no session bus.
    pub instance_lock: PathBuf,
    /// npm cache of `npm ci`.
    pub npm: PathBuf,
    /// Kept downloads (the Node archive).
    pub downloads: PathBuf,
    /// `desktop.log`.
    pub log: PathBuf,
    /// Path and query the main window reopens after a restart.
    pub return_page: PathBuf,
    /// XDG autostart directory.
    pub autostart: PathBuf,
    /// Downloads folder of the person, where the page's downloads go.
    pub user_downloads: PathBuf,
}

/// Resolves one XDG base directory, accepting only an absolute value.
pub fn resolve_xdg(value: Option<&str>, home: &Path, default_relative: &str) -> PathBuf {
    match value {
        Some(raw) if !raw.is_empty() && Path::new(raw).is_absolute() => PathBuf::from(raw),
        _ => home.join(default_relative),
    }
}

impl Folders {
    /// Builds the folders from the environment lookup and the home folder.
    pub fn from_env(env: impl Fn(&str) -> Option<String>, home: &Path) -> Self {
        Self::from_env_with_downloads(env, home, None)
    }

    /// Builds the folders, taking the person's downloads folder from the
    /// environment when set, else from `special_download` (the folder GLib
    /// reads from `user-dirs.dirs`), else `~/Downloads`.
    pub fn from_env_with_downloads(
        env: impl Fn(&str) -> Option<String>,
        home: &Path,
        special_download: Option<PathBuf>,
    ) -> Self {
        let data = resolve_xdg(env("XDG_DATA_HOME").as_deref(), home, ".local/share").join("decaf-harness");
        let cache = resolve_xdg(env("XDG_CACHE_HOME").as_deref(), home, ".cache").join("decaf-harness");
        let state = resolve_xdg(env("XDG_STATE_HOME").as_deref(), home, ".local/state").join("decaf-harness");
        let config = resolve_xdg(env("XDG_CONFIG_HOME").as_deref(), home, ".config");
        let app_config = config.join("decaf-harness");
        let env_download = env("XDG_DOWNLOAD_DIR").filter(|raw| !raw.is_empty() && Path::new(raw).is_absolute());
        let user_downloads = match (env_download, special_download) {
            (Some(raw), _) => PathBuf::from(raw),
            (None, Some(path)) if path.is_absolute() => path,
            _ => home.join("Downloads"),
        };
        Self {
            home: data.join("home"),
            home_record: app_config.join("desktop-home.json"),
            db: data.join("db"),
            work: data.join("work"),
            webview: data.join("webview"),
            runtime: data.join("runtime"),
            app: data.join("app"),
            instance_lock: data.join("instance.lock"),
            npm: cache.join("npm"),
            downloads: cache.join("downloads"),
            log: state.join("log").join("desktop.log"),
            return_page: state.join("return-page"),
            autostart: config.join("autostart"),
            user_downloads,
        }
    }

    /// Folders of the running user.
    pub fn system() -> Self {
        let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/tmp"));
        let special = glib::user_special_dir(glib::UserDirectory::Downloads);
        Self::from_env_with_downloads(
            |key| std::env::var_os(key).map(|value| value.to_string_lossy().into_owned()),
            &home,
            special,
        )
    }

    /// Creates every folder the app writes into.
    pub fn create_all(&self) -> std::io::Result<()> {
        for dir in [
            &self.home,
            &self.db,
            &self.work,
            &self.webview,
            &self.runtime,
            &self.app,
            &self.npm,
            &self.downloads,
        ] {
            std::fs::create_dir_all(dir)?;
        }
        if let Some(log_dir) = self.log.parent() {
            std::fs::create_dir_all(log_dir)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_the_conventions() {
        let home = Path::new("/home/person");

        let with_xdg = Folders::from_env(
            |key| match key {
                "XDG_DATA_HOME" => Some("/data".into()),
                "XDG_CACHE_HOME" => Some("/cache".into()),
                "XDG_STATE_HOME" => Some("/state".into()),
                "XDG_CONFIG_HOME" => Some("/config".into()),
                "XDG_DOWNLOAD_DIR" => Some("/downloads".into()),
                _ => None,
            },
            home,
        );
        assert_eq!(with_xdg.home, PathBuf::from("/data/decaf-harness/home"));
        assert_eq!(
            with_xdg.home_record,
            PathBuf::from("/config/decaf-harness/desktop-home.json")
        );
        assert_eq!(with_xdg.db, PathBuf::from("/data/decaf-harness/db"));
        assert_eq!(with_xdg.work, PathBuf::from("/data/decaf-harness/work"));
        assert_eq!(with_xdg.webview, PathBuf::from("/data/decaf-harness/webview"));
        assert_eq!(with_xdg.runtime, PathBuf::from("/data/decaf-harness/runtime"));
        assert_eq!(with_xdg.app, PathBuf::from("/data/decaf-harness/app"));
        assert_eq!(
            with_xdg.instance_lock,
            PathBuf::from("/data/decaf-harness/instance.lock")
        );
        assert_eq!(with_xdg.npm, PathBuf::from("/cache/decaf-harness/npm"));
        assert_eq!(with_xdg.downloads, PathBuf::from("/cache/decaf-harness/downloads"));
        assert_eq!(
            with_xdg.log,
            PathBuf::from("/state/decaf-harness/log/desktop.log")
        );
        assert_eq!(
            with_xdg.return_page,
            PathBuf::from("/state/decaf-harness/return-page")
        );
        assert_eq!(with_xdg.autostart, PathBuf::from("/config/autostart"));
        assert_eq!(with_xdg.user_downloads, PathBuf::from("/downloads"));

        let absent = Folders::from_env(|_| None, home);
        assert_eq!(absent.home, PathBuf::from("/home/person/.local/share/decaf-harness/home"));
        assert_eq!(
            absent.home_record,
            PathBuf::from("/home/person/.config/decaf-harness/desktop-home.json")
        );
        assert_eq!(absent.npm, PathBuf::from("/home/person/.cache/decaf-harness/npm"));
        assert_eq!(
            absent.log,
            PathBuf::from("/home/person/.local/state/decaf-harness/log/desktop.log")
        );
        assert_eq!(absent.autostart, PathBuf::from("/home/person/.config/autostart"));
        assert_eq!(absent.user_downloads, PathBuf::from("/home/person/Downloads"));

        let empty = Folders::from_env(
            |key| match key {
                "XDG_DATA_HOME" | "XDG_CACHE_HOME" | "XDG_STATE_HOME" => Some(String::new()),
                _ => None,
            },
            home,
        );
        assert_eq!(empty.home, PathBuf::from("/home/person/.local/share/decaf-harness/home"));
        assert_eq!(empty.npm, PathBuf::from("/home/person/.cache/decaf-harness/npm"));
        assert_eq!(
            empty.log,
            PathBuf::from("/home/person/.local/state/decaf-harness/log/desktop.log")
        );

        // The downloads folder comes from user-dirs.dirs through GLib when the
        // environment does not carry it.
        let from_user_dirs = Folders::from_env_with_downloads(
            |key| (key == "XDG_DOWNLOAD_DIR").then(|| "relative/Downloads".to_string()),
            home,
            Some(PathBuf::from("/srv/files/downloads")),
        );
        assert_eq!(from_user_dirs.user_downloads, PathBuf::from("/srv/files/downloads"));
        let env_wins = Folders::from_env_with_downloads(
            |key| (key == "XDG_DOWNLOAD_DIR").then(|| "/from/env".to_string()),
            home,
            Some(PathBuf::from("/srv/files/downloads")),
        );
        assert_eq!(env_wins.user_downloads, PathBuf::from("/from/env"));
        let no_special = Folders::from_env_with_downloads(|_| None, home, Some(PathBuf::from("relative")));
        assert_eq!(no_special.user_downloads, PathBuf::from("/home/person/Downloads"));

        let relative = Folders::from_env(
            |key| match key {
                "XDG_DATA_HOME" | "XDG_CACHE_HOME" | "XDG_STATE_HOME" => Some("relative/path".into()),
                _ => None,
            },
            home,
        );
        assert_eq!(relative.home, PathBuf::from("/home/person/.local/share/decaf-harness/home"));
        assert_eq!(relative.npm, PathBuf::from("/home/person/.cache/decaf-harness/npm"));
        assert_eq!(
            relative.log,
            PathBuf::from("/home/person/.local/state/decaf-harness/log/desktop.log")
        );
    }
}
