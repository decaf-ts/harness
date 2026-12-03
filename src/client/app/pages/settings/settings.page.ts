import { Component, OnInit, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { DswSettingsDrawerComponent } from "@decaf-ts/for-angular/agent";
import { Logging } from "@decaf-ts/logging";
import { HarnessApiClient } from "../../services/harness-api.client";
import { HarnessSettingsModel } from "../../models/harness-settings.model";
import { ThemeService } from "../../plugins/theme.service";
import { asError } from "../../utils/errors";
import { formatTimestamp } from "../../utils/format-timestamp";

/**
 * @description Settings route of the harness client
 * @summary Loads the singleton settings document, maps it onto a
 * {@link HarnessSettingsModel}, and renders it through the shared settings
 * drawer in panel mode. Saving merges the edited model values back through the
 * API and reloads the document.
 * @class SettingsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-settings-page",
  templateUrl: "./settings.page.html",
  styleUrls: ["./settings.page.scss"],
  imports: [DswSettingsDrawerComponent, DecafTranslatePipe],
  standalone: true,
})
export class SettingsPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly themes = inject(ThemeService);
  private readonly log = Logging.for("HarnessSettingsPage");

  /**
   * @description Settings model rendered by the settings drawer
   * @summary Holds zero models before the first load and exactly one model once
   * the document is available.
   * @type {Signal<Array<HarnessSettingsModel>>}
   */
  readonly models = signal<HarnessSettingsModel[]>([]);

  /**
   * @description Loading state of the page
   * @summary One of `"loading"`, `"ready"`, or `"error"`.
   * @type {Signal<string>}
   */
  readonly status = signal<"loading" | "ready" | "error">("loading");

  /**
   * @description Angular lifecycle hook that starts the initial load
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    void this.load();
  }

  /**
   * @description Dismiss the settings drawer
   * @summary Navigates back to the chat route.
   * @returns {void}
   * @method
   */
  close(): void {
    void this.router.navigate(["/chat"]);
  }

  /**
   * @description Persist the current settings model
   * @summary Sends the model, guard, theme, language, and self-update values
   * through the API, then reloads the settings document. No-op when no model has
   * loaded; failures are logged and mark the page as errored.
   * @returns {Promise<void>} resolves when the save and reload settle.
   * @method
   */
  async save(): Promise<void> {
    const [model] = this.models();
    if (!model) return;
    try {
      await this.api.updateSettings({
        model: model.model,
        guard: model.guard,
        theme: model.theme,
        language: model.language,
        selfUpdate: model.selfUpdate,
      });
      this.applyPreferences({
        theme: model.theme,
        language: model.language,
      });
      await this.load();
    } catch (error) {
      this.log.error("Failed to save harness settings", asError(error));
      this.status.set("error");
    }
  }

  private async load(): Promise<void> {
    try {
      const document = await this.api.settings();
      const values = document.values ?? {};
      this.models.set([
        new HarnessSettingsModel({
          id: document.id,
          model: typeof values["model"] === "string" ? values["model"] : "deepseek-chat",
          guard: typeof values["guard"] === "string" ? values["guard"] : "ask",
          theme: typeof values["theme"] === "string" ? values["theme"] : "system",
          language: typeof values["language"] === "string" ? values["language"] : "en",
          selfUpdate: values["selfUpdate"] !== false,
          updatedAt: formatTimestamp(
            document.updatedAt ?? Date.now(),
            this.translate.getCurrentLang(),
          ),
        }),
      ]);
      this.applyPreferences(values);
      this.status.set("ready");
    } catch (error) {
      this.log.error("Failed to load harness settings", asError(error));
      this.status.set("error");
    }
  }

  private applyPreferences(values: Record<string, any>): void {
    const theme =
      typeof values["theme"] === "string" ? values["theme"] : "system";
    this.themes.setColorScheme(theme);
    const language =
      typeof values["language"] === "string" ? values["language"] : "en";
    if (language && this.translate.getCurrentLang() !== language) {
      this.translate.use(language);
    }
  }
}
