import { describe, expect, vi } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Adapter, ModelService, Service } from "@decaf-ts/core";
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
import { CreatorRequest } from "../../src/backend/models/CreatorRequest.js";
import { evaluateCreatorPolicy } from "../../src/backend/console/policy.js";
import {
  buildPreview,
  hashTree,
  makeTreeWritable,
  previewDigest,
} from "../../src/backend/console/sandbox.js";
import type {
  CreatorPluginOperations,
  CreatorPluginStatus,
} from "../../src/backend/console/types.js";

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
  readonly installSpecs: string[] = [];
  readonly installModes: number[] = [];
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
    this.installSpecs.push(spec);
    this.installModes.push((await fs.stat(spec)).mode);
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
  } = {}
): Promise<Harness> {
  const alias = `creator-wp6-integrity-${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  const sandboxRoot = await fs.mkdtemp(
    join(tmpdir(), `creator-wp6-integrity-${prefix}-`)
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
  await pipeline.configure({
    loader,
    environment: {},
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
      await makeTreeWritable(sandboxRoot).catch(() => undefined);
      await fs.rm(sandboxRoot, { recursive: true, force: true });
    },
  };
}

function packageFiles(options: {
  name: string;
  version?: string;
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
  };
  return [
    { path: "package.json", content: `${JSON.stringify(manifest, null, 2)}\n` },
    {
      path: "index.js",
      content:
        'export const bundles = [{ name: "demo", register() {} }];\nexport default bundles[0];\n',
    },
    ...(options.extra ?? []),
  ];
}

async function listFiles(root: string, base = root): Promise<string[]> {
  const entries = await fs.readdir(root, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path, base)));
    } else if (entry.isFile()) {
      files.push(path.slice(base.length + 1).split("\\").join("/"));
    }
  }
  return files.sort((left, right) => left.localeCompare(right));
}

async function tamperStoredPreview(
  id: string,
  mutate: (preview: Record<string, any>) => void
): Promise<void> {
  const repo = ModelService.forModel(CreatorRequest);
  const row = await repo.read(id);
  const preview = JSON.parse(JSON.stringify(row.preview)) as Record<
    string,
    any
  >;
  mutate(preview);
  preview.digest = previewDigest(preview as any);
  const next = new CreatorRequest({
    ...row,
    preview: preview as any,
    updatedAt: Date.now(),
  });
  await repo.update(next);
}

async function writeLocalPackage(
  directory: string,
  name: string,
  extra: Array<{ path: string; content?: string; bytes?: Buffer }> = []
): Promise<void> {
  await fs.mkdir(directory, { recursive: true });
  const files = packageFiles({ name });
  for (const file of files) {
    const target = join(directory, ...file.path.split("/"));
    await fs.mkdir(dirname(target), { recursive: true });
    await fs.writeFile(target, file.content, "utf8");
  }
  for (const entry of extra) {
    const target = join(directory, ...entry.path.split("/"));
    await fs.mkdir(dirname(target), { recursive: true });
    await fs.writeFile(
      target,
      entry.bytes ?? Buffer.from(entry.content ?? "", "utf8")
    );
  }
}

describe("creator WP6 integrity regressions", () => {
  vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

  it("rejects symlinks directly in hashTree and during local-source build", async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), "creator-wp6-symlink-"));
    try {
      await fs.writeFile(join(dir, "package.json"), "{}\n", "utf8");
      await fs.writeFile(join(dir, "index.js"), "export default {};\n", "utf8");
      await fs.symlink("/etc/hosts", join(dir, "escape.js"));
      const error = await hashTree(dir, 50, 10_000).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(/symlink/i);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }

    const harness = await boot("symlink-build");
    try {
      const source = join(harness.sourceRoot, "acme-symlink");
      await writeLocalPackage(source, "acme-symlink");
      await fs.symlink("/etc/hosts", join(source, "escape.js"));
      const created = await harness.pipeline.create({
        prompt: "install acme-symlink",
        action: "install",
        target: "acme-symlink",
      });
      await harness.pipeline.plan(created.id, { source });
      const error = await harness.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect((await harness.pipeline.get(created.id)).status).toBe("failed");
      expect(harness.loader.installCalls).toBe(0);
    } finally {
      await harness.dispose();
    }
  });

  it("rejects non-regular entries in hashTree", async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), "creator-wp6-socket-"));
    const socketPath = join(dir, "sock");
    const server = createServer();
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(socketPath, () => resolve());
      });
      const error = await hashTree(dir, 50, 10_000).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(/non-regular entry/i);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects a symlink injected into buildDir after preview at approve and apply", async () => {
    const harness = await boot("symlink-tamper");
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-symlink-tamper",
        action: "install",
        target: "acme-symlink-tamper",
        files: packageFiles({ name: "acme-symlink-tamper" }),
      });
      await harness.pipeline.plan(created.id);
      const built = await harness.pipeline.build(created.id);
      const buildDir = join(harness.sandboxRoot, created.id, "build");
      await fs.chmod(buildDir, 0o700);
      await fs.symlink("/etc/hosts", join(buildDir, "escape.js"));

      const approveError = await harness.pipeline
        .approve(created.id, {
          approved: true,
          actor: "operator",
          previewDigest: built.preview!.digest,
        })
        .catch((reason) => reason);
      expect(approveError).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((approveError as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);
      expect(harness.loader.records.has("acme-symlink-tamper")).toBe(false);
      expect((await harness.pipeline.get(created.id)).status).toBe("preview");

      const second = await harness.pipeline.create({
        prompt: "install acme-symlink-apply",
        action: "install",
        target: "acme-symlink-apply",
        files: packageFiles({ name: "acme-symlink-apply" }),
      });
      await harness.pipeline.plan(second.id);
      const secondBuilt = await harness.pipeline.build(second.id);
      await harness.pipeline.approve(second.id, {
        approved: true,
        actor: "operator",
        previewDigest: secondBuilt.preview!.digest,
      });
      const secondBuildDir = join(harness.sandboxRoot, second.id, "build");
      await fs.chmod(secondBuildDir, 0o700);
      await fs.symlink("/etc/hosts", join(secondBuildDir, "escape.js"));

      const applyError = await harness.pipeline
        .apply(second.id)
        .catch((reason) => reason);
      expect(applyError).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((applyError as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);
      expect(harness.loader.records.has("acme-symlink-apply")).toBe(false);
      expect((await harness.pipeline.get(second.id)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }
  });

  it("rejects trees exceeding maxFiles instead of truncating", async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), "creator-wp6-maxfiles-"));
    try {
      await fs.writeFile(join(dir, "a.txt"), "a", "utf8");
      await fs.writeFile(join(dir, "b.txt"), "b", "utf8");
      await fs.writeFile(join(dir, "c.txt"), "c", "utf8");
      const error = await hashTree(dir, 2, 10_000).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(/2-file cap/i);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }

    const harness = await boot("maxfiles-build", {
      settings: { maxFiles: 2 },
    });
    try {
      const source = join(harness.sourceRoot, "acme-many");
      await writeLocalPackage(source, "acme-many", [
        { path: "a.txt", content: "a\n" },
        { path: "b.txt", content: "b\n" },
      ]);
      const created = await harness.pipeline.create({
        prompt: "install acme-many",
        action: "install",
        target: "acme-many",
      });
      await harness.pipeline.plan(created.id, { source });
      const error = await harness.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(/2-file cap/i);
      const view = await harness.pipeline.get(created.id);
      expect(view.status).toBe("failed");
      expect(view.preview).toBeUndefined();
    } finally {
      await harness.dispose();
    }
  });

  it("rejects buildPreview for truncated trees and unhashed file stamps", () => {
    const identity = {
      name: "acme-preview-unit",
      version: "0.1.0",
      bundles: ["./index.js"],
      capabilities: ["tools"],
      raw: {},
    };
    const diff = {
      base: "not-installed" as const,
      action: "install" as const,
      entries: [],
      added: 0,
      removed: 0,
      changed: 0,
      truncated: false,
      summary: "0 added, 0 changed, 0 removed",
      generatedAt: 1,
    };
    const secretScan = { found: false, kinds: [], secretReferences: [] };
    const truncatedTree = {
      files: new Map([
        ["package.json", { size: 2, sha256: "a".repeat(64) }],
      ]),
      truncated: true,
    };
    expect(() =>
      buildPreview({
        identity,
        tree: truncatedTree,
        diff,
        secretScan,
        sourceKind: "files",
      })
    ).toThrow(CreatorBuildError);

    const unhashedTree = {
      files: new Map([
        ["package.json", { size: 200_001, sha256: "unhashed:200001" }],
      ]),
      truncated: false,
    };
    expect(() =>
      buildPreview({
        identity,
        tree: unhashedTree,
        diff,
        secretScan,
        sourceKind: "files",
      })
    ).toThrow(CreatorBuildError);
  });

  it("rejects oversized or unhashed files and never previews them as unhashed", async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), "creator-wp6-maxbytes-"));
    try {
      await fs.writeFile(join(dir, "big.txt"), "x".repeat(600), "utf8");
      const error = await hashTree(dir, 50, 400).catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(
        /400-byte per-file hash cap/i
      );
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }

    const harness = await boot("maxbytes-build", {
      settings: { maxFileBytes: 1000 },
    });
    try {
      const source = join(harness.sourceRoot, "acme-big");
      await writeLocalPackage(source, "acme-big", [
        { path: "big.txt", content: "x".repeat(1500) },
      ]);
      const created = await harness.pipeline.create({
        prompt: "install acme-big",
        action: "install",
        target: "acme-big",
      });
      await harness.pipeline.plan(created.id, { source });
      const error = await harness.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorSandboxError);
      expect(String((error as Error).message)).toMatch(
        /1000-byte per-file hash cap/i
      );
      expect((await harness.pipeline.get(created.id)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }

    const clean = await boot("maxbytes-clean");
    try {
      const created = await clean.pipeline.create({
        prompt: "install acme-clean",
        action: "install",
        target: "acme-clean",
        files: packageFiles({
          name: "acme-clean",
          extra: [{ path: "docs/readme.txt", content: "hello\n" }],
        }),
      });
      await clean.pipeline.plan(created.id);
      const built = await clean.pipeline.build(created.id);
      expect(built.preview?.truncated).toBe(false);
      expect(built.preview?.fileCount).toBe(built.preview?.files.length);
      expect(built.preview?.files.length).toBe(3);
      for (const file of built.preview!.files) {
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(file.sha256.startsWith("unhashed:")).toBe(false);
      }
    } finally {
      await clean.dispose();
    }
  });

  it("rejects persisted previews tampered to truncated or unhashed at approve", async () => {
    const harness = await boot("preview-tamper");
    try {
      const truncated = await harness.pipeline.create({
        prompt: "install acme-truncated",
        action: "install",
        target: "acme-truncated",
        files: packageFiles({ name: "acme-truncated" }),
      });
      await harness.pipeline.plan(truncated.id);
      await harness.pipeline.build(truncated.id);
      await tamperStoredPreview(truncated.id, (preview) => {
        preview.truncated = true;
      });
      const truncatedError = await harness.pipeline
        .approve(truncated.id, { approved: true, actor: "operator" })
        .catch((reason) => reason);
      expect(truncatedError).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((truncatedError as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);

      const unhashed = await harness.pipeline.create({
        prompt: "install acme-unhashed",
        action: "install",
        target: "acme-unhashed",
        files: packageFiles({ name: "acme-unhashed" }),
      });
      await harness.pipeline.plan(unhashed.id);
      await harness.pipeline.build(unhashed.id);
      await tamperStoredPreview(unhashed.id, (preview) => {
        preview.files[0].sha256 = "unhashed:2";
      });
      const unhashedError = await harness.pipeline
        .approve(unhashed.id, { approved: true, actor: "operator" })
        .catch((reason) => reason);
      expect(unhashedError).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((unhashedError as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);
    } finally {
      await harness.dispose();
    }
  });

  it("rejects a post-approval extra file at apply", async () => {
    const harness = await boot("extra-file");
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-extra",
        action: "install",
        target: "acme-extra",
        files: packageFiles({ name: "acme-extra" }),
      });
      await harness.pipeline.plan(created.id);
      const built = await harness.pipeline.build(created.id);
      await harness.pipeline.approve(created.id, {
        approved: true,
        actor: "operator",
        previewDigest: built.preview!.digest,
      });
      const buildDir = join(harness.sandboxRoot, created.id, "build");
      await fs.chmod(buildDir, 0o700);
      await fs.writeFile(
        join(buildDir, "extra.js"),
        "export const extra = true;\n",
        "utf8"
      );

      const error = await harness.pipeline
        .apply(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((error as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);
      expect(harness.loader.records.has("acme-extra")).toBe(false);
      expect((await harness.pipeline.get(created.id)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }
  });

  it("rejects same-size content tampering at apply", async () => {
    const harness = await boot("same-size");
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-same-size",
        action: "install",
        target: "acme-same-size",
        files: packageFiles({ name: "acme-same-size" }),
      });
      await harness.pipeline.plan(created.id);
      const built = await harness.pipeline.build(created.id);
      await harness.pipeline.approve(created.id, {
        approved: true,
        actor: "operator",
        previewDigest: built.preview!.digest,
      });
      const file = join(harness.sandboxRoot, created.id, "build", "index.js");
      await fs.chmod(file, 0o600);
      const original = await fs.readFile(file, "utf8");
      const tampered = original.replace("bundles", "bundlez");
      expect(tampered).not.toBe(original);
      expect(Buffer.byteLength(tampered, "utf8")).toBe(
        Buffer.byteLength(original, "utf8")
      );
      await fs.writeFile(file, tampered, "utf8");

      const error = await harness.pipeline
        .apply(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPreviewDigestMismatch);
      expect((error as CreatorPreviewDigestMismatch).code).toBe(409);
      expect(harness.loader.installCalls).toBe(0);
      expect(harness.loader.records.has("acme-same-size")).toBe(false);
    } finally {
      await harness.dispose();
    }
  });

  it("installs only the approved file set from the immutable verified copy", async () => {
    const harness = await boot("verified-copy");
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-verified",
        action: "install",
        target: "acme-verified",
        files: packageFiles({
          name: "acme-verified",
          extra: [{ path: "docs/note.txt", content: "approved\n" }],
        }),
      });
      await harness.pipeline.plan(created.id);
      const built = await harness.pipeline.build(created.id);
      await harness.pipeline.approve(created.id, {
        approved: true,
        actor: "operator",
        previewDigest: built.preview!.digest,
      });
      const applied = await harness.pipeline.apply(created.id);
      expect(applied.status).toBe("applied");
      expect(harness.loader.installCalls).toBe(1);
      const verifiedDir = join(harness.sandboxRoot, created.id, "verified");
      expect(harness.loader.installSpecs).toEqual([verifiedDir]);
      expect(harness.loader.installModes[0] & 0o222).toBe(0);
      const expected = built.preview!.files
        .map((file) => file.path)
        .sort((left, right) => left.localeCompare(right));
      const installed = harness.loader.records.get("acme-verified")!;
      const installedFiles = await listFiles(installed.directory);
      expect(installedFiles).toEqual(expected);
      expect(installedFiles).not.toContain("extra.js");
      expect(await fs.stat(verifiedDir).catch(() => null)).toBeNull();
    } finally {
      await harness.dispose();
    }
  });

  it("rejects protected imports in non-allowlisted extensions policy and pipeline", async () => {
    const cases = [
      {
        path: "scripts/deploy.py",
        content: 'import x from "@decaf-ts/harness/guard"\nexport default x;\n',
      },
      {
        path: "src/Widget.vue",
        content: 'const x = require("PluginLoader");\n',
      },
      {
        path: "scripts/task.coffee",
        content: 'x = require("PluginLoader")\n',
      },
      {
        path: "src/dynamic.ts",
        content: 'const mod = await import("@decaf-ts/harness/guard");\n',
      },
      {
        path: "tools/resolve.cjs",
        content: 'const target = require.resolve("PluginLoader");\n',
      },
      {
        path: "tools/meta.mjs",
        content: 'const target = import.meta.resolve("@decaf-ts/harness/guard");\n',
      },
      {
        path: "src/reexport.ts",
        content: 'export { guard } from "@decaf-ts/harness/guard";\n',
      },
      {
        path: "src/star.ts",
        content: 'export * from "@decaf-ts/harness/guard";\n',
      },
      {
        path: "src/bare.js",
        content: 'import "@decaf-ts/harness/guard";\n',
      },
    ];
    for (const entry of cases) {
      const decision = await evaluateCreatorPolicy({
        pluginName: "acme-policy-ext",
        sourceFiles: [entry],
      });
      expect(decision.allowed).toBe(false);
      expect(
        decision.violations.some((violation) =>
          violation.startsWith(`protected reference in "${entry.path}"`)
        )
      ).toBe(true);
    }

    const harness = await boot("policy-ext");
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-policy-py",
        action: "install",
        target: "acme-policy-py",
        files: packageFiles({
          name: "acme-policy-py",
          extra: [
            {
              path: "scripts/deploy.py",
              content:
                'import x from "@decaf-ts/harness/guard"\nexport default x;\n',
            },
          ],
        }),
      });
      await harness.pipeline.plan(created.id);
      const error = await harness.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPolicyError);
      expect((error as CreatorPolicyError).code).toBe(403);
      expect((error as CreatorPolicyError).violations).toContain(
        'protected reference in "scripts/deploy.py"'
      );
      expect((await harness.pipeline.get(created.id)).status).toBe("failed");
      const audit = await harness.pipeline.auditTrail(created.id);
      const denied = audit.find((event) => event.stage === "build");
      expect(denied?.outcome).toBe("denied");
      expect(denied?.metadata?.policy).toMatchObject({ allowed: false });
    } finally {
      await harness.dispose();
    }
  });

  it("rejects oversized files in policy instead of skipping them", async () => {
    const direct = await evaluateCreatorPolicy({
      pluginName: "acme-policy-big",
      sourceFiles: [{ path: "notes/big.txt", content: "a".repeat(300_000) }],
    });
    expect(direct.allowed).toBe(false);
    expect(direct.violations).toContain('oversized file "notes/big.txt"');

    const harness = await boot("policy-big", {
      settings: { maxFileBytes: 400_000, maxSnapshotBytes: 2_000_000 },
    });
    try {
      const created = await harness.pipeline.create({
        prompt: "install acme-oversized",
        action: "install",
        target: "acme-oversized",
        files: packageFiles({
          name: "acme-oversized",
          extra: [{ path: "notes/big.txt", content: "a".repeat(300_000) }],
        }),
      });
      await harness.pipeline.plan(created.id);
      const error = await harness.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPolicyError);
      expect((error as CreatorPolicyError).code).toBe(403);
      expect((error as CreatorPolicyError).violations).toContain(
        'oversized file "notes/big.txt"'
      );
      expect((await harness.pipeline.get(created.id)).status).toBe("failed");
      const audit = await harness.pipeline.auditTrail(created.id);
      const denied = audit.find((event) => event.stage === "build");
      expect(denied?.outcome).toBe("denied");
      expect(denied?.metadata?.policy).toMatchObject({ allowed: false });
    } finally {
      await harness.dispose();
    }
  });

  it("rejects unsupported, unreadable, and protected-path entries in policy", async () => {
    const directSource = await evaluateCreatorPolicy({
      pluginName: "acme-policy-direct",
      sourceFiles: [
        { path: "binary.dat", content: "a\0b" },
        { path: "src/backend/approval/bridge.py", content: "print('ok')\n" },
      ],
    });
    expect(directSource.allowed).toBe(false);
    expect(directSource.violations).toContain('unsupported file "binary.dat"');
    expect(directSource.violations).toContain(
      'protected path "src/backend/approval/bridge.py"'
    );

    const dir = await fs.mkdtemp(join(tmpdir(), "creator-policy-files-"));
    try {
      await fs.mkdir(join(dir, "src", "backend", "approval"), {
        recursive: true,
      });
      await fs.writeFile(
        join(dir, "binary.dat"),
        Buffer.from([0xff, 0xfe, 0xfd, 0xfc])
      );
      await fs.writeFile(
        join(dir, "nul.js"),
        Buffer.from("const ok = 1;\0\n")
      );
      await fs.writeFile(
        join(dir, "src", "backend", "approval", "bridge.py"),
        "print('ok')\n",
        "utf8"
      );
      await fs.writeFile(join(dir, "harmless.py"), "print('ok')\n", "utf8");
      const decision = await evaluateCreatorPolicy({
        pluginName: "acme-policy-dir",
        directory: dir,
        files: [
          "binary.dat",
          "nul.js",
          "missing.js",
          "src/backend/approval/bridge.py",
          "harmless.py",
        ],
      });
      expect(decision.allowed).toBe(false);
      expect(decision.checkedFiles).toBe(5);
      expect(decision.violations).toEqual(
        expect.arrayContaining([
          'unsupported file "binary.dat"',
          'unsupported file "nul.js"',
          'unreadable file "missing.js"',
          'protected path "src/backend/approval/bridge.py"',
        ])
      );
      expect(
        decision.violations.some((violation) =>
          violation.includes("harmless.py")
        )
      ).toBe(false);

      await fs.symlink(
        join(dir, "harmless.py"),
        join(dir, "link.py")
      );
      const symlinked = await evaluateCreatorPolicy({
        pluginName: "acme-policy-dir",
        directory: dir,
        files: ["link.py"],
      });
      expect(symlinked.allowed).toBe(false);
      expect(symlinked.violations).toContain('unsupported entry "link.py"');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }

    const harness = await boot("policy-binary");
    try {
      const source = join(harness.sourceRoot, "acme-binary");
      await writeLocalPackage(source, "acme-binary", [
        { path: "data.bin", bytes: Buffer.from([0xff, 0xfe, 0xfd]) },
      ]);
      const created = await harness.pipeline.create({
        prompt: "install acme-binary",
        action: "install",
        target: "acme-binary",
      });
      await harness.pipeline.plan(created.id, { source });
      const error = await harness.pipeline
        .build(created.id)
        .catch((reason) => reason);
      expect(error).toBeInstanceOf(CreatorPolicyError);
      expect((error as CreatorPolicyError).code).toBe(403);
      expect((error as CreatorPolicyError).violations).toContain(
        'unsupported file "data.bin"'
      );
      expect((await harness.pipeline.get(created.id)).status).toBe("failed");
    } finally {
      await harness.dispose();
    }
  });
});
