/**
 * @module harness/tests/unit/server/plugin-detail-catalogue.test
 * @summary API-contract coverage for the SAA-3620 auto-generated plugin
 * contribution catalogue: `buildPluginDetail` projects base contributions,
 * open contributions, live surfaces, and LLM providers into a stable
 * `catalogue`, composes the `## What this plugin adds` README section, redacts
 * secrets, bounds size, and suppresses the section for disabled plugins.
 */

import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REDACTED } from "@decaf-ts/harness-plugin-sdk";
import { buildPluginDetail } from "../../../src/backend/server/controllers/plugin-detail";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const MISSING = "No description provided by the plugin.";
const MISSING_SECTION = "## What this plugin adds";
const MAX_DOCUMENT_BYTES = 256 * 1024;
const SK_TOKEN = `sk-${"tokenredaction0123456789abcdef".slice(0, 24)}`;
const PACKAGE_NAME = "@decaf-ts/fixture-plugin";

interface PluginFiles {
  id: string;
  description?: string;
  readme?: string;
  changelog?: string;
  capabilities?: string[];
}

function loaderFor(status: PluginStatus): PluginLoaderService {
  return {
    async status() {
      return [status];
    },
  } as unknown as PluginLoaderService;
}

function statusFor(
  directory: string,
  id: string,
  enabled: boolean
): PluginStatus {
  return {
    name: PACKAGE_NAME,
    id,
    version: "1.0.0",
    directory,
    bundles: ["./dist/index.js"],
    enabled,
    trustModel: "process",
  };
}

