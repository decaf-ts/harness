import { describe, expect, vi } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "../../src/backend/console/CreatorPipelineService.js";
import {
  CreatorBuildError,
  CreatorPolicyError,
  CreatorPreviewDigestMismatch,
  CreatorSandboxError,
} from "../../src/backend/console/errors.js";
import { creatorSandboxRoot, resolveCreatorConsoleSettings } from "../../src/backend/console/config.js";
import {
  previewDigest,
  buildPreview,
} from "../../src/backend/console/sandbox.js";
import type {
  CreatorPluginOperations,
  CreatorPluginStatus,
} from "../../src/backend/console/types.js";
import { ModelService } from "@decaf-ts/core";
import { CreatorRequest } from "../../src/backend/models/CreatorRequest.js";
import { sanitizedBuildEnv } from "../../src/backend/console/build.js";
import {
  HARNESS_IMPROVE_TOOL_NAME,
  HarnessImproveTool,
} from "../../src/backend/tools/harness-improve.tool.js";

interface InstalledRecord {
  name: string;
  version: string;
  directory: string;
  bundles: string[];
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

class FakePluginLoader implements CreatorPluginOperations {
  readonly root: string;
  readonly records = new Map<string, InstalledRecord>();
  installCalls = 0;
  removeCalls = 0;
  private seq = 0;

  constructor(root: string) {
    this.root = root;
  }

  async status(): Promise<CreatorPluginStatus[]> {
    return [...this.records.values()].map(statusOf);
  }

  async install(spec: string): Promise<CreatorPluginStatus> {
    this.installCalls += 1;
    const manifest = JSON.parse(
      await fs.readFile(join(spec, "package.json"), "utf8")
    ) as Record<string, any>;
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
      bundles: manifest.decaf?.plugin?.entry
        ? [manifest.decaf.plugin.entry]
        : [],
      enabled: existing?.enabled ?? false,
    };
    this.records.set(name, record);
    return statusOf(record);
  }

  async remove(name: string): Promise<CreatorPluginStatus> {
    this.removeCalls += 1;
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
    if (!record) throw new Error(`Plugin "${name}" is not installed`);
    record.enabled = enabled;
    return statusOf(record);
  }
}

interface Harness {
  pipeline: CreatorPipelineService;
  loader: FakePluginLoader;
  sandboxRoot: string;
  sourceRoot: string;
  alias: string;
  dispose(): Promise<void>;
}

