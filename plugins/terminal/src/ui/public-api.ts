/**
 * @module harness-terminal/ui
 * @description Client entry of the terminal plugin (`@decaf-ts/harness-terminal/ui`).
 * @summary Exports the terminal component, the default PTY HTTP client, the token and helper that
 * replace it, the close of a closed tab, the right panel hooks of the terminal tabs and the service behind them, the live terminal types and the decorated models a client renders. It never imports `backend/`.
 */
export { TerminalComponent } from "./components/terminal/terminal.component";
export {
  HarnessTerminalClientError,
  HarnessTerminalHttpError,
  TerminalPtyClient,
  terminalSettingsFromValues,
} from "./transport/terminal-pty.client";
export type { TerminalPtyClientOptions } from "./transport/terminal-pty.client";
export { closeTerminal } from "./transport/terminal-live.connection";
export {
  DcfHarnessTerminalPanelService,
  TERMINAL_PANEL_HOOKS,
} from "./panel/terminal-panel.service";
export { TERMINAL_PANEL_ID } from "./panel/terminal-tabs";
export {
  TERMINAL_PTY_TRANSPORT,
  provideTerminalPtyTransport,
} from "./transport/terminal-pty.transport";
export type { TerminalPtyTransport } from "../shared/contracts";
export type {
  TerminalInfo,
  TerminalPinScope,
  TerminalSettingsData,
  TerminalStreamEvent,
} from "../shared/live";
export { DEFAULT_TERMINAL_SETTINGS } from "../shared/settings";
export {
  TERMINAL_SETTINGS_PANEL_ID,
  TerminalSettings,
} from "../shared/models/TerminalSettings";
export {
  TERMINAL_INTERACTION_KINDS,
  TERMINAL_INTERACTION_STATUSES,
  TerminalInteraction,
  isTerminalInteractionKind,
  isTerminalInteractionStatus,
} from "../shared/models/TerminalInteraction";
export type {
  TerminalInteractionKind,
  TerminalInteractionStatus,
} from "../shared/models/TerminalInteraction";
