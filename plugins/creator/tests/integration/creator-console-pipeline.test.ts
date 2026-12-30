/**
 * @module harness-creator/tests/integration/creator-console-pipeline.test
 * @summary Integration coverage for the SAA-3351 creator console pipeline. Boots
 * the real `CreatorPipelineService` on a fresh RAM adapter with a fake plugin
 * loader, then drives request -> plan -> build -> preview/diff -> approve ->
 * apply -> rollback over both the service and the Nest controller surface.
 *
 * The fake loader copies package directories into an isolated install root so
 * install / remove / snapshot-restore behave like the harness loader without a
 * live network, registry, or provider call.
 */

import { describe, expect, vi } from "vitest";
vi.mock("@decaf-ts/for-nest", () => ({ expose: () => () => undefined }));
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
    Delete: () => methodDecorator(),
    Body: () => () => undefined,
    Param: () => () => undefined,
    Headers: () => () => undefined,
    Res: () => () => undefined,
  };
});

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "../../src/backend/console/CreatorPipelineService.js";
import {
  CreatorApprovalRequiredError,
  CreatorApprovalUnauthorizedError,
  CreatorPipelineError,
  CreatorRequestNotFoundError,
  CreatorSandboxError,
  CreatorStageError,
} from "../../src/backend/console/errors.js";
import { REDACTED } from "../../src/backend/console/redaction.js";
import { normalizeRegistry } from "../../src/backend/console/planner.js";
import { CreatorRequest } from "../../src/backend/models/CreatorRequest.js";
import { CreatorRequestsController } from "../../src/backend/console/http/CreatorRequestsController.js";
import type {
  CreatorPluginOperations,
  CreatorPluginStatus,
} from "../../src/backend/console/types.js";

interface InstalledRecord {
  name: string;
  version: string;
  directory: string;
  bundles: string[];
  capabilities: string[];
  enabled: boolean;
}

function statusOf(record: InstalledRecord): CreatorPluginStatus {
  return {
    name: record.name,
    version: record.version,
    directory: record.directory,
    bundles: [...record.bundles],
    enabled: record.enabled,
  };
}

/**
 * In-memory stand-in for the harness plugin loader. It treats the directory it
 * is handed as the package source, copies it into its own install root, and
 * tracks enabled state; no network or registry access happens.
 */
class FakePluginLoader implements CreatorPluginOperations {
  readonly root: string;
  readonly records = new Map<string, InstalledRecord>();
  installCalls = 0;
  removeCalls = 0;
  private seq = 0;
  private installError?: Error;
  private installFailuresRemaining = 0;
  private removeError?: Error;
  private removeFailuresRemaining = 0;

  constructor(root: string) {
    this.root = root;
  }

  failInstall(error: Error, times = 1): void {
    this.installError = error;
    this.installFailuresRemaining = times;
  }

  failRemove(error: Error, times = 1): void {
    this.removeError = error;
    this.removeFailuresRemaining = times;
  }

  async status(): Promise<CreatorPluginStatus[]> {
    return [...this.records.values()].map(statusOf);
  }

  async install(spec: string): Promise<CreatorPluginStatus> {
    this.installCalls += 1;
    if (this.installFailuresRemaining > 0) {
      this.installFailuresRemaining -= 1;
      throw this.installError ?? new Error("install failed");
    }
    const manifest = JSON.parse(
      await fs.readFile(join(spec, "package.json"), "utf8")
    ) as Record<string, any>;
    const plugin = manifest.decaf?.plugin ?? {};
    const bundles = Array.isArray(plugin.bundles)
      ? plugin.bundles
      : plugin.entry
        ? [plugin.entry]
        : [];
    const name = String(manifest.name);
    const existing = this.records.get(name);
    const directory = existing
      ? existing.directory
      : join(this.root, `${name.replace(/[@/]+/g, "_")}-${(this.seq += 1)}`);
    await fs.rm(directory, { recursive: true, force: true });
    await fs.cp(spec, directory, { recursive: true });
    const record: InstalledRecord = {
      name,
      version: String(manifest.version ?? "0.0.0"),
      directory,
      bundles,
      capabilities: [],
      enabled: existing?.enabled ?? false,
    };
    this.records.set(name, record);
    return statusOf(record);
  }

  async remove(name: string): Promise<CreatorPluginStatus> {
    this.removeCalls += 1;
    if (this.removeFailuresRemaining > 0) {
      this.removeFailuresRemaining -= 1;
      throw this.removeError ?? new Error("remove failed");
    }
    const record = this.records.get(name);
    if (!record) {
      throw new Error(`Plugin "${name}" is not installed`);
    }
    this.records.delete(name);
    await fs.rm(record.directory, { recursive: true, force: true });
    return statusOf(record);
  }

  async setEnabled(
    name: string,
    enabled: boolean
  ): Promise<CreatorPluginStatus> {
    const record = this.records.get(name);
    if (!record) {
      throw new Error(`Plugin "${name}" is not installed`);
    }
    record.enabled = enabled;
    return statusOf(record);
  }
}

interface CreatorHarness {
  pipeline: CreatorPipelineService;
  loader: FakePluginLoader;
  sandboxRoot: string;
  sourceRoot: string;
  alias: string;
  dispose(): Promise<void>;
}

