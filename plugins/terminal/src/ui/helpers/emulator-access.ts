/**
 * @module harness-terminal/ui/helpers/emulator-access
 * @description The one place that reaches into the library's terminal emulator.
 * @summary The emulator has no input for a palette, links, the Tab key, the contrast ratio, a ready
 * event or a write callback (`TICKET-21-12-2026-20`). This helper waits for the emulator instance the
 * library holds and applies them to it; when the library offers them, this file goes away.
 */
import type { TerminalEmulatorComponent } from "@decaf-ts/for-angular/terminal";
import type { TerminalColors } from "./terminal-colors";
import { openTerminalLink, rowLinks } from "./terminal-links";
import type { TerminalBufferLine } from "./terminal-links";
import { terminalKeyAction } from "./terminal-keys";

/** The part of the emulator instance the plugin uses. */
export interface TerminalInstance {
  readonly cols: number;
  readonly rows: number;
  options: Record<string, unknown>;
  readonly buffer?: {
    readonly active: {
      getLine(row: number): TerminalBufferLine | undefined;
    };
  };
  write(data: string, done?: () => void): void;
  focus(): void;
  hasSelection?(): boolean;
  getSelection?(): string;
  attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean): void;
  registerLinkProvider?(provider: object): unknown;
}

interface EmulatorInternals {
  terminal?: TerminalInstance;
  palette?: { defaults: unknown; update: () => void; apply: () => void };
}

/** Access to one opened emulator. */
export interface EmulatorAccess {
  readonly terminal: TerminalInstance;
  /** Applies the colours; mode changes and colour resets of programs keep them. */
  colors(theme: TerminalColors): void;
}

/** What the component does for the emulator. */
export interface EmulatorHooks {
  /** Receives +1 or -1 from the zoom keys. */
  zoom: (step: number) => void;
  /** Takes the focus out of the terminal. */
  leave: () => void;
  /** Receives the address of the hovered program link, `null` when the pointer leaves it. */
  hover: (address: string | null) => void;
}

/**
 * @description Draws a replay over whatever the emulator shows or still has queued
 * @summary A `reset()` call would run before the writes still in the queue; the reset sequence sent
 * with the data keeps the order.
 * @param {object} terminal - the emulator instance.
 * @param {string} data - transcript kept by the server.
 * @param {function(): void} done - called once the data was processed.
 * @returns {void}
 */
export function drawReplay(
  terminal: Pick<TerminalInstance, "write">,
  data: string,
  done: () => void
): void {
  terminal.write(`\u001bc${data}`, done);
}

/**
 * @description Waits for the emulator instance and prepares it
 * @param {TerminalEmulatorComponent} emulator - the library component.
 * @param {EmulatorHooks} hooks - zoom keys, the way out and the hovered program link.
 * @param {function(EmulatorAccess): void} ready - called once the instance exists.
 * @returns {function(): void} stops waiting.
 */
export function whenEmulatorReady(
  emulator: TerminalEmulatorComponent,
  hooks: EmulatorHooks,
  ready: (access: EmulatorAccess) => void
): () => void {
  const internals = emulator as unknown as EmulatorInternals;
  let frame: number | undefined;
  const step = (): void => {
    const terminal = internals.terminal;
    if (terminal) {
      frame = undefined;
      ready(prepare(internals, terminal, hooks));
    } else if (!emulator.unavailable()) {
      frame = requestAnimationFrame(step);
    }
  };
  step();
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}

function prepare(
  internals: EmulatorInternals,
  terminal: TerminalInstance,
  hooks: EmulatorHooks
): EmulatorAccess {
  // A colour a program asks for is shown as asked.
  terminal.options["minimumContrastRatio"] = 1;
  // Links written by programs (OSC 8) obey the same rule as the printed addresses.
  terminal.options["linkHandler"] = {
    activate: (event: MouseEvent, address: string) => openTerminalLink(event, address),
    hover: (_event: MouseEvent, address: string) => hooks.hover(address),
    leave: () => hooks.hover(null),
  };
  const windows = /^win/i.test(navigator.platform);
  terminal.attachCustomKeyEventHandler((event) => {
    if (event.type !== "keydown") return true;
    const action = terminalKeyAction(event, terminal.hasSelection?.() ?? false, windows);
    if (action === "send") {
      // Tab reaches the program instead of moving the focus.
      if (event.key === "Tab") event.preventDefault();
      return true;
    }
    // The browser's own paste event does the paste.
    if (action === "paste") return false;
    event.preventDefault();
    if (action === "copy") void navigator.clipboard?.writeText(terminal.getSelection?.() ?? "");
    if (action === "zoom-in") hooks.zoom(1);
    if (action === "zoom-out") hooks.zoom(-1);
    if (action === "leave") {
      event.stopPropagation();
      hooks.leave();
    }
    return false;
  });
  terminal.registerLinkProvider?.({
    provideLinks: (row: number, done: (links: object[] | undefined) => void) => {
      const links = rowLinks((index) => terminal.buffer?.active.getLine(index), row);
      done(
        links.map((link) => ({
          ...link,
          activate: (event: MouseEvent) => openTerminalLink(event, link.text),
        }))
      );
    },
  });
  return {
    terminal,
    colors(theme) {
      const palette = internals.palette;
      if (!palette) {
        terminal.options["theme"] = theme;
        return;
      }
      palette.update = () => undefined;
      palette.defaults = theme;
      palette.apply();
    },
  };
}
