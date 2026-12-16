/**
 * Regression coverage for SAA-3707 (settings-section mount).
 *
 * The `/settings` page — also served by `/settings/:section` such as
 * `/settings/projects` — must mount every enabled plugin's `settingsSection`
 * contribution. Before the fix no host rendered the open-kind
 * `byKind.settingsSection` catalog entries, so `/settings/projects` showed the
 * generic settings page with no projects section at all.
 *
 * The Angular `SettingsPage` template cannot be mounted by the plain ts-jest
 * runner (it uses `templateUrl` plus Ionic/decaf children), so this suite
 * follows the established `*-template-contract` pattern: it exercises the real
 * `ContributionRegistry` against a stub catalog and pins the real template,
 * route table, and static-module registration. The end-to-end mount is also
 * proven in `tests/e2e/settings-plugins-ui.e2e.ts`.
 */
import "@angular/compiler";
import "reflect-metadata";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { PluginContribution } from "@decaf-ts/ui-decorators/plugin";
import {
  StaticWidget,
  createApi,
  createLoader,
  createRegistry,
  createSseFetch,
} from "../../../../../../tests/unit/frontend/support";

const HARNESS_ROOT = process.cwd();
// The component source lives in the sibling `for-angular` checkout of the
// decaf-ts umbrella. A standalone harness-only checkout has no sibling, so the
// one test that reads the component source skips cleanly instead of ENOENT.
const SIBLING_PROJECT_SETTINGS = resolve(
  HARNESS_ROOT,
  "../for-angular/src/harness-ui/projects/harness-project-settings.component.ts"
);
const HAS_SIBLING_FOR_ANGULAR = existsSync(SIBLING_PROJECT_SETTINGS);

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function settingsSection(
  id: string,
  pluginId: string,
  extra: Record<string, unknown> = {},
): PluginContribution {
  return {
    kind: "settingsSection",
    id,
    pluginId,
    component: "HarnessProjectSettings",
    title: `harness.${id}.title`,
    ...extra,
  } as unknown as PluginContribution;
}

function catalog(
  revision: number,
  sections: PluginContribution[] = [],
): Record<string, unknown> {
  return {
    catalogRevision: revision,
    panels: [],
    pages: [],
    flow: [],
    theme: [],
    locales: [],
    llmProviders: [],
    byKind: { settingsSection: sections },
  };
}

async function flush(turns = 6): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

const scope = globalThis as unknown as Record<string, unknown>;

describe("settingsSection mount contract", () => {
  it("resolves the settings page template to render every settingsSection contribution", () => {
    const html = read("src/frontend/src/app/pages/settings/settings.page.html");

    // The host loops the registry view and mounts each contribution through the
    // shared renderer (the same outlet used by pages and panels).
    expect(html).toContain("@for (section of settingsSections()");
    expect(html).toContain('data-testid="settings-contribution"');
    expect(html).toContain(
      '<decaf-contribution [contribution]="section.contribution" [component]="section.component" />'
    );
    // The projects settings screen is the concrete contribution this regression
    // covers; the renderer resolves it by name from the static module.
    expect(html).not.toContain("ngx-decaf-harness-project-settings");
  });

  it("wires SettingsPage to the registry settings-section view", () => {
    const source = read("src/frontend/src/app/pages/settings/settings.page.ts");

    expect(source).toContain("import { DecafContributionComponent }");
    expect(source).toContain("inject(ContributionRegistry)");
    expect(source).toContain("this.registry.settingsSections()");
    expect(source).toContain("readonly settingsSections = computed");
    expect(source).toContain("DecafContributionComponent");
  });

  it("serves /settings and /settings/projects from the same page component", () => {
    const routes = read("src/frontend/src/app/app.routes.ts");

    expect(routes).toContain('path: "settings"');
    expect(routes).toContain('path: "settings/:section"');
    const settingsLoads = [
      ...routes.matchAll(
        /import\("\.\/pages\/settings\/settings\.page"\)\.then\(\(module\) => module\.SettingsPage\)/g
      ),
    ];
    expect(settingsLoads).toHaveLength(2);
  });

  it("registers HarnessProjectSettings in the static project plugin module", () => {
    const appConfig = read("src/frontend/src/app/app.config.ts");

    expect(appConfig).toMatch(
      /loader\.registerStatic\("projects",\s*\{\s*HarnessProjectsPage,\s*HarnessProjectSettings,\s*\}\s*\)/
    );
    expect(appConfig).toContain(
      "HarnessProjectSettings,"
    );
    expect(appConfig).toContain("} from \"@decaf-ts/for-angular/harness-ui\";");
  });

  (HAS_SIBLING_FOR_ANGULAR ? it : it.skip)(
    "surfaces the stable project-settings test ids",
    () => {
      const projectSettings = read(
        "../for-angular/src/harness-ui/projects/harness-project-settings.component.ts"
      );

      for (const testId of [
        "settings-project-select",
        "settings-edit",
        "settings-save",
        "settings-workspace-confirm",
        "settings-workspace-confirm-button",
        "settings-workspace-confirm-cancel",
      ]) {
        expect(projectSettings).toContain(`data-testid="${testId}"`);
      }
    }
  );
});

