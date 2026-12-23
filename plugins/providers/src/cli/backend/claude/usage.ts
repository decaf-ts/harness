import { ProvidersError } from "../../../shared/errors";
import type { CliUsage, CliUsageWindow } from "../../shared/contracts";
import type { CliConfig } from "../CliDriver";
import { askClaude } from "./control";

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
  // The only call of the experimental method of the SDK.
  const answer = await askClaude(config, "quota", (query) =>
    query.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })
  );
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
