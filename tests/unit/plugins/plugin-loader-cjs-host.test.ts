import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { removeDir, tempDir } from "../core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, "../../..");
const SRC_LOADER = join(
  ROOT,
  "src",
  "backend",
  "plugins",
  "PluginLoaderService.ts"
);

async function writeEsmPlugin(
  directory: string,
  name: string
): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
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
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "entry.mjs"),
    `export const bundles = [{
  name: "${name}-bundle",
  register(ctx) {
    ctx.effect(() => undefined, { label: "cjs-host-noop" });
  },
}];
`,
    "utf8"
  );
}

describe("PluginLoaderService in a CommonJS host", () => {
  let base: string;
  let installRoot: string;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-cjs-host-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("activates an ESM-only plugin loaded through require()", async () => {
    const name = "cjs-host-esm-plugin";
    await writeEsmPlugin(join(installRoot, name), name);
    const script = join(base, "driver.cjs");
    await writeFile(
      script,
      `require(${JSON.stringify(require.resolve("reflect-metadata"))});
const { PluginLoaderService } = require(${JSON.stringify(SRC_LOADER)});
const loader = new PluginLoaderService();
loader.initialize(
  { roots: [${JSON.stringify(installRoot)}], installRoot: ${JSON.stringify(installRoot)}, enabled: [${JSON.stringify(name)}] },
  (plugin) => ({
    plugin,
    tools: { register: () => () => undefined },
    prompts: { section: () => () => undefined, addContext: () => () => undefined, variable: () => () => undefined },
    skills: { registerProvider: () => () => undefined },
    effect: () => undefined,
  })
);
loader
  .activateAll()
  .then((statuses) => {
    process.stdout.write("\\n__CJS_HOST_RESULT__" + JSON.stringify(statuses.map((s) => ({ name: s.name, state: s.state, error: s.error }))) + "\\n");
    process.exit(0);
  })
  .catch((error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error));
    process.exit(1);
  });
`,
      "utf8"
    );
    const result = spawnSync(
      process.execPath,
      ["--import", require.resolve("tsx"), script],
      { cwd: ROOT, encoding: "utf8", timeout: 60000 }
    );
    expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
    const marker = result.stdout.split("__CJS_HOST_RESULT__").pop() ?? "";
    const statuses = JSON.parse(marker.trim()) as Array<{
      name: string;
      state: string;
    }>;
    expect(statuses).toContainEqual(
      expect.objectContaining({ name, state: "active" })
    );
  }, 90000);
});
