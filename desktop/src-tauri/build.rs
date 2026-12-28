fn main() {
    let attributes = tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "splash_ready",
            "splash_set_expanded",
            "splash_copy",
            "splash_retry",
            "splash_close",
            "restart_app",
        ]),
    );
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}
