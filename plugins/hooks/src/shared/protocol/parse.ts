/**
 * @module harness-hooks/shared/protocol/parse
 * @description Parse the Claude Code and Codex hook configuration formats.
 * @summary Accepts a settings object with a `hooks` key or a bare event map,
 * drops unknown events before group parsing, keeps only `type: "command"`
 * handlers and counts every skipped handler.
 */
import type {
  CommandHook,
  HookDialect,
  MatcherGroup,
} from "../contracts.js";
import { evaluateMatcher } from "./matcher.js";

/** Events supported by the Claude Code dialect. */
export const CLAUDE_CODE_HOOK_EVENTS: readonly string[] = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "Stop",
  "SubagentStart",
  "SubagentStop",
];

/** Events supported by the Codex dialect. */
export const CODEX_HOOK_EVENTS: readonly string[] = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "Stop",
];

/** Outcome of parsing one hook configuration file. */
export interface ParsedHookConfig {
  /** Event name to runnable matcher groups, in config order. */
  readonly events: Record<string, MatcherGroup[]>;
  /** Number of non-command (or asynchronous) handlers skipped. */
  readonly skipped: number;
  /** Non-fatal diagnostics (skipped handlers, invalid matchers). */
  readonly warnings: string[];
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function supportedEvents(dialect: HookDialect): readonly string[] {
  return dialect === "codex" ? CODEX_HOOK_EVENTS : CLAUDE_CODE_HOOK_EVENTS;
}

/**
 * @description Event map of a hook configuration document
 * @summary The `hooks` object, or the document itself for a bare event map.
 * The runner and the managed hooks read a file through this one rule.
 * @param {unknown} raw - parsed JSON configuration.
 * @return {Record<string, unknown> | undefined} undefined for a non-object.
 * @function hookEventMap
 * @category Hooks
 */
export function hookEventMap(raw: unknown): Record<string, unknown> | undefined {
  const root = asObject(raw);
  return root ? asObject(root["hooks"]) ?? root : undefined;
}

/**
 * @description Type of one handler; anything but a string means `command`
 * @param {Record<string, unknown>} hook - handler object.
 * @return {string} the type.
 * @function hookTypeOf
 * @category Hooks
 */
export function hookTypeOf(hook: Record<string, unknown>): string {
  return typeof hook["type"] === "string" ? hook["type"] : "command";
}

/**
 * @description Every command line a parsed configuration runs
 * @param {ParsedHookConfig} parsed - parsed configuration.
 * @return {string[]} the commands, in config order.
 * @function hookCommandsOf
 * @category Hooks
 */
export function hookCommandsOf(parsed: ParsedHookConfig): string[] {
  return Object.values(parsed.events).flatMap((groups) =>
    groups.flatMap((group) => group.hooks.map((hook) => hook.command))
  );
}

/**
 * @description Parse one hook configuration document
 * @summary Accepts `{ hooks: { Event: [...] } }` or the bare event map; both
 * produce identical groups. Unknown events are dropped before group parsing.
 * A handler with `enabled: false` is switched off and ignored. Only
 * `type: "command"` handlers (and non-`async` ones in codex mode) run; the
 * rest are counted in `skipped`. Matchers on `UserPromptSubmit` and `Stop` are
 * discarded because those events have no matcher subject. An invalid regex
 * matcher is never a throw: it stays as a non-matching group with a warning.
 * @param {unknown} raw - parsed JSON configuration.
 * @param {HookDialect} dialect - dialect deciding the supported event set.
 * @return {ParsedHookConfig} the runnable groups, skip count and warnings.
 * @function parseHookConfig
 * @category Hooks
 */
export function parseHookConfig(
  raw: unknown,
  dialect: HookDialect
): ParsedHookConfig {
  const events: Record<string, MatcherGroup[]> = {};
  const warnings: string[] = [];
  let skipped = 0;
  const hooksMap = hookEventMap(raw);
  if (!hooksMap) return { events, skipped, warnings };

  for (const event of supportedEvents(dialect)) {
    const rawGroups = hooksMap[event];
    if (!Array.isArray(rawGroups)) continue;
    const groups: MatcherGroup[] = [];
    for (const rawGroup of rawGroups) {
      const group = asObject(rawGroup);
      if (!group || !Array.isArray(group["hooks"])) continue;
      const commands: CommandHook[] = [];
      for (const rawHook of group["hooks"]) {
        const hook = asObject(rawHook);
        // `enabled: false` is the per-hook switch of the managed project files.
        if (!hook || hook["enabled"] === false) continue;
        const type = hookTypeOf(hook);
        if (type !== "command") {
          skipped += 1;
          warnings.push(
            `Skipping unsupported "${type}" hook on ${event} (only command hooks run)`
          );
          continue;
        }
        if (dialect === "codex" && hook["async"] === true) {
          skipped += 1;
          warnings.push(`Skipping async hook on ${event} (only sync command hooks run)`);
          continue;
        }
        const command = hook["command"];
        if (typeof command !== "string") continue;
        const timeout =
          typeof hook["timeout"] === "number"
            ? hook["timeout"]
            : typeof hook["timeoutSec"] === "number"
              ? hook["timeoutSec"]
              : undefined;
        commands.push({
          command,
          ...(timeout !== undefined ? { timeoutSec: timeout } : {}),
        });
      }
      if (commands.length === 0) continue;
      const matcher =
        event === "UserPromptSubmit" || event === "Stop"
          ? undefined
          : typeof group["matcher"] === "string"
            ? group["matcher"]
            : undefined;
      if (matcher !== undefined) {
        const evaluation = evaluateMatcher(matcher, "", dialect);
        if (evaluation.warning && !warnings.includes(evaluation.warning)) {
          warnings.push(evaluation.warning);
        }
      }
      groups.push({
        ...(matcher !== undefined ? { matcher } : {}),
        hooks: commands,
      });
    }
    if (groups.length > 0) events[event] = groups;
  }
  return { events, skipped, warnings };
}
