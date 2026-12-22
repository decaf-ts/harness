/**
 * @module harness-hooks/shared/protocol/merge
 * @description Fold matched hook outcomes into one most-restrictive result.
 * @summary Permission precedence is `deny > ask > allow`; the first
 * `continue: false` stop sticks; context is joined in hook order with `\n`.
 */
import type { HookOutput } from "../contracts.js";
import { capAdditionalContext } from "./codec.js";

/** Merged decision of one hook point. */
export type MergedDecision = "allow" | "ask" | "deny" | "none";

/** Folded outcome of every hook that matched one point. */
export interface MergedHookOutcome {
  /** Most restrictive decision across the hooks (`none` when none expressed one). */
  decision: MergedDecision;
  /** Joined reasons of the winning rank, when present. */
  reason?: string;
  /** True when any hook asked to halt (`continue: false`). */
  stop: boolean;
  /** The first halting hook's `stopReason`, when present. */
  stopReason?: string;
  /** Every hook's `additionalContext`, joined in hook order with `\n`. */
  additionalContext: string;
  /** Every hook's `systemMessage`, in hook order. */
  systemMessages: string[];
}

function rank(decision: HookOutput["decision"]): number {
  switch (decision) {
    case "deny":
    case "block":
      return 3;
    case "ask":
      return 2;
    case "allow":
      return 1;
    default:
      return 0;
  }
}

function decisionForRank(maxRank: number): MergedDecision {
  switch (maxRank) {
    case 3:
      return "deny";
    case 2:
      return "ask";
    case 1:
      return "allow";
    default:
      return "none";
  }
}

/**
 * @description Fold hook outputs into one merged outcome
 * @summary Runs the precedence fold over every output in hook order: `deny`
 * beats `ask` beats `allow`; only reasons of the winning rank are kept; the
 * first `continue: false` sticks; `additionalContext` values are joined with
 * `\n` and re-capped at the context limit; `systemMessages` accumulate in order.
 * @param {HookOutput[]} outputs - decoded hook outputs in hook order.
 * @return {MergedHookOutcome} the folded outcome.
 * @function mergeHookOutputs
 * @category Hooks
 */
export function mergeHookOutputs(outputs: HookOutput[]): MergedHookOutcome {
  let maxRank = 0;
  const reasonsByRank = new Map<number, string[]>();
  let stop = false;
  let stopReason: string | undefined;
  const contexts: string[] = [];
  const systemMessages: string[] = [];

  for (const output of outputs) {
    const outputRank = rank(output.decision);
    if (outputRank > maxRank) maxRank = outputRank;
    if (
      (outputRank === 3 || outputRank === 2) &&
      output.reason !== undefined &&
      output.reason.length > 0
    ) {
      const list = reasonsByRank.get(outputRank) ?? [];
      list.push(output.reason);
      reasonsByRank.set(outputRank, list);
    }
    if (output.continue === false && !stop) {
      stop = true;
      if (output.stopReason !== undefined) stopReason = output.stopReason;
    }
    if (
      output.additionalContext !== undefined &&
      output.additionalContext.length > 0
    ) {
      contexts.push(output.additionalContext);
    }
    if (output.systemMessage !== undefined && output.systemMessage.length > 0) {
      systemMessages.push(output.systemMessage);
    }
  }

  const reasons = reasonsByRank.get(maxRank) ?? [];
  return {
    decision: decisionForRank(maxRank),
    ...(reasons.length > 0 ? { reason: reasons.join("\n\n") } : {}),
    stop,
    ...(stopReason !== undefined ? { stopReason } : {}),
    additionalContext: capAdditionalContext(contexts.join("\n")),
    systemMessages,
  };
}
