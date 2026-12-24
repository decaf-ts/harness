/**
 * @module harness/tests/integration/server/audit-inbox-generated-routes.test
 * @summary F1 regression for SAA-3377: `createHarnessServerModule` must keep
 * the audit and inbox projection models in the persistence adapter while
 * suppressing their generated for-nest CRUD controllers, so
 * `/harness-audit-entries*` and `/harness-inbox-items*` are absent while the
 * hand-written `/audit` and `/inbox` controllers stay mounted.
 *
 * A full `NestFactory.create` boot with audit+inbox enabled currently aborts in
 * `NestFactory.create` (the known baseline harness loader/boot issue; the Nest
 * exception zone calls `process.exit(1)` before the module surfaces). This test
 * therefore asserts the generated module surface directly, which is the exact
 * source of the HTTP route table: controllers with no generated controller for
 * those models means no `harness-audit-entries*`/`harness-inbox-items*` route
 * can resolve (404), while `AuditController`/`InboxController` are mounted.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { DecafCoreModule, getModuleFor } from "@decaf-ts/for-nest";
import { PATH_METADATA } from "@nestjs/common/constants";
import { AuditEntry } from "../../../plugins/audit/src/models/audit-entry.model.js";
import { InboxItem } from "../../../plugins/inbox/src/models/inbox-item.model.js";
import { AuditController } from "../../../plugins/audit/src/http/AuditController.js";
import { InboxController } from "../../../plugins/inbox/src/http/InboxController.js";
import { Session } from "../../../src/shared/session/models.js";
import { registerAdapterModel } from "../../../src/backend/plugins/PluginLoaderService.js";
import { createHarnessServerModule } from "../../../src/backend/server/module.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ALIAS = `audit-inbox-routes-${randomUUID()}`;

interface GeneratedController {
  name: string;
}

interface DynamicModuleLike {
  module?: { name?: string };
  controllers?: GeneratedController[];
}

let flavour: string;

function routePaths(controllers: GeneratedController[]): unknown[] {
  return controllers.map((controller) =>
    Reflect.getMetadata(PATH_METADATA, controller)
  );
}

beforeAll(async () => {
  const decaf = {
    conf: [[RamAdapter, { user: "harness" }, ALIAS]],
    alias: ALIAS,
    autoControllers: false,
    autoServices: false,
    aggregations: false,
  } as any;
  const clients = await DecafCoreModule.bootPersistence(decaf);
  const adapter = clients[0] as any;
  flavour = adapter.flavour;
  for (const model of [Session, AuditEntry, InboxItem]) {
    registerAdapterModel(adapter.alias, model as any);
  }
});

afterAll(() => {
  Adapter.unregister(flavour);
});

describe("audit and inbox generated-route suppression (F1)", () => {
  it("keeps both models registered for persistence", () => {
    const modelNames = Adapter.models(flavour).map((model) => model.name);

    expect(modelNames).toEqual(
      expect.arrayContaining(["AuditEntry", "InboxItem"])
    );
  });

  it("generates no CRUD controller for the append-only Session log, AuditEntry, or InboxItem", () => {
    const module = createHarnessServerModule({
      decaf: {
        conf: [[RamAdapter, { user: "harness" }, ALIAS]],
        alias: ALIAS,
        autoControllers: false,
        autoServices: false,
        aggregations: false,
      } as any,
      flavour,
      includeWeb: false,
      extraControllers: [AuditController, InboxController],
    });

    const generated = module.imports.flatMap(
      (entry) => (entry as DynamicModuleLike).controllers ?? []
    );
    const names = generated.map((controller) => controller.name);

    // Session is an append-only server log: the generated CRUD surface is
    // suppressed in favour of the hand-written /sessions controller, so no
    // registered model in this fixture yields a generated controller.
    expect(names).not.toContain("DynamicSessionController");
    expect(names).not.toContain("DynamicAuditEntryController");
    expect(names).not.toContain("DynamicInboxItemController");
    expect(names).toEqual([]);

    const paths = routePaths(generated);
    expect(paths).not.toContain("harness-audit-entries");
    expect(paths).not.toContain("harness-inbox-items");
  });

  it("still mounts the hand-written /sessions, /audit, and /inbox controllers", () => {
    const module = createHarnessServerModule({
      decaf: {
        conf: [[RamAdapter, { user: "harness" }, ALIAS]],
        alias: ALIAS,
        autoControllers: false,
        autoServices: false,
        aggregations: false,
      } as any,
      flavour,
      includeWeb: false,
      extraControllers: [AuditController, InboxController],
    });

    const topLevel = (module.controllers ?? []) as GeneratedController[];
    const paths = routePaths(topLevel);

    expect(paths).toContain("sessions");
    expect(paths).toContain("audit");
    expect(paths).toContain("inbox");
  });

  it("shows the pre-fix exposure would generate the two CRUD routes (negative control)", () => {
    // Pre-fix behaviour: `forRoot` was called without the per-model false
    // overrides, so the default `isExposed` check generated one controller per
    // registered model.
    const oldModule = getModuleFor(flavour).forRoot(flavour, {
      autoServices: false,
      aggregations: false,
    }) as DynamicModuleLike;

    const oldControllers = oldModule.controllers ?? [];
    const oldNames = oldControllers.map((controller) => controller.name);

    expect(oldNames).toContain("DynamicAuditEntryController");
    expect(oldNames).toContain("DynamicInboxItemController");
    expect(routePaths(oldControllers)).toEqual(
      expect.arrayContaining(["harness-audit-entries", "harness-inbox-items"])
    );
  });
});