describe("buildPluginDetail catalogue (SAA-3620)", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), "plugin-detail-catalogue-"));
  });

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  async function writePluginFiles(files: PluginFiles): Promise<void> {
    const pkg = {
      name: PACKAGE_NAME,
      version: "1.0.0",
      ...(files.description ? { description: files.description } : {}),
      decaf: {
        plugin: {
          id: files.id,
          apiVersion: 2,
          capabilities: files.capabilities ?? ["tools"],
        },
      },
    };
    await fs.writeFile(
      join(directory, "package.json"),
      `${JSON.stringify(pkg, null, 2)}\n`
    );
    await fs.writeFile(
      join(directory, "README.md"),
      files.readme ?? "# Fixture Plugin\n\nA fixture plugin.\n"
    );
    if (files.changelog) {
      await fs.writeFile(join(directory, "CHANGELOG.md"), files.changelog);
    }
  }

  function detailFor(
    registry: ContributionRegistry,
    id: string,
    enabled = true
  ): ReturnType<typeof buildPluginDetail> {
    return buildPluginDetail(
      loaderFor(statusFor(directory, id, enabled)),
      registry,
      PACKAGE_NAME,
      undefined
    );
  }

  it("projects base contributions, open contributions, surfaces, and LLM providers", async () => {
    const id = "fixture";
    await writePluginFiles({ id });
    const registry = new ContributionRegistry();
    registry.registerPanel(
      {
        kind: "panel",
        id: "panel-a",
        slot: "sidebar",
        title: "Panel A",
        description: "A sidebar panel",
        component: "FixturePanel",
      } as never,
      { pluginId: id }
    );
    registry.registerPage(
      {
        kind: "page",
        id: "page-a",
        path: "/fixture",
        title: "Fixture Page",
        description: "A fixture page",
        component: "FixturePage",
      } as never,
      { pluginId: id }
    );
    registry.register(
      {
        kind: "settingsSection",
        id: "settings-a",
        title: "Settings A",
        description: "A settings section",
      } as never,
      { pluginId: id }
    );
    registry.registerSurface(
      {
        surface: "tool",
        id: "echo",
        label: "Echo",
        description: "Echoes the input",
        location: "tool:echo",
      },
      { pluginId: id }
    );
    registry.registerLlmProvider(
      {
        kind: "llm-provider",
        id: "fixture-llm",
        models: ["fixture-model"],
        label: "Fixture LLM",
      } as never,
      { pluginId: id }
    );

    const detail = await detailFor(registry, id);

    expect(detail.catalogue.map((entry) => entry.surface)).toEqual(
      expect.arrayContaining([
        "panel",
        "page",
        "settingsSection",
        "tool",
        "llm-provider",
      ])
    );
    for (const entry of detail.catalogue) {
      expect(entry.label.trim().length).toBeGreaterThan(0);
      expect(entry.description.trim().length).toBeGreaterThan(0);
      expect(entry.location.trim().length).toBeGreaterThan(0);
    }

    expect(detail.generatedReadme).toContain(MISSING_SECTION);
    expect(detail.readme).toContain(MISSING_SECTION);
    expect(detail.generatedReadme).toContain("### Panels (1)");
    expect(detail.generatedReadme).toContain("### Pages (1)");
    expect(detail.generatedReadme).toContain("### Settings sections (1)");
    expect(detail.generatedReadme).toContain("### Tools (1)");
    expect(detail.generatedReadme).toContain("### LLM providers (1)");
    expect(detail.readmeTruncated).toBe(false);
    expect(detail.catalogueTruncated).toBe(false);
  });

  it("uses the explicit missing-description marker instead of dropping entries", async () => {
    const id = "fixture";
    await writePluginFiles({ id });
    const registry = new ContributionRegistry();
    registry.registerSurface(
      { surface: "tool", id: "no-description" },
      { pluginId: id }
    );
    registry.register(
      { kind: "widget", id: "no-description-widget", title: "Widget" } as never,
      { pluginId: id }
    );

    const detail = await detailFor(registry, id);

    const tool = detail.catalogue.find(
      (entry) => entry.surface === "tool" && entry.id === "no-description"
    );
    const widget = detail.catalogue.find(
      (entry) => entry.surface === "widget"
    );
    expect(tool).toBeDefined();
    expect(tool?.description).toBe(MISSING);
    expect(widget).toBeDefined();
    expect(widget?.description).toBe(MISSING);
    expect(detail.generatedReadme).toContain(MISSING);
  });

  it("redacts token-shaped label, description, location, path, slot and README", async () => {
    const id = "fixture";
    await writePluginFiles({
      id,
      readme: `# Fixture Plugin\n\nPaste ${SK_TOKEN} to configure it.\n`,
    });
    const registry = new ContributionRegistry();
    registry.registerSurface(
      {
        surface: "tool",
        id: "tool-a",
        label: `Key ${SK_TOKEN}`,
        description: `Uses ${SK_TOKEN} for auth`,
        location: `/keys/${SK_TOKEN}`,
      },
      { pluginId: id }
    );
    registry.registerPage(
      {
        kind: "page",
        id: "page-a",
        path: `/page/${SK_TOKEN}`,
        title: "Fixture Page",
        description: `Paste ${SK_TOKEN}`,
        component: "FixturePage",
      } as never,
      { pluginId: id }
    );
    registry.registerPanel(
      {
        kind: "panel",
        id: "panel-a",
        slot: `slot-${SK_TOKEN}`,
        title: "Panel A",
        description: "A panel",
        component: "FixturePanel",
      } as never,
      { pluginId: id }
    );

    const detail = await detailFor(registry, id);

    const tool = detail.catalogue.find((entry) => entry.surface === "tool");
    const page = detail.catalogue.find((entry) => entry.surface === "page");
    const panel = detail.catalogue.find((entry) => entry.surface === "panel");
    expect(tool?.label).toContain(REDACTED);
    expect(tool?.description).toContain(REDACTED);
    expect(tool?.location).toContain(REDACTED);
    expect(page?.location).toContain(REDACTED);
    expect(panel?.location).toContain(REDACTED);

    const pageView = detail.contributions.find(
      (entry) => entry.id === "page-a"
    );
    const panelView = detail.contributions.find(
      (entry) => entry.id === "panel-a"
    );
    expect(pageView?.path).toContain(REDACTED);
    expect(panelView?.slot).toContain(REDACTED);

    expect(detail.readme).toContain(REDACTED);
    expect(detail.generatedReadme).toContain(REDACTED);
    for (const field of [
      tool?.label,
      tool?.description,
      tool?.location,
      page?.location,
      panel?.location,
      pageView?.path,
      panelView?.slot,
      detail.readme,
      detail.generatedReadme,
    ]) {
      expect(field ?? "").not.toContain(SK_TOKEN);
    }
  });

  it("truncates long catalogue fields and flags the catalogue", async () => {
    const id = "fixture";
    await writePluginFiles({ id });
    const registry = new ContributionRegistry();
    registry.registerSurface(
      {
        surface: "tool",
        id: "verbose",
        label: "Verbose tool",
        description: "x".repeat(1500),
        location: "tool:verbose",
      },
      { pluginId: id }
    );

    const detail = await detailFor(registry, id);

    const entry = detail.catalogue.find((item) => item.id === "verbose");
    expect(entry).toBeDefined();
    expect(detail.catalogueTruncated).toBe(true);
    expect((entry?.description ?? "").length).toBeLessThanOrEqual(500);
    expect(entry?.description.endsWith("\u2026")).toBe(true);
  });

  it("bounds the number of catalogue entries", async () => {
    const id = "fixture";
    await writePluginFiles({ id });
    const registry = new ContributionRegistry();
    for (let index = 0; index < 1001; index += 1) {
      registry.registerSurface(
        {
          surface: "tool",
          id: `tool-${index}`,
          description: "A generated tool",
        },
        { pluginId: id }
      );
    }

    const detail = await detailFor(registry, id);

    expect(detail.catalogue.length).toBeLessThanOrEqual(1000);
    expect(detail.catalogueTruncated).toBe(true);
  });

  it("bounds the composed README document to 256 KiB", async () => {
    const id = "fixture";
    await writePluginFiles({
      id,
      readme: `# Fixture Plugin\n\n${"a".repeat(300 * 1024)}\n`,
    });
    const registry = new ContributionRegistry();
    registry.registerSurface(
      {
        surface: "tool",
        id: "echo",
        label: "Echo",
        description: "Echoes the input",
      },
      { pluginId: id }
    );

    const detail = await detailFor(registry, id);

    expect(detail.readmeTruncated).toBe(true);
    expect(Buffer.byteLength(detail.generatedReadme, "utf8")).toBeLessThanOrEqual(
      MAX_DOCUMENT_BYTES
    );
  });

  it("returns an empty catalogue and no generated section for a disabled plugin", async () => {
    const id = "fixture";
    await writePluginFiles({ id });
    const registry = new ContributionRegistry();
    registry.registerSurface(
      {
        surface: "tool",
        id: "stale-tool",
        label: "Stale tool",
        description: "Left over from a previous activation",
      },
      { pluginId: id }
    );
    registry.registerPanel(
      {
        kind: "panel",
        id: "stale-panel",
        slot: "sidebar",
        title: "Stale panel",
        description: "Left over from a previous activation",
        component: "FixturePanel",
      } as never,
      { pluginId: id }
    );

    const detail = await detailFor(registry, id, false);

    expect(detail.enabled).toBe(false);
    expect(detail.catalogue).toEqual([]);
    expect(detail.catalogueTruncated).toBe(false);
    expect(detail.generatedReadme).not.toContain(MISSING_SECTION);
    expect(detail.readme ?? "").not.toContain(MISSING_SECTION);
  });

  it("throws 404 for an uninstalled plugin", async () => {
    await writePluginFiles({ id: "fixture" });
    const loader = {
      async status() {
        return [];
      },
    } as unknown as PluginLoaderService;

    let error: unknown;
    try {
      await buildPluginDetail(
        loader,
        new ContributionRegistry(),
        PACKAGE_NAME,
        undefined
      );
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as { code?: number }).code).toBe(404);
    expect((error as Error).message).toContain("not installed");
  });

  it("shows both backend surfaces and frontend contributions for a combined plugin", async () => {
    const id = "fixture";
    await writePluginFiles({ id });
    const registry = new ContributionRegistry();
    registry.registerSurface(
      {
        surface: "tool",
        id: "echo",
        label: "Echo",
        description: "Echoes the input",
        location: "tool:echo",
      },
      { pluginId: id }
    );
    registry.registerSurface(
      {
        surface: "controller",
        id: "FixtureController",
        label: "FixtureController",
        description: "Serves fixture data",
        location: "FixtureController",
      },
      { pluginId: id }
    );
    registry.registerSurface(
      {
        surface: "route",
        id: "POST /fixture",
        label: "/fixture",
        description: "Creates a fixture",
        location: "/fixture",
      },
      { pluginId: id }
    );
    registry.registerSurface(
      {
        surface: "model",
        id: "FixtureModel",
        label: "FixtureModel",
        description: "Persisted fixture model",
        location: "FixtureModel REST routes",
      },
      { pluginId: id }
    );
    registry.registerPage(
      {
        kind: "page",
        id: "page-a",
        path: "/fixture",
        title: "Fixture Page",
        description: "The fixture page",
        component: "FixturePage",
      } as never,
      { pluginId: id }
    );
    registry.registerPanel(
      {
        kind: "panel",
        id: "panel-a",
        slot: "sidebar",
        title: "Fixture Panel",
        description: "The fixture panel",
        component: "FixturePanel",
      } as never,
      { pluginId: id }
    );

    const detail = await detailFor(registry, id);

    expect(detail.catalogue.map((entry) => entry.surface)).toEqual(
      expect.arrayContaining([
        "tool",
        "controller",
        "route",
        "model",
        "page",
        "panel",
      ])
    );
    expect(detail.generatedReadme).toContain("### Tools (1)");
    expect(detail.generatedReadme).toContain("### HTTP controllers (1)");
    expect(detail.generatedReadme).toContain("### HTTP routes (1)");
    expect(detail.generatedReadme).toContain("### Data models (1)");
    expect(detail.generatedReadme).toContain("### Pages (1)");
    expect(detail.generatedReadme).toContain("### Panels (1)");
  });
});
