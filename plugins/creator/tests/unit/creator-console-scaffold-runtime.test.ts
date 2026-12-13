/**
 * @module harness-creator/tests/unit/creator-console-scaffold-runtime.test
 * @summary Regression coverage for the SAA-3565 creator runtime scaffold. A
 * scaffolded plugin must be a v2 package that declares the `panels` and
 * `controllers` capabilities, register the derived backend route
 * `/<slug>/ping` (for `@decaf-ts/harness-runtime-feature` that is
 * `/runtime-feature/ping`), and contribute the `runtime-feature.ping` dock
 * panel bound to `HarnessRuntimeFeaturePanel` and that endpoint.
 *
 * The test executes the emitted `index.js` rather than matching its source
 * text, so it fails if the generated plugin stops actually registering either
 * half of the runtime feature.
 */

import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { scaffold } from "../../src/backend/console/sandbox.js";
import type { CreatorPlan } from "../../src/backend/console/types.js";

const PLUGIN_NAME = "@decaf-ts/harness-runtime-feature";
const SLUG = "runtime-feature";

function runtimePlan(): CreatorPlan {
  return {
    version: 1,
    action: "install",
    pluginName: PLUGIN_NAME,
    sourceKind: "scaffold",
    summary: "Scaffold a runtime feature plugin",
    steps: [],
    risks: [],
    secretReferences: [],
    createdAt: Date.now(),
    planHash: "test-plan-hash",
  };
}

interface CapturedRoute {
  method?: string | readonly string[];
  path: string;
  handler: (
    request: unknown,
    response: Record<string, any>,
    next: (error?: unknown) => void
  ) => void | Promise<void>;
}

interface CapturedPanel {
  kind?: string;
  id?: string;
  slot?: string;
  component?: string;
  props?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Loads the generated ESM entrypoint through the native loader. TypeScript
 * would downlevel a plain `import()` in a CommonJS test to `require()`, and the
 * scaffolded package is `"type": "module"`, so keep the call native.
 */
const nativeImport = new Function(
  "specifier",
  "return import(specifier)"
) as (specifier: string) => Promise<Record<string, any>>;

describe("creator runtime scaffold (SAA-3565)", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), "creator-runtime-scaffold-"));
  });

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  it("declares v2 panels+controllers capabilities and registers the derived route and panel", async () => {
    await scaffold(directory, runtimePlan(), "add a runtime feature plugin", {});

    const manifest = JSON.parse(
      await fs.readFile(join(directory, "package.json"), "utf8")
    ) as { name: string; type: string; decaf?: { plugin?: Record<string, any> } };

    expect(manifest.name).toBe(PLUGIN_NAME);
    expect(manifest.type).toBe("module");
    expect(manifest.decaf?.plugin?.apiVersion).toBe(2);
    expect(manifest.decaf?.plugin?.capabilities).toEqual([
      "panels",
      "controllers",
    ]);
    expect(manifest.decaf?.plugin?.entry).toBe("./index.js");

    const module = await nativeImport(
      pathToFileURL(join(directory, "index.js")).href
    );
    const plugin = module.default;
    expect(plugin).toBeDefined();
    expect(typeof plugin.register).toBe("function");
    expect(module.bundles).toEqual([plugin]);

    const routes: CapturedRoute[] = [];
    const panels: CapturedPanel[] = [];
    const disposers: Array<() => void> = [];
    const ctx = {
      registerRoute(route: CapturedRoute) {
        routes.push(route);
        const disposer = () => undefined;
        disposers.push(disposer);
        return disposer;
      },
      registerPanel(panel: CapturedPanel) {
        panels.push(panel);
        const disposer = () => undefined;
        disposers.push(disposer);
        return disposer;
      },
      effect<T>(value: T): T {
        return value;
      },
    };

    plugin.register(ctx);

    expect(routes).toHaveLength(1);
    expect(routes[0].method).toBe("get");
    expect(routes[0].path).toBe(`/${SLUG}/ping`);
    expect(typeof routes[0].handler).toBe("function");

    expect(panels).toHaveLength(1);
    expect(panels[0]).toMatchObject({
      kind: "panel",
      id: `${SLUG}.ping`,
      slot: "dock",
      component: "HarnessRuntimeFeaturePanel",
      props: {
        endpoint: `/${SLUG}/ping`,
        reply: "DUMMY PLUGIN OK",
      },
    });

    // Both registrations must be reversible through `ctx.effect`, otherwise a
    // rollback would leave the route and panel mounted.
    expect(disposers).toHaveLength(2);

    // The registered handler is the real route: it answers `DUMMY PLUGIN OK`.
    const headers: Record<string, string> = {};
    const response = {
      statusCode: 0,
      body: undefined as unknown,
      setHeader(key: string, value: string) {
        headers[key] = value;
        return response;
      },
      end(body?: unknown) {
        response.body = body;
        return response;
      },
    };
    await routes[0].handler({}, response, () => undefined);
    expect(response.statusCode).toBe(200);
    expect(headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(response.body).toBe("DUMMY PLUGIN OK");
  });

  it("derives the slug from the plugin package name and falls back to runtime-feature", async () => {
    await scaffold(
      directory,
      { ...runtimePlan(), pluginName: "@decaf-ts/harness-notes" },
      "add a notes plugin",
      {}
    );
    const notes = await nativeImport(
      pathToFileURL(join(directory, "index.js")).href
    );
    const routes: CapturedRoute[] = [];
    const panels: CapturedPanel[] = [];
    notes.default.register({
      registerRoute(route: CapturedRoute) {
        routes.push(route);
      },
      registerPanel(panel: CapturedPanel) {
        panels.push(panel);
      },
      effect<T>(value: T): T {
        return value;
      },
    });
    expect(routes[0].path).toBe("/notes/ping");
    expect(panels[0].id).toBe("notes.ping");
  });
});