describe("settingsSection pre-fix regression guard", () => {
  // The pre-fix template had no host at all. The same matcher that accepts the
  // shipped template must reject that shape, proving the assertion is
  // discriminating rather than a tautology.
  const PREFIX_TEMPLATE =
    '<section class="harness-settings-page"><ngx-decaf-dsw-settings-drawer [open]="true"></ngx-decaf-dsw-settings-drawer></section>';

  function mountsSettingsSection(html: string): boolean {
    return (
      html.includes("@for (section of settingsSections()") &&
      html.includes("<decaf-contribution") &&
      html.includes('data-testid="settings-contribution"')
    );
  }

  it("accepts the shipped template", () => {
    const shipped = read("src/frontend/src/app/pages/settings/settings.page.html");
    expect(mountsSettingsSection(shipped)).toBe(true);
  });

  it("rejects the pre-fix template where no host rendered settingsSection", () => {
    expect(mountsSettingsSection(PREFIX_TEMPLATE)).toBe(false);
  });
});

describe("ContributionRegistry.settingsSections", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    scope["HARNESS_API_BASE_URL"] = "http://harness.test";
  });

  afterEach(() => {
    (globalThis as unknown as { fetch: typeof fetch }).fetch = originalFetch;
    delete scope["HARNESS_API_BASE_URL"];
    delete scope["document"];
  });

  it("reads open-kind settingsSection entries from the catalog byKind map", async () => {
    const harness = createSseFetch({
      catalogs: [
        catalog(1, [
          settingsSection("project-settings", "projects", { order: 2 }),
          settingsSection("workspace-settings", "workspaces", { order: 1 }),
        ]),
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const loader = createLoader();
    loader.registerStatic("projects", { HarnessProjectSettings: StaticWidget });
    const registry = createRegistry(createApi(), loader);
    await registry.start();

    const sections = registry.settingsSections();
    expect(sections.map((entry) => entry.contribution.id)).toEqual([
      "workspace-settings",
      "project-settings",
    ]);
    const project = sections.find(
      (entry) => entry.contribution.id === "project-settings"
    );
    expect(project?.state).toBe("ready");
    expect(project?.component).toBe(StaticWidget);

    registry.dispose();
    harness.closeSse();
  });

  it("returns an empty list for a catalog without byKind.settingsSection", async () => {
    const harness = createSseFetch({
      catalogs: [
        {
          catalogRevision: 1,
          panels: [],
          pages: [],
          flow: [],
          theme: [],
          locales: [],
          llmProviders: [],
        },
      ],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();

    expect(registry.settingsSections()).toEqual([]);

    registry.dispose();
    harness.closeSse();
  });

  it("merges locally registered settingsSection contributions with catalog entries", async () => {
    const harness = createSseFetch({
      catalogs: [catalog(1, [settingsSection("catalog-section", "projects")])],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const loader = createLoader();
    loader.registerStatic("projects", { HarnessProjectSettings: StaticWidget });
    const registry = createRegistry(createApi(), loader);
    await registry.start();

    const dispose = registry.registerLocal(
      settingsSection("local-section", "samples", { order: -1 }),
      StaticWidget
    );
    await flush();

    expect(
      registry.settingsSections().map((entry) => entry.contribution.id)
    ).toEqual(["local-section", "catalog-section"]);

    dispose();
    await flush();
    expect(
      registry.settingsSections().map((entry) => entry.contribution.id)
    ).toEqual(["catalog-section"]);

    registry.dispose();
    harness.closeSse();
  });

  it("marks a settingsSection with no resolvable module as unavailable instead of hiding it", async () => {
    const harness = createSseFetch({
      catalogs: [catalog(1, [settingsSection("broken-section", "unknown")])],
    });
    (globalThis as unknown as { fetch: typeof fetch }).fetch = harness.fetch;

    const registry = createRegistry(createApi(), createLoader());
    await registry.start();

    const [resolved] = registry.settingsSections();
    expect(resolved.contribution.id).toBe("broken-section");
    expect(resolved.state).toBe("unavailable");
    expect(resolved.component).toBeUndefined();

    registry.dispose();
    harness.closeSse();
  });
});
