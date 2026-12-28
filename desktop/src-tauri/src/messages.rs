//! Texts of a failure reason in the language of the window.
//!
//! Errors and logs stay in English with their address and technical cause (the
//! log and the checks read them); what the opening window shows is only what
//! the person can do, in the person's language.

const CLEAR_START_EN: &str = "The start was cancelled.";
const CLEAR_START_PT: &str = "A inicialização foi cancelada.";
const FILES_EN: &str = "The app files could not be read. Reinstall the application.";
const FILES_PT: &str = "Não foi possível ler os arquivos do aplicativo. Reinstale o aplicativo.";
const FOLDERS_EN: &str = "The app folders could not be created. Check the disk and try again.";
const FOLDERS_PT: &str = "Não foi possível criar as pastas do aplicativo. Confira o disco e tente novamente.";
const PREPARE_EN: &str = "The application files could not be prepared. Try again.";
const PREPARE_PT: &str = "Não foi possível preparar os arquivos do aplicativo. Tente novamente.";
const UNPACK_EN: &str = "The Node download could not be unpacked. Try again.";
const UNPACK_PT: &str = "Não foi possível descompactar o Node. Tente novamente.";
const SAVE_NODE_EN: &str = "The Node download could not be saved. Check the disk and try again.";
const SAVE_NODE_PT: &str = "Não foi possível salvar o download do Node. Confira o disco e tente novamente.";
const SERVER_START_EN: &str = "The server could not be started. Try again.";
const SERVER_START_PT: &str = "Não foi possível iniciar o servidor. Tente novamente.";
const MAIN_WINDOW_EN: &str = "The main window could not be opened. Try again.";
const MAIN_WINDOW_PT: &str = "Não foi possível abrir a janela principal. Tente novamente.";
const SERVER_STOPPED_EN: &str = "The server stopped. Try again.";
const SERVER_STOPPED_PT: &str = "O servidor parou. Tente novamente.";
const SERVER_SILENT_EN: &str = "The server did not answer. Try again.";
const SERVER_SILENT_PT: &str = "O servidor não respondeu. Tente novamente.";
const AUTOSTART_EN: &str = "The start with the computer setting could not be saved. Try again.";
const AUTOSTART_PT: &str = "Não foi possível salvar a opção de iniciar com o computador. Tente novamente.";
const HOME_RECORD_EN: &str =
    "The global folder record could not be read. Restore or mount it, or set HARNESS__HOME to the folder to use, then open the app again.";
const HOME_RECORD_PT: &str =
    "O registro da pasta global não pôde ser lido. Restaure ou monte esse arquivo, ou defina HARNESS__HOME com a pasta a usar, e abra o app de novo.";
const HOME_MISSING_EN: &str =
    "The global folder is missing. Mount or restore that folder, or set HARNESS__HOME to the folder to use, then open the app again.";
const HOME_MISSING_PT: &str =
    "A pasta global não existe. Monte ou restaure essa pasta, ou defina HARNESS__HOME com a pasta a usar, e abra o app de novo.";
const HOME_LOCK_EN: &str =
    "Another harness server is using the global folder record. Wait for it to finish, then open the app again.";
const HOME_LOCK_PT: &str =
    "Outro servidor do harness está usando o registro da pasta global. Espere ele terminar e abra o app de novo.";
const HOME_COPY_EN: &str =
    "The global folder could not be prepared. Check its permissions and the disk, then open the app again.";
const HOME_COPY_PT: &str =
    "Não foi possível preparar a pasta global. Confira as permissões dela e o disco, e abra o app de novo.";

