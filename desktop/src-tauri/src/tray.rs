//! Tray rules: the nine items and their labels (criterion 34, C41) and
//! close-to-tray (criteria 34, 35 and C43).
//!
//! The close table decides what closing the window does and whether a start
//! with `--hidden` stays in the tray: hide only when close to tray is on and
//! the desktop shows tray icons; every other pair ends the app (or shows the
//! window at start).


/// The nine tray items, in menu order (criterion 34, C41).
pub const TRAY_ITEM_IDS: [&str; 9] = [
    "show-window",
    "voice-capture",
    "settings",
    "close-minimize",
    "close-exit",
    "show-logs",
    "restart-server",
    "restart",
    "quit",
];

/// Labels of the tray menu in English and Portuguese, in the order of
/// [`TRAY_ITEM_IDS`].
pub fn tray_labels(pt: bool) -> [(&'static str, &'static str); 9] {
    if pt {
        [
            ("show-window", "Mostrar janela"),
            ("voice-capture", "Captura de Voz"),
            ("settings", "Configurações"),
            ("close-minimize", "Minimizar para a bandeja ao fechar"),
            ("close-exit", "Sair ao fechar"),
            ("show-logs", "Mostrar logs"),
            ("restart-server", "Reiniciar servidor"),
            ("restart", "Reiniciar"),
            ("quit", "Sair"),
        ]
    } else {
        [
            ("show-window", "Show window"),
            ("voice-capture", "Voice capture"),
            ("settings", "Settings"),
            ("close-minimize", "Minimize to tray on close"),
            ("close-exit", "Quit on close"),
            ("show-logs", "Show logs"),
            ("restart-server", "Restart server"),
            ("restart", "Restart"),
            ("quit", "Quit"),
        ]
    }
}

/// What closing the last window does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CloseAction {
    /// The app stays in the tray.
    Hide,
    /// The app ends.
    Quit,
}

/// Decides what closing the window does for the pair of choices.
pub fn close_action(close_to_tray: bool, tray_present: bool) -> CloseAction {
    if close_to_tray && tray_present {
        CloseAction::Hide
    } else {
        CloseAction::Quit
    }
}

/// Whether the app started with `--hidden` stays in the tray with no window.
pub fn starts_hidden(hidden_arg: bool, close_to_tray: bool, tray_present: bool) -> bool {
    hidden_arg && close_to_tray && tray_present
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nine_items_in_two_languages() {
        let en = tray_labels(false);
        let pt = tray_labels(true);
        let ids: Vec<&str> = en.iter().map(|(id, _)| *id).collect();
        assert_eq!(ids, TRAY_ITEM_IDS.to_vec());
        assert_eq!(
            en.iter().map(|(_, label)| *label).collect::<Vec<_>>(),
            vec![
                "Show window",
                "Voice capture",
                "Settings",
                "Minimize to tray on close",
                "Quit on close",
                "Show logs",
                "Restart server",
                "Restart",
                "Quit",
            ]
        );
        assert_eq!(
            pt.iter().map(|(_, label)| *label).collect::<Vec<_>>(),
            vec![
                "Mostrar janela",
                "Captura de Voz",
                "Configurações",
                "Minimizar para a bandeja ao fechar",
                "Sair ao fechar",
                "Mostrar logs",
                "Reiniciar servidor",
                "Reiniciar",
                "Sair",
            ]
        );
        assert_eq!(
            pt.iter().map(|(id, _)| *id).collect::<Vec<_>>(),
            TRAY_ITEM_IDS.to_vec()
        );
    }

    #[test]
    fn hides_only_when_it_can_come_back() {
        let table = [
            (true, true, CloseAction::Hide),
            (true, false, CloseAction::Quit),
            (false, true, CloseAction::Quit),
            (false, false, CloseAction::Quit),
        ];
        for (close_to_tray, tray_present, expected) in table {
            assert_eq!(close_action(close_to_tray, tray_present), expected);
        }

        let hidden = [
            (true, true, true, true),
            (true, true, false, false),
            (true, false, true, false),
            (true, false, false, false),
            (false, true, true, false),
            (false, true, false, false),
            (false, false, true, false),
            (false, false, false, false),
        ];
        for (hidden_arg, close_to_tray, tray_present, expected) in hidden {
            assert_eq!(starts_hidden(hidden_arg, close_to_tray, tray_present), expected);
        }
    }
}
