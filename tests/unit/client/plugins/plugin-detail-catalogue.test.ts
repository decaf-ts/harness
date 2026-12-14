// SAA-3621 P9-L: the README tab must render the engine-generated contribution
// catalogue grouped by surface, with label/description/location, per-group and
// total counts, a label/description/location/id search, and explicit empty /
// no-match / truncated states. `contributions` and `info` stay available.
//
// The plain ts-jest harness has no ngtsc transform, so the decorated component
// cannot be JIT-rendered here. The behaviour is exercised against the real
// component class inside an injector (signals + computed), and the DOM contract
// (test ids, grouping attributes, bounded scroll region) is pinned from source.
jest.mock("@decaf-ts/for-angular", () => ({
  DecafTranslatePipe: class DecafTranslatePipeStub {},
}));

import "@angular/compiler";
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Injector, runInInjectionContext } from "@angular/core";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import type {
  HarnessPluginCatalogueEntry,
  HarnessPluginDetail,
} from "../../../../src/client/app/services/harness-api.client";
import { PluginDetailPanelComponent } from "../../../../src/client/app/pages/plugins/plugin-detail-panel.component";

const HARNESS_ROOT = resolve(__dirname, "../../../../");

function entry(
  surface: string,
  id: string,
  label: string,
  description: string,
  location: string,
): HarnessPluginCatalogueEntry {
  return { surface, id, label, description, location, type: surface };
}

const CATALOGUE: HarnessPluginCatalogueEntry[] = [
  entry("page", "skill.deploy.page", "Deploy page", "Opens the deploy pipeline", "/deploy"),
  entry("panel", "skill.deploy.sidebar", "Deploy sidebar", "Shows the deploy widget", "slot:sidebar"),
  entry("tool", "skill.deploy.run", "Deploy tool", "Runs the deploy tool", "tool:deploy"),
  entry("skill", "skill.deploy", "Deploy skill", "Guides a deploy run", "skill:deploy"),
  entry("controller", "DeployController", "DeployController", "Serves deploy health", "DeployController"),
];

function detail(
  overrides: Partial<HarnessPluginDetail> = {},
): HarnessPluginDetail {
  return {
    name: "@decaf-ts/harness-deploy",
    version: "1.2.0",
    enabled: true,
    trustModel: "process",
    bundles: ["base"],
    capabilities: ["panels", "controllers"],
    description: "Deploy everything.",
    readme: "# Deploy\n\nA deploy plugin.",
    generatedReadme: "# Deploy\n\n## What this plugin adds\n",
    readmeTruncated: false,
    changelogTruncated: false,
    contributions: [
      {
        kind: "page",
        id: "skill.deploy.page",
        label: "Deploy page",
        description: "Opens the deploy pipeline",
        location: "/deploy",
      },
      {
        kind: "panel",
        id: "skill.deploy.sidebar",
        label: "Deploy sidebar",
        description: "Shows the deploy widget",
        location: "slot:sidebar",
      },
    ],
    catalogue: CATALOGUE,
    catalogueTruncated: false,
    versions: [{ version: "1.2.0", current: true }],
    ...overrides,
  };
}

function createPanel(pluginDetail: (name: string) => Promise<HarnessPluginDetail>) {
  const api = { pluginDetail: jest.fn(pluginDetail) };
  const injector = Injector.create({
    providers: [{ provide: HarnessApiClient, useValue: api }],
  });
  const panel = runInInjectionContext(
    injector,
    () => new PluginDetailPanelComponent(),
  );
  panel.pluginName = "@decaf-ts/harness-deploy";
  return { panel, api };
}

function tick(): Promise<void> {
  return new Promise((done) => setTimeout(done, 0));
}

