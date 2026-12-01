// Declaring the app's commands makes Tauri check every one of them against the capabilities of
// the window that calls it (`capabilities/*.json`): a window gets only the commands granted to it,
// so the notice from the notch cannot act on the computer (security L1). Keep this list equal to
// `generate_handler!` in `src/lib.rs`; `test/capabilities.test.ts` compares them.
const COMMANDS: &[&str] = &[
    "get_snapshot",
    "save_setup",
    "get_connections",
    "save_connection",
    "remove_connection",
    "import_ledger",
    "connect_oauth",
    "forget_oauth",
    "get_subscriptions",
    "connect_subscription",
    "answer_login",
    "disconnect_subscription",
    "start_daemon",
    "stop_daemon",
    "set_thinking",
    "notify_reply",
    "capture_screen",
    "perform_action",
    "reveal",
    "set_task_running",
    "set_notifications",
    "open_link",
];

/// The Windows manifest of every binary: Tauri and its dialogs need comctl32 v6, which only a
/// manifest loads. tauri-build embeds its own in the app alone, so a test binary that links a
/// dialog (the lib's unit tests, `tests/capabilities.rs`) could not start
/// (STATUS_ENTRYPOINT_NOT_FOUND). The MSVC linker embeds this one, the same content, in all of
/// them, and tauri-build's is turned off so the app keeps exactly one.
const WINDOWS_MANIFEST: &str = "windows.manifest";

fn main() {
    let target = |name: &str| std::env::var(name).unwrap_or_default();
    let mut windows = tauri_build::WindowsAttributes::new();
    if target("CARGO_CFG_TARGET_OS") == "windows" && target("CARGO_CFG_TARGET_ENV") == "msvc" {
        let manifest = std::path::Path::new(&target("CARGO_MANIFEST_DIR")).join(WINDOWS_MANIFEST);
        println!("cargo:rerun-if-changed={WINDOWS_MANIFEST}");
        println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
        windows = tauri_build::WindowsAttributes::new_without_app_manifest();
    }
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .windows_attributes(windows)
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
