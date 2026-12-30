import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { expireLogin, fakeQuery, type FakeAnswers } from "./fake-query";
import { openBench, type CliBench } from "./support";
import {
  FAKE_USAGE,
  isRunning,
  type FakeClaude,
} from "../../../../../tests/integration/server/fixtures/fake-claude";

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({ query: vi.fn() }));

describe("the quota of a CLI", () => {
  let bench: CliBench;
  let fake: FakeClaude;
  let asked: number;
  let usage: FakeAnswers["usage"];

  const sdk = (program?: { command: string; args: string[] }) => {
    const made = fakeQuery(
      {
        models: async () => [{ value: "large", displayName: "Large" }],
        usage: () => {
          asked += 1;
          return usage!();
        },
      },
      program
    );
    vi.mocked(query).mockImplementation(made.implementation as never);
    return made;
  };
  const read = (refresh = false) => bench.service.quota.read("claude", { refresh });

  beforeEach(async () => {
    asked = 0;
    usage = async () => FAKE_USAGE;
    bench = await openBench();
    fake = bench.install();
    await bench.service.save("claude", () => ({ on: true }));
    sdk();
  });
  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.mocked(query).mockReset();
    await bench.close();
  });

  it("C12 reads the windows of the plan", async () => {
    expect(await read()).toEqual({
      status: "ok",
      plan: "max",
      stale: false,
      fetchedAt: expect.any(Number),
      windows: [
        { kind: "5h", usedPercent: 25, remainingPercent: 75, resetsAt: "2030-01-01T05:00:00Z" },
        { kind: "week", usedPercent: 40, remainingPercent: 60, resetsAt: "2030-01-07T00:00:00Z" },
        { kind: "week", model: "Large", usedPercent: 60, remainingPercent: 40, resetsAt: null },
      ],
    });
    // A window with no number is missing, never 0%.
    usage = async () => ({
      ...FAKE_USAGE,
      rate_limits: { five_hour: { utilization: null, resets_at: null }, seven_day: null },
    });
    expect((await read(true)).windows).toEqual([]);
  });

  it("C14 reuses the quota for five minutes", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await read();
    now += 5 * 60_000 - 1000;
    await read();
    expect(asked).toBe(1);
    await read(true);
    expect(asked).toBe(2);
    now += 5 * 60_000;
    await read();
    expect(asked).toBe(3);
  });

  it("C15 gives the last quota when the program fails", async () => {
    const hanging = sdk({ command: "/bin/sleep", args: ["300"] });
    usage = () => new Promise(() => undefined);
    const late = async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "process.hrtime", "captureStackTrace", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "performance", "Date"] });
      const started = hanging.pids.length;
      const answer = read(true);
      // The login is read and the version asked for real before the question starts.
      while (hanging.pids.length === started) await new Promise((resolve) => setImmediate(resolve));
      await vi.advanceTimersByTimeAsync(30_000);
      const given = await answer;
      vi.useRealTimers();
      return given;
    };
    expect(await late()).toEqual({ status: "unavailable", windows: [], stale: true });
    expect(hanging.pids.map(isRunning)).toEqual([false]);

    sdk();
    usage = async () => FAKE_USAGE;
    const good = await read(true);
    usage = async () => Promise.reject(new Error("no answer"));
    expect(await read(true)).toEqual({ ...good, stale: true });
    // A plan that has limits and gives none is a failure too.
    usage = async () => ({ ...FAKE_USAGE, rate_limits: null });
    expect(await read(true)).toEqual({ ...good, stale: true });
  });

  it("C16 a login without a plan has no quota", async () => {
    usage = async () => ({
      subscription_type: null,
      rate_limits_available: false,
      rate_limits: null,
    });
    expect(await read()).toEqual({
      status: "unsupported",
      windows: [],
      stale: false,
      fetchedAt: expect.any(Number),
    });
  });

  it("C17 leaves an expired login to the next conversation", async () => {
    const state = await bench.service.update("claude", { on: true });
    const good = await read();
    expireLogin(bench.root);
    fake.forget();
    vi.mocked(query).mockClear();

    expect(await bench.service.get("claude")).toMatchObject({
      signedIn: true,
      account: state.account,
      stale: true,
      reason: "renewal",
    });
    expect(await bench.service.models.fetch("claude")).toMatchObject({
      models: state.models,
      stale: true,
    });
    expect(await read(true)).toEqual({ ...good, stale: true });
    expect(fake.calls()).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it("C66 two calls at once start one process", async () => {
    const [first, second] = await Promise.all([read(), read()]);
    expect(second).toEqual(first);
    expect(asked).toBe(1);
    expect(vi.mocked(query)).toHaveBeenCalledTimes(1);
  });

  it("a CLI that is off starts no process for its quota", async () => {
    const good = await read();
    await bench.service.update("claude", { on: false });
    fake.forget();
    vi.mocked(query).mockClear();

    expect(await read(true)).toEqual({ ...good, stale: true });
    await expect(bench.service.models.fetch("claude")).rejects.toMatchObject({ code: 409 });
    expect(fake.calls()).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it("logs why the program gave no quota", async () => {
    usage = async () => ({ ...FAKE_USAGE, rate_limits: null });
    expect(await read()).toEqual({ status: "unavailable", windows: [], stale: true });
    expect(bench.log).toContainEqual({
      message: "The quota of the CLI was not read",
      meta: { cli: "claude", reason: expect.stringContaining("gave no quota") },
    });
  });
});
