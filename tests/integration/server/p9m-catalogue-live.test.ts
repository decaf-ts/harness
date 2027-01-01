import "reflect-metadata";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarnessFromLib } from "./terminal-server-support";
import { postJson, request, serverUrl } from "./server-support";
import { LOCKED_PLUGINS } from "../../../src/backend/core/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * SAA-3622 P9-M — independent, live plugin-list + live catalogue validation.
 *
 * Enumerates every real workspace plugin package under `plugins/*` (never a
 * hand-written list), boots the real harness from the built `lib/esm` tree,
 * enables each plugin through the real HTTP API, and reads the engine-generated
 * `GET /plugins/:id/detail` payload.
 *
 * For every plugin it asserts README completeness in both directions:
 *   - forward: every registered catalogue entry is rendered into the generated
 *     README with its non-empty label, description, and location hint;
 *   - reverse: every bullet in the generated README maps back to a catalogue
 *     entry (no stale/hand-written entries).
 *
 * It also classifies each plugin's contribution side (backend-only,
 * frontend-only, combined) from its live catalogue surfaces and records the
 * matrix to `workdocs/screenshots/p9m/live-catalogue.json`.
 *
 * Every plugin is disabled again afterwards, except the `LOCKED_PLUGINS`, whose
 * disable request must be refused with 409.
 */

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-p9m-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-p9m-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

interface RealPlugin {
  name: string;
  id: string;
  directory: string;
  dependsOn?: Record<string, string>;
}

interface CatalogueEntry {
  surface: string;
  id: string;
  label: string;
  description: string;
  location: string;
  type: string;
}

const MISSING_DESCRIPTION = "No description provided by the plugin.";

interface DetailBody {
  name: string;
  id: string;
  enabled: boolean;
  contributions: Array<{ kind: string; id: string }>;
  catalogue: CatalogueEntry[];
  generatedReadme?: string;
  readme?: string;
  catalogueTruncated: boolean;
}

/** Surfaces that ship UI the user sees in the browser. */
const FRONTEND_SURFACES = new Set([
  "page",
  "panel",
  "settings-tab",
  "settingsTab",
  "settingsSection",
  "widget",
  "inspectorTab",
  "boardSource",
  "boardColumn",
  "usageWidget",
  "agentRunner",
  "command",
  "theme",
  "locale",
  "generator",
  "flow",
]);

/** Surfaces that ship backend behaviour (no browser UI of their own). */
const BACKEND_SURFACES = new Set([
  "tool",
  "skill",
  "skill-provider",
  "prompt",
  "agent",
  "service",
  "controller",
  "route",
  "model",
  "event-handler",
  "llm-provider",
]);

/**
 * Enumerates the workspace plugin packages under `plugins/*`: the live ones, or the examples marked
 * `decaf.plugin.reference`, which no server discovers.
 */
function realPlugins(reference = false): RealPlugin[] {
  const root = join(process.cwd(), "plugins");
  const plugins: RealPlugin[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = join(root, entry.name);
    const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
      name?: string;
      decaf?: { plugin?: { id?: string; reference?: boolean; dependsOn?: Record<string, string> } };
    };
    const manifest = pkg.decaf?.plugin;
    if (!pkg.name || !manifest) continue;
    if ((manifest.reference === true) !== reference) continue;
    plugins.push({
      name: pkg.name,
      id: manifest.id ?? pkg.name,
      directory,
      dependsOn: manifest.dependsOn,
    });
  }
  return plugins.sort((left, right) => left.name.localeCompare(right.name));
}

function classify(surfaces: Set<string>): "backend-only" | "frontend-only" | "combined" | "none" {
  const frontend = [...surfaces].some((surface) => FRONTEND_SURFACES.has(surface));
  const backend = [...surfaces].some((surface) => BACKEND_SURFACES.has(surface));
  if (frontend && backend) return "combined";
  if (frontend) return "frontend-only";
  if (backend) return "backend-only";
  return "none";
}

