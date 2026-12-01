// S6: one ANOMANDER at a time, on Windows. Opened again (from the Start menu, a shortcut or the
// installer's last page) while it sits in the notification area, Windows started a second process
// and a second tray icon, whose daemon found the data folder taken and stopped with "Ya hay otro
// ANOMANDER abierto". Now the second launch ends at once and the running app shows its chat.
// The daemon's own lock stays: it still refuses a second daemon on the same data, from Docker or
// from a copy of the app the guard cannot see.
//
// Not on macOS: LaunchServices already keeps one instance and brings it to the front
// (`RunEvent::Reopen`), and the plugin's macOS socket sits in `/tmp`, where another local user
// could make the app exit. The module builds there only for its tests.

#[cfg(windows)]
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Runtime};

use crate::show_chat;

/// The guard. It goes first in the builder: a second launch exits in its setup, before any other
/// plugin, the notification area icon or the daemon start. Its arguments and folder are not read.
/// The plugin's mutex and window are the session's, so another user's ANOMANDER is not affected.
#[cfg(windows)]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri_plugin_single_instance::init(|app, _args, _cwd| on_second_launch(app))
}

/// A second launch of the app: the running one shows its chat, as every other way of showing it
/// does.
fn on_second_launch<R: Runtime>(app: &AppHandle<R>) {
    show_chat(app);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::MAIN_WINDOW;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use tauri::test::{mock_builder, MockRuntime};
    use tauri::{App, Listener, Manager, WebviewWindowBuilder};

    fn app() -> App<MockRuntime> {
        mock_builder()
            .build(tauri::generate_context!(test = true))
            .expect("the mock app builds")
    }

    /// How many times the window was told it was shown again (`show_chat`).
    fn count_shown(app: &App<MockRuntime>) -> Arc<AtomicUsize> {
        let heard = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&heard);
        app.listen_any(crate::CHAT_SHOWN_EVENT, move |_| {
            counter.fetch_add(1, Ordering::SeqCst);
        });
        heard
    }

    #[test]
    fn a_second_launch_shows_the_chat_of_the_running_app() {
        let app = app();
        WebviewWindowBuilder::new(&app, MAIN_WINDOW, Default::default())
            .build()
            .expect("the window builds");
        let shown = count_shown(&app);

        on_second_launch(app.handle());

        assert_eq!(shown.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_second_launch_without_the_chat_window_does_nothing() {
        let app = app();
        assert!(app.get_webview_window(MAIN_WINDOW).is_none());
        let shown = count_shown(&app);

        on_second_launch(app.handle());

        assert_eq!(shown.load(Ordering::SeqCst), 0);
    }
}
