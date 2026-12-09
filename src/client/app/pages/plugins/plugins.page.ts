import { Component, OnInit, ViewChild, computed, inject, signal } from "@angular/core";
import { DecafTranslatePipe, ModelRendererComponent } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type HarnessCreatorStatus,
  HarnessCreatorWrongKeyError,
} from "../../services/harness-api.client";
import { HarnessPluginModel } from "../../models/harness-plugin.model";
import { HarnessSkillModel } from "../../models/harness-skill.model";
import { FilesSettings } from "../../../../../plugins/files/src/models/files-settings.model";
import { WorkflowPreferences } from "../../../../../plugins/workflow/src/models/workflow-preferences.model";
import {
  CreatorSettingsModel,
  CREATOR_SETTINGS_ID,
} from "../../../../../plugins/creator/src/shared/models/creator-settings.model";
import {
  CreatorUnlockComponent,
  type CreatorUnlockError,
  type CreatorUnlockState,
} from "./creator-unlock/creator-unlock.component";
import { asError } from "../../utils/errors";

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
  imports: [ModelRendererComponent, DecafTranslatePipe, CreatorUnlockComponent],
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

  /**
   * @description Angular lifecycle hook that starts the initial load
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
  }

  refresh(): void {
    this.lastMessage.set("");
    void this.load();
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
      const status = await this.api.creatorStatus().catch(() => null);
      if (status) this.applyCreatorStatus(status);
    } finally {
      this.creatorUnlock?.clear();
      this.creatorBusy.set(false);
    }
  }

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
      const creatorInstalled = plugins.some((plugin) =>
        this.isCreatorName(plugin.name),
      );
      if (!creatorInstalled) {
        this.clearCreator();
      } else {
        this.applyCreatorStatus(
          await this.api.creatorStatus().catch(() => null),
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

  private isCreatorPlugin(plugin: HarnessPluginModel): boolean {
    return this.isCreatorName(plugin.name);
  }

  private isCreatorName(name: string): boolean {
    return name.includes("harness-creator");
  }

  private pluginKey(name: string): string {
    const tail = name.split("/").pop() ?? name;
    return tail.replace(/^harness-/, "");
  }
}
