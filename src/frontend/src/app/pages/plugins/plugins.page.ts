import { Component, OnInit, ViewChild, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DecafTranslatePipe, ModelRendererComponent } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessContributionCatalog,
  type HarnessCreatorStatus,
  HarnessCreatorWrongKeyError,
} from "../../services/harness-api.client";
import { HarnessPluginModel } from "../../models/harness-plugin.model";
import { HarnessSkillModel } from "../../models/harness-skill.model";
import { FilesSettings } from "@decaf-ts/harness-files/ui";
import { WorkflowPreferences } from "@decaf-ts/harness-workflow/ui";
import {
  CreatorSettingsModel,
  CREATOR_SETTINGS_ID,
} from "../../../../../../plugins/creator/src/shared/models/creator-settings.model";
import {
  CreatorUnlockComponent,
  type CreatorUnlockError,
  type CreatorUnlockState,
} from "./creator-unlock/creator-unlock.component";
import { PluginDetailPanelComponent } from "./plugin-detail-panel.component";
import { MarketplacePanelComponent } from "./marketplace-panel.component";
import { CreatorConsoleComponent } from "./creator-console.component";
import { InboxPanelComponent } from "./inbox-panel.component";
import { AuditPanelComponent } from "./audit-panel.component";
import { OnboardingPanelComponent } from "./onboarding-panel.component";
import { asError } from "../../utils/errors";
import { pluginSatisfies } from "../../plugins/plugin-route.guard";

type ExtensionsTab = "installed" | "marketplace" | "creator" | "inbox" | "audit";