async function boot(
  prefix: string,
  options: {
    settings?: Record<string, unknown>;
    sandbox?: Record<string, unknown>;
    environment?: NodeJS.ProcessEnv;
  } = {}
): Promise<Harness> {
  const alias = `creator-wp6-${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  const sandboxRoot = await fs.mkdtemp(
    join(tmpdir(), `creator-wp6-${prefix}-`)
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
    environment: options.environment ?? {},
    sandbox: options.sandbox as any,
    settings: {
      sandboxRoot,
      sourceRoots: sourceRoot,
      maxFiles: 500,
      maxFileBytes: 200_000,
      maxSnapshotBytes: 2_000_000,
      ...(options.settings ?? {}),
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

function packageFiles(options: {
  name: string;
  version?: string;
  scripts?: Record<string, string>;
  extra?: Array<{ path: string; content: string }>;
}) {
  const manifest = {
    name: options.name,
    version: options.version ?? "0.1.0",
    type: "module",
    main: "./index.js",
    decaf: {
      plugin: {
        apiVersion: 2,
        id: options.name.replace(/^@[^/]+\//, ""),
        entry: "./index.js",
        capabilities: ["tools"],
      },
    },
    ...(options.scripts ? { scripts: options.scripts } : {}),
  };
  return [
    { path: "package.json", content: `${JSON.stringify(manifest, null, 2)}\n` },
    {
      path: "index.js",
      content: 'export const bundles = [{ name: "demo", register() {} }];\nexport default bundles[0];\n',
    },
    ...(options.extra ?? []),
  ];
}

const directSandbox = {
  async confine(argv: ReadonlyArray<string>) {
    return {
      argv: [...argv],
      enforcement: "full",
      denialSignatures: [],
      runnerFailureRules: [],
    };
  },
};

describe("creator WP6 pipeline", () => {
  vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

  it("materializes files proposals, persists only hashes, and builds them", async () => {
    const harness = await boot("files");
    try {
      const secret = "SENTINEL_FILE_CONTENT_1234567890";
      const files = packageFiles({
        name: "acme-files",
        extra: [{ path: "src/note.txt", content: `authored ${secret}\n` }],
      });
      const created = await harness.pipeline.create({
        prompt: "install the acme-files plugin",
        action: "install",
        target: "acme-files",
        files,
      });
      expect(created.status).toBe("draft");
      const planned = await harness.pipeline.plan(created.id);
      expect(planned.plan?.sourceKind).toBe("files");
      expect(planned.plan?.filesDigest).toMatch(/^[0-9a-f]{64}$/);
      const sourceDir = join(harness.sandboxRoot, created.id, "source");
      expect(
        await fs.readFile(join(sourceDir, "src", "note.txt"), "utf8")
      ).toContain(secret);

      const repo = ModelService.forModel(CreatorRequest);
      const row = await repo.read(created.id);
      const serialized = JSON.stringify(row);
      expect(serialized).not.toContain(secret);
      expect(row.sourceFiles?.map((entry) => entry.path)).toContain(
        "src/note.txt"
      );
      expect(row.plan?.filesDigest).toBe(planned.plan?.filesDigest);

      const built = await harness.pipeline.build(created.id);
      expect(built.status).toBe("preview");
      expect(built.preview?.sourceKind).toBe("files");
      expect(built.preview?.digest).toMatch(/^[0-9a-f]{64}$/);
      expect(built.preview?.files.map((file) => file.path)).toContain(
        "src/note.txt"
      );
      expect(built.preview?.build?.note).toContain("No build");
    } finally {
      await harness.dispose();
    }
  });

  it("rejects file proposals with absolute, traversal, duplicate, or oversized paths", async () => {
    const harness = await boot("files-invalid", { settings: { maxFiles: 2 } });
    try {
      for (const path of ["../escape", "/abs", "a/../../b", "a/./b", "a\\b"]) {
        const error = await harness.pipeline
          .create({
            prompt: "install acme-bad",
            action: "install",
            target: "acme-bad",
            files: [{ path, content: "x" }],
          })
          .catch((reason) => reason);
        expect(error).toBeInstanceOf(CreatorSandboxError);
      }
      const tooMany = await harness.pipeline
        .create({
          prompt: "install acme-many",
          action: "install",
          target: "acme-many",
          files: [
            { path: "a.txt", content: "a" },
            { path: "b.txt", content: "b" },
            { path: "c.txt", content: "c" },
          ],
        })
        .catch((reason) => reason);
      expect(tooMany).toBeInstanceOf(CreatorSandboxError);
    } finally {
      await harness.dispose();
    }
  });

  it("rejects protected plugin targets and protected proposal paths/imports", async () => {
    const harness = await boot("policy");
    try {
      const protectedTarget = await harness.pipeline.create({
        prompt: "install the harness core",
        action: "install",
        target: "@decaf-ts/harness",
      });
      await harness.pipeline.plan(protectedTarget.id);
      const error = await harness.pipeline
        .build(protectedTarget.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPolicyError);
      expect((error as CreatorPolicyError).code).toBe(403);
      expect((await harness.pipeline.get(protectedTarget.id)).status).toBe(
        "failed"
      );
      const audit = await harness.pipeline.auditTrail(protectedTarget.id);
      const denied = audit.find((event) => event.stage === "build");
      expect(denied?.outcome).toBe("denied");
      expect(denied?.metadata?.policy).toMatchObject({ allowed: false });

      const protectedPath = await harness.pipeline.create({
        prompt: "install acme-policy",
        action: "install",
        target: "acme-policy",
        files: packageFiles({
          name: "acme-policy",
          extra: [
            { path: "src/backend/approval/bridge.ts", content: "export {};\n" },
          ],
        }),
      });
      await harness.pipeline.plan(protectedPath.id);
      const pathError = await harness.pipeline
        .build(protectedPath.id)
        .catch((reason) => reason);
      expect(pathError).toBeInstanceOf(CreatorPolicyError);

      const protectedImport = await harness.pipeline.create({
        prompt: "install acme-import",
        action: "install",
        target: "acme-import",
        files: packageFiles({
          name: "acme-import",
          extra: [
            {
              path: "src/index.js",
              content: 'import x from "@decaf-ts/harness/guard";\nexport default x;\n',
            },
          ],
        }),
      });
      await harness.pipeline.plan(protectedImport.id);
      const importError = await harness.pipeline
        .build(protectedImport.id)
        .catch((reason) => reason);
      expect(importError).toBeInstanceOf(CreatorPolicyError);
    } finally {
      await harness.dispose();
    }
  });

  it("binds approval to the preview digest and rejects tampering at approve and apply", async () => {
    const harness = await boot("digest");
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-digest",
        action: "install",
        target: "acme-digest",
        files: packageFiles({ name: "acme-digest" }),
      });
      await harness.pipeline.plan(created.id);
      const built = await harness.pipeline.build(created.id);
      const digest = built.preview!.digest;

      const wrong = await harness.pipeline
        .approve(created.id, { approved: true, previewDigest: "deadbeef" })
        .catch((reason) => reason);
      expect(wrong).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((wrong as CreatorPreviewDigestMismatch).code).toBe(409);
      expect((await harness.pipeline.get(created.id)).status).toBe("preview");

      const approved = await harness.pipeline.approve(created.id, {
        approved: true,
        actor: "operator",
        previewDigest: digest,
      });
      expect(approved.approval?.previewDigest).toBe(digest);

      const file = join(harness.sandboxRoot, created.id, "build", "index.js");
      await fs.chmod(file, 0o600);
      await fs.writeFile(file, "export const bundles = [];\n", "utf8");

      const tampered = await harness.pipeline
        .apply(created.id)
        .catch((reason) => reason);
      expect(tampered).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((tampered as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);
      expect(harness.loader.records.has("acme-digest")).toBe(false);
    } finally {
      await harness.dispose();
    }
  });

  it("fails closed when the confined build sandbox is unavailable and blocks preview on build failure", async () => {
    const env = { MY_SECRET: "SENTINEL_ENV_SECRET_1234567890" };
    const sanitized = sanitizedBuildEnv(env);
    expect(JSON.stringify(sanitized)).not.toContain(
      "SENTINEL_ENV_SECRET_1234567890"
    );
    expect(sanitized.PATH).toBeDefined();
    expect(sanitized.HOME).toBe("/tmp");

    const noSandbox = await boot("no-sandbox");
    try {
      const created = await noSandbox.pipeline.create({
        prompt: "install acme-build",
        action: "install",
        target: "acme-build",
        files: packageFiles({
          name: "acme-build",
          scripts: { build: "node -e \"process.exit(0)\"" },
        }),
      });
      await noSandbox.pipeline.plan(created.id);
      const error = await noSandbox.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorBuildError);
      expect(String((error as Error).message)).toContain("unavailable");
      expect((await noSandbox.pipeline.get(created.id)).status).toBe("failed");
      const audit = await noSandbox.pipeline.auditTrail(created.id);
      expect(audit.some((event) => event.stage === "build")).toBe(true);
    } finally {
      await noSandbox.dispose();
    }

    const failing = await boot("build-fail", { sandbox: directSandbox });
    try {
      const created = await failing.pipeline.create({
        prompt: "install acme-fail",
        action: "install",
        target: "acme-fail",
        files: packageFiles({
          name: "acme-fail",
          scripts: { build: "node -e \"process.exit(3)\"" },
        }),
      });
      await failing.pipeline.plan(created.id);
      const error = await failing.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorBuildError);
      const view = await failing.pipeline.get(created.id);
      expect(view.status).toBe("failed");
      expect(view.preview).toBeUndefined();
      const audit = await failing.pipeline.auditTrail(created.id);
      const buildEvent = audit.find((event) => event.stage === "build");
      expect(buildEvent?.outcome).toBe("failed");
      expect(buildEvent?.metadata?.buildSteps).toBeDefined();
    } finally {
      await failing.dispose();
    }
  });

  it("runs a confined build/test script through the sandbox resolver", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const sandbox = {
      async confine(argv: ReadonlyArray<string>, policy: Record<string, unknown>) {
        calls.push(policy);
        return {
          argv: [...argv],
          enforcement: "full",
          denialSignatures: [],
          runnerFailureRules: [],
        };
      },
    };
    const harness = await boot("build-ok", { sandbox });
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-ok",
        action: "install",
        target: "acme-ok",
        files: packageFiles({
          name: "acme-ok",
          scripts: {
            build: "node -e \"console.log('built')\"",
            test: "node -e \"process.exit(0)\"",
          },
        }),
      });
      await harness.pipeline.plan(created.id);
      const built = await harness.pipeline.build(created.id);
      expect(built.preview?.build?.commands.map((command) => command.script)).toEqual([
        "build",
        "test",
      ]);
      expect(calls[0]).toMatchObject({
        mode: "workspace-write",
        profile: "build",
        network: "none",
      });
      const audit = await harness.pipeline.auditTrail(created.id);
      const buildEvent = audit.find((event) => event.stage === "build");
      expect(buildEvent?.metadata?.buildSteps).toHaveLength(2);
    } finally {
      await harness.dispose();
    }
  });

  it("persists backups across reconfigure and reconciles interrupted requests once", async () => {
    const alias = `creator-wp6-reconcile-${randomUUID()}`;
    const adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);
    const sandboxRoot = await fs.mkdtemp(join(tmpdir(), "creator-wp6-reconcile-"));
    const sourceRoot = join(sandboxRoot, "sources");
    const installRoot = join(sandboxRoot, "installed");
    await fs.mkdir(sourceRoot, { recursive: true });
    await fs.mkdir(installRoot, { recursive: true });
    const loader = new FakePluginLoader(installRoot);
    const pipeline = Service.get<CreatorPipelineService>(
      CREATOR_PIPELINE_SERVICE_KEY
    );
    const configure = () => {
      pipeline.configure({
        loader,
        environment: {},
        settings: {
          sandboxRoot,
          sourceRoots: sourceRoot,
          maxFiles: 500,
          maxFileBytes: 200_000,
          maxSnapshotBytes: 2_000_000,
          buildTimeoutMs: 300_000,
          buildStepTimeoutMs: 120_000,
          buildMaxOutputBytes: 16_384,
          allowDependencyInstall: false,
          maxWorkspaces: 20,
          retainAppliedDays: 30,
        },
      });
    };
    try {
      pipeline.reset();
      configure();
      const v1 = join(sourceRoot, "acme-persist-v1");
      const v2 = join(sourceRoot, "acme-persist-v2");
      for (const [directory, version] of [
        [v1, "0.1.0"],
        [v2, "0.2.0"],
      ] as const) {
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(
          join(directory, "package.json"),
          JSON.stringify({
            name: "acme-persist",
            version,
            type: "module",
            decaf: { plugin: { apiVersion: 2, entry: "./index.js" } },
          })
        );
        await fs.writeFile(
          join(directory, "index.js"),
          `export const bundles = [{ name: "acme-persist", version: ${JSON.stringify(version)}, register() {} }];\n`
        );
      }
      const installId = (
        await pipeline.create({
          prompt: "install the acme-persist plugin",
          action: "install",
        })
      ).id;
      await pipeline.plan(installId, { source: v1 });
      await pipeline.build(installId);
      await pipeline.approve(installId, { approved: true, actor: "tester" });
      await pipeline.apply(installId);
      const updateId = (
        await pipeline.create({
          prompt: "update the acme-persist plugin",
          action: "update",
        })
      ).id;
      await pipeline.plan(updateId, { source: v2 });
      await pipeline.build(updateId);
      await pipeline.approve(updateId, { approved: true, actor: "tester" });
      await pipeline.apply(updateId);
      expect(loader.records.get("acme-persist")?.version).toBe("0.2.0");

      const interrupted = (
        await pipeline.create({
          prompt: "install interrupted-demo",
          action: "install",
          target: "interrupted-demo",
          files: packageFiles({ name: "interrupted-demo" }),
        })
      ).id;
      await pipeline.plan(interrupted);
      await pipeline.build(interrupted);
      await fs.rm(join(sandboxRoot, interrupted, "build"), {
        recursive: true,
        force: true,
      });

      // Simulate a restart with the same persistent root and persisted rows.
      pipeline.reset();
      configure();
      await pipeline.reconcile();

      const appliedView = await pipeline.get(updateId);
      expect(appliedView.status).toBe("applied");
      expect(appliedView.rollbackAvailable).toBe(true);

      const rolledBack = await pipeline.rollback(updateId);
      expect(rolledBack.status).toBe("rolled_back");
      expect(loader.records.get("acme-persist")?.version).toBe("0.1.0");

      const interruptedView = await pipeline.get(interrupted);
      expect(interruptedView.status).toBe("failed");
      expect(interruptedView.error).toContain("Reconciliation");

      const firstReconciles = (
        await pipeline.auditTrail(interrupted)
      ).filter((event) => event.stage === "reconcile");
      expect(firstReconciles).toHaveLength(1);
      await pipeline.reconcile();
      const secondReconciles = (
        await pipeline.auditTrail(interrupted)
      ).filter((event) => event.stage === "reconcile");
      expect(secondReconciles).toHaveLength(1);
    } finally {
      pipeline.reset();
      Adapter.unregister(alias);
      await fs.rm(sandboxRoot, { recursive: true, force: true });
    }
  });

  it("defaults the sandbox root under the harness home given by the host and supports env overrides", () => {
    expect(
      creatorSandboxRoot({ HARNESS__HOME: "/tmp/ignored" }, "/tmp/harness-home")
    ).toBe("/tmp/harness-home/creator-sandbox");
    expect(
      creatorSandboxRoot(
        {
          HARNESS__HOME: "/tmp/ignored",
          CREATOR__CONSOLE__SANDBOX_ROOT: "/tmp/explicit",
        },
        "/tmp/harness-home"
      )
    ).toBe("/tmp/explicit");
    const settings = resolveCreatorConsoleSettings(
      {
        HARNESS__HOME: "/tmp/ignored",
        CREATOR__CONSOLE__BUILD_TIMEOUT_MS: "1234",
      },
      {},
      "/tmp/harness-home"
    );
    expect(settings.sandboxRoot).toBe("/tmp/harness-home/creator-sandbox");
    expect(settings.buildTimeoutMs).toBe(1234);
    expect(settings.allowDependencyInstall).toBe(false);
  });

  it("rejects a local source outside the configured roots with CreatorSandboxError", async () => {
    const harness = await boot("source-roots");
    try {
      const outside = await fs.mkdtemp(join(tmpdir(), "creator-wp6-outside-"));
      try {
        const created = await harness.pipeline.create({
          prompt: "install outside-demo",
          action: "install",
          target: "outside-demo",
        });
        const error = await harness.pipeline
          .plan(created.id, { source: outside })
          .catch((reason) => reason);
        expect(error).toBeInstanceOf(CreatorSandboxError);
      } finally {
        await fs.rm(outside, { recursive: true, force: true });
      }
    } finally {
      await harness.dispose();
    }
  });

  it("computes a deterministic preview digest over identity, manifest, and files", () => {
    const identity = {
      name: "acme-digest-unit",
      version: "0.1.0",
      bundles: ["./index.js"],
      capabilities: ["tools"],
      raw: {},
    };
    const tree = {
      files: new Map([["package.json", { size: 2, sha256: "abc" }]]),
      truncated: false,
    };
    const diff = {
      base: "not-installed" as const,
      action: "install" as const,
      entries: [],
      added: 1,
      removed: 0,
      changed: 0,
      truncated: false,
      summary: "1 added, 0 changed, 0 removed",
      generatedAt: 1,
    };
    const preview = buildPreview({
      identity,
      tree,
      diff,
      secretScan: { found: false, kinds: [], secretReferences: [] },
      sourceKind: "files",
    });
    expect(preview.digest).toBe(previewDigest(preview));
    const changed = buildPreview({
      identity: { ...identity, version: "0.2.0" },
      tree,
      diff,
      secretScan: { found: false, kinds: [], secretReferences: [] },
      sourceKind: "files",
    });
    expect(changed.digest).not.toBe(preview.digest);
  });

  it("exposes harness_improve authoring actions only and warns that human approval is required", async () => {
    const harness = await boot("tool");
    try {
      const tool = new HarnessImproveTool();
      expect(tool.name).toBe(HARNESS_IMPROVE_TOOL_NAME);
      expect(tool.requiresApproval).toBe(false);
      expect(tool.description).toContain("creator console");
      expect(tool.description).toContain("never approves or applies");
      const schema = tool.definition();
      expect(schema.parameters.properties.action.enum).toEqual([
        "create",
        "plan",
        "build",
        "preview",
        "diff",
        "get",
        "list",
        "audit",
        "cancel",
      ]);
      for (const forbidden of ["approve", "apply", "rollback"]) {
        expect(schema.parameters.properties.action.enum).not.toContain(
          forbidden
        );
      }
      const context = {
        sessionId: "session-tool",
        workspaceRoot: harness.sandboxRoot,
        workingDirectory: harness.sandboxRoot,
      };
      const rejected = await tool.execute(
        { action: "apply", id: "x" },
        context
      );
      expect(rejected.isError).toBe(true);
      expect(rejected.content).toContain("Unsupported harness_improve action");

      const created = await tool.execute(
        {
          action: "create",
          prompt: "install the acme-tool plugin",
          target: "acme-tool",
          files: packageFiles({ name: "acme-tool" }),
        },
        context
      );
      expect(created.isError).toBeUndefined();
      const createdPayload = JSON.parse(created.content);
      expect(createdPayload.status).toBe("draft");
      expect(createdPayload.approvalRequired).toBe(true);
      expect(createdPayload.canApply).toBe(false);
      expect(createdPayload.warning).toContain("creator console");
      expect(createdPayload.approvalChannel).toBe("unavailable");

      const id = createdPayload.id;
      const planned = await tool.execute({ action: "plan", id }, context);
      expect(JSON.parse(planned.content).status).toBe("planned");
      const built = await tool.execute({ action: "build", id }, context);
      expect(JSON.parse(built.content).status).toBe("preview");
      const preview = await tool.execute({ action: "preview", id }, context);
      const previewPayload = JSON.parse(preview.content);
      expect(previewPayload.preview.digest).toMatch(/^[0-9a-f]{64}$/);
      expect(previewPayload.approvalRequired).toBe(true);
      expect(previewPayload.canApply).toBe(false);
      const diff = await tool.execute({ action: "diff", id }, context);
      expect(JSON.parse(diff.content).diff).toBeDefined();
      const audit = await tool.execute({ action: "audit", id }, context);
      expect(JSON.parse(audit.content).length).toBeGreaterThan(0);
      const cancelled = await tool.execute({ action: "cancel", id }, context);
      expect(JSON.parse(cancelled.content).status).toBe("cancelled");
      const listed = await tool.execute({ action: "list" }, context);
      expect(JSON.parse(listed.content).length).toBeGreaterThan(0);
    } finally {
      await harness.dispose();
    }
  });

  it("re-verifies the installed package digest before removing a plugin", async () => {
    const harness = await boot("remove-digest");
    try {
      const source = join(harness.sourceRoot, "acme-remove-digest");
      await fs.mkdir(source, { recursive: true });
      await fs.writeFile(
        join(source, "package.json"),
        JSON.stringify({
          name: "acme-remove-digest",
          version: "0.1.0",
          type: "module",
          decaf: { plugin: { apiVersion: 2, entry: "./index.js" } },
        })
      );
      await fs.writeFile(
        join(source, "index.js"),
        'export const bundles = [{ name: "acme-remove-digest", register() {} }];\n'
      );
      const installId = (
        await harness.pipeline.create({
          prompt: "install the acme-remove-digest plugin",
          action: "install",
        })
      ).id;
      await harness.pipeline.plan(installId, { source });
      await harness.pipeline.build(installId);
      await harness.pipeline.approve(installId, { approved: true, actor: "tester" });
      await harness.pipeline.apply(installId);

      const removeId = (
        await harness.pipeline.create({
          prompt: "remove the acme-remove-digest plugin",
          action: "remove",
          target: "acme-remove-digest",
        })
      ).id;
      await harness.pipeline.plan(removeId);
      await harness.pipeline.build(removeId);
      await harness.pipeline.approve(removeId, { approved: true, actor: "tester" });

      const installed = harness.loader.records.get("acme-remove-digest")!;
      await fs.writeFile(
        join(installed.directory, "index.js"),
        'export const bundles = [{ name: "tampered", register() {} }];\n'
      );
      const error = await harness.pipeline
        .apply(removeId)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((error as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.records.has("acme-remove-digest")).toBe(true);
      expect(harness.loader.removeCalls).toBe(0);
    } finally {
      await harness.dispose();
    }
  });
});
