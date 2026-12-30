/**
 * @module harness-inbox/tests/unit/inbox-bundle.test
 * @summary Unit coverage for the inbox bundle: model, event subscriptions,
 * `/inbox` page, `inbox.badge` rail status item, controller, and full teardown.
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
    Post: () => methodDecorator(),
    Query: () => () => undefined,
    Param: () => () => undefined,
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
}));

import "../../src/services/InboxProjectionService.js";
import {
  INBOX_PAGE_ID,
  INBOX_STATUS_ID,
  bundles,
  inboxBundle,
} from "../../src/bundle.js";
import { InboxController } from "../../src/http/InboxController.js";
import { InboxItem } from "../../src/models/inbox-item.model.js";
import { InboxError } from "../../src/errors.js";

class FakeBus {
  readonly handlers = new Map<string, Array<(payload: unknown) => unknown>>();

  register(
    event: string,
    _mode: string,
    handler: (payload: unknown) => unknown
  ): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const current = this.handlers.get(event) ?? [];
      const index = current.indexOf(handler);
      if (index >= 0) current.splice(index, 1);
    };
  }

  count(event: string): number {
    return (this.handlers.get(event) ?? []).length;
  }
}

interface FakeContext {
  pluginId: string;
  bus?: FakeBus;
  models: unknown[];
  registered: Array<Record<string, any>>;
  controllers: unknown[];
  effects: Array<() => void>;
  registerModel?(model: unknown): () => void;
  registerPage?(contribution: Record<string, any>): () => void;
  registerContribution?(contribution: Record<string, any>): () => void;
  registerController?(controller: unknown): () => void;
  effect(disposer: () => void): void;
}

function makeContext(
  options: { model?: boolean; bus?: boolean; controller?: boolean } = {}
): FakeContext {
  const { model = true, bus = true, controller = true } = options;
  const models: unknown[] = [];
  const registered: Array<Record<string, any>> = [];
  const controllers: unknown[] = [];
  const effects: Array<() => void> = [];

  const ctx: FakeContext = {
    pluginId: "inbox",
    bus: bus ? new FakeBus() : undefined,
    models,
    registered,
    controllers,
    effects,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
  };

  if (model) {
    ctx.registerModel = (value) => {
      models.push(value);
      return () => {
        const index = models.indexOf(value);
        if (index >= 0) models.splice(index, 1);
      };
    };
  }
  const register = (contribution: Record<string, any>): (() => void) => {
    registered.push(contribution);
    return () => {
      const index = registered.indexOf(contribution);
      if (index >= 0) registered.splice(index, 1);
    };
  };
  ctx.registerPage = register;
  ctx.registerContribution = register;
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

describe("inbox bundle", () => {
  it("identifies itself with the stable plugin id", () => {
    expect(inboxBundle.name).toBe("inbox");
    expect(bundles).toEqual([inboxBundle]);
    expect(INBOX_PAGE_ID).toBe("inbox");
    expect(INBOX_STATUS_ID).toBe("inbox.badge");
  });

  it("registers the model, event channels, page, status item, and controller", () => {
    const ctx = makeContext();

    inboxBundle.register(ctx);

    expect(ctx.models).toContain(InboxItem);
    expect(ctx.bus!.count("session/event")).toBe(1);
    expect(ctx.bus!.count("workflow/run")).toBe(1);
    expect(ctx.bus!.count("team/task/change")).toBe(1);

    const page = ctx.registered.find((c) => c.kind === "page");
    expect(page).toMatchObject({
      kind: "page",
      id: INBOX_PAGE_ID,
      path: "/inbox",
      title: "Inbox",
      component: "HarnessInboxPage",
      order: 45,
    });

    const statusItem = ctx.registered.find((c) => c.kind === "statusItem");
    expect(statusItem).toMatchObject({
      kind: "statusItem",
      id: INBOX_STATUS_ID,
      order: 45,
      data: {
        title: "Inbox",
        severity: "info",
        path: "/inbox",
        badgeSource: "/inbox/badge",
        badgeField: "unread",
      },
    });

    expect(ctx.controllers).toContain(InboxController);
  });

  it("unwinds every registration when disabled", () => {
    const ctx = makeContext();

    inboxBundle.register(ctx);
    expect(ctx.effects.length).toBeGreaterThan(0);

    disable(ctx);

    expect(ctx.models).toHaveLength(0);
    expect(ctx.registered).toHaveLength(0);
    expect(ctx.controllers).toHaveLength(0);
    expect(ctx.bus!.count("session/event")).toBe(0);
    expect(ctx.bus!.count("workflow/run")).toBe(0);
    expect(ctx.bus!.count("team/task/change")).toBe(0);
  });

  it("requires a registerModel-capable context", () => {
    const ctx = makeContext({ model: false });

    expect(() => inboxBundle.register(ctx)).toThrow(InboxError);
    expect(ctx.registered).toHaveLength(0);
  });

  it("requires the harness event bus", () => {
    const ctx = makeContext({ bus: false });

    expect(() => inboxBundle.register(ctx)).toThrow(InboxError);
    expect(ctx.registered).toHaveLength(0);
  });
});
