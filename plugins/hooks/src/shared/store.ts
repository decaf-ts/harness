/**
 * @module harness-hooks/shared/store
 * @description Wire contracts and validation of the managed hooks.
 * @summary A managed hook is one the Hooks settings screen creates, edits,
 * switches and deletes: a user hook kept in the decaf persistence
 * or a project hook kept in `<workspace>/.harness/settings[.local].json`. The
 * validation is shared by the backend (the trust boundary) and the editor.
 */
import type { HookDialect } from "./contracts.js";
import { CLAUDE_CODE_HOOK_EVENTS } from "./protocol/parse.js";

/** Events a managed hook may use. */
export const HOOK_EVENTS: readonly string[] = CLAUDE_CODE_HOOK_EVENTS;

/** Longest accepted command line. */
export const MAX_HOOK_COMMAND_LENGTH = 4096;
/** Smallest accepted per-hook timeout in seconds. */
export const MIN_HOOK_TIMEOUT_SEC = 1;
/** Largest accepted per-hook timeout in seconds. */
export const MAX_HOOK_TIMEOUT_SEC = 600;

/** The two project files a project scope may target. */
export const PROJECT_HOOK_FILES = [
  "settings.json",
  "settings.local.json",
] as const;

/** One project hook file name. */
export type ProjectHookFile = (typeof PROJECT_HOOK_FILES)[number];

/** Source id under which each project hook file is loaded and trusted. */
export const PROJECT_HOOK_SOURCE_IDS: Readonly<Record<ProjectHookFile, string>> = {
  "settings.json": "harness-project",
  "settings.local.json": "harness-project-local",
};

/** Scope of a request: no `workspaceId` means the user scope. */
export interface HookScopeRef {
  readonly workspaceId?: string;
  readonly file?: ProjectHookFile;
}

/** One managed hook row. */
export interface HookEntry {
  readonly id: string;
  readonly event: string;
  readonly matcher?: string;
  readonly command: string;
  readonly timeoutSec?: number;
  readonly dialect: HookDialect;
  readonly enabled: boolean;
  /** User rows only: how the row entered the store. */
  readonly origin?: "created" | "imported";
}

/** Fields of a new hook. */
export interface HookInput {
  readonly event: string;
  readonly matcher?: string;
  readonly command: string;
  readonly timeoutSec?: number;
  readonly dialect?: HookDialect;
}

/** Fields of an edit: `undefined` keeps the value, `null` clears it. */
export interface HookPatch {
  readonly event?: string;
  readonly matcher?: string | null;
  readonly command?: string;
  readonly timeoutSec?: number | null;
  readonly dialect?: HookDialect;
  readonly enabled?: boolean;
}

/** Stable failure codes of the managed hook routes. */
export type HookStoreErrorCode =
  | "badRequest"
  | "invalidEvent"
  | "invalidMatcher"
  | "unknownProject"
  | "notFound"
  | "duplicate"
  | "operationFailed"
  | "confirmationRequired";

/** One hook found in another tool's configuration, read only. */
export interface LegacyHookCandidate {
  readonly candidateId: string;
  readonly harness: HookDialect;
  readonly event: string;
  readonly matcher?: string;
  readonly command: string;
  readonly timeoutSec?: number;
  /** Absolute path of the file the candidate was read from. */
  readonly sourceFile: string;
}

/** One registered project offered by the scope menu. */
export interface HookProject {
  readonly id: string;
  readonly name: string;
  readonly root: string;
}

/** Response of `GET /hooks/entries`. */
export interface HookEntriesResponse {
  readonly projects: readonly HookProject[];
  readonly entries: readonly HookEntry[];
  readonly legacy: readonly LegacyHookCandidate[];
  /**
   * Project scope only: state of the selected project file. An untrusted file
   * does not run; `commands` is what trusting it would enable.
   */
  readonly projectFile?: {
    readonly sourceId: string;
    readonly workspace: string;
    readonly sha256: string;
    readonly trusted: boolean;
    readonly commands: readonly string[];
  };
}

/** Validation outcome of one hook. */
export type HookValidation =
  | { readonly ok: true; readonly hook: HookInput & { dialect: HookDialect } }
  | { readonly ok: false; readonly code: HookStoreErrorCode; readonly field: "event" | "matcher" | "command" | "timeoutSec" | "dialect" };

/**
 * @description Validate and normalize one managed hook
 * @summary Event allowlist, matcher regex syntax, command 1..4096 characters,
 * integer timeout 1..600 seconds and a known dialect.
 * @param {Partial<Record<keyof HookInput, unknown>>} input - candidate fields.
 * @return {HookValidation} the normalized hook, or the failing field and code.
 * @function validateHookInput
 * @category Hooks
 */
export function validateHookInput(
  input: Partial<Record<keyof HookInput, unknown>>
): HookValidation {
  const { event, command, timeoutSec } = input;
  if (typeof event !== "string" || !HOOK_EVENTS.includes(event)) {
    return { ok: false, code: "invalidEvent", field: "event" };
  }
  if (
    typeof command !== "string" ||
    command.trim() === "" ||
    command.length > MAX_HOOK_COMMAND_LENGTH
  ) {
    return { ok: false, code: "badRequest", field: "command" };
  }
  const dialect = input.dialect || "claude-code";
  if (dialect !== "claude-code" && dialect !== "codex") {
    return { ok: false, code: "badRequest", field: "dialect" };
  }
  if (
    timeoutSec !== undefined &&
    timeoutSec !== null &&
    (!Number.isInteger(timeoutSec) ||
      (timeoutSec as number) < MIN_HOOK_TIMEOUT_SEC ||
      (timeoutSec as number) > MAX_HOOK_TIMEOUT_SEC)
  ) {
    return { ok: false, code: "badRequest", field: "timeoutSec" };
  }
  const matcher =
    typeof input.matcher === "string" && input.matcher !== ""
      ? input.matcher
      : undefined;
  if (matcher !== undefined) {
    try {
      new RegExp(matcher);
    } catch {
      return { ok: false, code: "invalidMatcher", field: "matcher" };
    }
  }
  return {
    ok: true,
    hook: {
      event,
      ...(matcher !== undefined ? { matcher } : {}),
      command,
      ...(typeof timeoutSec === "number" ? { timeoutSec } : {}),
      dialect,
    },
  };
}
