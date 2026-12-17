import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Router, RouterLink } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { ChatModelSelectorComponent } from "@decaf-ts/for-angular/agent";
import { Logging } from "@decaf-ts/logging";
import {
  DEFAULT_MODEL_FOR,
  type LlmProviderDescriptor,
} from "@decaf-ts/harness/shared";
import { HarnessApiClient } from "../../services/harness-api.client";
import { ContributionRegistry } from "../../plugins/contribution-registry";
import { DecafContributionComponent } from "../../plugins/contribution-renderer.component";
import { ThemeService } from "../../plugins/theme.service";
import { asError } from "../../utils/errors";
import { formatTimestamp } from "../../utils/format-timestamp";
import {
  buildAccountSummary,
  collectModelOptions,
  findModelOption,
  providerList,
  providerSecretFields,
  readBoolean,
  readNestedString,
  readString,
  redactSettings,
  SECRET_MASK,
  type HarnessSecretEntry,
} from "./settings.support";

/**
 * @description Standalone harness settings page
 * @summary Renders settings as a routed page instead of a drawer, combining
 * preferences, model/provider selection, secrets, and enabled plugin settings
 * sections. When stored settings omit a provider or model, the page resolves
 * the persisted default provider (or the first enabled custom provider) before
 * falling back to the catalog default so it starts with the chat's selection.
 * @class SettingsPage
 * @category Client
 */
