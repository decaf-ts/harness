/**
 * @module server/services/commandSource
 * @description How a plugin adds slash commands that are not contributions
 * @summary A contribution is the same for every conversation. A plugin whose commands depend on the session or the
 * workspace (the command files of `plugins/commands`) provides a {@link CommandSource} instead, and the
 * dispatcher reads it on each call: with the plugin off nothing is provided. A built plugin cannot
 * import the core and sees only its own side of the catalogue, so the host gives it a {@link CommandHost}.
 */
import type { CommandResult } from "../../../shared/commands/types";
import { BUILTIN_COMMAND_DEFINITION_IDS } from "../../../shared/commands/builtin";
import {
  parseCommand,
  type ParsedCommand,
} from "../../../shared/commands/parse-command";
import { harnessHomePath } from "../../core/config";
import type { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";

/** Service key a plugin provides its {@link CommandSource} under. */
export const COMMAND_SOURCE_SERVICE = "command-source";
/** Service key the host provides its {@link CommandHost} under. */
export const COMMAND_HOST_SERVICE = "harness-commands";

/** One command of a source. */
export interface SourceCommand {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly argumentHint: string;
  readonly scope: "global" | "project";
}

/** Commands that depend on the conversation. */
export interface CommandSource {
  /** Commands a session, or a workspace without one, can run; the first of a name wins. */
  available(
    sessionId?: string,
    workspaceId?: string,
    ...args: any[]
  ): Promise<readonly SourceCommand[]>;
  /** Runs one of them; a refusal is an `error` result. */
  send(
    sessionId: string,
    line: string,
    commandId: string,
    ...args: any[]
  ): Promise<CommandResult>;
}

/** What the host answers to the plugin of a {@link CommandSource}. */
export interface CommandHost {
  /** Command folder of the user. */
  readonly folder: string;
  /** Names of the first-party commands. */
  readonly builtin: readonly string[];
  /** Names other plugins declared. */
  contributed(): string[];
  parse(line: string): ParsedCommand | undefined;
  /** Tells the open command menus to reload. */
  changed(): void;
}

/**
 * @description Build the {@link CommandHost} of a server
 * @param {ContributionRegistry} contributions - the live catalogue.
 * @return {CommandHost} the host side of the contract.
 * @function commandHost
 * @category Server
 */
export function commandHost(contributions: ContributionRegistry): CommandHost {
  return {
    folder: harnessHomePath("commands"),
    builtin: Object.keys(BUILTIN_COMMAND_DEFINITION_IDS),
    contributed: () =>
      contributions.contributionsOfKind("command").flatMap((entry) => {
        // the name is declared flat or under `data`
        const record = entry as { name?: string; data?: { name?: string } };
        return record.name ?? record.data?.name ?? [];
      }),
    parse: parseCommand,
    changed: () => contributions.touch(),
  };
}
