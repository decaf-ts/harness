import { Component, OnInit, inject, signal } from "@angular/core";
import { DecafTranslatePipe, ModelRendererComponent } from "@decaf-ts/for-angular";
import { Logging } from "@decaf-ts/logging";
import { HarnessApiClient } from "../../services/harness-api.client";
import { HarnessPluginModel } from "../../models/harness-plugin.model";
import { HarnessSkillModel } from "../../models/harness-skill.model";
import { FilesSettings } from "../../../../../plugins/files/src/models/files-settings.model";
import { WorkflowPreferences } from "../../../../../plugins/workflow/src/models/workflow-preferences.model";
import { asError } from "../../utils/errors";

/**
 * @description Plugins route of the harness client
 * @summary Loads installed plugins and the merged skill catalog, projects them
 * onto {@link HarnessPluginModel} and {@link HarnessSkillModel}, and renders
 * them through the shared model renderer. Plugin cards can toggle the plugin's
 * enabled state; the page reloads the catalog after each successful toggle.
 * @class PluginsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-plugins-page",
  templateUrl: "./plugins.page.html",
  styleUrls: ["./plugins.page.scss"],
  imports: [ModelRendererComponent, DecafTranslatePipe],
  standalone: true,
})
export class PluginsPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessPluginsPage");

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
   * @description Angular lifecycle hook that starts the initial load
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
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
    const next = plugin.state !== "active";
    this.busy.set(plugin.id);
    try {
      await this.api.setPluginEnabled(plugin.id, next);
      await this.load();
    } catch (error) {
      this.log.error(`Failed to toggle plugin "${plugin.id}"`, asError(error));
      this.status.set("error");
    } finally {
      this.busy.set(null);
    }
  }

  private async load(): Promise<void> {
    try {
      const [plugins, skills, files, workflow] = await Promise.all([
        this.api.plugins(),
        this.api.skills(),
        this.api.filesSettings().catch(() => null),
        this.api.workflowPreferences().catch(() => null),
      ]);
      this.plugins.set(
        plugins.map(
          (plugin) =>
            new HarnessPluginModel({
              id: plugin.name,
              name: plugin.name,
              version: plugin.version,
              state: plugin.error ? "error" : plugin.enabled ? "active" : "inactive",
              bundles: [...plugin.bundles].join(", "),
              error: plugin.error ?? "",
            }),
        ),
      );
      this.skills.set(
        skills.map(
          (skill) =>
            new HarnessSkillModel({
              id: `${skill.source}:${skill.name}`,
              name: skill.name,
              description: skill.description ?? "",
              source: skill.source,
            }),
        ),
      );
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
      this.status.set("ready");
    } catch (error) {
      this.log.error("Failed to load harness plugins and skills", asError(error));
      this.status.set("error");
    }
  }
}
