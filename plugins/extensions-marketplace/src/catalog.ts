import type {
  MarketplaceCatalogEntry,
  MarketplaceCatalogView,
  MarketplaceEntryView,
} from "./contracts";

/**
 * @description Revision of the curated catalog
 * @summary Bumped whenever the entries below change so a client can cache the
 * catalog safely. It is intentionally independent of the live
 * `ContributionCatalog` revision.
 * @const MARKETPLACE_CATALOG_REVISION
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export const MARKETPLACE_CATALOG_REVISION = 2;

const REPOSITORY = "https://github.com/decaf-ts/harness";
const PLUGIN_SOURCE = `${REPOSITORY}/tree/main/plugins`;

function entry(
  value: MarketplaceCatalogEntry
): MarketplaceCatalogEntry {
  return Object.freeze({ ...value });
}

/**
 * @description Curated catalog of installable first-party plugins
 * @summary Every package under `harness/plugins/*` that ships as a first-party
 * plugin. This is data, not behavior: the controller projects it and merges the
 * live installed/enabled state from the harness plugin loader. Install is
 * intentionally tool-only and approval-gated, so every entry carries an `npm`
 * spec for the `harness_plugins` install action instead of a REST install
 * route. The marketplace itself is listed so it round-trips when disabled
 * (a disabled marketplace still has its core installed list; the catalog data
 * is simply not served until re-enabled).
 * @const MARKETPLACE_CATALOG_ENTRIES
 * @type {ReadonlyArray<MarketplaceCatalogEntry>}
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export const MARKETPLACE_CATALOG_ENTRIES: readonly MarketplaceCatalogEntry[] =
  Object.freeze([
    entry({
      id: "terminal",
      packageName: "@decaf-ts/harness-terminal",
      name: "Terminal",
      description:
        "Terminal front door: model-facing user questions, interactive approvals, and the web terminal surface.",
      category: "workspace",
      npm: "@decaf-ts/harness-terminal",
      source: `${PLUGIN_SOURCE}/terminal`,
      bundled: true,
      tags: ["terminal", "approvals", "questions"],
    }),
    entry({
      id: "workflow",
      packageName: "@decaf-ts/harness-workflow",
      name: "Workflow",
      description:
        "Rigorous agent workflows: bundled skill filesystems, model routes, roles, subagents, presets, and read-only mode.",
      category: "automation",
      npm: "@decaf-ts/harness-workflow",
      source: `${PLUGIN_SOURCE}/workflow`,
      bundled: true,
      tags: ["workflow", "agents", "skills"],
    }),
    entry({
      id: "files",
      packageName: "@decaf-ts/harness-files",
      name: "Files",
      description:
        "Codex-style @path workspace references with bounded search and settings, without injecting file content.",
      category: "workspace",
      npm: "@decaf-ts/harness-files",
      source: `${PLUGIN_SOURCE}/files`,
      bundled: true,
      tags: ["files", "workspace", "mentions"],
    }),
    entry({
      id: "genui",
      packageName: "@decaf-ts/harness-genui",
      name: "Gen UI",
      description:
        "Declarative inline UI through the ```decaf-ui fence, interactive components, and an action loop back to the model.",
      category: "experience",
      npm: "@decaf-ts/harness-genui",
      source: `${PLUGIN_SOURCE}/gen-ui`,
      bundled: true,
      tags: ["ui", "inline", "render"],
    }),
    entry({
      id: "memory",
      packageName: "@decaf-ts/harness-memory",
      name: "Memory",
      description:
        "Composable, layered memory for working, project, and cross-session context with a provider registry.",
      category: "context",
      npm: "@decaf-ts/harness-memory",
      source: `${PLUGIN_SOURCE}/memory`,
      bundled: true,
      tags: ["memory", "context"],
    }),
    entry({
      id: "modlens",
      packageName: "@decaf-ts/harness-modlens",
      name: "Model Lens",
      description:
        "Vision bridge: typed image evidence from local files and SSRF-guarded remote URLs through inline providers or agent CLIs.",
      category: "ai",
      npm: "@decaf-ts/harness-modlens",
      source: `${PLUGIN_SOURCE}/modlens`,
      bundled: true,
      tags: ["vision", "images", "ai"],
    }),
    entry({
      id: "office",
      packageName: "@decaf-ts/harness-office",
      name: "Office",
      description:
        "Sandboxed Office document tools: render, convert, and recalculate Word, Excel, and PowerPoint without writing the workspace.",
      category: "workspace",
      npm: "@decaf-ts/harness-office",
      source: `${PLUGIN_SOURCE}/office`,
      bundled: true,
      tags: ["office", "documents", "docx", "xlsx", "pptx"],
    }),
    entry({
      id: "creator",
      packageName: "@decaf-ts/harness-creator",
      name: "Creator",
      description:
        "Creator console: first-party creator skills, the creator theme, and an optional gated decaf-ts skill subset.",
      category: "authoring",
      npm: "@decaf-ts/harness-creator",
      source: `${PLUGIN_SOURCE}/creator`,
      bundled: true,
      tags: ["creator", "authoring", "skills"],
    }),
    entry({
      id: "board",
      packageName: "@decaf-ts/harness-board",
      name: "Board",
      description:
        "Kanban board page, columns, and the local board source.",
      category: "work",
      npm: "@decaf-ts/harness-board",
      source: `${PLUGIN_SOURCE}/board`,
      bundled: true,
      tags: ["board", "kanban", "tasks"],
    }),
    entry({
      id: "board.jira",
      packageName: "@decaf-ts/harness-board-jira",
      name: "Jira intake",
      description: "Jira board source for the harness board.",
      category: "integrations",
      npm: "@decaf-ts/harness-board-jira",
      source: `${PLUGIN_SOURCE}/board-jira`,
      bundled: true,
      tags: ["jira", "integrations", "intake"],
    }),
    entry({
      id: "board.github",
      packageName: "@decaf-ts/harness-board-github",
      name: "GitHub intake",
      description: "GitHub board source for the harness board.",
      category: "integrations",
      npm: "@decaf-ts/harness-board-github",
      source: `${PLUGIN_SOURCE}/board-github`,
      bundled: true,
      tags: ["github", "integrations", "intake"],
    }),
    entry({
      id: "board.gitlab",
      packageName: "@decaf-ts/harness-board-gitlab",
      name: "GitLab intake",
      description: "GitLab board source for the harness board.",
      category: "integrations",
      npm: "@decaf-ts/harness-board-gitlab",
      source: `${PLUGIN_SOURCE}/board-gitlab`,
      bundled: true,
      tags: ["gitlab", "integrations", "intake"],
    }),
    entry({
      id: "board.linear",
      packageName: "@decaf-ts/harness-board-linear",
      name: "Linear intake",
      description: "Linear board source for the harness board.",
      category: "integrations",
      npm: "@decaf-ts/harness-board-linear",
      source: `${PLUGIN_SOURCE}/board-linear`,
      bundled: true,
      tags: ["linear", "integrations", "intake"],
    }),
    entry({
      id: "board.zendesk",
      packageName: "@decaf-ts/harness-board-zendesk",
      name: "Zendesk intake",
      description: "Zendesk board source for the harness board.",
      category: "integrations",
      npm: "@decaf-ts/harness-board-zendesk",
      source: `${PLUGIN_SOURCE}/board-zendesk`,
      bundled: true,
      tags: ["zendesk", "integrations", "intake"],
    }),
    entry({
      id: "slack",
      packageName: "@decaf-ts/harness-slack",
      name: "Slack",
      description: "Tells a Slack channel when something needs you.",
      category: "integrations",
      npm: "@decaf-ts/harness-slack",
      source: `${PLUGIN_SOURCE}/slack`,
      bundled: true,
      tags: ["slack", "notifications", "integrations"],
    }),
    entry({
      id: "projects",
      packageName: "@decaf-ts/harness-projects",
      name: "Projects",
      description: "Projects page and project settings contributions.",
      category: "work",
      npm: "@decaf-ts/harness-projects",
      source: `${PLUGIN_SOURCE}/projects`,
      bundled: true,
      tags: ["projects", "work"],
    }),
    entry({
      id: "workspaces",
      packageName: "@decaf-ts/harness-workspaces",
      name: "Workspaces",
      description: "Workspaces page and files inspector contributions.",
      category: "workspace",
      npm: "@decaf-ts/harness-workspaces",
      source: `${PLUGIN_SOURCE}/workspaces`,
      bundled: true,
      tags: ["workspaces", "editor", "diff"],
    }),
    entry({
      id: "providers",
      packageName: "@decaf-ts/harness-providers",
      name: "Providers",
      description:
        "AI model provider screen and model-provider contributions.",
      category: "ai",
      npm: "@decaf-ts/harness-providers",
      source: `${PLUGIN_SOURCE}/providers`,
      bundled: true,
      tags: ["providers", "models", "ai"],
    }),
    entry({
      id: "runners",
      packageName: "@decaf-ts/harness-runners",
      name: "Runners",
      description: "AI agent runner screen and agent-runner contributions.",
      category: "ai",
      npm: "@decaf-ts/harness-runners",
      source: `${PLUGIN_SOURCE}/runners`,
      bundled: true,
      tags: ["runners", "agents", "ai"],
    }),
    entry({
      id: "usage",
      packageName: "@decaf-ts/harness-usage",
      name: "Usage & Cost",
      description:
        "AI usage and cost screen, usage widgets, and budget settings.",
      category: "ai",
      npm: "@decaf-ts/harness-usage",
      source: `${PLUGIN_SOURCE}/usage`,
      bundled: true,
      tags: ["cost", "usage", "budget"],
    }),
    entry({
      id: "agents",
      packageName: "@decaf-ts/harness-agents",
      name: "Agents",
      description: "Agent roster and the limits of agent team runs and the test bench.",
      category: "ai",
      npm: "@decaf-ts/harness-agents",
      source: `${PLUGIN_SOURCE}/agents`,
      bundled: true,
      tags: ["agents", "studio"],
    }),
    entry({
      id: "studio.workflows",
      packageName: "@decaf-ts/harness-studio-workflows",
      name: "Studio Workflows",
      description: "Studio single mixed-block workflow canvas.",
      category: "studio",
      npm: "@decaf-ts/harness-studio-workflows",
      source: `${PLUGIN_SOURCE}/studio-workflows`,
      bundled: true,
      tags: ["studio", "workflows"],
    }),
    entry({
      id: "inbox",
      packageName: "@decaf-ts/harness-inbox",
      name: "Inbox",
      description:
        "Attention inbox and rail badge projected from core events: approvals, questions, completed or failed runs, and team tasks.",
      category: "attention",
      npm: "@decaf-ts/harness-inbox",
      source: `${PLUGIN_SOURCE}/inbox`,
      bundled: true,
      tags: ["inbox", "notifications", "attention"],
    }),
    entry({
      id: "audit",
      packageName: "@decaf-ts/harness-audit",
      name: "Audit",
      description:
        "Append-only activity trail projected from core events: sessions, turns, tools, interactions, workflows, tasks, plugins, and workspace changes.",
      category: "attention",
      npm: "@decaf-ts/harness-audit",
      source: `${PLUGIN_SOURCE}/audit`,
      bundled: true,
      tags: ["audit", "activity", "trail"],
    }),
    entry({
      id: "extensions.marketplace",
      packageName: "@decaf-ts/harness-extensions-marketplace",
      name: "Extensions Marketplace",
      description:
        "Curated catalog of installable first-party plugins and the Extensions marketplace page.",
      category: "extensions",
      npm: "@decaf-ts/harness-extensions-marketplace",
      source: `${PLUGIN_SOURCE}/extensions-marketplace`,
      bundled: true,
      tags: ["extensions", "marketplace", "plugins"],
    }),
  ]);

/**
 * @description Minimal installed-plugin status shape the controller consumes
 * @summary Structurally matches the harness `PluginStatus` without importing
 * the harness source into the plugin package.
 * @interface InstalledPluginStatus
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface InstalledPluginStatus {
  /** npm package name of the installed plugin. */
  readonly name: string;
  /** Whether the installed plugin's bundles are currently active. */
  readonly enabled: boolean;
}

