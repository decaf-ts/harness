import "reflect-metadata";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import { LlmCallGate } from "../../../../src/backend/core/llm/LlmCallGate";
import { ProjectService } from "../../../../src/backend/core/project/ProjectService";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { BudgetService } from "../../../../src/backend/server/services/BudgetService";
import {
  bootHarness,
  resetHarnessProcessState,
} from "../../../integration/server/server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("LlmCallGate", () => {
  it("[C7] use returns a disposer that removes the check", async () => {
    const gate = new LlmCallGate();
    const dispose = gate.use(() => ({ reason: "stopped by test", ask: false }));

    expect(await gate.check({ projectId: "p", provider: "mock", runId: "r" })).toEqual({
      reason: "stopped by test",
      ask: false,
    });

    dispose();
    expect(await gate.check({ projectId: "p", provider: "mock", runId: "r" })).toBeUndefined();
  });

  it("[C8] logs a throwing check as a warning and lets the call go on", async () => {
    const gate = new LlmCallGate();
    const dispose = gate.use(() => {
      throw new Error("gate check boom");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await expect(
        gate.check({ projectId: "p", provider: "mock", runId: "r" })
      ).resolves.toBeUndefined();
      expect(
        warn.mock.calls.some((args) => args.map(String).join(" ").includes("boom"))
      ).toBe(true);
    } finally {
      warn.mockRestore();
      dispose();
    }
  });
});

describe("server start registers the LlmCallGate checks", () => {
  let root = "";
  let server: HarnessServer | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "harness-llm-call-gate-"));
    mkdirSync(join(root, "ws"), { recursive: true });
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__HOME = join(root, "home");
    process.env.HARNESS__WORKSPACES__ROOTS = join(root, "ws");
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = join(root, "ws");
    resetHarnessProcessState();
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    resetHarnessProcessState();
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    rmSync(root, { recursive: true, force: true });
  });

  async function boot(): Promise<{
    gate: LlmCallGate;
    projects: ProjectService;
  }> {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: "llm-call-gate",
      } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    return {
      gate: Service.get<LlmCallGate>("harness-llm-call-gate"),
      projects: Service.get<ProjectService>("harness-projects"),
    };
  }

  it("[C7] passes an active project, stops a paused or archived project with its reason", async () => {
    const { gate, projects } = await boot();

    const active = await projects.create({ name: "Active", key: "ACT" });
    expect(
      await gate.check({ projectId: active.id, provider: "mock", runId: "r-active" })
    ).toBeUndefined();

    const paused = await projects.create({ name: "Paused", key: "PAU" });
    await projects.pause(paused.id, []);
    const pausedStop = await gate.check({
      projectId: paused.id,
      provider: "mock",
      runId: "r-paused",
    });
    expect(pausedStop).toMatchObject({ ask: false });
    expect(pausedStop?.reason).toMatch(/paused/i);

    const archived = await projects.create({ name: "Archived", key: "ARC" });
    await projects.archive(archived.id);
    const archivedStop = await gate.check({
      projectId: archived.id,
      provider: "mock",
      runId: "r-archived",
    });
    expect(archivedStop).toMatchObject({ ask: false });
    expect(archivedStop?.reason).toMatch(/archived/i);
  });

  it("[C7] stops a budget cap and reports when the cap only asks", async () => {
    const { gate, projects } = await boot();
    const project = await projects.create({ name: "Budget", key: "BUD" });
    Service.get<CostService>("harness-cost").record({
      id: "cost-gate-1",
      projectId: project.id,
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 1, outputTokens: 0 },
      pricing: { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "USD" },
    });
    const budget = server!.app.get(BudgetService, { strict: false });

    await budget.update({
      scope: "project",
      projectId: project.id,
      limit: 0.5,
      currency: "USD",
      onCap: "stop",
    });
    const stopped = await gate.check({
      projectId: project.id,
      provider: "mock",
      runId: "r-budget-stop",
    });
    expect(stopped).toMatchObject({ ask: false });
    expect(stopped?.reason).toContain("Budget reached");

    await budget.update({
      scope: "project",
      projectId: project.id,
      limit: 0.5,
      currency: "USD",
      onCap: "ask",
    });
    const asking = await gate.check({
      projectId: project.id,
      provider: "mock",
      runId: "r-budget-ask",
    });
    expect(asking).toMatchObject({ ask: true });
    expect(asking?.reason).toContain("Budget reached");
  });
});
