/**
 * @module harness-webhook/ui/components/harness-webhook-settings/harness-webhook-settings.component
 * @description Webhooks settings section (`ngx-decaf-harness-webhook-settings`).
 * @summary Renders the GitHub webhook fields over the defaults, validates
 * through the shared {@link validateWebhookSettings} table (disabling `Save`
 * while invalid), saves through
 * `POST /plugins/@decaf-ts%2Fharness-webhook/config`, enables the plugin when
 * the toggle turns it on while off, and lists the registered rule ids read-only.
 * The secret value is never shown, stored or posted - only the environment
 * variable name. When the plugin is off it shows the saved configuration from
 * `GET /plugins` and skips `GET /webhooks/settings`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type {
  WebhookSettings,
  WebhookSettingsTransport,
} from "../../../shared/contracts";
import {
  normalizeWebhookSettings,
  validateWebhookSettings,
} from "../../../shared/settings";
import { WebhookSettingsClient } from "../../transport/webhook-settings.client";
import { WEBHOOK_SETTINGS_TRANSPORT } from "../../transport/webhook-settings.transport";
import type { IWebhookSettingsTheme } from "./theme";
import { webhookSettingsTheme } from "./theme";

let nextWebhookSettingsId = 0;

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description Webhooks settings section of the settings page
 * @class DcfHarnessWebhookSettingsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-webhook-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./harness-webhook-settings.component.html",
  styleUrl: "./harness-webhook-settings.component.scss",
})
export class DcfHarnessWebhookSettingsComponent
  implements IDecafComponent, OnInit
{
  /** Theme slots of the Webhooks settings section. */
  readonly theme: IWebhookSettingsTheme = webhookSettingsTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injectedTransport = inject(WEBHOOK_SETTINGS_TRANSPORT, {
    optional: true,
  });

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id; feeds every generated DOM id. */
  readonly uid = input(`harness-webhook-settings-${nextWebhookSettingsId++}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);
  /** Harness API base URL supplied by the settings host. */
  readonly apiBaseUrl = input("");
  /** Bearer token supplied by the settings host, when configured. */
  readonly apiToken = input<string | undefined>(undefined);

  /** Unique title id for `aria-labelledby`. */
  readonly headingId = computed(() => `${this.uid()}-title`);
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  /** True while the initial or reload fetch is pending. */
  readonly loading = signal(false);
  /** True while a save is in flight. */
  readonly saving = signal(false);
  /** Load failure message, shown in the error banner with Retry. */
  readonly loadError = signal<string | null>(null);
  /** Save failure message. */
  readonly saveError = signal<string | null>(null);
  /** True after a successful save until the next action. */
  readonly saved = signal(false);
  /** Whether the webhook plugin is enabled on the server. */
  readonly pluginEnabled = signal(false);
  /** True when the plugin is off and `/webhooks/settings` was not fetched. */
  readonly settingsCheckedHint = signal(false);
  /** Registered rule ids, read-only. */
  readonly rules = signal<string[]>([]);

  /** `Enable GitHub webhook` toggle. */
  readonly formEnabled = signal(false);
  /** `Source id` input. */
  readonly formSource = signal("primary");
  /** `Path` input. */
  readonly formPath = signal("/webhooks/github/primary");
  /** `Secret environment variable` input. */
  readonly formSecretEnv = signal("HARNESS_GITHUB_WEBHOOK_SECRET");
  /** Raw `Max body (bytes)` input. */
  readonly formMaxBody = signal("1048576");

  private loadSeq = 0;

  /** Settings assembled from the current form values. */
  readonly candidateSettings = computed<WebhookSettings>(() => ({
    enabled: this.formEnabled(),
    source: this.formSource().trim(),
    path: this.formPath().trim(),
    secretEnv: this.formSecretEnv().trim(),
    maxBodyBytes: this.numberValue(this.formMaxBody()),
  }));
  /** Shared validation result of {@link candidateSettings}. */
  readonly validation = computed(() =>
    validateWebhookSettings(this.candidateSettings())
  );
  /** Field error codes keyed by field path. */
  readonly errors = computed(() => this.validation().errors);
  /** Whether the current settings document is valid. */
  readonly formValid = computed(() => this.validation().valid);
  /** Whether `Save` must be disabled. */
  readonly saveDisabled = computed(
    () => !this.formValid() || this.saving() || this.loading()
  );

  /**
   * @description Follow the media service's dark palette on the host element.
   */
  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }

  /**
   * @description Load the plugin status and, when enabled, the webhook settings
   * @return {void}
   * @method ngOnInit
   */
  ngOnInit(): void {
    void this.load();
  }

  private transport(): WebhookSettingsTransport {
    return (
      this.injectedTransport ??
      new WebhookSettingsClient(this.apiBaseUrl(), { token: this.apiToken() })
    );
  }

  private numberValue(raw: string): number {
    const trimmed = String(raw ?? "").trim();
    return trimmed.length === 0 ? Number.NaN : Number(trimmed);
  }

  private applySettings(settings: WebhookSettings): void {
    this.formEnabled.set(settings.enabled);
    this.formSource.set(settings.source);
    this.formPath.set(settings.path);
    this.formSecretEnv.set(settings.secretEnv);
    this.formMaxBody.set(String(settings.maxBodyBytes));
  }

  /**
   * @description Fetch the plugin status and, when enabled, the live settings
   * @summary When the plugin is off, the saved configuration from the plugin
   * status is shown over the defaults and `GET /webhooks/settings` is not
   * called (the route is gated while the plugin is disabled).
   * @return {Promise<void>} resolves once the state is updated.
   * @method load
   */
  async load(): Promise<void> {
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const transport = this.transport();
      const status = await transport.pluginStatus();
      if (seq !== this.loadSeq) return;
      const enabled = status?.enabled === true;
      const saved = normalizeWebhookSettings(status?.config);
      if (!enabled) {
        this.pluginEnabled.set(false);
        this.settingsCheckedHint.set(true);
        this.rules.set([]);
        this.applySettings(saved);
        return;
      }
      const response = await transport.settings();
      if (seq !== this.loadSeq) return;
      const settings = normalizeWebhookSettings(
        response.settings ?? saved
      );
      this.pluginEnabled.set(true);
      this.settingsCheckedHint.set(false);
      this.rules.set(
        Array.isArray(response.rules) ? response.rules.map(String) : []
      );
      this.applySettings(settings);
    } catch (error: unknown) {
      if (seq !== this.loadSeq) return;
      this.loadError.set(errorMessageOf(error));
    } finally {
      if (seq === this.loadSeq) this.loading.set(false);
    }
  }

  /**
   * @description Save the settings, enable the plugin when turned on, and reload
   * @return {Promise<void>} resolves once the save and reload finish.
   * @method save
   */
  async save(): Promise<void> {
    if (this.saveDisabled()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.saved.set(false);
    try {
      const transport = this.transport();
      const settings = this.candidateSettings();
      await transport.saveConfig(settings);
      if (settings.enabled && !this.pluginEnabled()) {
        await transport.enablePlugin();
        this.pluginEnabled.set(true);
      }
      await this.load();
      if (!this.loadError()) this.saved.set(true);
    } catch (error: unknown) {
      this.saveError.set(errorMessageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * @description i18n key of one field validation error
   * @param {string} field - settings field key.
   * @return {string} the translation key, or an empty string when valid.
   * @method errorKey
   */
  errorKey(field: string): string {
    const errors = this.errors() as Record<string, string>;
    return errors[field]
      ? `settings.webhooks.errors.${errors[field]}`
      : "";
  }

  /**
   * @description Stable DOM id of a field control
   * @param {string} key - field key.
   * @return {string} the control element id.
   * @method fieldId
   */
  fieldId(key: string): string {
    return `${this.uid()}-field-${key}`;
  }

  /**
   * @description Stable DOM id of a field hint
   * @param {string} key - field key.
   * @return {string} the hint element id.
   * @method fieldHintId
   */
  fieldHintId(key: string): string {
    return `${this.uid()}-hint-${key}`;
  }

  /**
   * @description Stable DOM id of a field error
   * @param {string} key - field key.
   * @return {string} the error element id.
   * @method fieldErrorId
   */
  fieldErrorId(key: string): string {
    return `${this.uid()}-field-error-${key}`;
  }

  /**
   * @description Compose the ids describing a field
   * @param {string} key - field key.
   * @return {string | undefined} the `aria-describedby` value, when non-empty.
   * @method describedBy
   */
  describedBy(key: string): string | undefined {
    const ids = [
      this.fieldHintId(key),
      ...(this.errorKey(key) ? [this.fieldErrorId(key)] : []),
    ];
    return ids.join(" ") || undefined;
  }

  /**
   * @description Read a string value from a library field event
   * @param {unknown} value - the event detail or bare value.
   * @return {string} the normalized string value.
   * @method valueOf
   */
  valueOf(value: unknown): string {
    const raw =
      value &&
      typeof value === "object" &&
      "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /**
   * @description Prevent the native submit and run the save flow
   * @param {Event} event - the submitted form event.
   * @return {void}
   * @method handleSubmit
   */
  handleSubmit(event: Event): void {
    event.preventDefault();
    if (event.target !== event.currentTarget) return;
    void this.save();
  }
}
