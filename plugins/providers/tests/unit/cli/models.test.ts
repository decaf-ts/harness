import { afterEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { ProviderModelRecord } from "../../../src/shared/models/CustomProviderModel";
import { ClaudeDriver } from "../../../src/cli/backend/claude/ClaudeDriver";
import { fakeQuery } from "./fake-query";
import { openBench, otherDriver, type CliBench } from "./support";

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({ query: vi.fn() }));

describe("the models of a CLI", () => {
  let bench: CliBench;
  afterEach(async () => {
    vi.mocked(query).mockReset();
    await bench.close();
  });
  const switches = (models: ProviderModelRecord[]) =>
    models.map(({ id, enabled }) => [id, enabled !== false]);

  it("C8 a new fetch keeps order and switches", async () => {
    let announced = [{ id: "b" }, { id: "a" }];
    bench = await openBench([{ label: "Other", driver: otherDriver({ models: async () => announced }) }]);
    const { service } = bench;
    await service.update("other", { on: true });
    await service.update("other", { models: [{ id: "b", enabled: false }, { id: "a" }] });
    announced = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const view = await service.models.fetch("other");
    expect(switches(view.models)).toEqual([["b", false], ["a", true], ["c", true]]);
  });

  it("C10 offers the levels of each model", async () => {
    bench = await openBench();
    const fake = bench.install();
    const sdk = fakeQuery({
      models: async () => [
        { value: "large", displayName: "Large", supportedEffortLevels: ["low", "max"] },
        { value: "small", displayName: "Small", supportsEffort: false },
      ],
    });
    vi.mocked(query).mockImplementation(sdk.implementation as never);
    const view = await bench.service.update("claude", { on: true });
    expect(view.models).toEqual([
      { id: "large", name: "Large", vision: true, reasoningEfforts: ["low", "max"] },
      { id: "small", name: "Small", vision: true },
    ]);
    expect(bench.llm.effortsOf("claude-cli", "large")).toEqual(["low", "max"]);
    expect(bench.llm.effortsOf("claude-cli", "small")).toEqual([]);
    expect(sdk.started).toEqual([
      expect.objectContaining({
        pathToClaudeCodeExecutable: fake.path,
        settingSources: [],
        strictMcpConfig: true,
      }),
    ]);
  });

  it("[C9] Claude CLI models read images and other CLIs do not", async () => {
    bench = await openBench([
      { label: "Claude Code", driver: new ClaudeDriver() },
      { label: "Other", driver: otherDriver() },
    ]);
    bench.install();
    const sdk = fakeQuery({
      models: async () => [{ value: "large", displayName: "Large" }],
    });
    vi.mocked(query).mockImplementation(sdk.implementation as never);
    const claude = await bench.service.update("claude", { on: true });
    expect(claude.models).toEqual([{ id: "large", name: "Large", vision: true }]);
    expect(bench.llm.providerDescriptor("claude-cli")?.modelCapabilities).toEqual({
      large: { vision: true },
    });
    const other = await bench.service.update("other", { on: true });
    expect(other.models.every(({ vision }) => vision !== true)).toBe(true);
    const otherDescriptor = bench.llm.providerDescriptor("other-cli");
    expect(otherDescriptor?.modelCapabilities?.large).toMatchObject({ vision: false });
    expect(otherDescriptor?.modelCapabilities?.small).toMatchObject({ vision: false });
  });

  it("C11 a failed fetch changes nothing", async () => {
    bench = await openBench();
    bench.install();
    let models = async (): Promise<unknown> => [{ value: "large", displayName: "Large" }];
    vi.mocked(query).mockImplementation(fakeQuery({ models: () => models() }).implementation as never);
    await bench.service.update("claude", { on: true });
    const stored = (await bench.service.row("claude")).models;

    models = async () => Promise.reject(new Error("the list is closed"));
    await expect(bench.service.models.fetch("claude")).rejects.toMatchObject({
      code: 503,
      message: expect.stringContaining("the list is closed"),
    });
    models = async () => [];
    await expect(bench.service.models.fetch("claude")).rejects.toMatchObject({
      code: 503,
      message: expect.stringContaining("no model"),
    });
    expect((await bench.service.row("claude")).models).toEqual(stored);
  });

  it("takes back a saved default of a CLI after a restart", async () => {
    bench = await openBench([{ label: "Other", driver: otherDriver() }]);
    await bench.service.update("other", { on: true });
    let saved: { provider: string; model: string } | undefined;
    bench.llm.setDefaultSelectionStore({
      load: async () => saved,
      save: async (selection) => void (saved = selection),
    });
    await bench.llm.applyDefaultSelection({ provider: "other-cli", model: "large" });
    await bench.service.dispose();
    // As the providers plugin does, before the CLIs offer their models.
    await bench.llm.loadDefaultSelection();
    expect(bench.llm.defaultSelectionSnapshot).toBeUndefined();
    await bench.restart();
    expect(bench.llm.defaultSelectionSnapshot).toEqual({ provider: "other-cli", model: "large" });
  });

  it("takes back a saved default of a CLI when it is turned on", async () => {
    bench = await openBench([{ label: "Other", driver: otherDriver({ id: "fresh" }) }]);
    bench.llm.setDefaultSelectionStore({
      load: async () => ({ provider: "fresh-cli", model: "large" }),
      save: async () => undefined,
    });
    bench.llm.setDefaultSelection();
    expect(bench.llm.defaultSelectionSnapshot).toBeUndefined();
    await bench.service.update("fresh", { on: true });
    expect(bench.llm.defaultSelectionSnapshot).toEqual({ provider: "fresh-cli", model: "large" });
  });
});
