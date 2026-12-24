import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarness, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const ENABLED_PLUGIN = "saa-4905-trust-enabled";
const DISABLED_PLUGIN = "saa-4905-trust-disabled";
const UNLISTED_PLUGIN = "saa-4905-trust-unlisted";

const root = mkdtempSync(join(tmpdir(), "harness-trust-gate-boot-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-trust-gate-boot-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-trust-gate-boot-home-"));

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

interface BootFixture {
  name: string;
  sentinelFile: string;
  alwaysFile: string;
  toolName: string;
  routePrefix: string;
}

const fixtures: BootFixture[] = [
  {
    name: ENABLED_PLUGIN,
    sentinelFile: join(root, `${ENABLED_PLUGIN}.top-level`),
    alwaysFile: join(root, `${ENABLED_PLUGIN}.always`),
    toolName: "saa_4905_trust_enabled_tool",
    routePrefix: "saa-4905-trust-enabled",
  },
  {
    name: DISABLED_PLUGIN,
    sentinelFile: join(root, `${DISABLED_PLUGIN}.top-level`),
    alwaysFile: join(root, `${DISABLED_PLUGIN}.always`),
    toolName: "saa_4905_trust_disabled_tool",
    routePrefix: "saa-4905-trust-disabled",
  },
  {
    name: UNLISTED_PLUGIN,
    sentinelFile: join(root, `${UNLISTED_PLUGIN}.top-level`),
    alwaysFile: join(root, `${UNLISTED_PLUGIN}.always`),
    toolName: "saa_4905_trust_unlisted_tool",
    routePrefix: "saa-4905-trust-unlisted",
  },
];

function writeBootFixture(fixture: BootFixture): void {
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
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(fixture.toolName)},
      description: "SAA-4905 trust gate boot fixture",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "trust-gate-tool-ok"; },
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

for (const fixture of fixtures) writeBootFixture(fixture);

describe("harness server integration: SAA-4905 plugin trust gate enforced at boot", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4905-trust-gate-boot" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginLoadingMode: "npm",
      pluginRoots: [root],
      pluginDirs: [],
      enabledPlugins: [ENABLED_PLUGIN, DISABLED_PLUGIN],
      disabledPlugins: [DISABLED_PLUGIN],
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
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("never evaluates or runs registerAlways for disabled and non-allowlisted plugins discovered at boot, while the enabled plugin activates", async () => {
    const { existsSync } = await import("node:fs");
    const enabled = fixtures.find((fixture) => fixture.name === ENABLED_PLUGIN)!;
    const disabled = fixtures.find(
      (fixture) => fixture.name === DISABLED_PLUGIN
    )!;
    const unlisted = fixtures.find(
      (fixture) => fixture.name === UNLISTED_PLUGIN
    )!;

    const plugins = await request<Array<Record<string, any>>>(
      `${baseUrl}/plugins`
    );
    expect(plugins.status).toBe(200);
    const byName = new Map(
      plugins.body.map((entry) => [String(entry.name), entry])
    );

    const enabledEntry = byName.get(ENABLED_PLUGIN);
    expect(enabledEntry?.enabled).toBe(true);
    expect(enabledEntry?.state).toBe("active");
    expect(existsSync(enabled.sentinelFile)).toBe(true);
    expect(existsSync(enabled.alwaysFile)).toBe(true);

    for (const blocked of [disabled, unlisted]) {
      const entry = byName.get(blocked.name);
      expect(entry?.enabled).toBe(false);
      expect(entry?.state).toBe("inactive");
      expect(existsSync(blocked.sentinelFile)).toBe(false);
      expect(existsSync(blocked.alwaysFile)).toBe(false);
      for (const path of [
        `/${blocked.routePrefix}/regular`,
        `/${blocked.routePrefix}/always`,
      ]) {
        expect((await request(`${baseUrl}${path}`)).status).toBe(404);
      }
    }

    const ownedBlockedRoutes = server.pluginHttp
      .describeRoutes()
      .filter((route) => route.owner === disabled.name || route.owner === unlisted.name);
    expect(ownedBlockedRoutes).toEqual([]);

    expect(
      (await request(`${baseUrl}/${enabled.routePrefix}/regular`)).status
    ).toBe(200);
    expect(
      (await request(`${baseUrl}/${enabled.routePrefix}/always`)).status
    ).toBe(200);
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter((route) => route.owner === enabled.name)
        .map((route) => route.path)
        .sort()
    ).toEqual(
      [
        `/${enabled.routePrefix}/regular`,
        `/${enabled.routePrefix}/always`,
      ].sort()
    );
  });
});
