/**
 * @module harness-usage/backend/readers/windows
 * @description The providers that answer quotas that renew. No window that can be read is `undefined`.
 */
import type { UsageWindow } from "../../shared/accounts";
import { list, moment, number, percent, record, text, type AccountReader, type Reading } from "./common";

function used(kind: string, value: number, reset: unknown): UsageWindow {
  const usedPercent = percent(value);
  return { kind, usedPercent, remainingPercent: percent(100 - usedPercent), resetsAt: moment(reset) };
}

/** A window from how much of `total` (or `limit`) was used; none when either number is missing. */
function share(kind: string, item: Record<string, unknown>, reset: unknown): UsageWindow[] {
  const total = number(item.total ?? item.limit);
  const spent = number(item.used);
  return total !== undefined && total > 0 && spent !== undefined ? [used(kind, (spent / total) * 100, reset)] : [];
}

function reading(windows: UsageWindow[], plan: string | undefined): Reading | undefined {
  return windows.length ? { windows, ...(plan ? { plan } : {}) } : undefined;
}

export const zai: AccountReader = {
  hosts: ["api.z.ai", "open.bigmodel.cn"],
  path: "/api/monitor/usage/quota/limit",
  auth: "raw",
  read(body) {
    const { success, data } = record(body);
    if (success !== true) return undefined;
    const windows = list(record(data).limits).flatMap((item) => {
      const value = number(item.percentage);
      if (value === undefined) return [];
      const unit = item.unit;
      const kind = unit === 3 ? "5h" : unit === 6 ? "week" : unit !== undefined ? `unit-${String(unit)}` : "window";
      return [used(kind, value, item.nextResetTime)];
    });
    return reading(windows, text(record(data).level));
  },
};

export const kimi: AccountReader = {
  hosts: ["api.kimi.com"],
  path: "/coding/v1/usages",
  read(body) {
    const windows = list(record(body).usages).flatMap((item) => {
      const total = number(item.limit ?? item.total);
      const left = number(item.remaining);
      if (total === undefined || total <= 0 || left === undefined) return [];
      const remainingPercent = percent((left / total) * 100);
      return [
        {
          kind: text(item.type) ?? text(item.window) ?? "quota",
          usedPercent: percent(100 - remainingPercent),
          remainingPercent,
          resetsAt: moment(item.reset_time),
        },
      ];
    });
    return reading(windows, text(record(body).plan_name) ?? "Kimi Coding Plan");
  },
};

export const opencodeGo: AccountReader = {
  hosts: ["opencode.ai"],
  path: "/zen/go/v1/usage",
  read(body) {
    const json = record(body);
    const quota = record(json.quota ?? record(json.data).quota ?? json);
    const windows = Object.entries(quota).flatMap(([kind, value]) => share(kind, record(value), record(value).reset_at));
    return reading(windows, text(json.plan_name) ?? "OpenCode Go Plan");
  },
};

export const ollama: AccountReader = {
  hosts: ["ollama.com"],
  path: "/api/usage",
  read(body) {
    const windows = list(record(body).limits).flatMap((item) =>
      share(text(item.type) ?? "quota", item, item.resets_at)
    );
    return reading(windows, text(record(body).plan) ?? "Ollama Cloud Plan");
  },
};