/**
 * @description Plugins route of the harness client
 * @summary Loads installed plugins and the merged skill catalog, projects them
 * onto {@link HarnessPluginModel} and {@link HarnessSkillModel}, and renders
 * explicit read-only cards (name, version, enabled/disabled switch, error).
 * Plugin cards can toggle the plugin's enabled state; the page reloads the
 * catalog after each successful toggle.
 * @class PluginsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-plugins-page",
  templateUrl: "./plugins.page.html",
  styleUrls: ["./plugins.page.scss"],
  imports: [
    RouterLink,
    ModelRendererComponent,
    DecafTranslatePipe,
    CreatorUnlockComponent,
    PluginDetailPanelComponent,
    MarketplacePanelComponent,
    CreatorConsoleComponent,
    InboxPanelComponent,
    AuditPanelComponent,
    OnboardingPanelComponent,
  ],
  standalone: true,
})
export class PluginsPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessPluginsPage");

  @ViewChild(CreatorUnlockComponent)
  private creatorUnlock?: CreatorUnlockComponent;

  /**
   * @description Installed plugins projected for the model renderer
   * @type {Signal<Array<HarnessPluginModel>>}
   */
  readonly plugins = signal<HarnessPluginModel[]>([]);

  /**
   * @description Catalogued skills projected for the model renderer
   * @type {Signal<Array<HarnessSkillModel>>}
   */
  readonly skills = signal<HarnessSkillModel[]>([]);

  /**
   * @description Files plugin settings rendered through the model renderer
   * @summary `null` until the files plugin route responds; stays `null` when
   * the plugin is not mounted so the card is omitted.
   * @type {Signal<FilesSettings | null>}
   */
  readonly filesSettings = signal<FilesSettings | null>(null);

  /**
   * @description Workflow preferences rendered through the model renderer
   * @summary `null` until the workflow plugin route responds; stays `null` when
   * the plugin is not mounted so the card is omitted.
   * @type {Signal<WorkflowPreferences | null>}
   */
  readonly workflowPreferences = signal<WorkflowPreferences | null>(null);

  readonly configRenderGlobals = { operation: "update" };

  readonly creatorModel = signal<CreatorSettingsModel | null>(null);
  readonly creatorState = signal<CreatorUnlockState>("loading");
  readonly creatorBusy = signal(false);
  readonly creatorError = signal<CreatorUnlockError>(null);

  /**
   * @description Loading state of the page
   * @summary One of `"loading"`, `"ready"`, or `"error"`.
   * @type {Signal<string>}
   */
  readonly status = signal<"loading" | "ready" | "error">("loading");

  /**
   * @description Id of the plugin currently being toggled
   * @summary `null` when no toggle request is in flight; the template disables
   * the matching card's button while it is set.
   * @type {Signal<string | null>}
   */
  readonly busy = signal<string | null>(null);

  /**
   * @description Installed plugin whose detail panel is open
   * @summary `null` when no detail is shown; otherwise the plugin package name
   * the panel loads through `GET /plugins/:id/detail`.
   * @type {Signal<string | null>}
   */
  readonly selectedPlugin = signal<string | null>(null);

  /**
   * @description Active extensions tab
   * @summary `installed` is always available; `marketplace`, `creator`,
   * `inbox`, and `audit` appear only while their backing plugin is enabled, so
   * disabling a plugin removes exactly its tab (and nothing else).
   * @type {Signal<ExtensionsTab>}
   */
  readonly activeTab = signal<ExtensionsTab>("installed");

  /**
   * @description Tabs currently available, in display order
   * @type {Signal<Array<{id: ExtensionsTab, label: string}>>}
   */
  readonly tabs = computed(() => {
    const tabs: Array<{ id: ExtensionsTab; label: string }> = [
      { id: "installed", label: "harness.plugins.tabs.installed" },
    ];
    const plugins = this.plugins();
    if (this.hasPlugin(plugins, "extensions-marketplace")) {
      tabs.push({ id: "marketplace", label: "harness.plugins.tabs.marketplace" });
    }
    if (this.hasPlugin(plugins, "harness-creator")) {
      tabs.push({ id: "creator", label: "harness.plugins.tabs.creator" });
    }
    if (this.hasPlugin(plugins, "harness-inbox")) {
      tabs.push({ id: "inbox", label: "harness.plugins.tabs.inbox" });
    }
    if (this.hasPlugin(plugins, "harness-audit")) {
      tabs.push({ id: "audit", label: "harness.plugins.tabs.audit" });
    }
    return tabs;
  });

  readonly hasMarketplace = computed(() =>
    this.hasPlugin(this.plugins(), "extensions-marketplace"),
  );
  readonly hasCreator = computed(() =>
    this.hasPlugin(this.plugins(), "harness-creator"),
  );
  readonly hasInbox = computed(() =>
    this.hasPlugin(this.plugins(), "harness-inbox"),
  );
  readonly hasAudit = computed(() =>
    this.hasPlugin(this.plugins(), "harness-audit"),
  );

  readonly hasIntegrations = computed(
    () => this.hasMarketplace() || this.hasPlugin(this.plugins(), "board-jira"),
  );

  readonly lastMessage = signal<"" | "harness.plugins.updated" | "harness.plugins.failed">("");

  readonly activeCount = computed(
    () => this.plugins().filter((plugin) => plugin.state === "active").length,
  );

  readonly inactiveCount = computed(
    () => this.plugins().filter((plugin) => plugin.state === "inactive").length,
  );

  readonly errorCount = computed(
    () => this.plugins().filter((plugin) => plugin.state === "error").length,
  );

  readonly hasPlugins = computed(() => this.plugins().length > 0);

  readonly contributions = signal<HarnessContributionCatalog | null>(null);
  readonly search = signal("");
  readonly stateFilter = signal<"all" | "active" | "inactive" | "error">("all");

  readonly filteredPlugins = computed(() => {
    const query = this.search().trim().toLowerCase();
    const state = this.stateFilter();
    return this.plugins().filter((plugin) => {
      if (state !== "all" && plugin.state !== state) return false;
      if (!query) return true;
      return (
        plugin.name.toLowerCase().includes(query) ||
        (plugin.bundles ?? "").toLowerCase().includes(query)
      );
    });
  });

  readonly contributionMap = computed(() => {
    const catalog = this.contributions();
    if (!catalog) return [] as Array<{ root: string; entries: Array<{ id: string; pluginId?: string; slot?: string }> }>;
    const groups: Array<{ root: string; entries: Array<{ id: string; pluginId?: string; slot?: string }> }> = [];
    const push = (root: string, items: readonly any[], slotKey?: string) => {
      if (!items?.length) return;
      groups.push({
        root,
        entries: items.map((item) => ({
          id: String(item.id ?? item.name ?? ""),
          pluginId: item.pluginId,
          slot: slotKey ? String(item[slotKey] ?? "") : undefined,
        })),
      });
    };
    push("panels", catalog.panels ?? [], "slot");
    push("pages", catalog.pages ?? []);
    push("flow", catalog.flow ?? []);
    push("theme", catalog.theme ?? []);
    push("locales", catalog.locales ?? []);
    return groups;
  });

  readonly contributionCount = computed(() =>
    this.contributionMap().reduce((sum, group) => sum + group.entries.length, 0)
  );

  onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  onStateFilter(event: Event): void {
    this.stateFilter.set(
      (event.target as HTMLSelectElement).value as "all" | "active" | "inactive" | "error"
    );
  }

  /** Two-letter avatar-free icon glyph for a plugin card. */
  pluginGlyph(plugin: HarnessPluginModel): string {
    const key = this.pluginKey(plugin.name);
    const glyphs: Record<string, string> = {
      files: "◭",
      genui: "◫",
      "gen-ui": "◫",
      workflow: "⟲",
      terminal: ">_",
      memory: "◑",
      modlens: "◎",
      creator: "✦",
      evals: "✓",
      runners: "◉",
      cost: "◔",
      board: "▦",
      dummy: "◇",
      jira: "⌗",
    };
    return glyphs[key] ?? "◈";
  }

  pluginKey(name: string): string {
    const tail = name.split("/").pop() ?? name;
    return tail.replace(/^harness-/, "");
  }

  /** Live contribution slots owned by one plugin. */  slotsFor(pluginName: HarnessPluginModel): string[] {
    const key = this.pluginKey(pluginName.name);
    const slots = new Set<string>();
    for (const group of this.contributionMap()) {
      for (const entry of group.entries) {
        if (!entry.pluginId) continue;
        if (entry.pluginId === key || entry.pluginId === pluginName.name || entry.pluginId === pluginName.id) {
          slots.add(entry.slot || group.root);
        }
      }
    }
    return [...slots].slice(0, 4);
  }

  descriptionKey(pluginName: HarnessPluginModel): string {
    return `harness.plugins.description.${this.pluginKey(pluginName.name)}`;
  }

  /**
   * @description Angular lifecycle hook that starts the initial load
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
  }

  /**
   * @description Clear the last message and reload the plugin/skill catalogs
   * @returns {void}
   * @method
   */
  refresh(): void {
    this.lastMessage.set("");
    void this.load();
  }

  /**
   * @description Open the README/contribution-map panel for a plugin
   * @param {HarnessPluginModel} plugin - the plugin card whose detail to show.
   * @returns {void}
   * @method
   */
  openDetail(plugin: HarnessPluginModel): void {
    this.selectedPlugin.set(plugin.name);
  }

  /**
   * @description Close the plugin detail panel
   * @returns {void}
   * @method
   */
  closeDetail(): void {
    this.selectedPlugin.set(null);
  }

  /**
   * @description Enable or disable one installed plugin
   * @summary Flips the plugin's current active state, calls the API, reloads the
   * plugin and skill catalog on success, and marks the page as errored when the
   * request fails. The busy id is cleared in all cases.
   * @param {HarnessPluginModel} plugin - the plugin card that was toggled.
   * @returns {Promise<void>} resolves when the toggle and reload settle.
   * @method
   */
  async toggle(plugin: HarnessPluginModel): Promise<void> {
    const next = !plugin.enabled;
    this.busy.set(plugin.id);
    this.lastMessage.set("");
    if (!next && this.isCreatorPlugin(plugin)) this.clearCreator();
    try {
      if (!next && this.isCreatorPlugin(plugin)) {
        await this.api.lockCreator().catch(() => undefined);
      }
      await this.api.setPluginEnabled(plugin.id, next);
      await this.load(false);
      this.lastMessage.set("harness.plugins.updated");
    } catch (error) {
      this.log.error(`Failed to toggle plugin "${plugin.id}"`, asError(error));
      this.lastMessage.set("harness.plugins.failed");
    } finally {
      this.busy.set(null);
    }
  }

  /**
   * @description Unlock the gated with-ai creator skill subset
   * @summary Sends the unlock key, applies the returned creator status, and
   * reloads the skill catalog. A wrong key is surfaced as `wrongKey`; any other
   * failure is logged and re-reads the current status so the UI stays truthful.
   * @param {string} key - the provided unlock key.
   * @returns {Promise<void>} resolves when the unlock attempt settles.
   * @method
   */
  async unlockCreator(key: string): Promise<void> {
    if (!key || this.creatorBusy()) return;
    this.creatorBusy.set(true);
    this.creatorError.set(null);
    try {
      const status = await this.api.unlockCreator(key);
      this.applyCreatorStatus(status);
      await this.reloadSkills();
    } catch (error) {
      if (error instanceof HarnessCreatorWrongKeyError) {
        this.creatorError.set("wrongKey");
      } else {
        this.log.error("The with-ai skills could not be unlocked", asError(error));
        this.creatorError.set("unlock");
      }
      const status = await this.api
        .creatorStatus({ quiet: true })
        .catch(() => null);
      if (status) this.applyCreatorStatus(status);
    } finally {
      this.creatorUnlock?.clear();
      this.creatorBusy.set(false);
    }
  }

  /**
   * @description Lock the gated with-ai creator skill subset again
   * @summary Locks the subset, applies the returned creator status, and reloads
   * the skill catalog; failures are logged and surfaced as `unlock`.
   * @returns {Promise<void>} resolves when the lock attempt settles.
   * @method
   */
  async lockCreator(): Promise<void> {
    if (this.creatorBusy()) return;
    this.creatorBusy.set(true);
    this.creatorError.set(null);
    try {
      const status = await this.api.lockCreator();
      this.applyCreatorStatus(status);
      await this.reloadSkills();
    } catch (error) {
      this.log.error("The with-ai skills could not be locked", asError(error));
      this.creatorError.set("unlock");
    } finally {
      this.creatorUnlock?.clear();
      this.creatorBusy.set(false);
    }
  }

  private async load(showLoading = true): Promise<void> {
    if (showLoading) this.status.set("loading");
    try {
      const [plugins, skills] = await Promise.all([
        this.api.plugins(),
        this.api.skills(),
      ]);
      const contributions = await this.api.uiContributions().catch(() => null);
      this.contributions.set(contributions);
      const installed = new Set(
        plugins
          .filter((plugin) => plugin.enabled && !plugin.error)
          .map((plugin) => this.pluginKey(plugin.name)),
      );
      const [files, workflow] = await Promise.all([
        installed.has("files")
          ? this.api.filesSettings().catch(() => null)
          : Promise.resolve(null),
        installed.has("workflow")
          ? this.api.workflowPreferences().catch(() => null)
          : Promise.resolve(null),
      ]);
      this.plugins.set(
        plugins.map(
          (plugin) =>
            new HarnessPluginModel({
              id: plugin.name,
              name: plugin.name,
              version: plugin.version,
              enabled: plugin.enabled,
              state: plugin.error ? "error" : plugin.enabled ? "active" : "inactive",
              bundles: [...plugin.bundles].join(", "),
              error: plugin.error ?? "",
            }),
        ),
      );
      this.reconcileActiveTab();
      this.applySkills(skills);
      this.filesSettings.set(
        files
          ? new FilesSettings({
              id: "files",
              enabled: files.enabled,
              ignoreFiles: [...files.ignoreFiles],
              ignoreFilesConfigured: files.ignoreFilesConfigured === true,
              workspaceIgnoreFiles: [...files.workspaceIgnoreFiles],
              ignorePastedMentions: files.ignorePastedMentions !== false,
            })
          : null,
      );
      this.workflowPreferences.set(
        workflow
          ? new WorkflowPreferences({
              id: "workflow",
              potetoDefault: workflow.potetoDefault,
              budget: workflow.budget,
              updatedAt: workflow.updatedAt,
            })
          : null,
      );
      const creatorActive = plugins.some(
        (plugin) =>
          plugin.enabled && !plugin.error && this.isCreatorName(plugin.name),
      );
      if (!creatorActive) {
        this.clearCreator();
      } else {
        this.applyCreatorStatus(
          await this.api.creatorStatus({ quiet: true }).catch(() => null),
        );
      }
      this.status.set("ready");
    } catch (error) {
      this.log.error("Failed to load harness plugins and skills", asError(error));
      this.status.set("error");
    }
  }

  private async reloadSkills(): Promise<void> {
    try {
      this.applySkills(await this.api.skills());
    } catch (error) {
      this.log.error("Failed to reload the harness skill catalog", asError(error));
    }
  }

  private applySkills(skills: Awaited<ReturnType<HarnessApiClient["skills"]>>): void {
    this.skills.set(
      skills.map((skill) => {
        const path = skill.path ?? "";
        return new HarnessSkillModel({
          id: `${skill.source}:${skill.name}`,
          name: skill.name,
          description: skill.description ?? "",
          source: skill.source,
          path,
          withAi: path.startsWith("with-ai://"),
        });
      }),
    );
  }

  private applyCreatorStatus(status: HarnessCreatorStatus | null): void {
    if (!status) {
      this.creatorState.set("unavailable");
      this.creatorModel.set(
        this.buildCreatorModel(
          { unlocked: false, skills: 0, revision: 0, source: null },
          "harness.creator.status.unavailable",
        ),
      );
      return;
    }
    this.creatorState.set(status.unlocked ? "unlocked" : "locked");
    this.creatorModel.set(
      this.buildCreatorModel(
        status,
        status.unlocked
          ? status.source === "env"
            ? "harness.creator.status.env"
            : "harness.creator.status.ui"
          : "harness.creator.status.locked",
      ),
    );
  }

  private buildCreatorModel(
    status: HarnessCreatorStatus,
    statusKey: string,
  ): CreatorSettingsModel {
    return new CreatorSettingsModel({
      id: CREATOR_SETTINGS_ID,
      status: statusKey,
      source: status.source
        ? `harness.creator.source.${status.source}`
        : "harness.creator.source.none",
      skills: status.skills ?? 0,
      revision: status.revision ?? 0,
      key: "",
    });
  }

  private clearCreator(): void {
    this.creatorModel.set(null);
    this.creatorState.set("locked");
    this.creatorError.set(null);
    this.creatorUnlock?.clear();
  }

  /**
   * @description Select an extensions tab
   * @param {ExtensionsTab} tab - the tab to activate.
   * @returns {void}
   * @method
   */
  selectTab(tab: ExtensionsTab): void {
    this.activeTab.set(tab);
  }

  private hasPlugin(plugins: HarnessPluginModel[], needle: string): boolean {
    return pluginSatisfies(
      plugins.filter((plugin) => plugin.enabled).map((plugin) => plugin.name),
      needle,
    );
  }

  private reconcileActiveTab(): void {
    const available = this.tabs().map((tab) => tab.id);
    if (!available.includes(this.activeTab())) this.activeTab.set("installed");
  }

  private isCreatorPlugin(plugin: HarnessPluginModel): boolean {
    return this.isCreatorName(plugin.name);
  }

  private isCreatorName(name: string): boolean {
    return name.includes("harness-creator");
  }
}