@Component({
  selector: "ngx-harness-settings-page",
  templateUrl: "./settings.page.html",
  styleUrls: ["./settings.page.scss"],
  imports: [
    FormsModule,
    RouterLink,
    ChatModelSelectorComponent,
    DecafContributionComponent,
    DecafTranslatePipe,
  ],
  standalone: true,
})
export class SettingsPage implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly themes = inject(ThemeService);
  private readonly registry = inject(ContributionRegistry);
  private readonly log = Logging.for("HarnessSettingsPage");

  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly saving = signal(false);
  readonly saveState = signal<"idle" | "saved" | "error">("idle");
  readonly selectedModel = signal(DEFAULT_MODEL_FOR["deepseek"]);
  readonly providerId = signal("deepseek");
  readonly guard = signal("ask");
  readonly theme = signal("system");
  readonly language = signal("en");
  readonly selfUpdate = signal(true);
  readonly updatedAt = signal("");
  readonly storedSecrets = signal<HarnessSecretEntry[]>([]);
  readonly secretMask = SECRET_MASK;

  readonly providers = computed<LlmProviderDescriptor[]>(() =>
    providerList(this.registry.catalog().llmProviders),
  );

  readonly modelOptions = computed(() =>
    collectModelOptions(this.providers(), this.selectedModel()),
  );

  /** Enabled plugins' `settingsSection` contributions, mounted by the page. */
  readonly settingsSections = computed(() => this.registry.settingsSections());

  readonly selectedOption = computed(() =>
    findModelOption(this.providers(), this.selectedModel()),
  );

  readonly account = computed(() => {
    const summary = buildAccountSummary(this.providers(), this.selectedModel());
    const hinted =
      summary.providerId === "custom"
        ? this.providerId()
        : summary.providerId;
    const provider =
      this.providers().find((entry) => entry.id === hinted) ??
      this.providers()[0];
    return {
      providerId: provider?.id ?? hinted,
      providerLabel:
        provider?.label ?? summary.providerLabel ?? provider?.id ?? "Custom",
      baseUrl: provider?.baseUrl ?? summary.baseUrl ?? "",
    };
  });

  readonly secretFields = computed(() => {
    const provider = this.providers().find(
      (entry) => entry.id === this.account().providerId,
    );
    return providerSecretFields(provider);
  });

  readonly hasSecrets = computed(
    () => this.secretFields().length > 0 || this.storedSecrets().length > 0,
  );

  readonly storedSecretEntries = computed(() => {
    const known = new Set(this.secretFields().map((field) => field.key));
    return this.storedSecrets().filter((secret) => {
      const key = secret.path.split(".").pop() ?? "";
      return !known.has(key);
    });
  });

  readonly guardOptions = ["auto", "ask", "never"] as const;
  readonly themeOptions = ["system", "light", "dark"] as const;
  readonly languageOptions = ["en", "pt"] as const;

  ngOnInit(): void {
    void this.load();
  }

  close(): void {
    void this.router.navigate(["/chat"]);
  }

  retry(): void {
    void this.load();
  }

  selectModel(model: { id: string; provider?: string }): void {
    this.selectedModel.set(model.id);
    if (model.provider && model.provider !== "custom") {
      this.providerId.set(model.provider);
    }
    this.saveState.set("idle");
  }

  setGuard(value: string): void {
    this.guard.set(value);
    this.saveState.set("idle");
  }

  setTheme(value: string): void {
    this.theme.set(value);
    this.themes.setColorScheme(value);
    this.saveState.set("idle");
  }

  setLanguage(value: string): void {
    this.language.set(value);
    this.translate.use(value);
    this.saveState.set("idle");
  }

  setSelfUpdate(value: boolean): void {
    this.selfUpdate.set(value);
    this.saveState.set("idle");
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveState.set("idle");
    try {
      await this.api.updateSettings({
        model: this.selectedModel(),
        provider: this.account().providerId,
        guard: this.guard(),
        theme: this.theme(),
        language: this.language(),
        selfUpdate: this.selfUpdate(),
      });
      this.applyPreferences({ theme: this.theme(), language: this.language() });
      await this.load();
      this.saveState.set("saved");
    } catch (error) {
      this.log.error("Failed to save harness settings", asError(error));
      this.saveState.set("error");
    } finally {
      this.saving.set(false);
    }
  }

  private async load(): Promise<void> {
    this.status.set("loading");
    try {
      const document = await this.api.settings();
      const redacted = redactSettings(document.values ?? {});
      const values = redacted.values;
      const persistedDefault = await this.loadPersistedDefault();
      const catalog = providerList(this.providers());
      const fallbackModel =
        readString(values, "model", "") ||
        persistedDefault?.model ||
        readNestedString(values, ["llm", "model"], "") ||
        catalog[0]?.defaultModel ||
        DEFAULT_MODEL_FOR["deepseek"];
      const fallbackProvider =
        readString(values, "provider", "") ||
        persistedDefault?.provider ||
        readNestedString(values, ["llm", "provider"], "") ||
        catalog[0]?.id ||
        "deepseek";
      this.selectedModel.set(fallbackModel);
      this.providerId.set(fallbackProvider);
      this.guard.set(readString(values, "guard", "ask"));
      this.theme.set(readString(values, "theme", "system"));
      this.language.set(readString(values, "language", "en"));
      this.selfUpdate.set(readBoolean(values, "selfUpdate", true));
      this.storedSecrets.set(redacted.secrets);
      this.updatedAt.set(
        formatTimestamp(
          document.updatedAt ?? Date.now(),
          this.translate.getCurrentLang(),
        ),
      );
      this.applyPreferences(values);
      this.status.set("ready");
    } catch (error) {
      this.log.error("Failed to load harness settings", asError(error));
      this.status.set("error");
    }
  }

  /**
   * @description Resolves the persisted default provider and model
   * @summary Reads `GET /providers/default` when the providers plugin is
   * enabled, then falls back to the first enabled custom provider that declares
   * a model. Returns `null` when no complete selection exists or on failure.
   * @returns {Promise<Object|null>} `{ provider, model }` or `null`.
   * @method
   */
  private async loadPersistedDefault(): Promise<{
    provider: string;
    model: string;
  } | null> {
    try {
      if (!(await this.api.isPluginEnabled("providers"))) return null;
      const selection = await this.api.providerDefault();
      if (selection) return selection;
      const records = await this.api.listCustomProviders();
      const first = records.find(
        (record) =>
          record.enabled !== false &&
          (record.defaultModel || record.models?.[0]),
      );
      if (!first) return null;
      const model = first.defaultModel || first.models[0];
      return model ? { provider: first.id, model } : null;
    } catch (error) {
      this.log.debug(
        `Persisted default provider unavailable: ${asError(error).message}`,
      );
      return null;
    }
  }

  private applyPreferences(values: Record<string, unknown>): void {
    const theme = readString(values, "theme", "system");
    this.themes.setColorScheme(theme);
    const language = readString(values, "language", "en");
    if (language && this.translate.getCurrentLang() !== language) {
      this.translate.use(language);
    }
  }
}
