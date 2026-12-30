import { beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { accountAlert, UsageAccountsService } from "../../src/backend/UsageAccountsService";

// Every body here is written by hand from what each reader takes, never copied from a real account.
let host = "";
let answer: { status: string; body?: unknown; fetchedAt?: number; stale: boolean };
let asked: unknown[] = [];
let off = false;

/** Stands for the providers plugin, under the key the usage plugin looks for. */
@service("harness-providers")
class FakeProviders extends Service {
  async accounts() {
    return [{ id: "p", label: "Provider", host }];
  }
  async queryAccount(id: string, { path, auth, refresh }: Record<string, unknown>) {
    asked.push([id, path, auth, refresh]);
    if (off) throw new NotFoundError("off");
    return answer;
  }
}

/** Stands for the CLIs of the providers plugin, under the key the usage plugin looks for. */
let cli = { id: "tool", label: "Tool", on: true, installed: true, signedIn: true };
// Down except in its own test, so that the other ones list providers only.
let down = true;
@service("harness-cli")
class FakeClis extends Service {
  get processes() {
    if (down) throw new Error("The CLIs are turned off");
    return {};
  }
  async list() {
    return [cli];
  }
  quota = {
    read: async () => ({
      status: "ok" as const,
      plan: "max",
      windows: [{ kind: "week", model: "Large", usedPercent: 90, remainingPercent: 10, resetsAt: null }],
      fetchedAt: 2,
      stale: false,
    }),
  };
}

const accounts = () => Service.get<UsageAccountsService>("harness-usage-accounts");
const read = (at: string, body: unknown) => {
  host = at;
  answer = { status: "ok", body, fetchedAt: 1, stale: false };
  return accounts().account("p", false);
};
const window = (kind: string, usedPercent: number, resetsAt: string | null = null) => ({
  kind,
  usedPercent,
  remainingPercent: 100 - usedPercent,
  resetsAt,
});
const reset = "2026-12-24T00:00:00.000Z";

const zai = {
  success: true,
  data: {
    level: "pro",
    limits: [
      { unit: 3, percentage: 40, nextResetTime: Date.parse(reset) },
      { unit: 6, percentage: 85 },
    ],
  },
};

describe("the accounts of the providers", () => {
  beforeAll(() => expect(Service.get("harness-providers")).toBeInstanceOf(FakeProviders));
  beforeEach(() => {
    asked = [];
    off = false;
  });

  it("C22 reads the plan of Z.ai", async () => {
    for (const at of ["api.z.ai", "open.bigmodel.cn"]) {
      expect(await read(at, zai)).toEqual({
        id: "p",
        label: "Provider",
        kind: "key",
        status: "ok",
        plan: "pro",
        windows: [window("5h", 40, reset), window("week", 85)],
        alert: "warning",
        fetchedAt: 1,
        stale: false,
      });
    }
    expect(asked[0]).toEqual(["p", "/api/monitor/usage/quota/limit", "raw", false]);
  });

  it("C23 reads the balance of DeepSeek", async () => {
    const body = {
      balance_infos: [
        { currency: "USD", total_balance: "1.00" },
        { currency: "CNY", total_balance: "30.50", granted_balance: "10.00", topped_up_balance: "20.50" },
      ],
    };
    expect(await read("api.deepseek.com", body)).toMatchObject({
      status: "ok",
      balance: { remaining: 30.5, total: 30.5, granted: 10, toppedUp: 20.5, currency: "CNY" },
      alert: "normal",
    });
    expect(asked).toEqual([["p", "/user/balance", undefined, false]]);
  });

  it("C24 reads the credit of OpenRouter", async () => {
    const body = { data: { total_credits: 10, total_usage: 4 } };
    expect((await read("openrouter.ai", body)).balance).toEqual({ total: 10, used: 4, remaining: 6, currency: "USD" });
  });

  it("C25 a missing number is never zero", async () => {
    const without: Record<string, unknown> = {
      "api.z.ai": { success: true, data: { level: "pro", limits: [{ unit: 3, percentage: "" }] } },
      "api.deepseek.com": { balance_infos: [{ currency: "CNY", granted_balance: "1" }] },
      "openrouter.ai": { data: { total_credits: 10 } },
      "api.moonshot.ai": { data: { cash_balance: 3 } },
      "api.kimi.com": { usages: [{ limit: 100 }] },
      "opencode.ai": { quota: { rolling: { total: 100 } } },
      "ollama.com": { limits: [{ used: 3, total: null }] },
      "api.orcarouter.ai": { free_credit: [{ balance: 1 }] },
    };
    for (const [at, body] of Object.entries(without)) {
      for (const sent of [body, null, "text", {}]) {
        const account = await read(at, sent);
        expect([at, account.status, account.balance, account.windows]).toEqual([at, "unreadable", undefined, undefined]);
      }
    }
    // A refusal of the plan portal comes with 200.
    expect((await read("api.z.ai", { ...zai, success: false })).status).toBe("unreadable");
  });

  it("C27 raises the alert at its limits", () => {
    const percent = (left: number) => accountAlert(undefined, [window("week", 0), window("5h", 100 - left)]);
    expect([5, 5.1, 20, 20.1].map(percent)).toEqual(["critical", "warning", "warning", "normal"]);
    const balance = (currency: string, left: number) => accountAlert({ remaining: left, currency });
    for (const [currency, critical, warning] of [["USD", 1, 5], ["EUR", 1, 5], ["CNY", 5, 20]] as const) {
      expect([critical, critical + 0.1, warning, warning + 0.1].map((left) => balance(currency, left))).toEqual([
        "critical",
        "warning",
        "warning",
        "normal",
      ]);
    }
    expect(accountAlert()).toBe("normal");
  });

  it("C32 reads the five other providers", async () => {
    const moonshot = { data: { available_balance: 49.5, voucher_balance: 46.5, cash_balance: 3 } };
    for (const at of ["api.moonshot.cn", "api.moonshot.ai"]) {
      expect((await read(at, moonshot)).balance).toEqual({ remaining: 49.5, granted: 46.5, toppedUp: 3, currency: "CNY" });
    }
    expect(await read("api.kimi.com", { usages: [{ type: "week", limit: "200", remaining: "150", reset_time: reset }] }))
      .toMatchObject({ plan: "Kimi Coding Plan", windows: [window("week", 25, reset)] });
    expect(await read("opencode.ai", { data: { quota: { rolling: { limit: 50, used: 45, reset_at: reset } } } }))
      .toMatchObject({ plan: "OpenCode Go Plan", windows: [window("rolling", 90, reset)], alert: "warning" });
    expect(await read("ollama.com", { plan: "max", limits: [{ type: "session", total: 10, used: 12 }] }))
      .toMatchObject({ plan: "max", windows: [window("session", 100)], alert: "critical" });
    const orca = { unit: "usd", paid_balance: "2", free_credit: [{ balance_usd: 1 }, { balance: -4 }], promo_credits: [{ balance: "0.5" }] };
    expect((await read("api.orcarouter.ai", orca)).balance).toEqual({ remaining: 3.5, total: 3.5, currency: "USD" });
    expect(asked.map((call) => (call as string[])[1])).toEqual([
      "/v1/users/me/balance",
      "/v1/users/me/balance",
      "/coding/v1/usages",
      "/zen/go/v1/usage",
      "/api/usage",
      "/v1/balance",
    ]);
  });

  it("keeps the last good numbers of a failure and asks nothing of an unknown host", async () => {
    host = "api.z.ai";
    answer = { status: "unavailable", body: zai, fetchedAt: 7, stale: true };
    expect(await accounts().accounts(true)).toEqual([
      expect.objectContaining({ status: "unavailable", alert: "warning", fetchedAt: 7, stale: true }),
    ]);
    expect(asked).toEqual([["p", "/api/monitor/usage/quota/limit", "raw", true]]);
    answer = { status: "unauthorized", stale: false };
    expect((await accounts().accounts(false))[0]).toEqual({
      id: "p", label: "Provider", kind: "key", status: "unauthorized", alert: "normal", stale: false,
    });
    off = true;
    expect(await accounts().accounts(false)).toEqual([]);
    await expect(accounts().account("p", false)).rejects.toBeInstanceOf(NotFoundError);
    host = "api.z.ai.other.host";
    asked = [];
    expect((await accounts().accounts(false))[0].status).toBe("unsupported");
    expect(asked).toEqual([]);
  });

  it("C59 lists a CLI that is on, and says why one cannot be asked", async () => {
    expect(Service.get("harness-cli")).toBeInstanceOf(FakeClis);
    down = false;
    const account = { id: "tool-cli", label: "Tool", kind: "cli" };
    const listed = async () => (await accounts().accounts(false)).filter(({ kind }) => kind === "cli");
    expect(await listed()).toEqual([
      expect.objectContaining({ ...account, status: "ok", plan: "max", alert: "warning", fetchedAt: 2 }),
    ]);
    cli = { ...cli, signedIn: false };
    expect(await listed()).toEqual([{ ...account, status: "unauthorized", alert: "normal", stale: false }]);
    cli = { ...cli, installed: false };
    expect(await listed()).toEqual([{ ...account, status: "unavailable", alert: "normal", stale: false }]);
    cli = { ...cli, on: false };
    expect(await listed()).toEqual([]);
    cli = { ...cli, on: true };
    down = true;
    expect(await listed()).toEqual([]);
    await expect(accounts().account("tool-cli", false)).rejects.toBeInstanceOf(NotFoundError);
  });
});
