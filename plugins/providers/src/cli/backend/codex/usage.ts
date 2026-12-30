import type { CliUsage, CliUsageWindow } from "../../shared/contracts";
import type { CliConfig } from "../CliDriver";
import { askCodex, CodexRequestError } from "./server";

/** Longest text kept of what the program says. */
const MAX_TEXT = 200;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_TEXT) : undefined;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** Whether the program refused the login of the account. */
function isAuthRefusal(message: string): boolean {
  return /authentication required|unauthori[sz]ed|not logged in|login required|sign[ -]?in required|\b401\b/i.test(
    message
  );
}

/** Name of a window from its length in minutes. */
function kindOf(minutes: unknown): string | undefined {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) return undefined;
  if (minutes === 300) return "5h";
  if (minutes === 10_080) return "week";
  if (minutes === 43_200) return "30d";
  if (minutes % 1_440 === 0) return `${minutes / 1_440}d`;
  return `${Math.max(1, Math.round(minutes / 60))}h`;
}

/** Name of a limit that is not the main one: its model. */
function modelOf(snapshot: Record<string, unknown>, key: string): string {
  return text(snapshot.limitName) ?? text(snapshot.normalModelSlug) ?? text(snapshot.limitId) ?? key.slice(0, MAX_TEXT);
}

/** The windows of one snapshot: its primary and secondary windows, with their names. */
function windowsOf(snapshot: Record<string, unknown>, model?: string): CliUsageWindow[] {
  const windows: CliUsageWindow[] = [];
  for (const raw of [snapshot.primary, snapshot.secondary]) {
    const window = object(raw);
    if (!window || typeof window.usedPercent !== "number" || !Number.isFinite(window.usedPercent)) {
      continue;
    }
    const kind = kindOf(window.windowDurationMins);
    if (!kind) continue;
    const usedPercent = Math.min(100, Math.max(0, window.usedPercent));
    const resetsAt =
      typeof window.resetsAt === "number" && Number.isFinite(window.resetsAt)
        ? new Date(window.resetsAt * 1000).toISOString()
        : null;
    windows.push({
      kind,
      ...(model ? { model } : {}),
      usedPercent,
      remainingPercent: 100 - usedPercent,
      resetsAt,
    });
  }
  return windows;
}

/**
 * The windows of an `account/rateLimits/read` answer: the main limit (`codex`) without a model, and
 * each other limit of `rateLimitsByLimitId` with its model. A window that repeats shows once.
 */
function codexWindows(limits: Record<string, unknown>): CliUsageWindow[] {
  const snapshots: Array<{ snapshot: Record<string, unknown>; model?: string }> = [];
  const byId = object(limits.rateLimitsByLimitId);
  if (byId && Object.keys(byId).length > 0) {
    let hasMain = false;
    for (const [key, raw] of Object.entries(byId)) {
      const snapshot = object(raw);
      if (!snapshot) continue;
      if (key === "codex" || snapshot.limitId === "codex") {
        hasMain = true;
        snapshots.push({ snapshot });
      } else {
        snapshots.push({ snapshot, model: modelOf(snapshot, key) });
      }
    }
    if (!hasMain) snapshots.unshift({ snapshot: object(limits.rateLimits) ?? {} });
  } else {
    snapshots.push({ snapshot: object(limits.rateLimits) ?? {} });
  }
  const seen = new Set<string>();
  const windows: CliUsageWindow[] = [];
  for (const { snapshot, model } of snapshots) {
    for (const window of windowsOf(snapshot, model)) {
      const key = JSON.stringify([window.kind, window.model ?? "", window.usedPercent, window.resetsAt]);
      if (seen.has(key)) continue;
      seen.add(key);
      windows.push(window);
    }
  }
  return windows;
}

/**
 * @description Ask the program for the quota of the plan of the login
 * @summary Reads `account/read` first: a login without a plan (an API key, or none) gives
 * `unsupported`; then `account/rateLimits/read`, whose windows are named by their length (`5h`,
 * `week`, `30d`, `<n>h` or `<n>d`) and the limits of a model carry its name. A refusal of the login
 * gives `unauthorized`; any other failure is thrown for the caller to keep the last answer. The
 * login file is never read.
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<CliUsage>} the windows of the plan, or why there are none.
 * @throws {CodexRequestError} (503) when the program cannot be asked or fails otherwise.
 * @function codexUsage
 * @category Providers
 */
export async function codexUsage(config: CliConfig): Promise<CliUsage> {
  let plan: string | undefined;
  try {
    return await askCodex(config, "quota", async (server) => {
      const answer = object(await server.request("account/read", { refreshToken: false }));
      const account = object(answer?.account);
      if (!account || account.type !== "chatgpt") {
        return { status: "unsupported", windows: [], stale: false };
      }
      plan = text(account.planType);
      if (!plan) return { status: "unsupported", windows: [], stale: false };
      const limits = object(await server.request("account/rateLimits/read", {}));
      const byId = object(limits?.rateLimitsByLimitId);
      if (!limits || (!("rateLimits" in limits) && !(byId && Object.keys(byId).length))) {
        throw new CodexRequestError("Codex gave no quota");
      }
      return {
        status: "ok",
        plan,
        windows: codexWindows(limits),
        stale: false,
      };
    });
  } catch (error: unknown) {
    if (error instanceof CodexRequestError && isAuthRefusal(error.message)) {
      return {
        status: "unauthorized",
        windows: [],
        ...(plan ? { plan } : {}),
        stale: false,
      };
    }
    throw error;
  }
}
