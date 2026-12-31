fn main() {
    let attributes = tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "splash_ready",
            "splash_set_expanded",
            "splash_copy",
            "splash_retry",
            "splash_close",
            "restart_app",
            "restart_app_at",
            "page_ready",
            "orb_drag_start",
            "orb_drag_end",
            "orb_resize",
            "orb_phase",
            "dictation_deliver",
            "panel_ready",
            "panel_close",
            "orb_show",
            "voice_state",
        ]),
    );
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}
