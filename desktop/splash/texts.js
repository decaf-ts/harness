/**
 * Texts of the opening window, in the two languages the shell sends.
 *
 * `splash.js` picks one table on every `start` event (`locale: "pt" | "en"`).
 * Keys stay in English; values are the visible strings of the window.
 */
export const texts = {
  en: {
    name: "Decaf Harness",
    steps: {
      preparing: "Preparing",
      node: "Downloading Node",
      packages: "Installing packages",
      server: "Starting the server",
      opening: "Opening",
    },
    showDetails: "Show details",
    hideDetails: "Hide details",
    copy: "Copy",
    tryAgain: "Try again",
    close: "Close",
    logHeading: "Startup log",
    errorPrefix: "Error: ",
  },
  pt: {
    name: "Decaf Harness",
    steps: {
      preparing: "Preparando",
      node: "Baixando o Node",
      packages: "Instalando os pacotes",
      server: "Iniciando o servidor",
      opening: "Abrindo",
    },
    showDetails: "Ver detalhes",
    hideDetails: "Ocultar detalhes",
    copy: "Copiar",
    tryAgain: "Tentar de novo",
    close: "Fechar",
    logHeading: "Registro de inicialização",
    errorPrefix: "Erro: ",
  },
};
