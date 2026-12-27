//! Desktop shell of the Decaf Harness for Linux.
//!
//! `log`, `linux`, `provision`, `server`, `tray`, `window` and `instance` hold
//! the rules with no window in them, tested by `cargo test`; `app` wires them
//! to Tauri.

pub mod app;
pub mod instance;
pub mod linux;
pub mod log;
pub mod process;
pub mod provision;
pub mod server;
pub mod tray;
pub mod window;

use crate::instance::InstancePlace;
use crate::linux::folders::Folders;

/// Runs the desktop app.
pub fn run() {
    let folders = Folders::system();
    let _ = folders.create_all();
    let session_bus = instance::session_bus_available();
    let _guard = if session_bus {
        None
    } else {
        match instance::guard_without_bus(&folders) {
            InstancePlace::First(guard) => Some(guard),
            InstancePlace::AlreadyRunning { pid } => {
                match pid {
                    Some(pid) => eprintln!(
                        "Decaf Harness is already running (pid {pid}); there is no session bus to show its window."
                    ),
                    None => eprintln!(
                        "Decaf Harness is already running; there is no session bus to show its window."
                    ),
                }
                std::process::exit(0);
            }
        }
    };

    let mut builder = tauri::Builder::default();
    if session_bus {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            app::show_any_window(app);
        }));
    }
    builder
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            app::splash_ready,
            app::splash_set_expanded,
            app::splash_copy,
            app::splash_retry,
            app::splash_close
        ])
        .on_window_event(app::on_window_event)
        .setup(move |app| app::setup(app, session_bus))
        .run(tauri::generate_context!())
        .expect("error while running Decaf Harness");
}
