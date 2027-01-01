import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
} from "../../unit/core/tools/support";
import {
  postJson,
  request,
  serverUrl,
} from "./server-support";
import { LOCKED_PLUGINS } from "../../../src/backend/core/config";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { CHAT_SKILL_SOURCE_PANEL } from "./plugins-v2-support";

/** The settings section panel the locked side-panel plugin keeps in the catalogue. */
const SIDE_PANEL_SETTINGS_PANEL = {
  id: "side-panel.settings",
  pluginId: "side-panel",
  slot: "sidebar",
  title: "sidePanel.settings.title",
  description: "sidePanel.settings.description",
  order: 20,
  kind: "panel",
  component: "SidePanelSettings",
};
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-symmetry-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-symmetry-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

interface RealPlugin {
  name: string;
  id: string;
  directory: string;
  capabilities: string[];
  dependsOn?: Record<string, string>;
}

/**
 * Enumerates every real workspace plugin package under `plugins/*`. The examples marked
 * `decaf.plugin.reference` are left out: no server discovers them.
 *
 * The regression is intentionally data-driven: a newly added plugin package
 * must be covered by add/remove symmetry without editing this test.
 */
function realPlugins(): RealPlugin[] {
  const root = join(process.cwd(), "plugins");
  const plugins: RealPlugin[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = join(root, entry.name);
    const pkg = JSON.parse(
      readFileSync(join(directory, "package.json"), "utf8")
    ) as {
      name?: string;
      decaf?: {
        plugin?: {
          id?: string;
          capabilities?: string[];
          reference?: boolean;
          dependsOn?: Record<string, string>;
        };
      };
    };
    const manifest = pkg.decaf?.plugin;
    if (!pkg.name || !manifest || manifest.reference === true) continue;
    plugins.push({
      name: pkg.name,
      id: manifest.id ?? pkg.name,
      directory,
      capabilities: manifest.capabilities ?? [],
      dependsOn: manifest.dependsOn,
    });
  }
  return plugins.sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * Settings entries registered through `registerAlways`: they stay served, and catalogued, after
 * their plugin is disabled. The list is exact, so any other entry left behind fails the test.
 */
const ALWAYS_SERVED: readonly string[] = [
  "browser:controller:BrowserSettingsController",
  "browser:model:BrowserSettings",
  "files:controller:FilesSettingsController",
  "files:model:FilesSettings",
  "genui:controller:GenuiSettingsController",
  "genui:model:GenuiSettings",
  "git:controller:GitSettingsController",
  "git:model:GitSettings",
  "memory:controller:MemorySettingsController",
  "memory:model:MemorySettings",
  "modlens:controller:ModlensSettingsController",
  "modlens:model:ModlensSettings",
  "terminal:controller:TerminalSettingsController",
  "voice:controller:VoiceSettingsController",
  "voice:model:VoiceSettings",
  "webhook:controller:WebhookSettingsController",
  "webhook:model:WebhookSettingsForm",
  "workflow:controller:WorkflowSettingsController",
  "workflow:model:WorkflowPreferences",
];

interface CatalogBody {
  catalogRevision: number;
  panels: Array<Record<string, any>>;
  pages: Array<Record<string, any>>;
  flow: Array<Record<string, any>>;
  theme: Array<Record<string, any>>;
  locales: Array<Record<string, any>>;
  generators: Array<Record<string, any>>;
  byKind: Record<string, Array<Record<string, any>>>;
  llmProviders: Array<Record<string, any>>;
  surfaces: Array<Record<string, any>>;
}

function sortValue(value: any): any {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce<Record<string, any>>((accumulator, key) => {
        accumulator[key] = sortValue(value[key]);
        return accumulator;
      }, {});
  }
  return value;
}

/**
 * Flattens a catalog snapshot into the same `${pluginId}:${kind}:${id}` keys the
 * contribution registry uses for its revision deltas, plus the provider key.
 */
