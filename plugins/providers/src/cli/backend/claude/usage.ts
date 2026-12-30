import type { Query } from "@anthropic-ai/claude-agent-sdk";
import { ProvidersError } from "../../../shared/errors";
import type { CliUsage, CliUsageWindow } from "../../shared/contracts";
import type { CliConfig } from "../CliDriver";
import { CLAUDE_ASK_TIMEOUT_MS, askClaude } from "./control";

/** One window as the program gives it. */
interface Limit {
  utilization: number | null;
  resets_at: string | null;
}

/** A window with no number is a missing one, never 0%. */
function window(kind: string, limit?: Limit | null, model?: string): CliUsageWindow[] {
  if (typeof limit?.utilization !== "number") return [];
  const usedPercent = Math.min(100, Math.max(0, limit.utilization));
  return [
    {
      kind,
      ...(model ? { model: model.slice(0, 200) } : {}),
      usedPercent,
      remainingPercent: 100 - usedPercent,
      resetsAt: typeof limit.resets_at === "string" ? limit.resets_at : null,
    },
  ];
}

/**
 * @description The quota a running program gives
 * @summary For a process of its own and for the one that keeps a conversation.
 * @param {Query} query - the query of the Agent SDK of the process.
 * @return {Promise<CliUsage>} the windows, as {@link claudeUsage} describes them.
 * @throws {ProvidersError} (503) when the program gives no quota for a plan that has one.
 * @throws {Error} when it does not answer in time.
 * @function claudeQuota
 * @category Providers
 */
export async function claudeQuota(query: Query): Promise<CliUsage> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("it did not answer in time")), CLAUDE_ASK_TIMEOUT_MS);
  });
  // The only call of the experimental method of the SDK.
  const answer = await Promise.race([
    query.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }),
    late,
  ]).finally(() => clearTimeout(timer));
  const { rate_limits_available: available, rate_limits: limits, subscription_type: plan } = answer;
  const known = { ...(plan ? { plan } : {}), stale: false };
  if (!available) return { status: "unsupported", windows: [], ...known };
  if (!limits) {
    throw new ProvidersError("Claude Code gave no quota", "CliProcessError", 503);
  }
  return {
    status: "ok",
    windows: [
      ...window("5h", limits.five_hour),
      ...window("week", limits.seven_day),
      ...(limits.model_scoped ?? []).flatMap((entry) =>
        window("week", entry, entry.display_name)
      ),
    ],
    ...known,
  };
}

/**
 * @description Ask the program for the quota of the plan of the login
 * @summary The program's own `get_usage` request, without the scan of the local transcripts. It
 * sends no message to a model, reads no login file and calls no address by itself.
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<CliUsage>} the 5-hour window, the weekly one and the weekly ones by model;
 * `unsupported` for a login without plan limits.
 * @throws {ProvidersError} (503) when the program cannot be asked, or gives no quota for a plan
 * that has one.
 * @function claudeUsage
 * @category Providers
 */
export async function claudeUsage(config: CliConfig): Promise<CliUsage> {
  return askClaude(config, "quota", claudeQuota);
}
