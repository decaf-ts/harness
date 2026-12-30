/**
 * @module harness-audit/tests/unit/audit-bundle.test
 * @summary Unit coverage for the audit bundle: model, ten event channels,
 * `/audit` page, `audit.badge` rail status item, controller, and full teardown.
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

import "../../src/services/AuditProjectionService.js";
import {
  AUDIT_PAGE_ID,
  AUDIT_STATUS_ID,
  auditBundle,
  bundles,
} from "../../src/bundle.js";
import { AuditController } from "../../src/http/AuditController.js";
import { AuditEntry } from "../../src/models/audit-entry.model.js";
import { AuditError } from "../../src/errors.js";

const AUDIT_CHANNELS = [
  "session/event",
  "workflow/run",
  "team/task/change",
  "plugin.catalog",
  "workspace/registry",
  "ai/fallback",
  "permission-presets/changed",
  "skills/change",
  "system-prompt/change",
  "goal/changed",
];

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
    pluginId: "audit",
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

describe("audit bundle", () => {
  it("identifies itself with the stable plugin id", () => {
    expect(auditBundle.name).toBe("audit");
    expect(bundles).toEqual([auditBundle]);
    expect(AUDIT_PAGE_ID).toBe("audit");
    expect(AUDIT_STATUS_ID).toBe("audit.badge");
  });

  it("registers the model, all event channels, page, status item, and controller", () => {
    const ctx = makeContext();

    auditBundle.register(ctx);

    expect(ctx.models).toContain(AuditEntry);
    for (const channel of AUDIT_CHANNELS) {
      expect(ctx.bus!.count(channel)).toBe(1);
    }

    const page = ctx.registered.find((c) => c.kind === "page");
    expect(page).toMatchObject({
      kind: "page",
      id: AUDIT_PAGE_ID,
      path: "/audit",
      title: "Audit",
      component: "HarnessAuditPage",
      order: 46,
    });

    const statusItem = ctx.registered.find((c) => c.kind === "statusItem");
    expect(statusItem).toMatchObject({
      kind: "statusItem",
      id: AUDIT_STATUS_ID,
      order: 46,
      data: {
        title: "Audit",
        severity: "info",
        path: "/audit",
        badgeSource: "/audit/count",
        badgeField: "total",
      },
    });

    expect(ctx.controllers).toContain(AuditController);
  });

  it("unwinds every registration when disabled", () => {
    const ctx = makeContext();

    auditBundle.register(ctx);
    expect(ctx.effects.length).toBeGreaterThan(0);

    disable(ctx);

    expect(ctx.models).toHaveLength(0);
    expect(ctx.registered).toHaveLength(0);
    expect(ctx.controllers).toHaveLength(0);
    for (const channel of AUDIT_CHANNELS) {
      expect(ctx.bus!.count(channel)).toBe(0);
    }
  });

  it("requires a registerModel-capable context", () => {
    const ctx = makeContext({ model: false });

    expect(() => auditBundle.register(ctx)).toThrow(AuditError);
    expect(ctx.registered).toHaveLength(0);
  });

  it("requires the harness event bus", () => {
    const ctx = makeContext({ bus: false });

    expect(() => auditBundle.register(ctx)).toThrow(AuditError);
    expect(ctx.registered).toHaveLength(0);
  });
});
