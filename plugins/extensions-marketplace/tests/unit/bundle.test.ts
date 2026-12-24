/**
 * @module harness-extensions-marketplace/tests/unit/bundle.test
 * @summary Unit coverage for the marketplace bundle: it contributes exactly the
 * `/extensions` page and the catalog controller, unwinds both when disabled, and
 * never adds a raw REST install route.
 */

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
    Query: () => () => undefined,
    Param: () => () => undefined,
    Post: () => methodDecorator(),
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
}));

import {
  MARKETPLACE_PAGE_ID,
  bundles,
  marketplaceBundle,
} from "../../src/bundle.js";
import { MarketplaceController } from "../../src/http/MarketplaceController.js";
import { MarketplaceError } from "../../src/errors.js";

interface FakeContext {
  pluginId: string;
  pages: Array<Record<string, any>>;
  registeredContributions: Array<Record<string, any>>;
  controllers: unknown[];
  effects: Array<() => void>;
  registerPage?(contribution: Record<string, any>): () => void;
  registerContribution?(contribution: Record<string, any>): () => void;
  registerController?(controller: unknown): () => void;
  contributions?: {
    register(
      contribution: Record<string, any>,
      options?: { pluginId?: string }
    ): () => void;
  };
  effect(disposer: () => void): void;
}

function makeContext(
  options: {
    useRegisterPage?: boolean;
    useRegisterContribution?: boolean;
    useContributions?: boolean;
    controller?: boolean;
  } = {}
): FakeContext {
  const {
    useRegisterPage = true,
    useRegisterContribution = false,
    useContributions = false,
    controller = true,
  } = options;
  const pages: Array<Record<string, any>> = [];
  const registeredContributions: Array<Record<string, any>> = [];
  const controllers: unknown[] = [];
  const effects: Array<() => void> = [];

  const ctx: FakeContext = {
    pluginId: "extensions.marketplace",
    pages,
    registeredContributions,
    controllers,
    effects,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
  };

  if (useRegisterPage) {
    ctx.registerPage = (contribution) => {
      pages.push(contribution);
      return () => {
        const index = pages.indexOf(contribution);
        if (index >= 0) pages.splice(index, 1);
      };
    };
  }
  if (useRegisterContribution) {
    ctx.registerContribution = (contribution) => {
      registeredContributions.push(contribution);
      return () => {
        const index = registeredContributions.indexOf(contribution);
        if (index >= 0) registeredContributions.splice(index, 1);
      };
    };
  }
  if (useContributions) {
    ctx.contributions = {
      register(contribution) {
        registeredContributions.push(contribution);
        return () => {
          const index = registeredContributions.indexOf(contribution);
          if (index >= 0) registeredContributions.splice(index, 1);
        };
      },
    };
  }
  if (controller) {
    ctx.registerController = (value) => {
      controllers.push(value);
      return () => {
        const index = controllers.indexOf(value);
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

describe("extensions marketplace bundle", () => {
  it("identifies itself with the stable plugin id", () => {
    expect(marketplaceBundle.name).toBe("extensions.marketplace");
    expect(bundles).toEqual([marketplaceBundle]);
    expect(MARKETPLACE_PAGE_ID).toBe("extensions.marketplace");
  });

  it("contributes the /extensions page and mounts the marketplace controller", () => {
    const ctx = makeContext();

    marketplaceBundle.register(ctx);

    expect(ctx.pages).toHaveLength(1);
    expect(ctx.pages[0]).toMatchObject({
      kind: "page",
      id: MARKETPLACE_PAGE_ID,
      path: "/extensions",
      title: "Extensions",
      component: "HarnessExtensionsMarketplace",
      order: 60,
    });
    expect(ctx.controllers).toContain(MarketplaceController);
    expect(ctx.effects.length).toBeGreaterThanOrEqual(2);
  });

  it("falls back to registerContribution when a page surface is missing", () => {
    const ctx = makeContext({ useRegisterPage: false, useRegisterContribution: true });

    marketplaceBundle.register(ctx);

    expect(ctx.registeredContributions).toHaveLength(1);
    expect(ctx.registeredContributions[0]).toMatchObject({
      kind: "page",
      id: MARKETPLACE_PAGE_ID,
      path: "/extensions",
    });
  });

  it("falls back to the shared contributions registry", () => {
    const ctx = makeContext({
      useRegisterPage: false,
      useContributions: true,
      controller: false,
    });

    marketplaceBundle.register(ctx);

    expect(ctx.registeredContributions).toHaveLength(1);
    expect(ctx.registeredContributions[0].id).toBe(MARKETPLACE_PAGE_ID);
  });

  it("throws a marketplace error when the context cannot register contributions", () => {
    const ctx = makeContext({
      useRegisterPage: false,
      useRegisterContribution: false,
      useContributions: false,
      controller: false,
    });

    expect(() => marketplaceBundle.register(ctx)).toThrow(MarketplaceError);
    try {
      marketplaceBundle.register(ctx);
    } catch (error) {
      expect(error).toBeInstanceOf(MarketplaceError);
      expect((error as MarketplaceError).code).toBe(500);
    }
  });

  it("unwinds exactly its page and controller when disabled", () => {
    const ctx = makeContext();

    marketplaceBundle.register(ctx);
    expect(ctx.pages).toHaveLength(1);
    expect(ctx.controllers).toHaveLength(1);

    disable(ctx);

    expect(ctx.pages).toHaveLength(0);
    expect(ctx.controllers).toHaveLength(0);
    expect(ctx.effects).toHaveLength(0);
  });

  it("leaves only the core installed-list concept when never registered", () => {
    const ctx = makeContext();

    expect(ctx.pages).toHaveLength(0);
    expect(ctx.controllers).toHaveLength(0);
  });

  it("adds no raw install REST route", () => {
    const methods = Object.getOwnPropertyNames(MarketplaceController.prototype);

    expect(methods.some((method) => /install/i.test(method))).toBe(false);
    expect(methods).toEqual(expect.arrayContaining(["catalog", "catalogEntry"]));
  });
});
