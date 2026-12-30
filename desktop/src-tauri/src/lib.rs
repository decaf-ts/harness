//! Desktop shell of the Decaf Harness for Linux.
//!
//! `locale`, `log`, `linux`, `messages`, `provision`, `server`, `tray`,
//! `window` and `instance` hold the rules with no window in them, tested by
//! `cargo test`;
//! `app` wires them to Tauri.

pub mod app;
pub mod deliver;
pub mod instance;
pub mod linux;
pub mod locale;
pub mod log;
pub mod messages;
pub mod provision;
pub mod server;
pub mod orb;
pub mod hotkey;
pub mod tray;
pub mod video;
pub mod window;

use crate::instance::InstancePlace;
use crate::linux::folders::Folders;

/// Runs the desktop app.
pub fn run() {
    let folders = Folders::system();
    let _ = folders.create_all();
    let session_bus = crate::linux::bus::session_bus_available();
    // Every launch takes `instance.lock`; the bus only serves to show the
    // window of the first instance.
    let guard = match crate::instance::take_place(&folders) {
        InstancePlace::First(guard) => guard,
        InstancePlace::AlreadyRunning { pid } => {
            let args: Vec<String> = std::env::args().skip(1).collect();
            let cwd = std::env::current_dir().unwrap_or_default();
            crate::instance::show_or_report(&args, &cwd, pid);
            // While the first app quits it hides its windows and holds the
            // lock until its server ends. If it began quitting while the
            // show request was in flight, wait for it and start normally
            // instead of leaving a dead launch and no window.
            if crate::instance::lock_is_closing_or_free(&folders) {
                match crate::instance::take_place(&folders) {
                    InstancePlace::First(guard) => guard,
                    InstancePlace::AlreadyRunning { .. } => std::process::exit(0),
                    InstancePlace::Unavailable { reason } => {
                        eprintln!(
                            "Decaf Harness cannot lock {}: {reason}",
                            folders.instance_lock.display()
                        );
                        std::process::exit(1);
                    }
                }
            } else {
                std::process::exit(0);
            }
        }
        InstancePlace::Unavailable { reason } => {
            eprintln!(
                "Decaf Harness cannot lock {}: {reason}",
                folders.instance_lock.display()
            );
            std::process::exit(1);
        }
    };

    crate::video::apply(&folders);

    let mut builder = tauri::Builder::default();
    if session_bus {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            app::show_any_window(app);
        }));
    }
    builder
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            app::splash_ready,
            app::splash_set_expanded,
            app::splash_copy,
            app::splash_retry,
            app::splash_close,
            app::restart_app,
            app::restart_app_at,
            app::page_ready,
            app::orb_drag_start,
            app::orb_drag_end,
            app::orb_resize,
            app::orb_phase,
            app::dictation_deliver,
            app::panel_ready,
            app::panel_close,
            app::orb_show,
            app::voice_state
        ])
        .on_window_event(app::on_window_event)
        .setup(move |app| app::setup(app, session_bus, Some(guard)))
        .run(tauri::generate_context!())
        .expect("error while running Decaf Harness");
}
