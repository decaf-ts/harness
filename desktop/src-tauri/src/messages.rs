//! Texts of a failure reason in the language of the window.
//!
//! Errors and logs stay in English (the log and the checks read them); what
//! the opening window shows is this text in the person's language. The mapping
//! is by known prefix so a masked secret inside the reason is carried over
//! untouched.

const PREFIXES: [(&str, &str); 34] = [
    (
        "The desktop runtime file is missing or invalid: ",
        "O arquivo de runtime da área de trabalho está ausente ou inválido: ",
    ),
    (
        "Could not start the server: ",
        "Não foi possível iniciar o servidor: ",
    ),
    ("Bad server port ", "Porta do servidor inválida "),
    (
        "Could not open the main window: ",
        "Não foi possível abrir a janela principal: ",
    ),
    ("The server ended: ", "O servidor terminou: "),
    ("The server ended (code ", "O servidor terminou (código "),
    ("The server ended before it was ready (code ", "O servidor terminou antes de ficar pronto (código "),
    (
        "The server did not answer in 60 s: ",
        "O servidor não respondeu em 60 s: ",
    ),
    ("Cannot read ", "Não é possível ler "),
    (
        "The first start needs at least 1 GB of free space in ",
        "A primeira execução precisa de pelo menos 1 GB de espaço livre em ",
    ),
    ("Cannot create the downloads folder: ", "Não é possível criar a pasta de downloads: "),
    ("Cannot create the runtime folder: ", "Não é possível criar a pasta de runtime: "),
    ("Cannot create the app folder: ", "Não é possível criar a pasta de aplicativos: "),
    (
        "Cannot read the Node archive to check its checksum: ",
        "Não é possível ler o arquivo do Node para conferir o checksum: ",
    ),
    (
        "The Node archive failed the checksum check (",
        "O arquivo do Node falhou na verificação de checksum (",
    ),
    (
        "Cannot create the runtime staging folder: ",
        "Não é possível criar a pasta temporária do runtime: ",
    ),
    ("Could not unpack Node: ", "Não foi possível descompactar o Node: "),
    ("The Node archive does not contain ", "O arquivo do Node não contém "),
    (
        "Cannot move the unpacked Node into place: ",
        "Não é possível mover o Node descompactado para o lugar: ",
    ),
    ("Cannot copy the pack into place: ", "Não é possível copiar o pacote para o lugar: "),
    (
        "Cannot record the Node folder of the pack: ",
        "Não é possível registrar a pasta do Node do pacote: ",
    ),
    (
        "Cannot give the prepared folder its final name: ",
        "Não é possível dar o nome final à pasta preparada: ",
    ),
    (
        "The first start needs internet to download Node from ",
        "A primeira execução precisa de internet para baixar o Node de ",
    ),
    (
        "The first start needs internet to download Node",
        "A primeira execução precisa de internet para baixar o Node",
    ),
    ("Cannot write the Node download: ", "Não é possível gravar o download do Node: "),
    ("Cannot keep the Node download: ", "Não é possível guardar o download do Node: "),
    (
        "The desktop could not start the server (internal error).",
        "A área de trabalho não conseguiu iniciar o servidor (erro interno).",
    ),
    ("Could not update the start with the computer entry: ", "Não foi possível atualizar a entrada de iniciar com o computador: "),
    ("Could not find the program for the autostart entry: ", "Não foi possível encontrar o programa da entrada de inicialização automática: "),
    ("The server ended before it was ready.", "O servidor terminou antes de ficar pronto."),
    ("The server ended.", "O servidor terminou."),
    ("The server did not answer in 60 s.", "O servidor não respondeu em 60 s."),
    ("The start was cancelled.", "A inicialização foi cancelada."),
    ("Cannot read the pack: ", "Não é possível ler o pacote: "),
];

/// Localizes a failure reason for the opening window; English stays as is.
pub fn localize_reason(reason: &str, pt: bool) -> String {
    if !pt {
        return reason.to_string();
    }
    if let Some(rest) = reason.strip_prefix("Installing packages for the first start failed: ") {
        let shell = rest.strip_suffix('.').unwrap_or(rest);
        let translated = shell.replace(
            " The first start needs internet to download the packages",
            " A primeira execução precisa de internet para baixar os pacotes",
        );
        return format!("A instalação dos pacotes da primeira execução falhou: {translated}.");
    }
    for (english, portuguese) in PREFIXES {
        if let Some(rest) = reason.strip_prefix(english) {
            return format!("{portuguese}{rest}");
        }
    }
    reason.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reasons_are_portuguese_in_the_portuguese_window() {
        let cases = [
            (
                "The server ended before it was ready (code 3).",
                "O servidor terminou antes de ficar pronto (código 3).",
            ),
            ("The server ended.", "O servidor terminou."),
            (
                "The server did not answer in 60 s: timeout",
                "O servidor não respondeu em 60 s: timeout",
            ),
            (
                "The first start needs internet to download Node from https://nodejs.org: refused",
                "A primeira execução precisa de internet para baixar o Node de https://nodejs.org: refused",
            ),
            (
                "The first start needs at least 1 GB of free space in /data (only 12 MB free).",
                "A primeira execução precisa de pelo menos 1 GB de espaço livre em /data (only 12 MB free).",
            ),
            (
                "Could not start the server: refused",
                "Não foi possível iniciar o servidor: refused",
            ),
        ];
        for (english, portuguese) in cases {
            assert_eq!(localize_reason(english, true), portuguese);
            assert_eq!(localize_reason(english, false), english);
        }

        let npm = "Installing packages for the first start failed: code ECONNREFUSED; FetchError. The first start needs internet to download the packages.";
        let translated = localize_reason(npm, true);
        assert!(translated.starts_with("A instalação dos pacotes da primeira execução falhou: code ECONNREFUSED"));
        assert!(translated.contains("A primeira execução precisa de internet para baixar os pacotes"));
        assert!(!translated.contains("first start needs internet"));

        // A reason already masked keeps the masked value.
        let masked = "The server ended: API_KEY=***";
        assert_eq!(
            localize_reason(masked, true),
            "O servidor terminou: API_KEY=***"
        );
    }
}
