import { recordFeedback } from "../../../core/session/feedback";
import {
  loadFflate,
  SESSION_EXPORT_UNAVAILABLE_MESSAGE,
} from "../../../core/session/export";
import type { CommandInvocation, CommandResult } from "../types";

function callArgs(context: unknown): any[] {
  return context === undefined ? [] : [context];
}

/**
 * @description Collaborators of {@link createPlanCommandHandler}
 * @interface PlanCommandDependencies
 * @category Commands
 */
export interface PlanCommandDependencies {
  planMode: {
    isActive(sessionId: string, ...args: any[]): Promise<boolean>;
    set(sessionId: string, active: boolean, ...args: any[]): Promise<unknown>;
  };
  context?: unknown;
}

/**
 * @description Build the `/plan` command handler over `PlanModeService`
 * @summary `/plan` toggles plan mode; `/plan on` and `/plan off` set it. The
 * success text is the new state (`Plan mode on` or `Plan mode off`).
 * @param {PlanCommandDependencies} deps - plan mode service and request context.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createPlanCommandHandler
 * @category Commands
 */
export function createPlanCommandHandler(
  deps: PlanCommandDependencies
): (invocation: CommandInvocation) => Promise<CommandResult> {
  return async (invocation) => {
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return { kind: "error", text: "The plan command requires a session." };
    }
    const args = callArgs(deps.context);
    const input = invocation.rawInput.trim().toLowerCase();
    let next: boolean;
    if (input === "") {
      next = !(await deps.planMode.isActive(sessionId, ...args));
    } else if (input === "on") {
      next = true;
    } else if (input === "off") {
      next = false;
    } else {
      return { kind: "error", text: "Usage: /plan [on|off]" };
    }
    await deps.planMode.set(sessionId, next, ...args);
    return { kind: "success", text: next ? "Plan mode on" : "Plan mode off" };
  };
}

/**
 * @description Collaborators of {@link createPermissionCommandHandler}
 * @interface PermissionCommandDependencies
 * @category Commands
 */
export interface PermissionCommandDependencies {
  permissionPresets: {
    readonly names: readonly string[];
    current(sessionId: string, ...args: any[]): Promise<string>;
    /** Whether widening is left to the approval mode selector. */
    humanWidening?: boolean;
    widens?(sessionId: string, preset: string): Promise<boolean>;
    select(sessionId: string, preset: string, ...args: any[]): Promise<unknown>;
  };
  context?: unknown;
}

/**
 * @description Build the `/permission` command handler over `PermissionPresetService`
 * @summary A bare invocation reports the current preset and valid ids. A known
 * preset is applied; an unknown id returns an error listing the valid ids.
 * @param {PermissionCommandDependencies} deps - permission preset service and context.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createPermissionCommandHandler
 * @category Commands
 */
export function createPermissionCommandHandler(
  deps: PermissionCommandDependencies
): (invocation: CommandInvocation) => Promise<CommandResult> {
  return async (invocation) => {
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return {
        kind: "error",
        text: "The permission command requires a session.",
      };
    }
    const args = callArgs(deps.context);
    const names = deps.permissionPresets.names;
    const input = invocation.rawInput.trim();
    if (input.length === 0) {
      const current = await deps.permissionPresets.current(sessionId, ...args);
      return {
        kind: "success",
        text: `current preset ${current} (available: ${names.join(", ")})`,
      };
    }
    if (!names.includes(input)) {
      return {
        kind: "error",
        text: `unknown preset "${input}" (available: ${names.join(", ")})`,
      };
    }
    if (
      deps.permissionPresets.humanWidening &&
      (await deps.permissionPresets.widens?.(sessionId, input))
    ) {
      return {
        kind: "error",
        text: `preset ${input} is wider than the current one: choose it in the approval mode selector`,
      };
    }
    await deps.permissionPresets.select(sessionId, input, ...args);
    return { kind: "success", text: `preset ${input}` };
  };
}

/**
 * @description Collaborators of {@link createModelCommandHandler}
 * @interface ModelCommandDependencies
 * @category Commands
 */
export interface ModelCommandDependencies {
  llm: {
    providers(): Array<{ id: string; models?: readonly string[] }>;
  };
  sessions: {
    getSession(
      sessionId: string,
      ...args: any[]
    ): Promise<{ provider?: string; model?: string }>;
    updateSession(
      sessionId: string,
      patch: { provider?: string; model?: string },
      ...args: any[]
    ): Promise<unknown>;
  };
  context?: unknown;
}

/**
 * @description Build the `/model` command handler
 * @summary A bare invocation reports the session's current model. Otherwise
 * the id is validated against the registered providers (the session's current
 * provider wins when two offer the same id), the session row is updated, and
 * the answer names provider and model as `Model: <provider>/<model>`.
 * @param {ModelCommandDependencies} deps - LLM selector, session log and context.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createModelCommandHandler
 * @category Commands
 */