function generatedSection(readme: string | undefined): string {
  const marker = "## What this plugin adds";
  const text = readme ?? "";
  const index = text.indexOf(marker);
  return index === -1 ? "" : text.slice(index);
}

const SURFACE_TITLES: Record<string, string> = {
  panel: "Panels",
  page: "Pages",
  flow: "Lifecycle steps",
  theme: "Themes",
  locale: "Locales",
  generator: "Generators",
  command: "Commands",
  "settings-tab": "Settings tabs",
  settingsTab: "Settings tabs",
  settingsSection: "Settings sections",
  widget: "Widgets",
  tool: "Tools",
  skill: "Skills",
  "skill-provider": "Skill providers",
  prompt: "Prompts",
  agent: "Agents",
  agentRunner: "Agent runners",
  service: "Services",
  controller: "HTTP controllers",
  route: "HTTP routes",
  model: "Data models",
  "event-handler": "Events",
  "llm-provider": "LLM providers",
};

function surfaceTitle(surface: string): string {
  return SURFACE_TITLES[surface] ?? surface;
}

interface ReadmeSection {
  title: string;
  blocks: string[];
}

/** Splits the generated catalogue into its per-surface `### Title (n)` groups. */
function readmeSections(section: string): ReadmeSection[] {
  const sections: ReadmeSection[] = [];
  let current: ReadmeSection | undefined;
  let block: string | undefined;
  const flush = (): void => {
    if (block && current) {
      current.blocks.push(block);
      block = undefined;
    }
  };
  for (const line of section.split("\n")) {
    if (line.startsWith("### ")) {
      flush();
      if (current) sections.push(current);
      current = {
        title: line.slice(4).replace(/\s+\(\d+\)\s*$/, "").trim(),
        blocks: [],
      };
    } else if (line.startsWith("- **")) {
      flush();
      block = line;
    } else if (block) {
      block += `\n${line}`;
    }
  }
  flush();
  if (current) sections.push(current);
  return sections;
}