async function bootHarness(
  prefix: string,
  environment: NodeJS.ProcessEnv = {}
): Promise<CreatorHarness> {
  const alias = `creator-console-${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);

  const sandboxRoot = await fs.mkdtemp(
    join(tmpdir(), `creator-console-${prefix}-`)
  );
  const sourceRoot = join(sandboxRoot, "sources");
  const installRoot = join(sandboxRoot, "installed");
  await fs.mkdir(sourceRoot, { recursive: true });
  await fs.mkdir(installRoot, { recursive: true });

  const loader = new FakePluginLoader(installRoot);
  const pipeline = Service.get<CreatorPipelineService>(
    CREATOR_PIPELINE_SERVICE_KEY
  );
  pipeline.reset();
  pipeline.configure({
    loader,
    environment,
    settings: {
      sandboxRoot,
      sourceRoots: sourceRoot,
      maxFiles: 500,
      maxFileBytes: 200_000,
      maxSnapshotBytes: 2_000_000,
    },
  });

  return {
    pipeline,
    loader,
    sandboxRoot,
    sourceRoot,
    alias,
    async dispose(): Promise<void> {
      pipeline.reset();
      Adapter.unregister(alias);
      await fs.rm(sandboxRoot, { recursive: true, force: true });
    },
  };
}

async function writeLocalPackage(
  sourceRoot: string,
  options: { name: string; version: string; marker: string }
): Promise<string> {
  const directory = join(
    sourceRoot,
    `${options.name.replace(/[@/]+/g, "_")}-${options.version}`
  );
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(
    join(directory, "package.json"),
    `${JSON.stringify(
      {
        name: options.name,
        version: options.version,
        type: "module",
        main: "./index.js",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: options.name.replace(/[@/]+/g, "-"),
            entry: "./index.js",
          },
        },
        marker: options.marker,
      },
      null,
      2
    )}\n`
  );
  await fs.writeFile(
    join(directory, "index.js"),
    [
      "export const bundles = [",
      `  { name: ${JSON.stringify(options.name)}, marker: ${JSON.stringify(
        options.marker
      )}, register() {} },`,
      "];",
      "",
    ].join("\n")
  );
  return directory;
}

async function writeSecretManifestPackage(
  sourceRoot: string,
  options: { name: string; entry?: string; bundles?: string[] }
): Promise<string> {
  const directory = join(sourceRoot, options.name);
  await fs.mkdir(directory, { recursive: true });
  const plugin: Record<string, unknown> = { apiVersion: 2 };
  if (options.entry) plugin.entry = options.entry;
  if (options.bundles) plugin.bundles = options.bundles;
  await fs.writeFile(
    join(directory, "package.json"),
    `${JSON.stringify(
      {
        name: options.name,
        version: "0.1.0",
        type: "module",
        decaf: { plugin },
      },
      null,
      2
    )}\n`
  );
  return directory;
}

async function readInstalledVersion(directory: string): Promise<string> {
  const manifest = JSON.parse(
    await fs.readFile(join(directory, "package.json"), "utf8")
  ) as Record<string, any>;
  return String(manifest.version);
}

async function createPlanned(
  pipeline: CreatorPipelineService,
  target = "acme-demo"
): Promise<string> {
  const created = await pipeline.create({
    prompt: `install the ${target} plugin`,
    action: "install",
    target,
  });
  expect(created.status).toBe("draft");
  const planned = await pipeline.plan(created.id);
  expect(planned.status).toBe("planned");
  return planned.id;
}

describe("creator console pipeline", () => {
  it("drives install request -> plan -> build -> approve -> apply -> rollback end to end", async () => {
    const harness = await bootHarness("install");
    try {
      const { pipeline, loader } = harness;

      const created = await pipeline.create({
        prompt: "install the acme-demo plugin",
        action: "install",
        target: "acme-demo",
      });
      expect(created.status).toBe("draft");
      expect(created.action).toBe("install");

      const planned = await pipeline.plan(created.id);
      expect(planned.status).toBe("planned");
      expect(planned.plan?.pluginName).toBe("acme-demo");
      expect(planned.plan?.action).toBe("install");
      expect(planned.plan?.steps.map((step) => step.id)).toContain("sandbox-build");

      const built = await pipeline.build(created.id);
      expect(built.status).toBe("preview");
      expect(built.preview?.fileCount).toBeGreaterThan(0);
      expect(built.preview?.baseState).toBe("not-installed");
      expect(built.diff?.added).toBeGreaterThan(0);
      expect(built.diff?.base).toBe("not-installed");

      const approved = await pipeline.approve(created.id, {
        approved: true,
        actor: "tester",
        note: "looks good",
      });
      expect(approved.status).toBe("approved");
      expect(approved.approval).toMatchObject({
        approved: true,
        actor: "tester",
      });

      const applied = await pipeline.apply(created.id);
      expect(applied.status).toBe("applied");
      expect(applied.apply?.action).toBe("install");
      expect(applied.apply?.noop).toBe(false);
      expect(applied.apply?.plugin?.enabled).toBe(false);
      expect(loader.installCalls).toBe(1);
      const installed = loader.records.get("acme-demo");
      expect(installed).toBeDefined();
      expect(installed?.enabled).toBe(false);

      const rolledBack = await pipeline.rollback(created.id);
      expect(rolledBack.status).toBe("rolled_back");
      expect(rolledBack.rollback?.action).toBe("install");
      expect(loader.records.has("acme-demo")).toBe(false);

      const audit: string[] = (await pipeline.auditTrail(created.id)).map(
        (event) => event.stage
      );
      expect(audit).toEqual(
        expect.arrayContaining([
          "create",
          "plan",
          "build",
          "approve",
          "apply",
          "rollback",
        ])
      );
    } finally {
      await harness.dispose();
    }
  });

  it("rejects apply before approval without installing", async () => {
    const harness = await bootHarness("no-approval");
    try {
      const { pipeline, loader } = harness;
      const planned = await pipeline.plan(
        (
          await pipeline.create({
            prompt: "install the gate-demo plugin",
            action: "install",
            target: "gate-demo",
          })
        ).id
      );
      const built = await pipeline.build(planned.id);
      expect(built.status).toBe("preview");
      expect(built.approval).toBeUndefined();

      const error = await pipeline.apply(planned.id).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorApprovalRequiredError);
      expect((error as CreatorPipelineError).code).toBe(403);
      expect(loader.installCalls).toBe(0);

      const unchanged = await pipeline.get(planned.id);
      expect(unchanged.status).toBe("preview");
      expect(unchanged.approval).toBeUndefined();
      expect(loader.installCalls).toBe(0);
    } finally {
      await harness.dispose();
    }
  });

  it("enforces the 403 approval gate when a status is approved without an approval", async () => {
    const harness = await bootHarness("approval-gate");
    try {
      const { pipeline, loader } = harness;
      const row = await pipeline.create({
        prompt: "install the gate-demo plugin",
        action: "install",
        target: "gate-demo",
      });
      await pipeline.plan(row.id);
      await pipeline.build(row.id);

      const repo = ModelService.forModel(CreatorRequest);
      const persisted = await repo.read(row.id);
      persisted.status = "approved";
      persisted.approval = undefined;
      await repo.update(persisted);

      const error = await pipeline.apply(row.id).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorApprovalRequiredError);
      expect((error as CreatorPipelineError).code).toBe(403);
      expect(loader.installCalls).toBe(0);
    } finally {
      await harness.dispose();
    }
  });

  it("makes apply and rollback idempotent", async () => {
    const harness = await bootHarness("idempotent");
    try {
      const { pipeline, loader } = harness;
      const id = await createPlanned(pipeline, "idem");
      await pipeline.build(id);
      await pipeline.approve(id, { approved: true, actor: "tester" });

      const first = await pipeline.apply(id);
      const second = await pipeline.apply(id);
      expect(second.status).toBe("applied");
      expect(second.apply?.idempotencyKey).toBe(first.apply?.idempotencyKey);
      expect(second.apply?.at).toBe(first.apply?.at);
      expect(loader.installCalls).toBe(1);

      const firstRollback = await pipeline.rollback(id);
      const secondRollback = await pipeline.rollback(id);
      expect(secondRollback.status).toBe("rolled_back");
      expect(secondRollback.rollback?.idempotencyKey).toBe(
        firstRollback.rollback?.idempotencyKey
      );
      expect(loader.removeCalls).toBe(1);
    } finally {
      await harness.dispose();
    }
  });

  it("blocks deleting a request while applied, then allows it after rollback", async () => {
    const harness = await bootHarness("delete");
    try {
      const { pipeline } = harness;
      const id = await createPlanned(pipeline, "delete");
      await pipeline.build(id);
      await pipeline.approve(id, { approved: true, actor: "tester" });
      await pipeline.apply(id);

      await expect(pipeline.remove(id)).rejects.toBeInstanceOf(
        CreatorStageError
      );
      expect((await pipeline.get(id)).status).toBe("applied");

      await pipeline.rollback(id);
      const removed = await pipeline.remove(id);
      expect(removed).toEqual({ id, removed: true });
      await expect(pipeline.get(id)).rejects.toBeInstanceOf(
        CreatorRequestNotFoundError
      );
    } finally {
      await harness.dispose();
    }
  });

  it("restores the pre-update snapshot on rollback", async () => {
    const harness = await bootHarness("update");
    try {
      const { pipeline, loader, sourceRoot } = harness;
      const v1 = await writeLocalPackage(sourceRoot, {
        name: "acme-update",
        version: "0.1.0",
        marker: "v1",
      });
      const v2 = await writeLocalPackage(sourceRoot, {
        name: "acme-update",
        version: "0.2.0",
        marker: "v2",
      });

      const installId = (
        await pipeline.create({
          prompt: "install the acme-update plugin",
          action: "install",
        })
      ).id;
      await pipeline.plan(installId, { source: v1 });
      await pipeline.build(installId);
      await pipeline.approve(installId, { approved: true, actor: "tester" });
      await pipeline.apply(installId);
      expect(loader.records.get("acme-update")?.version).toBe("0.1.0");
      await loader.setEnabled("acme-update", true);

      const updateId = (
        await pipeline.create({
          prompt: "update the acme-update plugin",
          action: "update",
        })
      ).id;
      const plannedUpdate = await pipeline.plan(updateId, { source: v2 });
      expect(plannedUpdate.plan?.sourceKind).toBe("local");
      const builtUpdate = await pipeline.build(updateId);
      expect(builtUpdate.preview?.baseState).toBe("installed");
      await pipeline.approve(updateId, { approved: true, actor: "tester" });
      const appliedUpdate = await pipeline.apply(updateId);
      expect(appliedUpdate.apply?.previousVersion).toBe("0.1.0");
      expect(appliedUpdate.apply?.previousEnabled).toBe(true);
      const updatedRecord = loader.records.get("acme-update");
      expect(updatedRecord?.version).toBe("0.2.0");
      expect(updatedRecord?.enabled).toBe(true);

      const backupDir = join(harness.sandboxRoot, updateId, "backup");
      expect(await readInstalledVersion(backupDir)).toBe("0.1.0");

      const rolledBack = await pipeline.rollback(updateId);
      expect(rolledBack.status).toBe("rolled_back");
      const restored = loader.records.get("acme-update");
      expect(restored?.version).toBe("0.1.0");
      expect(restored?.enabled).toBe(true);
      expect(await readInstalledVersion(restored!.directory)).toBe("0.1.0");
    } finally {
      await harness.dispose();
    }
  });

  it("restores the pre-removal snapshot on rollback", async () => {
    const harness = await bootHarness("remove");
    try {
      const { pipeline, loader, sourceRoot } = harness;
      const v1 = await writeLocalPackage(sourceRoot, {
        name: "acme-remove",
        version: "0.3.0",
        marker: "keep-me",
      });

      const installId = (
        await pipeline.create({
          prompt: "install the acme-remove plugin",
          action: "install",
        })
      ).id;
      await pipeline.plan(installId, { source: v1 });
      await pipeline.build(installId);
      await pipeline.approve(installId, { approved: true, actor: "tester" });
      await pipeline.apply(installId);
      await loader.setEnabled("acme-remove", true);

      const removeId = (
        await pipeline.create({
          prompt: "remove the acme-remove plugin",
          action: "remove",
          target: "acme-remove",
        })
      ).id;
      await pipeline.plan(removeId);
      const builtRemove = await pipeline.build(removeId);
      expect(builtRemove.preview?.baseState).toBe("installed");
      expect(builtRemove.diff?.removed).toBeGreaterThan(0);
      await pipeline.approve(removeId, { approved: true, actor: "tester" });
      const appliedRemove = await pipeline.apply(removeId);
      expect(appliedRemove.apply?.previousVersion).toBe("0.3.0");
      expect(loader.records.has("acme-remove")).toBe(false);

      const backupDir = join(harness.sandboxRoot, removeId, "backup");
      expect(await readInstalledVersion(backupDir)).toBe("0.3.0");

      await pipeline.rollback(removeId);
      const restored = loader.records.get("acme-remove");
      expect(restored?.version).toBe("0.3.0");
      expect(restored?.enabled).toBe(true);
      expect(await readInstalledVersion(restored!.directory)).toBe("0.3.0");
    } finally {
      await harness.dispose();
    }
  });

  it("cancels a draft request and rejects later stages", async () => {
    const harness = await bootHarness("cancel");
    try {
      const { pipeline } = harness;
      const created = await pipeline.create({
        prompt: "install the cancel-demo plugin",
        action: "install",
        target: "cancel-demo",
      });
      const cancelled = await pipeline.cancel(created.id);
      expect(cancelled.status).toBe("cancelled");
      await expect(pipeline.plan(created.id)).rejects.toBeInstanceOf(
        CreatorStageError
      );
    } finally {
      await harness.dispose();
    }
  });

  it("never returns the sentinel, the sk token, or a raw env value in any artifact", async () => {
    const sentinel = "SENTINEL_MY_KEY_9f3c1e7a52b4";
    const skToken = `sk-${"a1B2c3D4e5F6g7H8i9J0".repeat(2)}`;
    const harness = await bootHarness("secrets", { MY_KEY: sentinel });
    try {
      const { pipeline } = harness;
      const prompt = [
        "install the secret-demo plugin",
        `using ${skToken}`,
        "and ${env:MY_KEY}",
        `plus the literal value ${sentinel}`,
      ].join(" ");

      const created = await pipeline.create({ prompt, action: "install" });
      expect(created.prompt).toContain("env:MY_KEY");
      expect(JSON.stringify(created)).not.toContain(sentinel);
      expect(JSON.stringify(created)).not.toContain(skToken);

      const planned = await pipeline.plan(created.id);
      expect(planned.plan?.secretReferences).toContain("env:MY_KEY");
      expect(JSON.stringify(planned)).not.toContain(sentinel);
      expect(JSON.stringify(planned)).not.toContain(skToken);

      const built = await pipeline.build(created.id);
      expect(built.preview?.secretScan.secretReferences).toContain(
        "env:MY_KEY"
      );
      expect(JSON.stringify(built.preview)).not.toContain(sentinel);
      expect(JSON.stringify(built.diff)).not.toContain(sentinel);
      expect(JSON.stringify(built)).not.toContain(skToken);
      expect(JSON.stringify(built)).not.toContain(sentinel);

      await pipeline.approve(created.id, { approved: true, actor: "tester" });
      const applied = await pipeline.apply(created.id);
      expect(JSON.stringify(applied)).not.toContain(sentinel);
      expect(JSON.stringify(applied)).not.toContain(skToken);

      const audit = await pipeline.auditTrail(created.id);
      expect(JSON.stringify(audit)).not.toContain(sentinel);
      expect(JSON.stringify(audit)).not.toContain(skToken);

      const invalidTarget = `Bad Target ${sentinel}`;
      const failing = await pipeline.create({
        prompt: `install the bad plugin ${sentinel}`,
        action: "install",
        target: invalidTarget,
      });
      const planError = await pipeline
        .plan(failing.id)
        .catch((reason) => reason);
      expect(planError).toBeInstanceOf(CreatorPipelineError);
      expect(String(planError.message)).not.toContain(sentinel);
      const failedView = await pipeline.get(failing.id);
      expect(failedView.error).toBeDefined();
      expect(String(failedView.error)).not.toContain(sentinel);
      const failedAudit = await pipeline.auditTrail(failing.id);
      expect(JSON.stringify(failedAudit)).not.toContain(sentinel);
    } finally {
      await harness.dispose();
    }
  });

  it("exposes the Nest controller surface over the configured pipeline", async () => {
    const harness = await bootHarness("controller");
    const approvalToken = "saa-4861-creator-console-approval-token";
    const approvalActor = "human-reviewer";
    const approvalHeaders = { "x-harness-approval-token": approvalToken };
    const previousToken = process.env.HARNESS__APPROVAL__TOKEN;
    const previousActor = process.env.HARNESS__APPROVAL__ACTOR;
    process.env.HARNESS__APPROVAL__TOKEN = approvalToken;
    process.env.HARNESS__APPROVAL__ACTOR = approvalActor;
    try {
      const controller = new CreatorRequestsController();

      const created = await controller.create({
        prompt: "install the controller-demo plugin",
        action: "install",
        target: "controller-demo",
      });
      expect(created.status).toBe("draft");

      const list = await controller.list();
      expect(list.map((row) => row.id)).toContain(created.id);
      expect((await controller.get(created.id)).id).toBe(created.id);

      const planned = await controller.plan(created.id, {});
      expect(planned.status).toBe("planned");
      const built = await controller.build(created.id);
      expect(built.status).toBe("preview");

      const preview = await controller.preview(created.id);
      expect(preview).toMatchObject({
        requestId: created.id,
        status: "preview",
      });
      expect(preview.preview?.fileCount).toBeGreaterThan(0);
      expect(preview.diff?.added).toBeGreaterThan(0);
      const diff = await controller.diff(created.id);
      expect(diff.requestId).toBe(created.id);
      expect(diff.diff?.added).toBeGreaterThan(0);

      let denied: unknown;
      try {
        await controller.approve(
          created.id,
          { approved: true, actor: "attacker" },
          {}
        );
      } catch (error) {
        denied = error;
      }
      expect(denied).toBeInstanceOf(CreatorApprovalUnauthorizedError);
      expect((denied as CreatorApprovalUnauthorizedError).code).toBe(401);

      let deniedApply: unknown;
      try {
        await controller.apply(created.id, {});
      } catch (error) {
        deniedApply = error;
      }
      expect(deniedApply).toBeInstanceOf(CreatorApprovalUnauthorizedError);
      expect((deniedApply as CreatorApprovalUnauthorizedError).code).toBe(401);

      let deniedRollback: unknown;
      try {
        await controller.rollback(created.id, {});
      } catch (error) {
        deniedRollback = error;
      }
      expect(deniedRollback).toBeInstanceOf(CreatorApprovalUnauthorizedError);
      expect((deniedRollback as CreatorApprovalUnauthorizedError).code).toBe(
        401
      );

      const approved = await controller.approve(
        created.id,
        { approved: true, actor: "attacker" },
        approvalHeaders
      );
      expect(approved.status).toBe("approved");
      expect(approved.approval?.actor).toBe(approvalActor);
      const applied = await controller.apply(created.id, approvalHeaders);
      expect(applied.status).toBe("applied");
      expect(applied.apply?.actor).toBe(approvalActor);

      const audit = await controller.audit(created.id);
      expect(audit.map((event) => event.stage)).toEqual(
        expect.arrayContaining(["create", "plan", "build", "approve", "apply"])
      );

      const rolledBack = await controller.rollback(
        created.id,
        approvalHeaders
      );
      expect(rolledBack.status).toBe("rolled_back");
      expect(rolledBack.rollback?.actor).toBe(approvalActor);

      const removable = await controller.create({
        prompt: "install the cancel-demo plugin",
        action: "install",
        target: "cancel-demo",
      });
      const cancelled = await controller.cancel(removable.id);
      expect(cancelled.status).toBe("cancelled");

      const removed = await controller.remove(created.id);
      expect(removed).toEqual({ id: created.id, removed: true });
    } finally {
      if (previousToken === undefined) delete process.env.HARNESS__APPROVAL__TOKEN;
      else process.env.HARNESS__APPROVAL__TOKEN = previousToken;
      if (previousActor === undefined) delete process.env.HARNESS__APPROVAL__ACTOR;
      else process.env.HARNESS__APPROVAL__ACTOR = previousActor;
      await harness.dispose();
    }
  });
});

describe("creator console security regressions (SAA-3353)", () => {
  it("requires an explicit boolean approval and blocks apply from preview", async () => {
    const harness = await bootHarness("strict-approval");
    try {
      const { pipeline, loader } = harness;
      const id = await createPlanned(pipeline, "strict-demo");
      await pipeline.build(id);

      const emptyDecision = await pipeline.approve(id, {}).catch((reason) => reason);
      expect(emptyDecision).toBeInstanceOf(CreatorPipelineError);
      expect((emptyDecision as CreatorPipelineError).code).toBe(400);

      const stringDecision = await pipeline
        .approve(id, { approved: "false" })
        .catch((reason) => reason);
      expect(stringDecision).toBeInstanceOf(CreatorPipelineError);
      expect((stringDecision as CreatorPipelineError).code).toBe(400);

      const missingActor = await pipeline
        .approve(id, { approved: true })
        .catch((reason) => reason);
      expect(missingActor).toBeInstanceOf(CreatorPipelineError);
      expect((missingActor as CreatorPipelineError).code).toBe(400);

      const stillPreview = await pipeline.get(id);
      expect(stillPreview.status).toBe("preview");
      expect(stillPreview.approval).toBeUndefined();

      const applyError = await pipeline.apply(id).catch((reason) => reason);
      expect(applyError).toBeInstanceOf(CreatorApprovalRequiredError);
      expect((applyError as CreatorPipelineError).code).toBe(403);
      expect(loader.installCalls).toBe(0);

      const approved = await pipeline.approve(id, {
        approved: true,
        actor: "tester",
      });
      expect(approved.status).toBe("approved");
      const applied = await pipeline.apply(id);
      expect(applied.status).toBe("applied");
      expect(loader.installCalls).toBe(1);
    } finally {
      await harness.dispose();
    }
  });

  it("records an explicit denied approval and still blocks apply", async () => {
    const harness = await bootHarness("denied-approval");
    try {
      const { pipeline, loader } = harness;
      const id = await createPlanned(pipeline, "denied-demo");
      const built = await pipeline.build(id);
      expect(built.status).toBe("preview");

      const denied = await pipeline.approve(id, {
        approved: false,
        actor: "tester",
        note: "not ready",
      });
      expect(denied.status).toBe("preview");
      expect(denied.approval?.approved).toBe(false);
      expect(denied.approval).toMatchObject({
        approved: false,
        actor: "tester",
      });

      const approvalEvent = (await pipeline.auditTrail(id)).find(
        (event) => event.stage === "approve"
      );
      expect(approvalEvent).toBeDefined();
      expect(approvalEvent?.outcome).toBe("denied");
      expect(approvalEvent?.action).toBe("approval");

      const applyError = await pipeline.apply(id).catch((reason) => reason);
      expect(applyError).toBeInstanceOf(CreatorApprovalRequiredError);
      expect((applyError as CreatorPipelineError).code).toBe(403);
      expect(loader.installCalls).toBe(0);

      const stillPreview = await pipeline.get(id);
      expect(stillPreview.status).toBe("preview");
      expect(stillPreview.approval?.approved).toBe(false);
    } finally {
      await harness.dispose();
    }
  });

  it("redacts a secret embedded in a loader failure from the error envelope and persisted view", async () => {
    const sentinel = "SENTINEL_APPLY_KEY_7c1d2e3f4a";
    const skToken = `sk-${"Q1w2E3r4T5y6U7i8O9p0".repeat(2)}`;
    const harness = await bootHarness("redact-error", { MY_KEY: sentinel });
    try {
      const { pipeline, loader } = harness;
      const id = await createPlanned(pipeline, "redact-demo");
      await pipeline.build(id);
      await pipeline.approve(id, { approved: true, actor: "tester" });

      loader.failInstall(
        new Error(
          `registry rejected token ${skToken} and env value ${sentinel}`
        )
      );

      const error = await pipeline.apply(id).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);
      const message = String((error as Error).message);
      expect(message).toContain(REDACTED);
      expect(message).not.toContain(sentinel);
      expect(message).not.toContain(skToken);

      const view = await pipeline.get(id);
      expect(view.status).toBe("failed");
      expect(view.error).toBeDefined();
      expect(view.error).toContain(REDACTED);
      expect(view.error).not.toContain(sentinel);
      expect(view.error).not.toContain(skToken);

      const audit = JSON.stringify(await pipeline.auditTrail(id));
      expect(audit).toContain(REDACTED);
      expect(audit).not.toContain(sentinel);
      expect(audit).not.toContain(skToken);
    } finally {
      await harness.dispose();
    }
  });

  it("redacts a secret embedded in a plan source path from the error envelope, persisted view, and audit", async () => {
    const sentinel = "SENTINEL_SOURCE_KEY_3f8a1c9d2b";
    const skToken = `sk-${"R4t5Y6u7I8o9P0a1S2d3".repeat(2)}`;
    const harness = await bootHarness("redact-source", { MY_KEY: sentinel });
    try {
      const { pipeline, sourceRoot } = harness;
      const created = await pipeline.create({
        prompt: "install the source-secret-demo plugin",
        action: "install",
      });
      const missing = join(sourceRoot, skToken, sentinel, "missing-package");

      const error = await pipeline
        .plan(created.id, { source: missing })
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);
      const message = String((error as Error).message);
      expect(message).toContain(REDACTED);
      expect(message).not.toContain(sentinel);
      expect(message).not.toContain(skToken);

      const view = await pipeline.get(created.id);
      expect(view.status).toBe("failed");
      expect(view.error).toBeDefined();
      expect(view.error).toContain(REDACTED);
      expect(view.error).not.toContain(sentinel);
      expect(view.error).not.toContain(skToken);

      const audit = JSON.stringify(await pipeline.auditTrail(created.id));
      expect(audit).toContain(REDACTED);
      expect(audit).not.toContain(sentinel);
      expect(audit).not.toContain(skToken);
    } finally {
      await harness.dispose();
    }
  });

  it("redacts a secret embedded in a manifest entry from the build error envelope, persisted view, and audit", async () => {
    const sentinel = "SENTINEL_ENTRY_KEY_6a5b4c3d2e";
    const skToken = `sk-${"K1j2H3g4F5d6S7a8Q9w0".repeat(2)}`;
    const harness = await bootHarness("redact-entry", { MY_KEY: sentinel });
    try {
      const { pipeline, sourceRoot } = harness;
      const source = await writeSecretManifestPackage(sourceRoot, {
        name: "acme-entry-secret",
        entry: `./dist/${skToken}-${sentinel}.js`,
      });
      const created = await pipeline.create({
        prompt: "install the acme-entry-secret plugin",
        action: "install",
      });
      const planned = await pipeline.plan(created.id, { source });
      expect(planned.status).toBe("planned");

      const error = await pipeline.build(planned.id).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);
      const message = String((error as Error).message);
      expect(message).toContain(REDACTED);
      expect(message).not.toContain(sentinel);
      expect(message).not.toContain(skToken);

      const view = await pipeline.get(planned.id);
      expect(view.status).toBe("failed");
      expect(view.error).toBeDefined();
      expect(view.error).toContain(REDACTED);
      expect(view.error).not.toContain(sentinel);
      expect(view.error).not.toContain(skToken);

      const audit = JSON.stringify(await pipeline.auditTrail(planned.id));
      expect(audit).toContain(REDACTED);
      expect(audit).not.toContain(sentinel);
      expect(audit).not.toContain(skToken);
    } finally {
      await harness.dispose();
    }
  });

  it("redacts a secret embedded in a manifest bundle from the build error envelope, persisted view, and audit", async () => {
    const sentinel = "SENTINEL_BUNDLE_KEY_1d2e3f4a5b";
    const skToken = `sk-${"P9o8I7u6Y5t4R3e2W1q0".repeat(2)}`;
    const harness = await bootHarness("redact-bundle", { MY_KEY: sentinel });
    try {
      const { pipeline, sourceRoot } = harness;
      const source = await writeSecretManifestPackage(sourceRoot, {
        name: "acme-bundle-secret",
        bundles: [`./dist/${skToken}/${sentinel}.js`],
      });
      const created = await pipeline.create({
        prompt: "install the acme-bundle-secret plugin",
        action: "install",
      });
      const planned = await pipeline.plan(created.id, { source });
      expect(planned.status).toBe("planned");

      const error = await pipeline.build(planned.id).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);
      const message = String((error as Error).message);
      expect(message).toContain(REDACTED);
      expect(message).not.toContain(sentinel);
      expect(message).not.toContain(skToken);

      const view = await pipeline.get(planned.id);
      expect(view.status).toBe("failed");
      expect(view.error).toBeDefined();
      expect(view.error).toContain(REDACTED);
      expect(view.error).not.toContain(sentinel);
      expect(view.error).not.toContain(skToken);

      const audit = JSON.stringify(await pipeline.auditTrail(planned.id));
      expect(audit).toContain(REDACTED);
      expect(audit).not.toContain(sentinel);
      expect(audit).not.toContain(skToken);
    } finally {
      await harness.dispose();
    }
  });

  it("refuses rollback when the installed plugin changed out of band", async () => {
    const harness = await bootHarness("rollback-identity");
    try {
      const { pipeline, loader, sourceRoot } = harness;
      const v1 = await writeLocalPackage(sourceRoot, {
        name: "acme-identity",
        version: "0.1.0",
        marker: "v1",
      });
      const id = (
        await pipeline.create({
          prompt: "install the acme-identity plugin",
          action: "install",
        })
      ).id;
      await pipeline.plan(id, { source: v1 });
      await pipeline.build(id);
      await pipeline.approve(id, { approved: true, actor: "tester" });
      await pipeline.apply(id);

      const installed = loader.records.get("acme-identity");
      expect(installed?.version).toBe("0.1.0");

      const newer = await writeLocalPackage(sourceRoot, {
        name: "acme-identity",
        version: "0.9.9",
        marker: "newer",
      });
      await fs.rm(installed!.directory, { recursive: true, force: true });
      await fs.cp(newer, installed!.directory, { recursive: true });
      installed!.version = "0.9.9";

      const error = await pipeline.rollback(id).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorStageError);
      expect((error as CreatorPipelineError).code).toBe(409);

      const untouched = loader.records.get("acme-identity");
      expect(untouched?.version).toBe("0.9.9");
      expect(untouched?.directory).toBe(installed!.directory);
      expect(await readInstalledVersion(untouched!.directory)).toBe("0.9.9");
      expect((await pipeline.get(id)).status).toBe("applied");
    } finally {
      await harness.dispose();
    }
  });

  it("restores the prior plugin when an update apply fails partway", async () => {
    const harness = await bootHarness("update-failure");
    try {
      const { pipeline, loader, sourceRoot } = harness;
      const v1 = await writeLocalPackage(sourceRoot, {
        name: "acme-update-fail",
        version: "0.1.0",
        marker: "v1",
      });
      const v2 = await writeLocalPackage(sourceRoot, {
        name: "acme-update-fail",
        version: "0.2.0",
        marker: "v2",
      });

      const installId = (
        await pipeline.create({
          prompt: "install the acme-update-fail plugin",
          action: "install",
        })
      ).id;
      await pipeline.plan(installId, { source: v1 });
      await pipeline.build(installId);
      await pipeline.approve(installId, { approved: true, actor: "tester" });
      await pipeline.apply(installId);
      await loader.setEnabled("acme-update-fail", true);

      const updateId = (
        await pipeline.create({
          prompt: "update the acme-update-fail plugin",
          action: "update",
        })
      ).id;
      await pipeline.plan(updateId, { source: v2 });
      await pipeline.build(updateId);
      await pipeline.approve(updateId, { approved: true, actor: "tester" });

      loader.failInstall(new Error("install blew up mid-update"));
      const error = await pipeline.apply(updateId).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);

      const restored = loader.records.get("acme-update-fail");
      expect(restored).toBeDefined();
      expect(restored?.version).toBe("0.1.0");
      expect(restored?.enabled).toBe(true);
      expect(await readInstalledVersion(restored!.directory)).toBe("0.1.0");
      expect((await pipeline.get(updateId)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }
  });

  it("restores the prior plugin when a remove apply fails partway", async () => {
    const harness = await bootHarness("remove-failure");
    try {
      const { pipeline, loader, sourceRoot } = harness;
      const v1 = await writeLocalPackage(sourceRoot, {
        name: "acme-remove-fail",
        version: "0.4.0",
        marker: "keep-me",
      });

      const installId = (
        await pipeline.create({
          prompt: "install the acme-remove-fail plugin",
          action: "install",
        })
      ).id;
      await pipeline.plan(installId, { source: v1 });
      await pipeline.build(installId);
      await pipeline.approve(installId, { approved: true, actor: "tester" });
      await pipeline.apply(installId);
      expect(loader.records.get("acme-remove-fail")?.version).toBe("0.4.0");
      await loader.setEnabled("acme-remove-fail", true);

      const removeId = (
        await pipeline.create({
          prompt: "remove the acme-remove-fail plugin",
          action: "remove",
          target: "acme-remove-fail",
        })
      ).id;
      await pipeline.plan(removeId);
      const builtRemove = await pipeline.build(removeId);
      expect(builtRemove.preview?.baseState).toBe("installed");
      await pipeline.approve(removeId, { approved: true, actor: "tester" });

      loader.failRemove(new Error("remove blew up mid-apply"));
      const error = await pipeline.apply(removeId).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);

      const restored = loader.records.get("acme-remove-fail");
      expect(restored).toBeDefined();
      expect(restored?.version).toBe("0.4.0");
      expect(restored?.enabled).toBe(true);
      expect(await readInstalledVersion(restored!.directory)).toBe("0.4.0");
      const backupDir = join(harness.sandboxRoot, removeId, "backup");
      expect(await readInstalledVersion(backupDir)).toBe("0.4.0");
      expect((await pipeline.get(removeId)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }
  });

  it("rejects loopback, private, link-local, and credential-bearing registries", () => {
    const rejected = [
      "http://169.254.169.254/",
      "http://localhost",
      "http://10.0.0.5",
      "http://127.0.0.1:4873",
      "ftp://registry.example.com",
      "https://user:pass@registry.example.com",
    ];
    for (const registry of rejected) {
      expect(() => normalizeRegistry(registry)).toThrow(CreatorPipelineError);
    }
    expect(normalizeRegistry("https://registry.example.com")).toBe(
      "https://registry.example.com"
    );
  });

  it("rejects IPv6-mapped, unspecified, loopback, ULA, and link-local registry literals", () => {
    const rejected = [
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:169.254.169.254]/",
      "http://[::]/",
      "http://[::1]/",
      "http://[::ffff:0:0]/",
      "http://[::127.0.0.1]/",
      "http://[64:ff9b::7f00:1]/",
      "http://[fe80::1]/",
      "http://[fc00::1]/",
    ];
    for (const registry of rejected) {
      expect(() => normalizeRegistry(registry)).toThrow(CreatorPipelineError);
      expect(() => normalizeRegistry(registry)).toThrow(
        "registry must not target a loopback, private, or link-local host"
      );
    }
    for (const registry of [
      "http://[64:ff9b::808:808]/",
      "http://[2001:db8::1]/",
    ]) {
      expect(normalizeRegistry(registry)).toBe(registry);
    }
    expect(normalizeRegistry("https://registry.example.com")).toBe(
      "https://registry.example.com"
    );
  });

  it("rejects an unsafe registry supplied to plan", async () => {
    const harness = await bootHarness("unsafe-registry");
    try {
      const { pipeline } = harness;
      const created = await pipeline.create({
        prompt: "install the unsafe-demo plugin",
        action: "install",
      });

      const error = await pipeline
        .plan(created.id, { registry: "http://169.254.169.254/" })
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPipelineError);
      expect((error as CreatorPipelineError).code).toBe(400);
      expect((await pipeline.get(created.id)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }
  });

  it("rejects a symlink that escapes a local source package", async () => {
    const harness = await bootHarness("symlink-escape");
    try {
      const { pipeline, loader, sourceRoot, sandboxRoot } = harness;
      const directory = await writeLocalPackage(sourceRoot, {
        name: "acme-symlink",
        version: "0.1.0",
        marker: "symlink",
      });
      await fs.symlink("/etc/passwd", join(directory, "escape"));

      const created = await pipeline.create({
        prompt: "install the acme-symlink plugin",
        action: "install",
      });
      await pipeline.plan(created.id, { source: directory });
      const error = await pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(/symlink/i);
      const view = await pipeline.get(created.id);
      expect(view.status).toBe("failed");
      expect(view.preview).toBeUndefined();
      expect(loader.installCalls).toBe(0);
      await expect(
        fs.lstat(join(sandboxRoot, created.id, "build", "escape"))
      ).rejects.toBeDefined();
    } finally {
      await harness.dispose();
    }
  });
});