function flattenCatalog(catalog: CatalogBody): Map<string, string> {
  const entries = new Map<string, string>();
  const add = (kind: string, rows: Array<Record<string, any>> | undefined) => {
    for (const row of rows ?? []) {
      entries.set(
        `${row.pluginId ?? ""}:${kind}:${row.id}`,
        JSON.stringify(sortValue(row))
      );
    }
  };
  add("panel", catalog.panels);
  add("page", catalog.pages);
  add("flow", catalog.flow);
  add("theme", catalog.theme);
  add("locale", catalog.locales);
  add("generator", catalog.generators);
  for (const [kind, rows] of Object.entries(catalog.byKind ?? {})) {
    add(kind, rows);
  }
  for (const provider of catalog.llmProviders ?? []) {
    entries.set(`llm-provider:${provider.id}`, JSON.stringify(sortValue(provider)));
  }
  // Non-UI surfaces (controllers, models, event handlers, tools, services, ...)
  // share the same revisioned catalog and publish the same `plugin.catalog`
  // deltas, keyed as `${pluginId}:${surface}:${id}`. Flatten them with their
  // own surface name so the event delta and the catalog diff stay comparable.
  for (const row of catalog.surfaces ?? []) {
    entries.set(
      `${row.pluginId ?? ""}:${row.surface}:${row.id}`,
      JSON.stringify(sortValue(row))
    );
  }
  return entries;
}

/** Content-only signature: deliberately excludes `catalogRevision` and the `ignored` keys. */
function contentSignature(catalog: CatalogBody, ignored: readonly string[] = []): string {
  return [...flattenCatalog(catalog).entries()]
    .filter(([key]) => !ignored.includes(key))
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");
}

function differences(
  before: Map<string, string>,
  after: Map<string, string>
): string[] {
  return [...after.entries()]
    .filter(([key, value]) => !before.has(key) || before.get(key) !== value)
    .map(([key]) => key)
    .sort();
}

interface CatalogChange {
  id: string;
  rev: number;
  ids: { added: string[]; updated: string[]; removed: string[] };
  ts: number;
}

async function readCatalog(baseUrl: string): Promise<CatalogBody> {
  const response = await request<CatalogBody>(
    `${baseUrl}/plugins/ui-contributions`
  );
  if (response.status !== 200) {
    throw new Error(
      `GET /plugins/ui-contributions returned ${response.status}: ${response.text}`
    );
  }
  return response.body;
}

function unionIds(changes: CatalogChange[], bucket: keyof CatalogChange["ids"]): string[] {
  return [...new Set(changes.flatMap((change) => change.ids[bucket]))].sort();
}

/**
 * Reads the catalog until two consecutive reads report the same
 * `catalogRevision`. Skill-backed surfaces are registered after the bundle
 * returns (their providers scan the filesystem), so a single immediate read can
 * capture a partially-populated snapshot whose revision still moves.
 */
async function readStableCatalog(baseUrl: string): Promise<CatalogBody> {
  let current = await readCatalog(baseUrl);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await sleep(25);
    const next = await readCatalog(baseUrl);
    if (next.catalogRevision === current.catalogRevision) return next;
    current = next;
  }
  return current;
}

