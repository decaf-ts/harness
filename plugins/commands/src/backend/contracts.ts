/**
 * @module harness-commands/backend/contracts
 * @description The two sides of the command contract of the server (`src/backend/server/services/commandSource.ts`)
 * @summary Written here again because a built plugin cannot import the core. The plugin takes a {@link CommandHost}
 * from the service `harness-commands` and provides its service as `command-source`.
 */

/** Service the host answers on. */
export const COMMAND_HOST = "harness-commands";
/** Service the dispatcher reads the commands of this plugin from. */
export const COMMAND_SOURCE = "command-source";

/** What the host says about commands. */
export interface CommandHost {
  /** Command folder of the user. */
  readonly folder: string;
  /** Names of the first-party commands. */
  readonly builtin: readonly string[];
  /** Names other plugins declared. */
  contributed(): string[];
  /** Splits a typed line, `undefined` when it is not a command. */
  parse(line: string): { name: string; rawInput: string } | undefined;
  /** Tells the open command menus to reload. */
  changed(): void;
}

/** How a command that was sent ended. */
export type CommandOutcome =
  | { kind: "success" }
  | { kind: "error"; text: string };