const DISPLAY: [(&str, &str, &str); 22] = [
    ("Cancelled", CLEAR_START_EN, CLEAR_START_PT),
    ("The start was cancelled.", CLEAR_START_EN, CLEAR_START_PT),
    (
        "The first start needs internet",
        "The first start needs internet to download Node.",
        "A primeira abertura precisa de internet para baixar o Node.",
    ),
    (
        "The first start needs at least 1 GB",
        "The first start needs at least 1 GB of free space.",
        "A primeira abertura precisa de pelo menos 1 GB de espaço livre.",
    ),
    (
        "The desktop runtime file is missing or invalid",
        FILES_EN,
        FILES_PT,
    ),
    (
        "Cannot read the Node archive",
        "The Node download could not be checked. Try again.",
        "Não foi possível conferir o download do Node. Tente novamente.",
    ),
    ("Cannot read ", FILES_EN, FILES_PT),
    ("Cannot create the ", FOLDERS_EN, FOLDERS_PT),
    (
        "The Node archive failed the checksum",
        "The Node download was damaged and was removed. Try again.",
        "O download do Node estava danificado e foi removido. Tente novamente.",
    ),
    ("Could not unpack Node", UNPACK_EN, UNPACK_PT),
    (
        "The Node archive does not contain",
        "The Node archive is invalid. Reinstall the application.",
        "O arquivo do Node é inválido. Reinstale o aplicativo.",
    ),
    ("Cannot move the unpacked Node", UNPACK_EN, UNPACK_PT),
    ("Cannot copy the pack into place", PREPARE_EN, PREPARE_PT),
    (
        "Cannot record the Node folder of the pack",
        PREPARE_EN,
        PREPARE_PT,
    ),
    (
        "Cannot give the prepared folder its final name",
        PREPARE_EN,
        PREPARE_PT,
    ),
    ("Cannot write the Node download", SAVE_NODE_EN, SAVE_NODE_PT),
    ("Cannot keep the Node download", SAVE_NODE_EN, SAVE_NODE_PT),
    (
        "The desktop could not start the server",
        SERVER_START_EN,
        SERVER_START_PT,
    ),
    ("Could not start the server", SERVER_START_EN, SERVER_START_PT),
    ("Bad server port ", SERVER_START_EN, SERVER_START_PT),
    ("Could not open the main window", MAIN_WINDOW_EN, MAIN_WINDOW_PT),
    ("Could not update the start with the computer entry", AUTOSTART_EN, AUTOSTART_PT),
];

