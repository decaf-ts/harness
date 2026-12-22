/**
 * @module harness-terminal/ui
 * @description Client entry of the terminal plugin (`@decaf-ts/harness-terminal/ui`).
 * @summary Exports the terminal component, the default PTY HTTP client, the token and helper that
 * replace it, the PTY frame and transport types and the decorated models a client renders. It never imports `backend/`.
 */
export { TerminalComponent } from "./components/terminal/terminal.component";
export {
  HarnessTerminalClientError,
  HarnessTerminalHttpError,
  TerminalPtyClient,
} from "./transport/terminal-pty.client";
export type { TerminalPtyClientOptions } from "./transport/terminal-pty.client";
export {
  TERMINAL_PTY_TRANSPORT,
  provideTerminalPtyTransport,
} from "./transport/terminal-pty.transport";
export type {
  TerminalPtyAckFrame,
  TerminalPtyInfo,
  TerminalPtyOutputFrame,
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyStatus,
  TerminalPtyTransport,
} from "../shared/contracts";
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
