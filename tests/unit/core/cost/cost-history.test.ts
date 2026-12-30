import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository, type Repo } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import * as ts from "typescript";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import "../../../../src/backend/core/project/ProjectService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { CostRow } from "../../../../src/backend/core/cost/CostRow";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import type { LlmCostRowInput } from "../../../../src/backend/core/ai/models";
import { removeDir } from "../tools/support";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const usd = { inputPerMillion: 1, outputPerMillion: 2, cacheReadPerMillion: 0.5, currency: "USD" };
const cny = { inputPerMillion: 10, outputPerMillion: 20, currency: "CNY" };
const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

describe("the saved calls", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let service: CostService;
  let alias: string;
  let root: string;

  const adapter = async (kind: "ram" | "fs", name: string) => {
    const made =
      kind === "ram"
        ? new RamAdapter({ user: "harness" }, name)
        : new HarnessFilesystemAdapter({ user: "harness", rootDir: root, watch: false }, name);
    await made.initialize();
    return made;
  };
  const stored = (): Promise<CostRow[]> =>
    Repository.forModel<CostRow, Repo<CostRow>>(CostRow, alias).select().execute() as Promise<CostRow[]>;
  const call = (more: Partial<LlmCostRowInput> = {}): CostRow =>
    service.record({
      provider: "acme",
      model: "chat",
      usage: { inputTokens: 1000, outputTokens: 100 },
      pricing: usd,
      createdAt: at(10),
      ...more,
    });
  const start = async (kind: "ram" | "fs" = "ram", maxRows?: number) => {
    alias = `cost-history-${randomUUID()}`;
    const { flavour } = await adapter(kind, alias);
    await sessions.initialize({ adapter: flavour as "fs" | "ram", alias });
    service.initialize({ bus, sessions, alias, ...(maxRows === undefined ? {} : { maxRows }) });
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-cost-history-"));
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    service = new CostService();
    service.clear();
  });
  afterEach(async () => {
    await service.dispose();
    bus.clear();
    Adapter.unregister(alias);
    await removeDir(root);
  });

  it.each(["ram", "fs"] as const)("C2 saves one row for each event (%s)", async (kind) => {
    await start(kind);
    const session = await sessions.createSession({ title: "cost", model: "chat" });
    const usage = {
      inputTokens: 200,
      outputTokens: 10,
      totalTokens: 1010,
      cacheReadTokens: 800,
      reasoningTokens: 4,
    };
    service.registerPrice("acme", "chat", usd);
    const event = await sessions.append(session.sessionId, "assistant/message", {
      provider: "acme",
      message: { model: "chat" },
      usage,
      runId: "run-1",
    });
    await bus.dispatch("session/event", event);
    expect(service.rows()).toHaveLength(1);

    // The log is read again after a restart, when the memory has nothing.
    await service.dispose();
    service.clear();
    service.initialize({ bus, sessions, alias });
    await bus.dispatch("session/event", event);
    await service.dispose();

    if (kind === "fs") {
      // A new adapter has only what is on the disk.
      Adapter.unregister(alias);
      const { _cache } = Repository as unknown as { _cache: Record<string, unknown> };
      for (const key of Object.keys(_cache)) delete _cache[key];
      await adapter("fs", alias);
    }
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ...usage,
      id: event.id,
      sessionId: session.sessionId,
      runId: "run-1",
      provider: "acme",
      model: "chat",
      currency: "USD",
      priceKnown: true,
      priceSnapshot: usd,
      createdAt: event.ts,
    });
    expect(rows[0].cacheWriteTokens).toBeUndefined();
    expect(service.errorsSeen()).toEqual([]);
  });

  it("ignores a redelivered event that left the memory window", async () => {
    await start("ram", 2);
    const session = await sessions.createSession({ title: "cost", model: "chat" });
    const append = (input: number) =>
      sessions.append(session.sessionId, "assistant/message", {
        provider: "acme",
        message: { model: "chat" },
        usage: { inputTokens: input, outputTokens: 10 },
      });
    const first = await append(100);
    const second = await append(200);
    await bus.dispatch("session/event", first);
    await bus.dispatch("session/event", second);
    await service.dispose();
    await service.initialize({ bus, sessions, alias, maxRows: 2 });

    const third = await append(300);
    await bus.dispatch("session/event", third);
    expect(service.rows().map(({ id }) => id)).toEqual([second.id, third.id]);
    await bus.dispatch("session/event", first);
    await service.dispose();

    expect(service.rows().map(({ id }) => id)).toEqual([second.id, third.id]);
    expect(await stored()).toHaveLength(3);
  });

  it("C4 adds a day by currency and counts the calls without price", async () => {
    await start();
    call({ usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 400, cacheWriteTokens: 7 } });
    call({ usage: { inputTokens: 500, outputTokens: 50 } });
    call({ provider: "other", pricing: cny });
    call({ provider: "other", model: "no-price", pricing: undefined });
    call({ createdAt: at(12) });
    call({ createdAt: at(31, 23, 59) });
    call({ createdAt: new Date(2027, 0, 1).getTime() });

    const days = await service.days("2026-12-01", "2026-12-31");
    expect(days.map((entry) => entry.day)).toEqual(["2026-12-10", "2026-12-12", "2026-12-31"]);
    expect(days[0]).toEqual({
      day: "2026-12-10",
      calls: 4,
      callsWithoutPrice: 1,
      inputTokens: 3500,
      outputTokens: 350,
      cacheReadTokens: 400,
      cacheWriteTokens: 7,
      cost: { USD: expect.closeTo(0.002, 12), CNY: expect.closeTo(0.012, 12) },
    });
    const [other] = await service.days("2026-12-01", "2026-12-31", "other");
    expect(other).toMatchObject({ calls: 2, callsWithoutPrice: 1, cost: { CNY: expect.any(Number) } });
    expect(Object.keys(other.cost)).toEqual(["CNY"]);
    await expect(service.days("2026-02-30", "2026-12-31")).rejects.toMatchObject({ code: 400 });
  });

  it("adds the known part of a partially priced call and keeps unknown-only currency entries absent", async () => {
    await start();
    call({
      provider: "openai",
      model: "gpt-5",
      pricing: { inputPerMillion: 2.5, outputPerMillion: 20, currency: "USD" },
      usage: {
        inputTokens: 600_000,
        outputTokens: 500_000,
        cacheReadTokens: 400_000,
        serviceTier: "priority",
      },
      createdAt: at(10),
    });
    call({ provider: "other", model: "no-price", pricing: undefined, createdAt: at(11) });

    const days = await service.days("2026-12-01", "2026-12-31");
    expect(days).toEqual([
      {
        day: "2026-12-10",
        calls: 1,
        callsWithoutPrice: 1,
        inputTokens: 600_000,
        outputTokens: 500_000,
        cacheReadTokens: 400_000,
        cacheWriteTokens: 0,
        cost: { USD: expect.closeTo(11.5, 12) },
      },
      {
        day: "2026-12-11",
        calls: 1,
        callsWithoutPrice: 1,
        inputTokens: 1000,
        outputTokens: 100,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cost: {},
      },
    ]);
  });

  it("answers no saved call while the tracking is off", async () => {
    await start();
    call();
    expect(await service.saved("2026-12-10", "2026-12-10")).toHaveLength(1);
    await service.dispose();
    expect(await service.saved("2026-12-10", "2026-12-10")).toEqual([]);
    expect(await service.days("2026-12-10", "2026-12-10")).toEqual([]);
  });

  it("C6 a failed save does not break the turn", async () => {
    await start();
    const failing = vi
      .spyOn(Repository.forModel(CostRow, alias), "create")
      .mockRejectedValue(new Error("the disk is full"));
    const session = await sessions.createSession({ title: "cost", model: "mock-model" });
    const mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [{ text: "ok", usage: { inputTokens: 10, outputTokens: 1 } }],
    });
    new ToolRegistry().configure({ guardMode: "auto", workspaceRoot: root, maxConcurrent: 1 });
    const turn = await new AgentLoopService().runTurn(session.sessionId, "hello", {
      llm: mock,
      model: { provider: "mock", model: "mock-model" },
    });
    await service.dispose();

    expect(failing).toHaveBeenCalledTimes(1);
    failing.mockRestore();
    expect(turn.events.find((event) => event.type === "turn/end")?.payload.status).toBe("done");
    expect(service.rows()).toHaveLength(1);
    expect(service.errorsSeen()).toEqual([
      { at: expect.any(Number), message: expect.stringContaining("the disk is full") },
    ]);
    expect(await stored()).toEqual([]);
  });

  it("C10 the day is the one of the server", () => {
    alias = "none";
    // The spawned process gets its own environment, so the zone is set for that process only.
    const { outputText } = ts.transpileModule(
      readFileSync(join(__dirname, "../../../../src/backend/core/cost/days.ts"), "utf8"),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
    );
    const script = `${outputText}
      const at = Date.parse("2026-12-11T02:30:00Z");
      const { start, end } = exports.dayRange("2026-12-10", "2026-12-10");
      console.log(JSON.stringify([exports.localDay(at), at >= start && at < end, new Date(end).toISOString()]));`;
    const inZone = (zone: string) =>
      JSON.parse(
        execFileSync(process.execPath, ["-e", script], {
          env: { PATH: process.env.PATH, TZ: zone },
          encoding: "utf8",
        })
      );
    // 23:30 in Sao Paulo is already the next day in UTC.
    expect(inZone("America/Sao_Paulo")).toEqual(["2026-12-10", true, "2026-12-11T03:00:00.000Z"]);
    expect(inZone("UTC")[0]).toBe("2026-12-11");
  });
});
