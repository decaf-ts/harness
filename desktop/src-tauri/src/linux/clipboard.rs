//! The clipboard of the person through GTK, the toolkit the window already
//! links; no external `wl-copy` or `xclip` program is needed.

/// Copies masked log text to the clipboard; runs on the GTK main thread.
pub fn copy(text: &str) -> Result<(), String> {
    let clipboard = gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD);
    clipboard.set_text(text);
    clipboard.store();
    if clipboard.wait_is_text_available() {
        Ok(())
    } else {
        Err("the clipboard did not take the text".into())
    }
}
