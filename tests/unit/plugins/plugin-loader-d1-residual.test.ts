import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  symlink,
  writeFile,
  utimes,
} from "node:fs/promises";
import { parse, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../core/tools/support";
import {
  createWp43Harness,
  runWp43Tool,
  type Wp43Harness,
} from "./wp43-support";
import { describe, beforeEach, afterEach } from "vitest";

interface SnapshotRecord {
  root: string;
  digest: string;
  cacheRoot: string;
  packageRoot: string;
}

interface D1PluginOptions {
  format: "esm" | "cjs";
  entry: string;
  files?: Record<string, string>;
}

function snapshotsOf(
  harness: Wp43Harness
): Map<string, SnapshotRecord> {
  return (
    harness.loader as unknown as {
      moduleSnapshots: Map<string, SnapshotRecord>;
    }
  ).moduleSnapshots;
}

function snapshotPackageRoot(
  snapshotRoot: string,
  sourceRoot: string
): string {
  return join(
    snapshotRoot,
    "fs",
    relative(parse(sourceRoot).root, sourceRoot)
  );
}

function safeToken(value: string): string {
  const cleaned = value
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 96);
  if (cleaned) return cleaned;
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

async function digestSourceTree(sourceRoot: string): Promise<string> {
  const records: string[] = [];
  const visit = async (directory: string, prefix: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (
        entry.name === ".git" ||
        entry.name === "node_modules" ||
        entry.name.startsWith(".staging-") ||
        entry.name.startsWith(".bak-")
      ) {
        continue;
      }
      const path = join(directory, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const info = await lstat(path);
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        await visit(path, rel);
        continue;
      }
      if (!info.isFile()) continue;
      const content = await readFile(path);
      const sha256 = createHash("sha256").update(content).digest("hex");
      records.push(`${rel}\u0000${info.size}\u0000${sha256}`);
    }
  };
  await visit(resolve(sourceRoot), "");
  return createHash("sha256").update(records.join("\n")).digest("hex");
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

async function writeD1Plugin(
  harness: Wp43Harness,
  name: string,
  options: D1PluginOptions
): Promise<string> {
  const directory = join(harness.sourceRoot, name);
  await mkdir(directory, { recursive: true });
  const entryFile = options.format === "esm" ? "entry.mjs" : "entry.cjs";
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "1.0.0",
        private: true,
        type: options.format === "esm" ? "module" : "commonjs",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["tools"],
            entry: `./${entryFile}`,
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(join(directory, entryFile), options.entry, "utf8");
  for (const [fileName, content] of Object.entries(options.files ?? {})) {
    await writeFile(join(directory, fileName), content, "utf8");
  }
  return directory;
}

describe("plugin loader D1 residual regressions", () => {
  const reporter = installReporter("unit-plugin-loader-d1-residual");
  let base: string;
  let harness: Wp43Harness;

  beforeEach(async () => {
    base = await tempDir("harness-d1-residual-");
    harness = await createWp43Harness(base);
  });

  afterEach(async () => {
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - ESM intra-plugin relative import stays inside the unique snapshot while an escaping relative import rewrites to the original source tree",
    async () => {
      const report = newReport();
      const name = "d1-relative-esm-plugin";
      const toolName = "d1_relative_esm_tool";
      const outsideFile = join(base, "shared", "outside.mjs");
      await mkdir(join(base, "shared"), { recursive: true });
      await writeFile(
        outsideFile,
        'export const outside = "outside-v1";\nexport const outsideUrl = import.meta.url;\n',
        "utf8"
      );

      const directory = await writeD1Plugin(harness, name, {
        format: "esm",
        entry: `import { value, moduleUrl } from "./nested.mjs";
import { outside, outsideUrl } from "../../shared/outside.mjs";
export const bundles = [{
  name: "d1-relative-esm-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description: "D1 relative specifier ESM fixture",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() {
        return [value, moduleUrl, outside, outsideUrl].join("|");
      },
    }));
  },
}];
`,
        files: {
          "nested.mjs":
            'export const value = "nested-v1";\nexport const moduleUrl = import.meta.url;\n',
        },
      });

      await harness.loader.status();
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled");
      report.assertToBe("active", enabled.state, "plugin active");
      report.assertToBe(undefined, enabled.error, "plugin has no error");

      const first = snapshotsOf(harness).get(name);
      report.assertToBeDefined(first, "first snapshot recorded");
      const firstPackageRoot = snapshotPackageRoot(first!.root, directory);
      report.assertToBe(
        firstPackageRoot,
        first!.packageRoot,
        "snapshot package root mirrors source path under fs"
      );
      const firstEntry = await readFile(
        join(first!.packageRoot, "entry.mjs"),
        "utf8"
      );
      const outsideUrl = pathToFileURL(outsideFile).href;
      report.assertToBe(
        true,
        firstEntry.includes('from "./nested.mjs"'),
        "intra-plugin relative import left relative in the snapshot"
      );
      report.assertToBe(
        false,
        firstEntry.includes("../../shared/outside.mjs"),
        "escaping relative specifier rewritten out of the snapshot"
      );
      report.assertToBe(
        true,
        firstEntry.includes(JSON.stringify(outsideUrl)),
        "escaping import points at the original source file URL"
      );

      const firstNestedUrl = pathToFileURL(
        join(first!.packageRoot, "nested.mjs")
      ).href;
      const firstOutput = await runWp43Tool(harness.tools, toolName, base);
      report.assertToBe(
        [
          "nested-v1",
          firstNestedUrl,
          "outside-v1",
          outsideUrl,
        ].join("|"),
        firstOutput,
        "intra-plugin import loads from snapshot; escaping import loads from original tree"
      );
      report.assertToBe(
        true,
        Boolean(firstOutput?.includes(firstNestedUrl)),
        "nested module URL is the unique snapshot URL"
      );

      await writeFile(
        join(directory, "nested.mjs"),
        'export const value = "nested-v2";\nexport const moduleUrl = import.meta.url;\n',
        "utf8"
      );
      const reloaded = await harness.loader.reload(name);
      report.assertToBe(true, reloaded.enabled, "plugin stays enabled after reload");
      report.assertToBe(undefined, reloaded.error, "reload has no error");

      const second = snapshotsOf(harness).get(name);
      report.assertToBeDefined(second, "second snapshot recorded");
      report.assertToBe(
        false,
        second!.root === first!.root,
        "reload created a new unique snapshot directory"
      );
      const secondNestedUrl = pathToFileURL(
        join(second!.packageRoot, "nested.mjs")
      ).href;
      const secondOutput = await runWp43Tool(harness.tools, toolName, base);
      report.assertToBe(
        [
          "nested-v2",
          secondNestedUrl,
          "outside-v1",
          outsideUrl,
        ].join("|"),
        secondOutput,
        "reload resolves the intra-plugin relative import under the new snapshot URL"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          firstSnapshot: first!.root,
          secondSnapshot: second!.root,
          firstOutput,
          secondOutput,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - CJS intra-plugin require stays relative inside the snapshot while an escaping relative require rewrites to the original absolute path",
    async () => {
      const report = newReport();
      const name = "d1-relative-cjs-plugin";
      const toolName = "d1_relative_cjs_tool";
      const outsideFile = join(base, "shared", "outside.cjs");
      await mkdir(join(base, "shared"), { recursive: true });
      await writeFile(
        outsideFile,
        'module.exports = { outside: "outside-cjs-v1", filename: __filename };\n',
        "utf8"
      );

      const directory = await writeD1Plugin(harness, name, {
        format: "cjs",
        entry: `const { value, filename } = require("./nested.cjs");
const { outside, filename: outsideFilename } = require("../../shared/outside.cjs");
module.exports = {
  bundles: [{
    name: "d1-relative-cjs-bundle",
    register(ctx) {
      ctx.effect(ctx.tools.register({
        name: ${JSON.stringify(toolName)},
        description: "D1 relative specifier CJS fixture",
        parameters: { type: "object", properties: {}, additionalProperties: false },
        async execute() {
          return [value, filename, outside, outsideFilename].join("|");
        },
      }));
    },
  }],
};
`,
        files: {
          "nested.cjs":
            'module.exports = { value: "nested-cjs-v1", filename: __filename };\n',
        },
      });

      await harness.loader.status();
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled");
      report.assertToBe("active", enabled.state, "plugin active");
      report.assertToBe(undefined, enabled.error, "plugin has no error");

      const snapshot = snapshotsOf(harness).get(name);
      report.assertToBeDefined(snapshot, "snapshot recorded");
      const packageRoot = snapshotPackageRoot(snapshot!.root, directory);
      report.assertToBe(
        packageRoot,
        snapshot!.packageRoot,
        "snapshot package root mirrors source path under fs"
      );
      const snapshotEntry = await readFile(
        join(snapshot!.packageRoot, "entry.cjs"),
        "utf8"
      );
      report.assertToBe(
        true,
        snapshotEntry.includes('require("./nested.cjs")'),
        "intra-plugin relative require left relative in the snapshot"
      );
      report.assertToBe(
        false,
        snapshotEntry.includes("../../shared/outside.cjs"),
        "escaping relative require rewritten out of the snapshot"
      );
      report.assertToBe(
        true,
        snapshotEntry.includes(JSON.stringify(outsideFile)),
        "escaping require points at the original absolute source path"
      );

      const expectedOutput = [
        "nested-cjs-v1",
        join(snapshot!.packageRoot, "nested.cjs"),
        "outside-cjs-v1",
        outsideFile,
      ].join("|");
      const output = await runWp43Tool(harness.tools, toolName, base);
      report.assertToBe(
        expectedOutput,
        output,
        "intra-plugin require loads from snapshot; escaping require loads from original tree"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          snapshot: snapshot!.root,
          output,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - pre-fix content-only snapshot cache with stale mirrored node_modules symlink is not reused and is pruned after a versioned snapshot is created",
    async () => {
      const report = newReport();
      const name = "d1-stale-cache-plugin";
      const toolName = "d1_stale_cache_tool";
      const directory = await writeD1Plugin(harness, name, {
        format: "esm",
        entry: `import { value } from "./nested.mjs";
export const bundles = [{
  name: "d1-stale-cache-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description: "D1 stale cache fixture",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return value; },
    }));
  },
}];
`,
        files: {
          "nested.mjs": 'export const value = "fresh-v1";\n',
        },
      });

      const sourceDigest = await digestSourceTree(directory);
      const cacheRoot = join(
        harness.installRoot,
        "module-cache",
        safeToken(name)
      );
      const oldRoot = join(cacheRoot, sourceDigest);
      const stalePackageRoot = snapshotPackageRoot(oldRoot, directory);
      const staleModules = join(base, "stale-node-modules");
      await mkdir(stalePackageRoot, { recursive: true });
      await mkdir(staleModules, { recursive: true });
      await writeFile(
        join(staleModules, "stale-marker.txt"),
        "stale node_modules\n",
        "utf8"
      );
      await writeFile(
        join(stalePackageRoot, "package.json"),
        JSON.stringify({
          name,
          version: "1.0.0",
          private: true,
          type: "module",
          decaf: {
            plugin: {
              apiVersion: 2,
              id: name,
              capabilities: ["tools"],
              entry: "./entry.mjs",
            },
          },
        }),
        "utf8"
      );
      await writeFile(
        join(stalePackageRoot, "entry.mjs"),
        'import { value } from "./nested.mjs";\nexport const bundles = [{ name: "stale", register() { void value; } }];\n',
        "utf8"
      );
      await writeFile(
        join(stalePackageRoot, "nested.mjs"),
        'export const value = "stale-v1";\n',
        "utf8"
      );
      await writeFile(join(oldRoot, ".ready"), sourceDigest, { mode: 0o600 });
      await symlink(
        staleModules,
        join(stalePackageRoot, "node_modules"),
        "dir"
      );
      // No user marker: only age tells the prune that nobody uses it.
      const longAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      await utimes(oldRoot, longAgo, longAgo);

      report.assertToBe(
        true,
        await pathExists(oldRoot),
        "pre-fix stale snapshot present before activation"
      );
      report.assertToBe(
        true,
        await pathExists(join(stalePackageRoot, "node_modules")),
        "pre-fix stale node_modules symlink present before activation"
      );

      await harness.loader.status();
      // The digest includes the symlink mode: fix it, so the run's own flags do not matter.
      const previousMode = process.env.NODE_PRESERVE_SYMLINKS;
      process.env.NODE_PRESERVE_SYMLINKS = "1";
      let enabled: Awaited<ReturnType<typeof harness.loader.enable>>;
      try {
        enabled = await harness.loader.enable(name);
      } finally {
        if (previousMode === undefined) delete process.env.NODE_PRESERVE_SYMLINKS;
        else process.env.NODE_PRESERVE_SYMLINKS = previousMode;
      }
      report.assertToBe(true, enabled.enabled, "plugin enabled");
      report.assertToBe("active", enabled.state, "plugin active");
      report.assertToBe(undefined, enabled.error, "plugin has no error");

      const expectedDigest = createHash("sha256")
        .update(`snapshot-v2\npreserve-symlinks\n${sourceDigest}`)
        .digest("hex");
      report.assertToBe(
        false,
        expectedDigest === sourceDigest,
        "versioned snapshot digest differs from pre-fix content-only digest"
      );

      const snapshot = snapshotsOf(harness).get(name);
      report.assertToBeDefined(snapshot, "fresh snapshot recorded");
      report.assertToBe(
        join(cacheRoot, expectedDigest),
        snapshot!.root,
        "fresh snapshot uses the versioned digest directory"
      );
      report.assertToBe(
        expectedDigest,
        snapshot!.digest,
        "fresh snapshot reports the versioned digest"
      );
      const ready = await readFile(
        join(snapshot!.root, ".ready"),
        "utf8"
      );
      report.assertToBe(
        expectedDigest,
        ready.trim(),
        "fresh ready marker carries the versioned digest"
      );
      const freshNested = await readFile(
        join(snapshot!.packageRoot, "nested.mjs"),
        "utf8"
      );
      report.assertToBe(
        'export const value = "fresh-v1";\n',
        freshNested,
        "fresh snapshot copied the current plugin content"
      );

      const output = await runWp43Tool(harness.tools, toolName, base);
      report.assertToBe(
        "fresh-v1",
        output,
        "plugin did not load stale pre-fix snapshot content"
      );

      report.assertToBe(
        false,
        await pathExists(oldRoot),
        "old pre-fix snapshot directory pruned after activation"
      );
      report.assertToBe(
        false,
        await pathExists(join(stalePackageRoot, "node_modules")),
        "stale mirrored node_modules symlink removed with the old snapshot"
      );
      const remaining = (
        await readdir(cacheRoot, { withFileTypes: true })
      )
        .filter(
          (entry) =>
            entry.isDirectory() &&
            !entry.name.startsWith(".staging-")
        )
        .map((entry) => entry.name)
        .sort();
      report.assertToEqual(
        [expectedDigest],
        remaining,
        "only the fresh versioned snapshot remains in the plugin cache"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sourceDigest,
          expectedDigest,
          snapshotRoot: snapshot!.root,
          remaining,
          output,
        },
      });
    }
  );
});
