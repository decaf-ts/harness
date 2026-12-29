//! Rules that are only of Linux: folders (door 2), the environment of the
//! server, file modes and links, the clipboard, process setup, free space, bus
//! names and the autostart entry.

pub mod autostart;
pub mod bus;
pub mod clipboard;
pub mod environment;
pub mod file;
pub mod folders;
pub mod process;
pub mod session;
pub mod space;
