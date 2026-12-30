import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AgentRule,
  AgentsController,
  AgentsRulesController,
  AgentsSettingsController,
  AgentsSettingsService,
  AgentsSettings,
  DEFAULT_AGENTS_SETTINGS,
  agentsBundle,
  effectiveAgentsSettings,
} from "../../src/index";

/** The seven operator ceilings the shared table reads. */
const ENV_KEYS = [
  "HARNESS__AGENTIC__MAX_DEPTH",
  "HARNESS__AGENTIC__MAX_CHILDREN",
  "HARNESS__AGENTIC__MAX_STEPS",
  "HARNESS__AGENTIC__MAX_TOKENS",
  "HARNESS__AGENTIC__MAX_OUTPUT_TOKENS_PER_CALL",
  "HARNESS__STUDIO__TESTBENCH__MAX_CALLS",
  "HARNESS__STUDIO__TESTBENCH__MAX_SPEND",
];
const previousEnv = new Map<string, string | undefined>();

beforeAll(() => {
  for (const key of ENV_KEYS) {
    previousEnv.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterAll(() => {
  for (const key of ENV_KEYS) {
    const value = previousEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("agents bundle", () => {
  it("registers the settings model and both controllers, each with its disposer", async () => {
    const registered: unknown[] = [];
    const given: unknown[] = [];
    const kept: unknown[] = [];
    const register = (value: unknown) => {
      registered.push(value);
      const dispose = () => undefined;
      given.push(dispose);
      return dispose;
    };
    const spy = vi.spyOn(Service, "get").mockReturnValue({
      applyStored: vi.fn(async () => DEFAULT_AGENTS_SETTINGS),
    } as any);
    try {
      await agentsBundle.register!({
        registerModel: register,
        registerController: register,
        effect: (dispose: unknown) => kept.push(dispose),
      } as never);
    } finally {
      spy.mockRestore();
    }
    // The settings and rules routes come before the agent routes: they must match before `:id`.
    expect(registered[0]).toBe(AgentsSettings);
    expect(registered[1]).toBe(AgentRule);
    expect(registered[2]).toBe(AgentsSettingsController);
    expect(registered[3]).toBe(AgentsRulesController);
    expect(registered[4]).toBe(AgentsController);
    expect(given).toHaveLength(5);
    expect(given.filter((dispose) => !kept.includes(dispose))).toEqual([]);
  });
});

describe("agents settings service", () => {
  const settings = new AgentsSettingsService();

  beforeAll(() => new RamAdapter({}, "agents-settings"));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts with the defaults and creates the row once", async () => {
    const { repo } = settings as unknown as {
      repo(): { create: (...args: unknown[]) => Promise<unknown> };
    };
    const create = vi.spyOn(repo.call(settings), "create");
    const answers = await Promise.all([
      settings.get(),
      settings.get(),
      settings.update({}),
      settings.get(),
    ]);
    for (const answer of answers) {
      expect({ ...answer }).toEqual(DEFAULT_AGENTS_SETTINGS);
    }
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("saves a value, keeps it and hands it to the team runs and the test bench", async () => {
    const initialize = vi.fn(() => () => undefined);
    const configureTestBenchLimits = vi.fn();
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key === "harness-agentic-runs") return { initialize };
      if (key === "harness-agent-profiles")
        return { configureTestBenchLimits };
      throw new Error(`unexpected service ${key}`);
    }) as any);

    const saved = await settings.update({
      maxChildren: 3,
      maxOutputTokens: 2048,
      testCalls: 4,
    });
    expect({ ...saved }).toMatchObject({
      maxChildren: 3,
      maxOutputTokens: 2048,
      testCalls: 4,
    });
    expect(initialize).toHaveBeenCalledWith({
      maxDepth: 1,
      maxChildren: 3,
      maxSteps: 4,
      maxTokens: 24_000,
      maxOutputTokens: 2048,
    });
    expect(configureTestBenchLimits).toHaveBeenCalledWith({
      maxCalls: 4,
      maxSpend: 5,
    });

    await settings.applyStored();
    expect(initialize).toHaveBeenCalledTimes(2);
    expect(configureTestBenchLimits).toHaveBeenCalledTimes(2);

    await settings.update({
      maxChildren: 6,
      maxOutputTokens: 1024,
      testCalls: 30,
    });
  });

  it.each([
    [{ maxDepth: 0 }],
    [{ maxDepth: 4 }],
    [{ maxDepth: 1.5 }],
    [{ maxChildren: 13 }],
    [{ maxSteps: 9 }],
    [{ maxTokens: 999 }],
    [{ maxTokens: 100_001 }],
    [{ maxOutputTokens: 0 }],
    [{ maxOutputTokens: 4097 }],
    [{ testCalls: 0 }],
    [{ testCalls: 301 }],
    [{ testSpend: 0 }],
    [{ testSpend: 100.01 }],
    [{ maxChildren: "3" }],
    [{ maxChildren: null }],
    [{ unknown: 1 }],
    [{ id: "other" }],
    [null],
    [[]],
  ])("refuses %j and stores nothing", async (patch) => {
    const before = { ...(await settings.get()) };
    await expect(settings.update(patch)).rejects.toMatchObject({ code: 400 });
    expect({ ...(await settings.get()) }).toEqual(before);
  });

  it("refuses a value over the ceiling of the operator environment", async () => {
    const previous = process.env.HARNESS__AGENTIC__MAX_CHILDREN;
    process.env.HARNESS__AGENTIC__MAX_CHILDREN = "2";
    try {
      const before = { ...(await settings.get()) };
      await expect(settings.update({ maxChildren: 3 })).rejects.toMatchObject({
        code: 400,
      });
      expect({ ...(await settings.get()) }).toEqual(before);
      expect({ ...(await settings.update({ maxChildren: 2 })) }).toMatchObject(
        { maxChildren: 2 }
      );
    } finally {
      if (previous === undefined) {
        delete process.env.HARNESS__AGENTIC__MAX_CHILDREN;
      } else {
        process.env.HARNESS__AGENTIC__MAX_CHILDREN = previous;
      }
    }
    expect({ ...(await settings.update({ maxChildren: 6 })) }).toMatchObject({
      maxChildren: 6,
    });
  });

  it("answers the value that really holds and saves it back without a refusal", async () => {
    const initialize = vi.fn(() => () => undefined);
    const configureTestBenchLimits = vi.fn();
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key === "harness-agentic-runs") return { initialize };
      if (key === "harness-agent-profiles")
        return { configureTestBenchLimits };
      throw new Error(`unexpected service ${key}`);
    }) as any);

    process.env.HARNESS__AGENTIC__MAX_TOKENS = "10000";
    try {
      const read = { ...(await settings.get()) };
      expect(read.maxTokens).toBe(10_000);
      const saved = await settings.update(read);
      expect({ ...saved }).toEqual(read);
      await settings.applyStored();
      expect(initialize).toHaveBeenLastCalledWith({
        maxDepth: 1,
        maxChildren: 6,
        maxSteps: 4,
        maxTokens: 10_000,
        maxOutputTokens: 1024,
      });
      await expect(settings.update({ maxTokens: 24_000 })).rejects.toMatchObject(
        { code: 400 }
      );
    } finally {
      delete process.env.HARNESS__AGENTIC__MAX_TOKENS;
    }
    expect({ ...(await settings.update({ maxTokens: 24_000 })) }).toMatchObject(
      { maxTokens: 24_000 }
    );
  });

  it("keeps a choice made under a ceiling that came later, and answers only the cut value", async () => {
    await settings.update({ maxChildren: 6 });
    process.env.HARNESS__AGENTIC__MAX_CHILDREN = "2";
    try {
      await settings.update({ maxSteps: 5 });
      expect({ ...(await settings.get()) }).toMatchObject({
        maxChildren: 2,
        maxSteps: 5,
      });
    } finally {
      delete process.env.HARNESS__AGENTIC__MAX_CHILDREN;
    }
    expect({ ...(await settings.get()) }).toMatchObject({ maxChildren: 6 });
    await settings.update({ maxChildren: 6, maxSteps: 4 });
  });

  it("takes a ceiling below one as one for a whole-number field", async () => {
    process.env.HARNESS__AGENTIC__MAX_DEPTH = "0.5";
    try {
      expect({ ...(await settings.get()) }).toMatchObject({ maxDepth: 1 });
      expect({ ...(await settings.update({ maxDepth: 1 })) }).toMatchObject({
        maxDepth: 1,
      });
    } finally {
      delete process.env.HARNESS__AGENTIC__MAX_DEPTH;
    }
  });

  it("the ceilings of the test bench win over the default and over a save", async () => {
    const initialize = vi.fn(() => () => undefined);
    const configureTestBenchLimits = vi.fn();
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key === "harness-agentic-runs") return { initialize };
      if (key === "harness-agent-profiles")
        return { configureTestBenchLimits };
      throw new Error(`unexpected service ${key}`);
    }) as any);

    process.env.HARNESS__STUDIO__TESTBENCH__MAX_CALLS = "1";
    process.env.HARNESS__STUDIO__TESTBENCH__MAX_SPEND = "0.5";
    try {
      const applied = await settings.applyStored();
      expect({ ...applied }).toMatchObject({ testCalls: 1, testSpend: 0.5 });
      expect(configureTestBenchLimits).toHaveBeenLastCalledWith({
        maxCalls: 1,
        maxSpend: 0.5,
      });
      await expect(settings.update({ testCalls: 30 })).rejects.toMatchObject({
        code: 400,
      });
      await expect(settings.update({ testSpend: 5 })).rejects.toMatchObject({
        code: 400,
      });
      expect(
        { ...(await settings.update({ testCalls: 1, testSpend: 0.25 })) }
      ).toMatchObject({ testCalls: 1, testSpend: 0.25 });

      configureTestBenchLimits.mockClear();
      await settings.update({ maxChildren: 2 });
      expect(configureTestBenchLimits).toHaveBeenLastCalledWith({
        maxCalls: 1,
        maxSpend: 0.25,
      });
      await settings.update({ maxChildren: 6 });
    } finally {
      delete process.env.HARNESS__STUDIO__TESTBENCH__MAX_CALLS;
      delete process.env.HARNESS__STUDIO__TESTBENCH__MAX_SPEND;
    }
    expect(
      { ...(await settings.update({ testCalls: 30, testSpend: 5 })) }
    ).toMatchObject({ testCalls: 30, testSpend: 5 });
  });

  it("keeps the question card switch on by default, also for a row stored before the field", async () => {
    expect(DEFAULT_AGENTS_SETTINGS.questionCardOnQuestion).toBe(true);
    expect(
      effectiveAgentsSettings({
        id: "agents",
        maxDepth: 1,
        maxChildren: 6,
        maxSteps: 4,
        maxTokens: 24_000,
        maxOutputTokens: 1024,
        testCalls: 30,
        testSpend: 5,
      } as never).questionCardOnQuestion
    ).toBe(true);
    expect(new AgentsSettings({ id: "agents" }).questionCardOnQuestion).toBe(true);
    expect({ ...(await settings.get()) }).toMatchObject({
      questionCardOnQuestion: true,
    });
  });

  it("saves the question card switch, hands it to the loop and refuses a value that is not a boolean", async () => {
    const configure = vi.fn();
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key === "harness-agents") return { configure };
      throw new Error(`unexpected service ${key}`);
    }) as any);
    await expect(
      settings.update({ questionCardOnQuestion: "yes" })
    ).rejects.toMatchObject({ code: 400 });
    await expect(
      settings.update({ questionCardOnQuestion: 1 })
    ).rejects.toMatchObject({ code: 400 });
    expect({ ...(await settings.get()) }).toMatchObject({
      questionCardOnQuestion: true,
    });
    const saved = await settings.update({ questionCardOnQuestion: false });
    expect(saved.questionCardOnQuestion).toBe(false);
    expect(configure).toHaveBeenLastCalledWith({
      questionCardOnQuestion: false,
    });
    await settings.applyStored();
    expect(configure).toHaveBeenLastCalledWith({
      questionCardOnQuestion: false,
    });
    await settings.update({ questionCardOnQuestion: true });
    expect(configure).toHaveBeenLastCalledWith({
      questionCardOnQuestion: true,
    });
  });
});