function bulletId(line: string): string | undefined {
  const match = line.match(/\(`([^`]+)`\)/);
  return match?.[1];
}

/**
 * Resolves a generated README section back to its catalogue surface so the same
 * contribution id on two surfaces (e.g. `page:projects` and
 * `settingsSection:projects`) is matched unambiguously.
 */
function sectionSurface(
  pluginName: string,
  section: ReadmeSection,
  catalogue: CatalogueEntry[]
): string {
  const ids = section.blocks.map((block) => {
    const id = bulletId(block);
    if (!id) throw new Error(`${pluginName} README bullet must name an id: ${block}`);
    return id;
  });
  const surfaces = [...new Set(catalogue.map((entry) => entry.surface))];
  const matches = surfaces.filter((surface) => {
    const entries = catalogue.filter((entry) => entry.surface === surface);
    return (
      entries.length === ids.length &&
      entries
        .map((entry) => entry.id)
        .sort()
        .join("\u0000") === [...ids].sort().join("\u0000")
    );
  });
  if (matches.length === 1) return matches[0];
  const titled = surfaces.filter((surface) => surfaceTitle(surface) === section.title);
  if (titled.length === 1) return titled[0];
  if (matches.length > 1) return matches[0];
  throw new Error(
    `${pluginName} cannot map README section "${section.title}" to a catalogue surface (ids: ${ids.join(", ")})`
  );
}

describe("P9-M live plugin catalogue (SAA-3622)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3622-p9m-catalogue" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  it("discovers every live plugin package and reports its manifest id", async () => {
    const plugins = realPlugins();
    expect(plugins.length).toBeGreaterThan(0);

    const statuses = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`);
    expect(statuses.status).toBe(200);
    expect(Array.isArray(statuses.body)).toBe(true);

    for (const plugin of plugins) {
      const status = statuses.body.find((entry) => entry.name === plugin.name);
      expect(status).toBeDefined();
      if (!status) throw new Error(`${plugin.name} must be discovered`);
      expect(status?.id).toBe(plugin.id);
    }

    const references = realPlugins(true).map((plugin) => plugin.name);
    expect(references.length).toBeGreaterThan(0);
    expect(
      statuses.body.map((entry) => entry.name).filter((name) => references.includes(name))
    ).toEqual([]);
  });

  it("renders every live catalogue contribution and nothing stale, for every plugin", async () => {
    const plugins = realPlugins();
    const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
    const dependenciesOf = (plugin: RealPlugin): RealPlugin[] =>
      Object.keys(plugin.dependsOn ?? {})
        .map((id) => byId.get(id))
        .filter((dep): dep is RealPlugin => Boolean(dep) && dep!.name !== plugin.name);
    const rows: Array<Record<string, unknown>> = [];

    for (const plugin of plugins) {
      const opened: RealPlugin[] = [];
      const enableDependencies = async (target: RealPlugin): Promise<void> => {
        for (const dep of dependenciesOf(target)) {
          const current = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`);
          if (current.body.find((entry) => entry.name === dep.name)?.enabled === true) continue;
          await enableDependencies(dep);
          const depEnabled = await postJson(`${baseUrl}/plugins/${encodeURIComponent(dep.name)}/enable`);
          if (![200, 201].includes(depEnabled.status)) {
            throw new Error(
              `enable dependency ${dep.name} returned ${depEnabled.status}: ${depEnabled.text}`
            );
          }
          opened.push(dep);
        }
      };
      await enableDependencies(plugin);

      const enabled = await postJson(`${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/enable`);
      if (![200, 201].includes(enabled.status)) {
        throw new Error(`enable ${plugin.name} returned ${enabled.status}: ${enabled.text}`);
      }

      const response = await request<DetailBody>(
        `${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/detail`
      );
      if (response.status !== 200) {
        throw new Error(`detail ${plugin.name} returned ${response.status}: ${response.text}`);
      }
      const detail = response.body;

      if (!detail.enabled) throw new Error(`${plugin.name} must report enabled`);

      const catalogue = detail.catalogue ?? [];
      if (catalogue.length === 0) {
        rows.push({
          name: plugin.name,
          id: plugin.id,
          enabled: true,
          contributions: 0,
          fieldTruncated: detail.catalogueTruncated,
          surfaces: [],
          side: "backend-only",
          catalogue: [],
        });
        const disabled = await postJson(`${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/disable`);
        const accepted = LOCKED_PLUGINS.includes(plugin.name) ? [409] : [200, 201];
        if (!accepted.includes(disabled.status)) {
          throw new Error(`disable ${plugin.name} returned ${disabled.status}: ${disabled.text}`);
        }
        for (const dep of opened.reverse()) {
          const depDisabled = await postJson(`${baseUrl}/plugins/${encodeURIComponent(dep.name)}/disable`);
          if (![200, 201].includes(depDisabled.status)) {
            throw new Error(
              `disable dependency ${dep.name} returned ${depDisabled.status}: ${depDisabled.text}`
            );
          }
        }
        continue;
      }

      const byId = new Map<string, CatalogueEntry>();
      for (const entry of catalogue) {
        const where = `${plugin.name} ${entry.surface}:${entry.id}`;
        if (!entry.label?.trim()) throw new Error(`${where} has an empty label`);
        if (!entry.description?.trim()) throw new Error(`${where} has an empty description`);
        if (entry.description.trim() === MISSING_DESCRIPTION) {
          throw new Error(`${where} still has the placeholder description`);
        }
        if (!entry.location?.trim()) throw new Error(`${where} has an empty location`);
        if (!entry.type?.trim()) throw new Error(`${where} has an empty type`);
        byId.set(`${entry.surface}:${entry.id}`, entry);
      }

      // Every legacy `contributions` entry must also be catalogued.
      for (const contribution of detail.contributions ?? []) {
        if (!byId.has(`${contribution.kind}:${contribution.id}`)) {
          throw new Error(
            `${plugin.name} contribution ${contribution.kind}:${contribution.id} must appear in catalogue`
          );
        }
      }

      const section = generatedSection(detail.generatedReadme);
      const bullets = readmeSections(section).flatMap((group) => {
        const surface = sectionSurface(plugin.name, group, catalogue);
        return group.blocks.map((block) => ({
          surface,
          id: bulletId(block) as string,
          block,
        }));
      });
      // Reverse: every generated bullet maps to a `surface:id` catalogue entry.
      for (const bullet of bullets) {
        if (!byId.has(`${bullet.surface}:${bullet.id}`)) {
          throw new Error(
            `${plugin.name} README bullet ${bullet.surface}:${bullet.id} is absent from the catalogue`
          );
        }
      }
      // Forward (count + content): each catalogue entry rendered exactly once.
      if (bullets.length !== catalogue.length) {
        throw new Error(
          `${plugin.name} generated README rendered ${bullets.length} of ${catalogue.length} catalogue entries`
        );
      }
      for (const entry of catalogue) {
        const bullet = bullets.find(
          (candidate) =>
            candidate.surface === entry.surface && candidate.id === entry.id
        );
        if (!bullet) {
          throw new Error(
            `${plugin.name} README is missing ${entry.surface}:${entry.id}`
          );
        }
        if (!bullet.block.includes(entry.label)) {
          throw new Error(
            `${plugin.name} README is missing the label for ${entry.surface}:${entry.id}`
          );
        }
        if (!bullet.block.includes(entry.description)) {
          throw new Error(
            `${plugin.name} README is missing the description for ${entry.surface}:${entry.id}\nENTRY=${JSON.stringify(entry)}\nBLOCK=${JSON.stringify(bullet.block)}`
          );
        }
        if (!bullet.block.includes(entry.location)) {
          throw new Error(
            `${plugin.name} README is missing the location for ${entry.surface}:${entry.id}`
          );
        }
      }

      if (!section.includes("## What this plugin adds")) {
        throw new Error(`${plugin.name} generated README is missing its catalogue section`);
      }

      const surfaces = new Set(catalogue.map((entry) => entry.surface));
      rows.push({
        name: plugin.name,
        id: plugin.id,
        enabled: true,
        contributions: catalogue.length,
        fieldTruncated: detail.catalogueTruncated,
        surfaces: [...surfaces].sort(),
        side: classify(surfaces),
        catalogue,
      });

      const disabled = await postJson(`${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/disable`);
      const accepted = LOCKED_PLUGINS.includes(plugin.name) ? [409] : [200, 201];
      if (!accepted.includes(disabled.status)) {
        throw new Error(`disable ${plugin.name} returned ${disabled.status}: ${disabled.text}`);
      }

      for (const dep of opened.reverse()) {
        const depDisabled = await postJson(`${baseUrl}/plugins/${encodeURIComponent(dep.name)}/disable`);
        if (![200, 201].includes(depDisabled.status)) {
          throw new Error(
            `disable dependency ${dep.name} returned ${depDisabled.status}: ${depDisabled.text}`
          );
        }
      }
    }

    const sides = new Set(rows.map((row) => row["side"]));
    if (!sides.has("backend-only")) throw new Error("a backend-only live plugin must exist");
    if (!sides.has("frontend-only")) throw new Error("a frontend-only live plugin must exist");
    if (!sides.has("combined")) throw new Error("a combined live plugin must exist");
    if (sides.has("none")) throw new Error("every live plugin must declare a contribution side");

    const outDir = join(process.cwd(), "workdocs/screenshots/p9m");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(
      join(outDir, "live-catalogue.json"),
      `${JSON.stringify({ generatedAt: new Date().toISOString(), plugins: rows }, null, 2)}\n`
    );
  });
});
