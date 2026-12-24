import "reflect-metadata";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootHarness,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const PATCH_DISABLED = "saa-4909-patch-disabled";
const HARD_DISABLED_PATCH_ENABLED = "saa-4909-hard-disabled-patch-enabled";
const PATCH_OVERLAP = "saa-4909-patch-overlap";
const PATCH_ONLY = "saa-4909-patch-only";

const root = mkdtempSync(join(tmpdir(), "harness-patch-overlay-sentinel-"));
const sentinelRoot = mkdtempSync(
  join(tmpdir(), "harness-patch-overlay-sentinels-")
);
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-patch-overlay-sentinel-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-patch-overlay-sentinel-home-")
);
const patchPath = join(root, "harness.patch.json");

const ENV_KEYS = [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__HOME",
] as const;
const previousEnv = new Map<string, string | undefined>(
  ENV_KEYS.map((key) => [key, process.env[key]])
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface SentinelFixture {
  name: string;
  toolName: string;
  routePrefix: string;
  sentinelFile: string;
  alwaysFile: string;
  setupFile: string;
  registerFile: string;
}

const fixtures: SentinelFixture[] = [
  PATCH_DISABLED,
  HARD_DISABLED_PATCH_ENABLED,
  PATCH_OVERLAP,
  PATCH_ONLY,
].map((name) => ({
  name,
  toolName: `${name.replace(/-/g, "_")}_tool`,
  routePrefix: name,
  sentinelFile: join(sentinelRoot, `${name}.top-level`),
  alwaysFile: join(sentinelRoot, `${name}.always`),
  setupFile: join(sentinelRoot, `${name}.setup`),
  registerFile: join(sentinelRoot, `${name}.register`),
}));

function writeFixturePlugin(fixture: SentinelFixture): void {
  const directory = join(root, fixture.name);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name: fixture.name,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: fixture.name,
            capabilities: ["tools", "controllers"],
            bundles: ["./bundle.mjs"],
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  writeFileSync(
    join(directory, "bundle.mjs"),
    `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(fixture.sentinelFile)}, ${JSON.stringify(
      `${fixture.name}:module-evaluated`
    )});
export const fixtureDefinition = {
  id: ${JSON.stringify(`${fixture.name}-definition`)},
  setup() {
    writeFileSync(${JSON.stringify(fixture.setupFile)}, ${JSON.stringify(
      `${fixture.name}:definition-setup`
    )});
  },
};
export const bundles = [{
  name: ${JSON.stringify(`${fixture.name}-bundle`)},
  registerAlways(ctx) {
    writeFileSync(${JSON.stringify(fixture.alwaysFile)}, ${JSON.stringify(
      `${fixture.name}:register-always`
    )});
    ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(`/${fixture.routePrefix}/always`)},
      handler(_request, response) {
        response.statusCode = 200;
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end("always-ok");
      },
    });
  },
  register(ctx) {
    writeFileSync(${JSON.stringify(fixture.registerFile)}, ${JSON.stringify(
      `${fixture.name}:register`
    )});
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(fixture.toolName)},
      description: "SAA-4909 patch overlay sentinel fixture",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "patch-overlay-tool-ok"; },
    }));
    ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(`/${fixture.routePrefix}/regular`)},
      handler(_request, response) {
        response.statusCode = 200;
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end("regular-ok");
      },
    });
  },
}];
`,
    "utf8"
  );
}

for (const fixture of fixtures) writeFixturePlugin(fixture);

function fixtureByName(name: string): SentinelFixture {
  return fixtures.find((fixture) => fixture.name === name)!;
}

describe("harness server integration: SAA-4907 patch-overlay boot kill-switch and disabled-wins precedence", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    writeFileSync(
      patchPath,
      JSON.stringify(
        {
          plugins: {
            enable: [
              HARD_DISABLED_PATCH_ENABLED,
              PATCH_OVERLAP,
              PATCH_ONLY,
            ],
            disable: [PATCH_DISABLED, PATCH_OVERLAP],
          },
        },
        null,
        2
      ),
      "utf8"
    );
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4909-patch-overlay-sentinel" },
      port: 0,
      host: "127.0.0.1",
      patchPath,
      pluginLoadingMode: "npm",
      pluginRoots: [root],
      pluginDirs: [],
      enabledPlugins: [PATCH_DISABLED, PATCH_OVERLAP],
      disabledPlugins: [HARD_DISABLED_PATCH_ENABLED],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    for (const key of ENV_KEYS) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await removeDir(root);
    await removeDir(sentinelRoot);
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("never evaluates modules, runs registerAlways/setup/register, or mounts surfaces for patch-disabled plugins at boot", async () => {
    const plugins = await request<Array<Record<string, any>>>(
      `${baseUrl}/plugins`
    );
    expect(plugins.status).toBe(200);
    const byName = new Map(
      plugins.body.map((entry) => [String(entry.name), entry])
    );

    for (const name of [
      PATCH_DISABLED,
      HARD_DISABLED_PATCH_ENABLED,
      PATCH_OVERLAP,
    ]) {
      const fixture = fixtureByName(name);
      const entry = byName.get(name);
      expect(entry).toBeDefined();
      expect(entry?.enabled).toBe(false);
      expect(entry?.state).toBe("inactive");
      expect(existsSync(fixture.sentinelFile)).toBe(false);
      expect(existsSync(fixture.alwaysFile)).toBe(false);
      expect(existsSync(fixture.setupFile)).toBe(false);
      expect(existsSync(fixture.registerFile)).toBe(false);
      expect(toolsOf().get(fixture.toolName)).toBeUndefined();
      for (const path of [
        `/${fixture.routePrefix}/regular`,
        `/${fixture.routePrefix}/always`,
      ]) {
        expect((await request(`${baseUrl}${path}`)).status).toBe(404);
      }
      expect(
        server.pluginHttp
          .describeRoutes()
          .filter((route) => route.owner === name)
      ).toEqual([]);
    }
  });

  it("activates a patch-only enabled plugin as the sentinel control", async () => {
    const fixture = fixtureByName(PATCH_ONLY);
    const plugins = await request<Array<Record<string, any>>>(
      `${baseUrl}/plugins`
    );
    expect(plugins.status).toBe(200);
    const entry = plugins.body.find((plugin) => plugin.name === PATCH_ONLY);
    expect(entry?.enabled).toBe(true);
    expect(entry?.state).toBe("active");
    expect(existsSync(fixture.sentinelFile)).toBe(true);
    expect(existsSync(fixture.alwaysFile)).toBe(true);
    expect(existsSync(fixture.setupFile)).toBe(true);
    expect(existsSync(fixture.registerFile)).toBe(true);
    expect(toolsOf().get(fixture.toolName)).toBeDefined();
    expect(
      (await request(`${baseUrl}/${fixture.routePrefix}/regular`)).status
    ).toBe(200);
    expect(
      (await request(`${baseUrl}/${fixture.routePrefix}/always`)).status
    ).toBe(200);
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter((route) => route.owner === PATCH_ONLY)
        .map((route) => route.path)
        .sort()
    ).toEqual(
      [
        `/${fixture.routePrefix}/regular`,
        `/${fixture.routePrefix}/always`,
      ].sort()
    );
  });
});
