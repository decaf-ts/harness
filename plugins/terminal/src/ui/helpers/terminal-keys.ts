/**
 * @module harness-terminal/ui/helpers/terminal-keys
 * @description Keys the terminal handles itself instead of sending them to the program.
 * @summary Pure rules over the key event: copy, paste, zoom and Shift+Escape, which leaves the
 * terminal. Every other key, Tab and Shift+Tab included, is left to the emulator, which sends it to
 * the program.
 */

/** What the terminal does with a key; `send` leaves it to the emulator. */
export type TerminalKeyAction =
  | "send"
  | "copy"
  | "paste"
  | "leave"
  | "swallow"
  | "zoom-in"
  | "zoom-out";

/** The fields of a keyboard event the rules read. */
export interface TerminalKey {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/**
 * @description Decides what a key does
 * @summary Copy: Ctrl+Shift+C, Ctrl+Insert, Cmd+C. Paste: Ctrl+Shift+V, Shift+Insert, Cmd+V. On
 * Windows Ctrl+C copies a selection and Ctrl+V pastes. Ctrl+C with nothing to copy interrupts.
 * Shift+Escape is the way out of the terminal by keyboard.
 * @param {TerminalKey} event - the key.
 * @param {boolean} selection - whether text is selected.
 * @param {boolean} windows - whether the browser runs on Windows.
 * @returns {TerminalKeyAction} the action; `paste` is left to the browser's paste event.
 */
export function terminalKeyAction(
  event: TerminalKey,
  selection: boolean,
  windows: boolean
): TerminalKeyAction {
  const { ctrlKey: ctrl, metaKey: meta, shiftKey: shift, altKey: alt } = event;
  const key = event.key.toLowerCase();
  if (key === "escape" && shift && !ctrl && !alt && !meta) return "leave";
  if (!alt && (ctrl || meta)) {
    if (key === "+" || key === "=") return "zoom-in";
    if (key === "-") return "zoom-out";
  }
  if (key === "insert") {
    if (ctrl && !alt && !meta) return selection ? "copy" : "swallow";
    return shift && !ctrl && !alt && !meta ? "paste" : "send";
  }
  const chord = meta || (ctrl && shift && !alt);
  const plain = windows && ctrl && !shift && !alt && !meta;
  if (key === "c" && (chord || plain)) {
    if (selection) return "copy";
    return ctrl && shift ? "swallow" : "send";
  }
  if (key === "v" && (chord || plain)) return "paste";
  return "send";
}
