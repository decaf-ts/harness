import { describe, expect, vi } from "vitest";
vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property: string,
    descriptor: PropertyDescriptor
  ) => descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Post: () => methodDecorator(),
    HttpCode: () => methodDecorator(),
    Put: () => methodDecorator(),
    Delete: () => methodDecorator(),
    Param: () => () => undefined,
    Body: () => () => undefined,
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
  expose: () => () => undefined,
}));

import "reflect-metadata";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import {
  bundles,
  cliBundle,
  providersBundle,
} from "../../src/index.js";
import { CustomProvider } from "../../src/shared/models/CustomProvider";
import { ProviderDefault } from "../../src/shared/models/ProviderDefault";
import { ProvidersController } from "../../src/backend/http/ProvidersController";
import {
  FakeBus,
  FakeSessions,
  bootRam,
  resetProviderPersistenceCaches,
} from "./support";

class FakeLlm {
  providersCatalog = new Map<string, Record<string, any>>();
  store?: {
    load(): Promise<{ provider: string; model: string } | undefined>;
    save(selection: { provider: string; model: string } | undefined): Promise<void>;
  };
  snapshot?: { provider: string; model: string };

  providers(): Array<Record<string, any>> {
    return [...this.providersCatalog.values()];
  }

  addProvider(contribution: Record<string, any>): () => void {
    this.providersCatalog.set(contribution.id, contribution);
    return () => {
      this.providersCatalog.delete(contribution.id);
    };
  }

  registerProvider(contribution: Record<string, any>): () => void {
    return this.addProvider(contribution);
  }

  setProviderOverride(): void {
    // no-op for the backend wiring test
  }

  clearProviderOverride(): void {
    // no-op for the backend wiring test
  }

  setDefaultSelectionStore(
    store?: {
      load(): Promise<{ provider: string; model: string } | undefined>;
      save(selection: { provider: string; model: string } | undefined): Promise<void>;
    }
  ): void {
    this.store = store;
  }

  async loadDefaultSelection(): Promise<
    { provider: string; model: string } | undefined
  > {
    const stored = await this.store?.load();
    this.snapshot = stored ? { ...stored } : undefined;
    return this.snapshot;
  }

  get defaultSelectionSnapshot():
    | { provider: string; model: string }
    | undefined {
    return this.snapshot ? { ...this.snapshot } : undefined;
  }
}

interface FakeContext {
  pluginId: string;
  bus?: FakeBus;
  sessions?: FakeSessions;
  llm?: FakeLlm;
  context?: unknown;
  models: unknown[];
  controllers: unknown[];
  effects: Array<() => void>;
  registerModel?(model: unknown): () => void;
  registerController?(controller: unknown): () => void;
  effect(disposer: () => void): void;
}

function makeContext(
  options: { backend?: boolean; withLlm?: boolean } = {}
): FakeContext {
  const { backend = false, withLlm = true } = options;
  const models: unknown[] = [];
  const controllers: unknown[] = [];
  const effects: Array<() => void> = [];

  const ctx: FakeContext = {
    pluginId: "providers",
    bus: new FakeBus(),
    sessions: new FakeSessions(),
    models,
    controllers,
    effects,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
  };
  if (withLlm) ctx.llm = new FakeLlm();
  if (backend) {
    ctx.registerModel = (model) => {
      models.push(model);
      return () => {
        const index = models.indexOf(model);
        if (index >= 0) models.splice(index, 1);
      };
    };
    ctx.registerController = (controller) => {
      controllers.push(controller);
      return () => {
        const index = controllers.indexOf(controller);
        if (index >= 0) controllers.splice(index, 1);
      };
    };
  }
  return ctx;
}

function disable(ctx: FakeContext): void {
  for (const disposer of [...ctx.effects].reverse()) disposer();
  ctx.effects.length = 0;
}

describe("providers plugin bundle", () => {
  it("identifies itself and exports the providers bundle, then the one of the CLIs", () => {
    expect(providersBundle.name).toBe("providers");
    expect(bundles).toEqual([providersBundle, cliBundle]);
  });

  it("does nothing on a context with no server surface", () => {
    const ctx = makeContext();

    expect(providersBundle.register(ctx as never)).toBeUndefined();
    expect(ctx.effects).toEqual([]);
  });

  it("registers the backend models, controller, and lifecycle when the server surface exists", async () => {
    const { adapter, alias } = await bootRam();
    try {
      const ctx = makeContext({ backend: true });

      await providersBundle.register(ctx as never);

      expect(ctx.models).toEqual([CustomProvider, ProviderDefault]);
      expect(ctx.controllers).toEqual([ProvidersController]);
      expect(ctx.effects.length).toBeGreaterThan(0);
      expect(ctx.llm!.store).toBeDefined();

      disable(ctx);
      expect(ctx.models).toEqual([]);
      expect(ctx.controllers).toEqual([]);
      expect(ctx.llm!.store).toBeUndefined();
    } finally {
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetProviderPersistenceCaches();
    }
  });

  it("keeps the plugin manifest at apiVersion 2 with no new contribution kind or as-graph edge", () => {
    const manifest = JSON.parse(
      readFileSync(join(__dirname, "../../package.json"), "utf8")
    );

    expect(manifest.decaf.plugin.apiVersion).toBe(2);
    expect(manifest.decaf.plugin.id).toBe("providers");
    expect([...manifest.decaf.plugin.capabilities].sort()).toEqual([
      "controllers",
      "events",
      "llm",
      "models",
      "services",
    ]);
    expect(manifest.dependencies).not.toHaveProperty("@decaf-ts/as-graph");
    expect(manifest.devDependencies ?? {}).not.toHaveProperty(
      "@decaf-ts/as-graph"
    );
  });
});