describe("harness server integration: plugin add/remove catalog symmetry", () => {
  const reporter = installReporter("integration-server-plugin-add-remove-symmetry");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const changes: CatalogChange[] = [];
  let disposeCatalogListener: (() => void) | undefined;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3537-plugin-symmetry" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    const bus = await libService<Record<string, any>>("harness-event-bus");
    disposeCatalogListener = bus.register(
      "plugin.catalog",
      "emit",
      (payload: CatalogChange) => {
        changes.push(payload);
      }
    );
  });

  afterAll(async () => {
    disposeCatalogListener?.();
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - every real plugins/* package is discovered and reports its manifest id",
    async () => {
      const report = newReport();
      const plugins = realPlugins();
      report.assertToBeGreaterThan(0, plugins.length, "real plugin packages found");

      const statuses = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, statuses.status, "GET /plugins status");
      report.assertToBe(
        true,
        Array.isArray(statuses.body),
        "GET /plugins returns an array"
      );

      for (const plugin of plugins) {
        const status = statuses.body.find(
          (entry) => entry.name === plugin.name
        );
        report.assertToBeDefined(
          status,
          `plugin ${plugin.name} is discovered`
        );
        report.assertToBe(
          plugin.id,
          status?.id,
          `plugin ${plugin.name} reports manifest id`
        );
        const locked = LOCKED_PLUGINS.includes(plugin.name);
        report.assertToBe(
          locked,
          status?.enabled,
          `plugin ${plugin.name} starts on only when it is locked`
        );
        if (locked) {
          const refused = await postJson(
            `${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/disable`
          );
          report.assertToBe(409, refused.status, `disable ${plugin.name} is refused`);
        }
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: plugins.map((plugin) => plugin.name) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - for every plugin, enable adds only its contributions and disable removes exactly those with monotonic revisions",
    async () => {
      const report = newReport();
      const plugins = realPlugins().filter(({ name }) => !LOCKED_PLUGINS.includes(name));
      const byId = new Map(realPlugins().map((plugin) => [plugin.id, plugin]));
      const dependenciesOf = (plugin: RealPlugin): RealPlugin[] =>
        Object.keys(plugin.dependsOn ?? {})
          .map((id) => byId.get(id))
          .filter((dep): dep is RealPlugin => Boolean(dep) && dep!.name !== plugin.name);
      const keptKeys: string[] = [];

      for (const plugin of plugins) {
        const opened: RealPlugin[] = [];
        const enableDependencies = async (target: RealPlugin): Promise<void> => {
          for (const dep of dependenciesOf(target)) {
            const current = await request<Array<Record<string, any>>>(
              `${baseUrl}/plugins`
            );
            if (current.body.find((entry) => entry.name === dep.name)?.enabled === true) continue;
            await enableDependencies(dep);
            const depEnabled = await postJson<Record<string, any>>(
              `${baseUrl}/plugins/${encodeURIComponent(dep.name)}/enable`
            );
            report.assertToBe(
              201,
              depEnabled.status,
              `enable dependency ${dep.name} status (${depEnabled.text})`
            );
            opened.push(dep);
          }
        };
        await enableDependencies(plugin);

        const before = await readCatalog(baseUrl);
        const beforeSignature = contentSignature(before);
        const beforeEntries = flattenCatalog(before);
        changes.length = 0;

        const enabled = await postJson<Record<string, any>>(
          `${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/enable`
        );
        report.assertToBe(
          201,
          enabled.status,
          `enable ${plugin.name} status (${enabled.text})`
        );
        report.assertToBe(
          true,
          enabled.body?.enabled,
          `enable ${plugin.name} reports enabled`
        );
        report.assertToBe(
          plugin.id,
          enabled.body?.id,
          `enable ${plugin.name} returns manifest id`
        );
        report.assertToBe(
          undefined,
          enabled.body?.error,
          `enable ${plugin.name} has no error`
        );

        const after = await readStableCatalog(baseUrl);
        const afterEntries = flattenCatalog(after);
        const addedKeys = differences(beforeEntries, afterEntries);
        const expectedContribution = addedKeys.length > 0;
        const kept = addedKeys.filter((key) => ALWAYS_SERVED.includes(key));
        const removable = addedKeys.filter((key) => !ALWAYS_SERVED.includes(key));
        keptKeys.push(...kept);
        const enabledChanges = [...changes];

        if (expectedContribution) {
          report.assertToBeGreaterThan(
            before.catalogRevision,
            after.catalogRevision,
            `enable ${plugin.name} bumps catalogRevision`
          );
          report.assertToEqual(
            addedKeys,
            unionIds(changes, "added"),
            `enable ${plugin.name} delta shape matches added entries`
          );
          for (const key of addedKeys) {
            const entry = [...afterEntries.keys()].includes(key)
              ? afterEntries.get(key)
              : undefined;
            report.assertToBeDefined(
              entry,
              `enable ${plugin.name} contributes ${key}`
            );
            report.assertToContain(
              key,
              `${plugin.id}:`,
              `enable ${plugin.name} contribution ${key} is owned by ${plugin.id}`
            );
          }
          const notModified = await request(
            `${baseUrl}/plugins/ui-contributions?rev=${after.catalogRevision}`
          );
          report.assertToBe(
            304,
            notModified.status,
            `GET ui-contributions?rev is 304 for unchanged revision after enabling ${plugin.name}`
          );
        } else {
          report.assertToBe(
            true,
            after.catalogRevision >= before.catalogRevision,
            `enable ${plugin.name} keeps catalogRevision monotonic (backend-only)`
          );
          report.assertToEqual(
            [],
            unionIds(enabledChanges, "added"),
            `enable ${plugin.name} publishes no catalog additions`
          );
        }

        changes.length = 0;
        const disabled = await postJson<Record<string, any>>(
          `${baseUrl}/plugins/${encodeURIComponent(plugin.name)}/disable`
        );
        report.assertToBe(
          201,
          disabled.status,
          `disable ${plugin.name} status (${disabled.text})`
        );
        report.assertToBe(
          false,
          disabled.body?.enabled,
          `disable ${plugin.name} reports disabled`
        );

        const final = await readStableCatalog(baseUrl);
        const finalEntries = flattenCatalog(final);
        const removedKeys = differences(finalEntries, afterEntries);
        const disabledChanges = [...changes];

        if (expectedContribution) {
          report.assertToBeGreaterThan(
            after.catalogRevision,
            final.catalogRevision,
            `disable ${plugin.name} bumps catalogRevision`
          );
          report.assertToEqual(
            removable,
            removedKeys,
            `disable ${plugin.name} removes exactly the entries enable added, except the always-served ones`
          );
          report.assertToEqual(
            removable,
            unionIds(disabledChanges, "removed"),
            `disable ${plugin.name} delta shape matches removed entries`
          );
          for (const key of addedKeys) {
            report.assertToBe(
              kept.includes(key),
              finalEntries.has(key),
              `disable ${plugin.name} keeps ${key} only when it is always served`
            );
          }
          const revalidated = await request<CatalogBody>(
            `${baseUrl}/plugins/ui-contributions?rev=${after.catalogRevision}`
          );
          report.assertToBe(
            200,
            revalidated.status,
            `stale ?rev after disabling ${plugin.name} returns the catalog`
          );
          const revalidatedEntries = flattenCatalog(revalidated.body);
          for (const key of addedKeys) {
            report.assertToBe(
              kept.includes(key),
              revalidatedEntries.has(key),
              `stale ?rev response keeps ${key} for ${plugin.name} only when it is always served`
            );
          }
        } else {
          report.assertToEqual(
            [],
            unionIds(disabledChanges, "removed"),
            `disable ${plugin.name} publishes no catalog removals`
          );
        }

        report.assertToBe(
          beforeSignature,
          contentSignature(final, kept),
          `catalog content for ${plugin.name} returns to the pre-enable snapshot`
        );
        report.assertToBe(
          beforeSignature,
          contentSignature(before),
          `pre-enable snapshot for ${plugin.name} is stable`
        );

        for (const dep of opened.reverse()) {
          const depDisabled = await postJson<Record<string, any>>(
            `${baseUrl}/plugins/${encodeURIComponent(dep.name)}/disable`
          );
          report.assertToBe(
            201,
            depDisabled.status,
            `disable dependency ${dep.name} status (${depDisabled.text})`
          );
        }
      }

      report.assertToEqual(
        [...ALWAYS_SERVED],
        keptKeys.sort(),
        "every listed always-served entry was contributed and kept"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: plugins.map((plugin) => plugin.name) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - the catalog is back to its built-in backend-only baseline after every toggle",
    async () => {
      const report = newReport();
      const catalog = await readCatalog(baseUrl);
      report.assertToEqual(
        ["command"],
        Object.keys(catalog.byKind).sort(),
        "only the built-in commands remain in byKind"
      );
      report.assertToEqual(
        [
          "harness.command.compact",
          "harness.command.export",
          "harness.command.feedback",
          "harness.command.goal",
          "harness.command.model",
          "harness.command.permission",
          "harness.command.plan",
        ],
        (catalog.byKind.command ?? [])
          .map((entry) => entry.id)
          .sort(),
        "built-in command contributions remain"
      );
      report.assertToEqual(
        [SIDE_PANEL_SETTINGS_PANEL, CHAT_SKILL_SOURCE_PANEL],
        catalog.panels,
        "only the panels of the locked chat and side-panel plugins remain"
      );
      report.assertToEqual(
        ["workspaces"],
        catalog.pages.map((page) => page.id),
        "only the page of the locked workspaces plugin remains"
      );
      report.assertToEqual([], catalog.theme, "no themes remain");
      report.assertToEqual([], catalog.locales, "no locales remain");
      report.assertToEqual([], catalog.flow, "no flow contributions remain");
      report.assertToEqual([], catalog.generators, "no generators remain");
      report.assertToEqual(
        [],
        catalog.llmProviders.map((provider) => provider.id),
        "no provider remains"
      );
      await submitReport(reporter, report, {
        status: 200,
        data: { catalogRevision: catalog.catalogRevision },
      });
    }
  );
});