export function createModelCommandHandler(
  deps: ModelCommandDependencies
): (invocation: CommandInvocation) => Promise<CommandResult> {
  return async (invocation) => {
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return { kind: "error", text: "The model command requires a session." };
    }
    const args = callArgs(deps.context);
    const id = invocation.rawInput.trim();
    const session = await deps.sessions.getSession(sessionId, ...args);
    if (id.length === 0) {
      return {
        kind: "success",
        text: `Model: ${session.provider ?? ""}/${session.model ?? ""}`,
      };
    }
    const providers = deps.llm.providers();
    const offers = (provider: { models?: readonly string[] }): boolean =>
      (provider.models ?? []).includes(id);
    const provider =
      providers.find(
        (candidate) => candidate.id === session.provider && offers(candidate)
      ) ?? providers.find((candidate) => offers(candidate));
    if (!provider) {
      return { kind: "error", text: `Unknown model "${id}".` };
    }
    await deps.sessions.updateSession(
      sessionId,
      { provider: provider.id, model: id },
      ...args
    );
    return { kind: "success", text: `Model: ${provider.id}/${id}` };
  };
}

/**
 * @description Collaborators of {@link createCompactCommandHandler}
 * @interface CompactCommandDependencies
 * @category Commands
 */
export interface CompactCommandDependencies {
  compaction: {
    compact(
      sessionId: string,
      options: { reason: "manual" },
      ...args: any[]
    ): Promise<{
      compacted: boolean;
      coveredMessageCount?: number;
      tokensBefore: number;
      tokensAfter: number;
      event?: { seq: number };
    }>;
  };
  sessions: {
    isTurnRunning(sessionId: string): boolean;
  };
  context?: unknown;
}

/**
 * @description Build the `/compact` command handler over `CompactionService`
 * @summary Rejects arguments, a busy agent and a history with nothing to
 * compact with the dsh copy; otherwise runs a manual compaction and reports the
 * replaced item count and estimated tokens saved, linking the compaction event
 * as `sourceEventSeq`.
 * @param {CompactCommandDependencies} deps - compaction service, session state and context.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createCompactCommandHandler
 * @category Commands
 */
export function createCompactCommandHandler(
  deps: CompactCommandDependencies
): (invocation: CommandInvocation) => Promise<CommandResult> {
  return async (invocation) => {
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return {
        kind: "error",
        text: "The compact command requires a session.",
      };
    }
    if (invocation.rawInput.trim().length > 0) {
      return { kind: "error", text: "Usage: /compact (no arguments)" };
    }
    if (deps.sessions.isTurnRunning(sessionId)) {
      return {
        kind: "error",
        text: "Compaction is unavailable because this process has an active compaction, or the agent is not idle.",
      };
    }
    const args = callArgs(deps.context);
    const result = await deps.compaction.compact(
      sessionId,
      { reason: "manual" },
      ...args
    );
    if (!result.compacted) {
      return { kind: "success", text: "No compactable history yet." };
    }
    const saved = result.tokensBefore - result.tokensAfter;
    return {
      kind: "success",
      text: `Compacted ${result.coveredMessageCount ?? 0} history items (~${saved} tokens).`,
      ...(result.event ? { sourceEventSeq: result.event.seq } : {}),
    };
  };
}

/**
 * @description Collaborators of {@link createFeedbackCommandHandler}
 * @interface FeedbackCommandDependencies
 * @category Commands
 */
export interface FeedbackCommandDependencies {
  sessions: Parameters<typeof recordFeedback>[0];
  context?: unknown;
}

/**
 * @description Build the `/feedback` command handler
 * @summary A blank remark returns the usage error; otherwise the trimmed,
 * redacted literal input is recorded as `feedback/record` with
 * `source: 'command'` and acknowledged with the session id.
 * @param {FeedbackCommandDependencies} deps - session log and context.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createFeedbackCommandHandler
 * @category Commands
 */
export function createFeedbackCommandHandler(
  deps: FeedbackCommandDependencies
): (invocation: CommandInvocation) => Promise<CommandResult> {
  return async (invocation) => {
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return {
        kind: "error",
        text: "The feedback command requires a session.",
      };
    }
    if (invocation.rawInput.trim().length === 0) {
      return {
        kind: "error",
        text: "Feedback text is required. Usage: /feedback <text>",
      };
    }
    await recordFeedback(
      deps.sessions,
      sessionId,
      { description: invocation.rawInput, source: "command" },
      ...callArgs(deps.context)
    );
    return {
      kind: "success",
      text: `Feedback recorded for session ${sessionId}`,
    };
  };
}

/**
 * @description Build the `/export` command handler
 * @summary A path argument is refused with the dsh copy. Otherwise the
 * optional `fflate` archive writer is checked on demand: when it is missing
 * the handler answers with the clear install message, and when present it
 * returns the download reference to `GET /sessions/:id/export`.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createExportCommandHandler
 * @category Commands
 */
export function createExportCommandHandler(): (
  invocation: CommandInvocation
) => Promise<CommandResult> {
  return async (invocation) => {
    if (invocation.rawInput.trim().length > 0) {
      return {
        kind: "error",
        text: "The Web /export command does not accept a path.",
      };
    }
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return { kind: "error", text: "The export command requires a session." };
    }
    try {
      await loadFflate();
    } catch {
      return { kind: "error", text: SESSION_EXPORT_UNAVAILABLE_MESSAGE };
    }
    return {
      kind: "success",
      text: `Session log download requested: /sessions/${sessionId}/export`,
    };
  };
}
