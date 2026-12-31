import "reflect-metadata";
import { Context, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../src/backend/core/events/EventBus";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { createPluginContext } from "../../../src/backend/plugins/contributions/context";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { AI_CONTRIBUTION_KINDS } from "../../../src/backend/core/ai/models";
import { LlmRoutingService } from "../../../src/backend/core/ai/routing/LlmRoutingService";
import { CostService } from "../../../src/backend/core/cost/CostService";
import "../../../src/backend/core/ai/routing/LlmRoutingService";
import "../../../src/backend/core/cost/CostService";
import { aiBundle } from "../../../src/backend/plugins/builtin/ai.bundle";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { LLM_MODEL_CATALOG } from "../../../src/shared/llm/models";
import { HarnessError } from "../../../src/shared/errors";
import {
  BUILTIN_MODEL_PRICING,
  priceKey,
} from "../../../src/backend/core/ai/pricing";
import providersBundle from "../../../plugins/providers/src/index";
import runnersBundle, {
  RUNNERS_PAGE_ID,
  RUNNER_CONTRIBUTIONS,
} from "../../../plugins/runners/src/index";
import usageBundle, { USAGE_PAGE_ID } from "../../../plugins/usage/src/index";
import { nextTick } from "../core/helpers";
import { describe, it, expect, afterEach, vi } from "vitest";

interface Contribution {
  kind: string;
  id: string;
  [key: string]: unknown;
}

interface BundleLike {
  name: string;
  register(ctx: unknown): void | Promise<void>;
}

interface Activation {
  effects: Array<() => void>;
  dispose(): void;
}

function activate(
  bundle: BundleLike,
  pluginId: string,
  contributions: ContributionRegistry
): Activation {
  const effects: Array<() => void> = [];
  const ctx = {
    pluginId,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
    registerContribution(contribution: Contribution): () => void {
      return contributions.register(contribution as never, { pluginId });
    },
  };
  const registered = bundle.register(ctx);
  if (registered instanceof Promise) {
    throw new Error(`bundle ${bundle.name} returned a promise; expected sync`);
  }
  return {
    effects,
    dispose(): void {
      for (const dispose of effects.splice(0).reverse()) dispose();
    },
  };
}

function pageIds(contributions: ContributionRegistry): string[] {
  return contributions
    .contributionsOfKind("page")
    .map((entry) => entry.id)
    .sort();
}

function resetService(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

function aiEvent(): Record<string, any> {
  return {
    type: "assistant/message",
    sessionId: "session-ai",
    payload: {
      provider: "fake",
      message: { id: "m1", role: "assistant", content: "hi", model: "fake-model" },
      usage: { inputTokens: 10, outputTokens: 20 },
    },
  };
}

describe("AI plugin bundles (unit)", () => {
  describe("providers.*, runners.*, usage composability", () => {
    it("registers the two page contributions with the FE contract ids, none for providers", () => {
      const contributions = new ContributionRegistry();
      const providers = activate(providersBundle, "providers", contributions);
      const runners = activate(runnersBundle, "runners", contributions);
      const usage = activate(usageBundle, "usage", contributions);

      expect(pageIds(contributions)).toEqual([
        RUNNERS_PAGE_ID,
        USAGE_PAGE_ID,
      ]);

      const pages = contributions.contributionsOfKind("page");
      const byId = Object.fromEntries(pages.map((page) => [page.id, page]));
      expect(contributions.contributions("providers")).toEqual([]);
      expect(byId.runners).toMatchObject({
        path: "/runners",
        component: "HarnessRunnersPage",
        pluginId: "runners",
      });
      expect(byId.usage).toMatchObject({
        path: "/usage",
        component: "DcfHarnessUsageScreensComponent",
        pluginId: "usage",
      });

      providers.dispose();
      runners.dispose();
      usage.dispose();
      expect(contributions.contributions()).toEqual([]);
    });

    it("disposing the usage plugin removes only its contribution and leaves core untouched", () => {
      const contributions = new ContributionRegistry();
      const coreDispose = contributions.register(
        {
          kind: "panel",
          id: "core-panel",
          slot: "sidebar",
          title: "Core",
          component: "CorePanel",
        } as never,
        { pluginId: "core" }
      );

      const providers = activate(providersBundle, "providers", contributions);
      const runners = activate(runnersBundle, "runners", contributions);
      const usage = activate(usageBundle, "usage", contributions);

      expect(pageIds(contributions)).toEqual(["runners", "usage"]);

      // The runners bundle contributes its page plus the four agent-runner
      // descriptors the Runners screen renders (native, opencode, claude-code,
      // codex). Disabling usage must leave all of them intact.
      const runnerContributions = contributions.contributions("runners");
      expect(runnerContributions).toHaveLength(1 + RUNNER_CONTRIBUTIONS.length);
      expect(
        runnerContributions.map((contribution) => contribution.kind).sort()
      ).toEqual([
        "agentRunner",
        "agentRunner",
        "agentRunner",
        "agentRunner",
        "page",
      ]);
      expect(
        runnerContributions
          .filter((contribution) => contribution.kind === "agentRunner")
          .map((contribution) => contribution.id)
          .sort()
      ).toEqual(["claude-code", "codex", "native", "opencode"]);

      usage.dispose();

      expect(pageIds(contributions)).toEqual(["runners"]);
      expect(contributions.contributions("core")).toHaveLength(1);
      expect(contributions.contributions("providers")).toEqual([]);
      expect(contributions.contributions("runners")).toHaveLength(
        1 + RUNNER_CONTRIBUTIONS.length
      );

      providers.dispose();
      expect(pageIds(contributions)).toEqual(["runners"]);
      expect(contributions.contributions("core")).toHaveLength(1);

      runners.dispose();
      expect(pageIds(contributions)).toEqual([]);
      expect(contributions.contributions("core")).toHaveLength(1);

      coreDispose();
      expect(contributions.contributions()).toEqual([]);
    });

    it("each provider/runner bundle can be disposed without disturbing the others", () => {
      const contributions = new ContributionRegistry();
      const providers = activate(providersBundle, "providers", contributions);
      const runners = activate(runnersBundle, "runners", contributions);

      providers.dispose();
      expect(pageIds(contributions)).toEqual(["runners"]);
      expect(contributions.contributions("providers")).toEqual([]);

      // Re-enabling providers must not resurrect or duplicate the runner page.
      const providersAgain = activate(
        providersBundle,
        "providers",
        contributions
      );
      expect(pageIds(contributions)).toEqual(["runners"]);

      runners.dispose();
      expect(pageIds(contributions)).toEqual([]);

      providersAgain.dispose();
      expect(contributions.contributions()).toEqual([]);
    });
  });

  describe("contract round-trip for AI contribution kinds", () => {
    function fixture(): {
      base: BundleContext;
      catalog: ContributionRegistry;
      effects: Array<() => void>;
    } {
      const bus = new EventBus();
      const catalog = new ContributionRegistry(bus);
      const effects: Array<() => void> = [];
      const base = {
        bus,
        registry: {} as any,
        tools: { register: () => () => undefined },
        prompts: {
          section: () => () => undefined,
          addContext: () => () => undefined,
          variable: () => () => undefined,
        },
        skills: { registerProvider: () => () => undefined },
        plugins: { status: async () => [] },
        llm: { registerProvider: () => () => undefined },
        effect: (disposer: () => void) => effects.push(disposer),
      } as unknown as BundleContext;
      return { base, catalog, effects };
    }

    it("registers the modelProvider, agentRunner, and usageWidget kinds as open kinds", () => {
      const { base, catalog } = fixture();
      const context = createPluginContext(base, catalog, "ai-plugin");

      for (const kind of Object.values(AI_CONTRIBUTION_KINDS)) {
        expect(context.kinds.has(kind)).toBe(true);
        expect(context.kinds.resolve(kind)).toMatchObject({
          kind,
          base: false,
        });
      }
    });

    it("round-trips every AI kind through the catalog byKind map and disposers", () => {
      const { base, catalog, effects } = fixture();
      const context = createPluginContext(base, catalog, "ai-plugin");

      context.registerContribution!({
        kind: AI_CONTRIBUTION_KINDS.modelProvider,
        id: "deepseek",
        label: "DeepSeek",
        models: ["deepseek-chat"],
      } as never);
      context.registerContribution!({
        kind: AI_CONTRIBUTION_KINDS.agentRunner,
        id: "local-runner",
        label: "Local runner",
        capabilities: ["tools"],
      } as never);
      context.registerContribution!({
        kind: AI_CONTRIBUTION_KINDS.usageWidget,
        id: "spend-widget",
        label: "Spend",
      } as never);

      const snapshot = catalog.catalog();
      expect(snapshot.byKind[AI_CONTRIBUTION_KINDS.modelProvider]).toHaveLength(1);
      expect(snapshot.byKind[AI_CONTRIBUTION_KINDS.agentRunner]).toHaveLength(1);
      expect(snapshot.byKind[AI_CONTRIBUTION_KINDS.usageWidget]).toHaveLength(1);
      expect(snapshot.byKind[AI_CONTRIBUTION_KINDS.modelProvider][0]).toMatchObject(
        {
          kind: "modelProvider",
          id: "deepseek",
          pluginId: "ai-plugin",
          models: ["deepseek-chat"],
        }
      );

      expect(
        catalog.catalogOfKind(snapshot, AI_CONTRIBUTION_KINDS.agentRunner)
      ).toEqual(
        catalog.contributionsOfKind(AI_CONTRIBUTION_KINDS.agentRunner)
      );
      expect(
        catalog.contributionsOfKind(AI_CONTRIBUTION_KINDS.usageWidget)[0]
      ).toMatchObject({ id: "spend-widget", pluginId: "ai-plugin" });

      for (const dispose of effects.splice(0).reverse()) dispose();
      expect(catalog.contributions()).toEqual([]);
      expect(catalog.catalog().byKind).toEqual({});
    });
  });

  describe("ai bundle cost composability", () => {
    const ORIGINAL = process.env.HARNESS__AI__COST;

    afterEach(() => {
      if (ORIGINAL === undefined) delete process.env.HARNESS__AI__COST;
      else process.env.HARNESS__AI__COST = ORIGINAL;
      resetService("harness-ai-routing");
      resetService("harness-cost");
    });

    it("mounts cost by default but runs routing with cost disabled", async () => {
      resetService("harness-ai-routing");
      resetService("harness-cost");

      const bus = new EventBus();
      const effects: Array<() => void> = [];
      aiBundle.register({
        bus,
        sessions: { append: vi.fn(async () => undefined) },
        context: new Context(),
        effect: (disposer: () => void) => effects.push(disposer),
      } as unknown as BundleContext);

      await bus.dispatch(SESSION_EVENT_CHANNEL, aiEvent());
      await nextTick();
      expect(Service.get<CostService>("harness-cost").rows()).toHaveLength(1);

      for (const dispose of effects.splice(0).reverse()) dispose();

      process.env.HARNESS__AI__COST = "false";
      resetService("harness-ai-routing");
      resetService("harness-cost");

      const bus2 = new EventBus();
      const effects2: Array<() => void> = [];
      aiBundle.register({
        bus: bus2,
        sessions: { append: vi.fn(async () => undefined) },
        context: new Context(),
        effect: (disposer: () => void) => effects2.push(disposer),
      } as unknown as BundleContext);

      await bus2.dispatch(SESSION_EVENT_CHANNEL, aiEvent());
      await nextTick();
      expect(Service.get<CostService>("harness-cost").rows()).toHaveLength(0);

      const routing = Service.get<LlmRoutingService>("harness-ai-routing");
      routing.setGlobalPolicy({
        primary: { provider: "fake", model: "fake-model" },
      });
      expect(routing.resolve("primary")).toMatchObject({
        provider: "fake",
        model: "fake-model",
      });

      for (const dispose of effects2.splice(0).reverse()) dispose();
    });
  });

  describe("catalog pricing wiring", () => {
    const ORIGINAL = process.env.HARNESS__AI__COST;

    afterEach(() => {
      if (ORIGINAL === undefined) delete process.env.HARNESS__AI__COST;
      else process.env.HARNESS__AI__COST = ORIGINAL;
      resetService("harness-ai-routing");
      resetService("harness-cost");
    });

    function mount(llm: LlmSelector): {
      bus: EventBus;
      effects: Array<() => void>;
    } {
      const bus = new EventBus();
      const effects: Array<() => void> = [];
      aiBundle.register({
        bus,
        sessions: { append: vi.fn(async () => undefined) },
        context: new Context(),
        llm,
        effect: (disposer: () => void) => effects.push(disposer),
      } as unknown as BundleContext);
      return { bus, effects };
    }

    function unmount(effects: Array<() => void>): void {
      for (const dispose of effects.splice(0).reverse()) dispose();
    }

    it("registers the built-in price for every current catalog model on deepseek", () => {
      delete process.env.HARNESS__AI__COST;
      resetService("harness-ai-routing");
      resetService("harness-cost");
      const { effects } = mount(new LlmSelector());
      try {
        const cost = Service.get<CostService>("harness-cost");
        for (const model of LLM_MODEL_CATALOG) {
          expect(cost.priceFor("deepseek", model.id)).toEqual(
            BUILTIN_MODEL_PRICING[priceKey("deepseek", model.id)]
          );
        }
      } finally {
        unmount(effects);
      }
    });

    it("keeps the built-in price behind a price typed before the bundle started", () => {
      delete process.env.HARNESS__AI__COST;
      resetService("harness-ai-routing");
      resetService("harness-cost");
      const cost = Service.get<CostService>("harness-cost");
      const typed = { inputPerMillion: 2, outputPerMillion: 8, currency: "USD" };
      cost.setModelPrices("typed", "openai", { "gpt-5-mini": typed });
      const { effects } = mount(new LlmSelector());
      try {
        expect(cost.priceFor("openai", "gpt-5-mini")).toEqual(typed);
        cost.setModelPrices("typed", "openai");
        expect(cost.priceFor("openai", "gpt-5-mini")).toEqual(
          BUILTIN_MODEL_PRICING[priceKey("openai", "gpt-5-mini")]
        );
      } finally {
        unmount(effects);
      }
    });

    it("records a priced cost row for every current catalog model", async () => {
      delete process.env.HARNESS__AI__COST;
      resetService("harness-ai-routing");
      resetService("harness-cost");
      const { bus, effects } = mount(new LlmSelector());
      try {
        for (const model of LLM_MODEL_CATALOG) {
          await bus.dispatch(SESSION_EVENT_CHANNEL, {
            type: "assistant/message",
            sessionId: "session-cost",
            payload: {
              provider: "deepseek",
              message: {
                id: `msg-${model.id}`,
                role: "assistant",
                content: "hi",
                model: model.id,
              },
              usage: { inputTokens: 1000, outputTokens: 500 },
            },
          });
        }
        await nextTick();
        const cost = Service.get<CostService>("harness-cost");
        const rows = cost.rows("session-cost");
        expect(rows).toHaveLength(LLM_MODEL_CATALOG.length);
        for (const model of LLM_MODEL_CATALOG) {
          const row = rows.find((entry) => entry.model === model.id);
          expect(row).toBeDefined();
          expect(row?.provider).toBe("deepseek");
          expect(row?.inputTokens).toBe(1000);
          expect(row?.outputTokens).toBe(500);
          expect(row?.priceKnown).toBe(true);
          expect(row?.totalCost).toBeGreaterThan(0);
        }
      } finally {
        unmount(effects);
      }
    });

    it("fails loud with ConfigurationError when a catalog model lacks built-in pricing", () => {
      delete process.env.HARNESS__AI__COST;
      resetService("harness-ai-routing");
      resetService("harness-cost");
      const key = priceKey("deepseek", "deepseek-flash");
      const saved = BUILTIN_MODEL_PRICING[key];
      delete BUILTIN_MODEL_PRICING[key];
      try {
        let failure: unknown;
        try {
          mount({
            providers: () => [
              {
                id: "deepseek",
                models: LLM_MODEL_CATALOG.map((model) => model.id),
              },
            ],
          } as unknown as LlmSelector);
        } catch (error) {
          failure = error;
        }
        expect(failure).toBeInstanceOf(HarnessError);
        expect((failure as HarnessError).code).toBe(500);
        expect(String((failure as Error).message)).toContain(
          "ConfigurationError"
        );
        expect(String((failure as Error).message)).toContain("deepseek-flash");
      } finally {
        BUILTIN_MODEL_PRICING[key] = saved;
      }
    });
  });

});