/// Turns a masked English failure reason into the short sentence the opening
/// window shows in the language of the window. Addresses, paths and library
/// errors stay in the log only.
pub fn localize_reason(reason: &str, pt: bool) -> String {
    for (code, english, portuguese) in [
        ("[HARNESS_HOME_RECORD_INVALID]", HOME_RECORD_EN, HOME_RECORD_PT),
        ("[HARNESS_HOME_FOLDER_MISSING]", HOME_MISSING_EN, HOME_MISSING_PT),
        ("[HARNESS_HOME_IN_USE]", HOME_LOCK_EN, HOME_LOCK_PT),
        ("[HARNESS_HOME_LOCK_TIMEOUT]", HOME_LOCK_EN, HOME_LOCK_PT),
        ("[HARNESS_HOME_COPY_FAILED]", HOME_COPY_EN, HOME_COPY_PT),
    ] {
        if reason.starts_with(code) {
            return if pt { portuguese } else { english }.to_string();
        }
    }
    if let Some(rest) = reason.strip_prefix("Installing packages for the first start failed") {
        let network = rest.contains("needs internet");
        return if network {
            if pt {
                "A primeira abertura precisa de internet para baixar os pacotes. Confira sua conexão e tente novamente.".to_string()
            } else {
                "The first start needs internet to download the packages. Check your connection and try again.".to_string()
            }
        } else if pt {
            "Não foi possível instalar os pacotes da primeira abertura. Tente novamente.".to_string()
        } else {
            "The packages for the first start could not be installed. Try again.".to_string()
        };
    }
    if let Some((_, english, portuguese)) = DISPLAY
        .iter()
        .find(|(prefix, _, _)| reason.starts_with(prefix))
    {
        return if pt { *portuguese } else { *english }.to_string();
    }
    if reason.starts_with("The server ended") {
        return if pt { SERVER_STOPPED_PT } else { SERVER_STOPPED_EN }.to_string();
    }
    if reason.starts_with("The server did not answer") {
        return if pt { SERVER_SILENT_PT } else { SERVER_SILENT_EN }.to_string();
    }
    if reason.starts_with("Could not find the program for the autostart entry") {
        return if pt { AUTOSTART_PT } else { AUTOSTART_EN }.to_string();
    }
    // An unknown reason stays as it is; every built-in reason is above.
    reason.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reasons_are_portuguese_in_the_portuguese_window() {
        let internet = "The first start needs internet to download Node from http://127.0.0.1:9/node.tar.xz: error sending request for url (http://127.0.0.1:9/node.tar.xz)";
        assert_eq!(
            localize_reason(internet, true),
            "A primeira abertura precisa de internet para baixar o Node."
        );
        assert_eq!(
            localize_reason(internet, false),
            "The first start needs internet to download Node."
        );
        assert!(!localize_reason(internet, true).contains("http://"));
        assert!(!localize_reason(internet, false).contains("error sending request"));

        let cases = [
            (
                "The first start needs internet to download Node from https://nodejs.org: refused",
                "A primeira abertura precisa de internet para baixar o Node.",
                "The first start needs internet to download Node.",
            ),
            (
                "The first start needs at least 1 GB of free space in /data (only 12 MB free).",
                "A primeira abertura precisa de pelo menos 1 GB de espaço livre.",
                "The first start needs at least 1 GB of free space.",
            ),
            (
                "The Node archive failed the checksum check (expected abc, got def); the file was deleted.",
                "O download do Node estava danificado e foi removido. Tente novamente.",
                "The Node download was damaged and was removed. Try again.",
            ),
            (
                "Could not unpack Node: tar failed: permission denied",
                "Não foi possível descompactar o Node. Tente novamente.",
                "The Node download could not be unpacked. Try again.",
            ),
            (
                "Could not start the server: refused",
                "Não foi possível iniciar o servidor. Tente novamente.",
                "The server could not be started. Try again.",
            ),
            (
                "The server ended: API_KEY=***",
                "O servidor parou. Tente novamente.",
                "The server stopped. Try again.",
            ),
            (
                "The server ended before it was ready (code 3).",
                "O servidor parou. Tente novamente.",
                "The server stopped. Try again.",
            ),
            (
                "The server did not answer in 60 s: timeout",
                "O servidor não respondeu. Tente novamente.",
                "The server did not answer. Try again.",
            ),
            (
                "Could not open the main window: display failure",
                "Não foi possível abrir a janela principal. Tente novamente.",
                "The main window could not be opened. Try again.",
            ),
            (
                "The desktop runtime file is missing or invalid: /opt/x/runtime.json",
                "Não foi possível ler os arquivos do aplicativo. Reinstale o aplicativo.",
                "The app files could not be read. Reinstall the application.",
            ),
        ];
        for (english, portuguese, short_english) in cases {
            assert_eq!(localize_reason(english, true), portuguese);
            assert_eq!(localize_reason(english, false), short_english);
            assert!(!localize_reason(english, true).contains("/data"));
            assert!(!localize_reason(english, true).contains("expected abc"));
            assert!(!localize_reason(english, true).contains("refused"));
            assert!(!localize_reason(english, true).contains("permission denied"));
            assert!(!localize_reason(english, true).contains("display failure"));
            assert!(!localize_reason(english, true).contains("/opt/x"));
        }

        let npm = "Installing packages for the first start failed: code ECONNREFUSED; FetchError. The first start needs internet to download the packages.";
        assert_eq!(
            localize_reason(npm, true),
            "A primeira abertura precisa de internet para baixar os pacotes. Confira sua conexão e tente novamente."
        );
        assert_eq!(
            localize_reason(npm, false),
            "The first start needs internet to download the packages. Check your connection and try again."
        );
        assert!(!localize_reason(npm, true).contains("ECONNREFUSED"));
        assert!(!localize_reason(npm, false).contains("FetchError"));

        let npm_other = "Installing packages for the first start failed: npm ended with code 1.";
        assert_eq!(
            localize_reason(npm_other, true),
            "Não foi possível instalar os pacotes da primeira abertura. Tente novamente."
        );
        assert_eq!(
            localize_reason(npm_other, false),
            "The packages for the first start could not be installed. Try again."
        );
        assert!(!localize_reason(npm_other, true).contains("code 1"));

        // Folder failures show what to do in the window's language; the log keeps the cause.
        let folder_cases = [
            (
                "[HARNESS_HOME_FOLDER_MISSING] The harness folder \"/data/home\" is missing. Mount or restore that folder, or start the harness with HARNESS__HOME set to the folder to use.",
                "A pasta global não existe. Monte ou restaure essa pasta, ou defina HARNESS__HOME com a pasta a usar, e abra o app de novo.",
                "The global folder is missing. Mount or restore that folder, or set HARNESS__HOME to the folder to use, then open the app again.",
            ),
            (
                "[HARNESS_HOME_RECORD_INVALID] The harness folder record \"/config/home.json\" cannot be read (cut).",
                "O registro da pasta global não pôde ser lido. Restaure ou monte esse arquivo, ou defina HARNESS__HOME com a pasta a usar, e abra o app de novo.",
                "The global folder record could not be read. Restore or mount it, or set HARNESS__HOME to the folder to use, then open the app again.",
            ),
            (
                "[HARNESS_HOME_LOCK_TIMEOUT] Another harness server kept the folder record lock busy.",
                "Outro servidor do harness está usando o registro da pasta global. Espere ele terminar e abra o app de novo.",
                "Another harness server is using the global folder record. Wait for it to finish, then open the app again.",
            ),
        ];
        for (english, portuguese, short_english) in folder_cases {
            assert_eq!(localize_reason(english, true), portuguese);
            assert_eq!(localize_reason(english, false), short_english);
            assert!(!localize_reason(english, true).contains("/data/home"));
            assert!(!localize_reason(english, false).contains("/config/home.json"));
        }

        // An unknown reason is left as it came.
        assert_eq!(localize_reason("Something else happened.", true), "Something else happened.");
    }
}