/**
 * @description Encoded path to a package's core detail route
 * @param {string} packageName - the npm package name.
 * @returns {string} the encoded detail path.
 * @function detailPathFor
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export function detailPathFor(packageName: string): string {
  return `/plugins/${encodeURIComponent(packageName)}/detail`;
}

/**
 * @description Project the curated catalog with live installed state
 * @summary Pure projection used by the controller and tests. Each entry gains
 * `installed`, `enabled`, `detailPath`, and its approval-gated `install`
 * descriptor; the catalog order is preserved.
 * @param {ReadonlyArray<InstalledPluginStatus>} installed - live plugin statuses.
 * @returns {MarketplaceCatalogView} the catalog view.
 * @function buildMarketplaceCatalog
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export function buildMarketplaceCatalog(
  installed: ReadonlyArray<InstalledPluginStatus> = []
): MarketplaceCatalogView {
  const byName = new Map(installed.map((status) => [status.name, status]));
  const entries: MarketplaceEntryView[] = MARKETPLACE_CATALOG_ENTRIES.map(
    (item) => {
      const status = byName.get(item.packageName);
      return {
        ...item,
        installed: status !== undefined,
        enabled: status?.enabled === true,
        detailPath: detailPathFor(item.packageName),
        install: {
          approvalGated: true,
          tool: "harness_plugins",
          action: "install",
          npm: item.npm,
        },
      };
    }
  );
  return {
    catalogRevision: MARKETPLACE_CATALOG_REVISION,
    entries,
  };
}

/**
 * @description Find one curated entry by plugin id or package name
 * @param {string} idOrPackage - plugin id or npm package name.
 * @returns {MarketplaceCatalogEntry | undefined} the matching entry.
 * @function findCatalogEntry
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export function findCatalogEntry(
  idOrPackage: string
): MarketplaceCatalogEntry | undefined {
  return MARKETPLACE_CATALOG_ENTRIES.find(
    (item) => item.id === idOrPackage || item.packageName === idOrPackage
  );
}