describe("PluginDetailPanelComponent README catalogue (SAA-3621)", () => {
  it("renders every surface's label, description and location with per-group and total counts", async () => {
    const { panel, api } = createPanel(async () => detail());
    panel.reload();
    await tick();

    expect(api.pluginDetail).toHaveBeenCalledWith("@decaf-ts/harness-deploy");
    expect(panel.status()).toBe("ready");
    expect(panel.catalogue()).toHaveLength(CATALOGUE.length);

    // Summary count is the catalogue length when nothing is filtered.
    expect(panel.filteredCatalogue()).toHaveLength(CATALOGUE.length);

    const groups = panel.catalogueGroups();
    expect(groups.map((group) => group.surface)).toEqual(
      expect.arrayContaining(["page", "panel", "tool", "skill", "controller"]),
    );

    // Groups are labelled by surface and carry exactly their own entries.
    const labels = Object.fromEntries(
      groups.map((group) => [group.surface, group.label]),
    );
    expect(labels["page"]).toBe("Pages");
    expect(labels["panel"]).toBe("Panels");
    expect(labels["tool"]).toBe("Tools");
    expect(labels["skill"]).toBe("Skills");
    expect(labels["controller"]).toBe("HTTP controllers");
    for (const group of groups) {
      const expected = CATALOGUE.filter((item) => item.surface === group.surface);
      expect(group.items).toHaveLength(expected.length);
      expect(group.items.map((item) => item.id).sort()).toEqual(
        expected.map((item) => item.id).sort(),
      );
    }

    // Every entry keeps its label, description and location.
    const rendered = groups.flatMap((group) => group.items);
    for (const expected of CATALOGUE) {
      const found = rendered.find(
        (item) => item.surface === expected.surface && item.id === expected.id,
      );
      expect(found).toBeDefined();
      expect(found?.label).toBe(expected.label);
      expect(found?.description).toBe(expected.description);
      expect(found?.location).toBe(expected.location);
    }
  });

  it("filters by label, description, location and id; a non-match empties the groups", async () => {
    const { panel } = createPanel(async () => detail());
    panel.reload();
    await tick();

    panel.setCatalogueQuery("deploy page");
    expect(panel.filteredCatalogue().map((item) => item.id)).toEqual([
      "skill.deploy.page",
    ]);

    panel.setCatalogueQuery("widget");
    expect(panel.filteredCatalogue().map((item) => item.id)).toEqual([
      "skill.deploy.sidebar",
    ]);

    panel.setCatalogueQuery("slot:sidebar");
    expect(panel.filteredCatalogue().map((item) => item.id)).toEqual([
      "skill.deploy.sidebar",
    ]);

    panel.setCatalogueQuery("skill.deploy.run");
    expect(panel.filteredCatalogue().map((item) => item.id)).toEqual([
      "skill.deploy.run",
    ]);

    panel.setCatalogueQuery("no-such-contribution");
    expect(panel.filteredCatalogue()).toHaveLength(0);
    expect(panel.catalogueGroups()).toHaveLength(0);

    panel.setCatalogueQuery("");
    expect(panel.filteredCatalogue()).toHaveLength(CATALOGUE.length);
  });

  it("shows the disabled empty state and never keeps stale entries across reloads", async () => {
    let next: HarnessPluginDetail = detail();
    const { panel } = createPanel(async () => next);

    panel.reload();
    await tick();
    expect(panel.catalogue()).toHaveLength(CATALOGUE.length);

    next = detail({
      enabled: false,
      catalogue: [],
      catalogueTruncated: false,
      contributions: [],
      generatedReadme: "",
      readme: "# Deploy\n",
    });
    panel.reload();
    await tick();

    expect(panel.catalogue()).toHaveLength(0);
    expect(panel.catalogueGroups()).toHaveLength(0);
    expect(panel.filteredCatalogue()).toHaveLength(0);
    expect(panel.detail()?.enabled).toBe(false);
  });

  it("surfaces catalogueTruncated so the note is rendered instead of silently dropping entries", async () => {
    const { panel } = createPanel(async () =>
      detail({ catalogueTruncated: true }),
    );
    panel.reload();
    await tick();

    expect(panel.detail()?.catalogueTruncated).toBe(true);
  });

  it("keeps the contributions and info tabs usable alongside the catalogue", async () => {
    const { panel } = createPanel(async () => detail());
    panel.reload();
    await tick();

    expect(panel.tab()).toBe("readme");
    panel.tab.set("contributions");
    expect(panel.tab()).toBe("contributions");
    // The contribution map still groups the raw views by kind.
    expect(panel.groups().map((group) => group.kind)).toEqual([
      "page",
      "panel",
    ]);
    expect(panel.groups().flatMap((group) => group.items)).toHaveLength(
      detail().contributions.length,
    );

    panel.tab.set("info");
    expect(panel.tab()).toBe("info");
    // Switching tabs does not disturb the catalogue.
    expect(panel.catalogue()).toHaveLength(CATALOGUE.length);
  });

  it("switches to the error state when the detail request fails", async () => {
    const { panel } = createPanel(async () => {
      throw new Error("network down");
    });
    panel.reload();
    await tick();

    expect(panel.status()).toBe("error");
    expect(panel.catalogue()).toHaveLength(0);
  });

  it("groups contributions by a human-readable surface label (SAA-4568)", async () => {
    const { panel } = createPanel(async () =>
      detail({
        contributions: [
          {
            kind: "page",
            id: "skill.deploy.page",
            label: "Deploy page",
            description: "Opens the deploy pipeline",
            location: "/deploy",
          },
          { kind: "custom-surface", id: "custom.thing" },
        ],
      }),
    );
    panel.reload();
    await tick();

    const labels = Object.fromEntries(
      panel.groups().map((group) => [group.kind, group.label]),
    );
    expect(labels["page"]).toBe("Pages");
    expect(labels["custom-surface"]).toBe("Custom Surface");
    expect(panel.groups()[0].items).toHaveLength(1);
  });

  it("pins the descriptive contribution DOM contract (SAA-4568)", () => {
    const source = readFileSync(
      resolve(
        HARNESS_ROOT,
        "src/client/app/pages/plugins/plugin-detail-panel.component.ts",
      ),
      "utf8",
    );
    const template = source.replace(/\s+/g, " ");

    // Each contribution is one labelled card with a stable test id.
    expect(template).toContain('data-testid="plugin-contribution"');
    // Human-readable surface heading replaces the raw kind.
    expect(template).toContain("{{ group.label }}");
    // Label or id, plus the raw id, the description fallback, and where/surface.
    expect(template).toContain("{{ item.label ?? item.id }}");
    expect(template).toContain("plugin-detail__contribution-code");
    expect(template).toContain(
      'item.description || ("harness.plugins.detail.contribution.noDescription" | translate)',
    );
    expect(template).toContain("harness.plugins.detail.contribution.where");
    expect(template).toContain("harness.plugins.detail.contribution.surface");
    expect(template).toContain("item.location || item.path || item.slot");
    // The README catalogue entry carries a friendly surface chip.
    expect(template).toContain("plugin-detail__catalogue-entry-surface");
    expect(template).toMatch(
      /plugin-detail__catalogue-entry-surface[^}]*\}\}\s*<\/span>/,
    );
  });

  it("pins the README catalogue DOM contract and a bounded scroll region in the template", () => {
    const source = readFileSync(
      resolve(
        HARNESS_ROOT,
        "src/client/app/pages/plugins/plugin-detail-panel.component.ts",
      ),
      "utf8",
    );
    const template = source.replace(/\s+/g, " ");

    // Catalogue root, summary, search and grouped entries.
    expect(template).toContain('data-testid="plugin-readme-catalogue"');
    expect(template).toContain('data-testid="plugin-catalogue-summary"');
    expect(template).toContain('data-testid="plugin-catalogue-search"');
    expect(template).toContain('data-testid="plugin-catalogue-group"');
    expect(template).toContain('[attr.data-surface]="group.surface"');
    expect(template).toContain('data-testid="plugin-catalogue-entry"');
    expect(template).toContain('[attr.data-surface]="entry.surface"');
    expect(template).toContain('[attr.data-contribution-id]="entry.id"');

    // Explicit empty / no-match / truncated states.
    expect(template).toContain('data-testid="plugin-catalogue-empty"');
    expect(template).toContain('data-testid="plugin-catalogue-no-matches"');
    expect(template).toContain('data-testid="plugin-catalogue-truncated"');
    expect(template).toContain("@if (value.catalogueTruncated)");

    // The contributions and info tabs remain.
    expect(template).toContain('data-testid="plugin-tab-readme"');
    expect(template).toContain('data-testid="plugin-tab-contributions"');
    expect(template).toContain('data-testid="plugin-tab-info"');
    expect(template).toContain('@case ("contributions")');
    // The info tab is the `@default` switch branch.
    expect(template).toContain("@default {");
    expect(template).toContain("plugin-detail__info");

    // The catalogue list is a real scroll region; the truncated note sits
    // outside it so truncation is always visible.
    expect(template).toContain("plugin-detail__catalogue-list");
    expect(template).toMatch(/plugin-detail__catalogue-list[^}]*max-height:\s*28rem/);
    expect(template).toMatch(/plugin-detail__catalogue-list[^}]*overflow-y:\s*auto/);
    const listClose = template.indexOf("plugin-catalogue-truncated");
    const listOpen = template.indexOf("plugin-detail__catalogue-list");
    expect(listOpen).toBeGreaterThan(-1);
    expect(listClose).toBeGreaterThan(listOpen);
  });
});
