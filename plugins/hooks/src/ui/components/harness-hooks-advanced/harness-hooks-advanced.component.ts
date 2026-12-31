/**
 * @module harness-hooks/ui/components/harness-hooks-advanced/harness-hooks-advanced.component
 * @description Settings tab of the Hooks section (`ngx-decaf-harness-hooks-advanced`).
 * @summary Renders the master switch, the hook defaults and the configured hook
 * source files with their status badges, the read-only command list and trust
 * action for untrusted project files, the add-source form and the removal
 * confirmation in the shared modal. It validates through the shared {@link validateHooksSettings}
 * table (disabling `Save` while invalid), saves through
 * `POST /plugins/@decaf-ts%2Fharness-hooks/config`, enables the plugin when the
 * switch turns it on while off, then reloads `GET /hooks/sources` and
 * the list of the other tab, through `HooksSectionHandler`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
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
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessFolderFieldComponent, DcfHarnessSettingsEmptyComponent, DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent, harnessSettingsRowsClass, DcfHarnessSettingsSaveQueueService, withinLimit } from "@decaf-ts/harness-core/ui";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type {
  HookDialect,
  HookSourceConfig,
  HookSourceScope,
  HookSourceStatus,
  HookSourceView,
  HooksSettings,
  HooksSettingsTransport,
} from "../../../shared/contracts";
import {
  normalizeHooksSettings,
  validateHooksSettings,
  isValidHookPath,
} from "../../../shared/settings";
import { HooksSectionHandler } from "../../handlers/section.handler";
import { HooksSettingsClient } from "../../transport/hooks-settings.client";
import { HOOKS_SETTINGS_TRANSPORT } from "../../transport/hooks-settings.transport";
import type { IHooksSettingsTheme } from "./theme";
import { hooksSettingsTheme } from "./theme";

/** Key of these settings in the save queue. */
const QUEUE_KEY = "hooks.preferences";

/** One draft source paired with its server view, when known. */
export interface HooksSettingsRow {
  readonly config: HookSourceConfig;
  readonly view?: HookSourceView;
}

let nextSettingsId = 0;

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description Advanced hook settings and source files
 * @class DcfHarnessHooksAdvancedComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-hooks-advanced",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfHarnessSettingsEmptyComponent,
    CommonModule,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessFolderFieldComponent,
    DcfHarnessSettingsItemComponent,
  ],
  templateUrl: "./harness-hooks-advanced.component.html",
  styleUrl: "./harness-hooks-advanced.component.scss",
})
export class DcfHarnessHooksAdvancedComponent
  implements IDecafComponent, OnInit, OnDestroy
{
  /** Theme slots of the Hooks settings section. */
  readonly theme: IHooksSettingsTheme = hooksSettingsTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injectedTransport = inject(HOOKS_SETTINGS_TRANSPORT, {
    optional: true,
  });

  private readonly defaultBase = inject(HARNESS_UI_API_BASE, { optional: true });
  private readonly defaultToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly notices = inject(DcfHarnessNoticesService, { optional: true });
  protected readonly rowsClass = harnessSettingsRowsClass;

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id; feeds every generated DOM id. */
  readonly uid = input(`harness-hooks-advanced-${nextSettingsId++}`);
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
  /** Save or trust failure message. */
  readonly saveError = signal<string | null>(null);
  /** True after a successful save until the next action. */
  readonly saved = signal(false);
  /** Server views of the configured sources. */
  readonly sourceViews = signal<HookSourceView[]>([]);
  /** Workspace the source listing was resolved for. */
  readonly workspace = signal("");
  /** Whether the hooks plugin is enabled on the server. */
  readonly pluginEnabled = signal(false);
  /** True when the plugin is off and the files are not checked yet. */
  readonly sourcesCheckedHint = signal(false);

  /** `Enable hooks` toggle. */
  readonly formEnabled = signal(false);
  /** Raw `Default timeout (seconds)` input. */
  readonly formTimeout = signal("600");
  /** Raw `Stderr summary (characters)` input. */
  readonly formStderrCap = signal("500");
  /** Raw `Max stop continuations` input. */
  readonly formContinuations = signal("3");
  /** Raw `Environment passthrough` list input. */
  readonly formPassthrough = signal("");
  /** `Project directory` input. */
  readonly formProjectDir = signal("");
  /** `Plugin root` input. */
  readonly formPluginRoot = signal("");
  /** Configured sources edited by the section. */
  readonly draftSources = signal<HookSourceConfig[]>([]);

  /** Whether the add-source form is open. */
  readonly addingSource = signal(false);
  /** Add-source scope selection. */
  readonly addScope = signal<HookSourceScope>("user");
  /** Add-source dialect selection. */
  readonly addDialect = signal<HookDialect>("claude-code");
  /** Add-source path input. */
  readonly addPath = signal("");
  /** Whether the add-source path field has been touched. */
  readonly addPathTouched = signal(false);
  /** Id of the source awaiting inline removal confirmation. */
  readonly pendingRemovalId = signal<string | null>(null);
  /** Id of the source whose trust request is in flight. */
  readonly trustingId = signal<string | null>(null);

  /** Scope choices for the add-source select. */
  readonly scopeOptions = [
    { value: "user", text: "settings.hooks.scope.user" },
    { value: "project", text: "settings.hooks.scope.project" },
  ];
  /** Dialect choices for the add-source select. */
  readonly dialectOptions = [
    { value: "claude-code", text: "settings.hooks.dialect.claudeCode" },
    { value: "codex", text: "settings.hooks.dialect.codex" },
  ];

  private loadSeq = 0;
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  /** Settings the server holds, so a change that changes nothing sends nothing. */
  private stored?: HooksSettings;
  private sourceSequence = 0;

  /** Settings assembled from the current form values. */
  readonly candidateSettings = computed<HooksSettings>(() => ({
    enabled: this.formEnabled(),
    defaultTimeoutSec: this.numberValue(this.formTimeout()),
    stderrSummaryMaxChars: this.numberValue(this.formStderrCap()),
    maxStopContinuations: this.numberValue(this.formContinuations()),
    envPassthrough: this.listValue(this.formPassthrough()),
    projectDir: this.formProjectDir().trim(),
    pluginRoot: this.formPluginRoot().trim(),
    sources: this.draftSources().map((source) => ({ ...source })),
  }));
  /** Shared validation result of {@link candidateSettings}. */
  readonly validation = computed(() =>
    validateHooksSettings(this.candidateSettings())
  );
  /** Field error codes keyed by field path. */
  readonly errors = computed(() => this.validation().errors);
  /** Whether the current settings document is valid. */
  readonly formValid = computed(() => this.validation().valid);
  /** Draft sources paired with their server views. */
  readonly rows = computed<HooksSettingsRow[]>(() => {
    const views = this.sourceViews();
    return this.draftSources().map((config) => {
      const view =
        views.find(
          (entry) =>
            entry.id === config.id &&
            entry.scope === config.scope &&
            entry.dialect === config.dialect &&
            entry.path === config.path
        ) ?? views.find((entry) => entry.id === config.id);
      return { config, ...(view ? { view } : {}) };
    });
  });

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
   * @description Load the saved configuration and the resolved sources
   * @return {void}
   * @method ngOnInit
   */
  ngOnInit(): void {
    HooksSectionHandler.settings.set(this);
    void this.load();
  }

  ngOnDestroy(): void {
    HooksSectionHandler.settings.update((form) => (form === this ? undefined : form));
  }

  /**
   * @description Follow the "Turn hooks on" of the list
   * @summary Only the switch changes, so what was typed stays, and a later save does not turn the hooks off again.
   * @return {void}
   * @method turnedOn
   */
  turnedOn(): void {
    this.pluginEnabled.set(true);
    this.sourcesCheckedHint.set(false);
    this.formEnabled.set(true);
    if (this.stored) this.stored = { ...this.stored, enabled: true };
  }

  private transport(): HooksSettingsTransport {
    return (
      this.injectedTransport ??
      new HooksSettingsClient(this.apiBaseUrl() || (this.defaultBase ?? ""), {
        token: this.apiToken() ?? this.defaultToken?.() ?? undefined,
        ...(this.notices ? { pluginStatuses: () => this.notices!.pluginStatuses() } : {}),
      })
    );
  }

  private numberValue(raw: string): number {
    const trimmed = String(raw ?? "").trim();
    return trimmed.length === 0 ? Number.NaN : Number(trimmed);
  }

  private listValue(raw: string): string[] {
    return String(raw ?? "")
      .split(/[\n,]+/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }

  private applySettings(settings: HooksSettings): void {
    this.formEnabled.set(settings.enabled);
    this.formTimeout.set(String(settings.defaultTimeoutSec));
    this.formStderrCap.set(String(settings.stderrSummaryMaxChars));
    this.formContinuations.set(String(settings.maxStopContinuations));
    this.formPassthrough.set(settings.envPassthrough.join(", "));
    this.formProjectDir.set(settings.projectDir);
    this.formPluginRoot.set(settings.pluginRoot);
    this.draftSources.set(settings.sources.map((source) => ({ ...source })));
  }

  /**
   * @description Fetch the plugin status and, when enabled, the hook sources
   * @summary When the plugin is off, the saved configuration from the plugin
   * status is shown over the defaults and no source fetch is attempted.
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
      const saved = normalizeHooksSettings(status?.config);
      if (!enabled) {
        if (seq !== this.loadSeq) return;
        this.pluginEnabled.set(false);
        this.sourcesCheckedHint.set(true);
        this.sourceViews.set([]);
        this.workspace.set("");
        this.applySettings(saved);
        // Off with the plugin, whatever was stored: only the user turning it on may enable the plugin.
        this.formEnabled.set(false);
        this.stored = this.candidateSettings();
        return;
      }
      const response = await transport.sources();
      if (seq !== this.loadSeq) return;
      const settings = normalizeHooksSettings(response.settings ?? saved);
      this.pluginEnabled.set(true);
      this.sourcesCheckedHint.set(false);
      this.sourceViews.set(
        Array.isArray(response.sources) ? response.sources : []
      );
      this.workspace.set(
        typeof response.workspace === "string" ? response.workspace : ""
      );
      this.applySettings(settings);
      this.stored = this.candidateSettings();
    } catch (error: unknown) {
      if (seq !== this.loadSeq) return;
      this.loadError.set(errorMessageOf(error));
    } finally {
      if (seq === this.loadSeq) this.loading.set(false);
    }
  }

  /**
   * @description Queue what the form holds, after a change
   * @summary An invalid field goes with its stored value, so it holds nothing else back. Nothing is sent when nothing differs from the newest values. While the
   * plugin is off, only turning "Enable hooks" on sends: editing another field must not turn on a plugin that
   * runs commands.
   * @return {void}
   * @method commit
   */
  commit(): void {
    if (this.loading() || this.loadError() || !this.stored) return;
    if (!this.pluginEnabled() && !this.formEnabled()) return;
    const settings: HooksSettings = { ...this.candidateSettings() };
    for (const path of Object.keys(this.errors())) {
      // A source error names a path inside the list: the whole stored list goes then.
      const key = path.split(/[.[]/)[0] as keyof HooksSettings;
      Object.assign(settings, { [key]: this.stored[key] });
    }
    const known = this.queue.latest<HooksSettings>(QUEUE_KEY) ?? this.stored;
    if (!this.saveError() && JSON.stringify(settings) === JSON.stringify(known)) return;
    this.saved.set(false);
    void this.queue.push(QUEUE_KEY, settings, (next) => this.save(next));
  }

  /** Saves and reads the sources again; the inputs are left as they are, as the user may be typing. */
  private async save(settings: HooksSettings): Promise<void> {
    this.saving.set(true);
    this.saveError.set(null);
    this.saved.set(false);
    try {
      const transport = this.transport();
      // The settings route exists only while the plugin is on.
      if (!this.pluginEnabled()) {
        await withinLimit(transport.enablePlugin());
        this.pluginEnabled.set(true);
        this.sourcesCheckedHint.set(false);
      }
      await withinLimit(transport.saveConfig(settings));
      this.stored = settings;
      const response = await withinLimit(transport.sources());
      this.sourceViews.set(Array.isArray(response.sources) ? response.sources : []);
      this.workspace.set(typeof response.workspace === "string" ? response.workspace : "");
      this.saved.set(true);
      void HooksSectionHandler.list()?.load();
    } catch (error: unknown) {
      this.saveError.set(errorMessageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * @description Trust one untrusted project source at its shown sha256
   * @summary Reloads the listing after success; a 400 (stale sha256) also
   * reloads the row and shows the failure.
   * @param {HookSourceView} view - the untrusted source row.
   * @return {Promise<void>} resolves once the request and reload finish.
   * @method trust
   */
  async trust(view: HookSourceView): Promise<void> {
    if (!view.sha256 || this.trustingId()) return;
    this.trustingId.set(view.id);
    this.saveError.set(null);
    try {
      await this.transport().trust({
        workspace: view.workspace || this.workspace(),
        sourceId: view.id,
        sha256: view.sha256,
      });
      await this.load();
      void HooksSectionHandler.list()?.load();
      this.focusAfterReload(`hooks-remove-${view.id}`);
    } catch (error: unknown) {
      this.saveError.set(errorMessageOf(error));
      const status = Number((error as { code?: unknown } | undefined)?.code);
      if (status === 400) {
        await this.load();
        this.focusAfterReload(`hooks-remove-${view.id}`);
      }
    } finally {
      this.trustingId.set(null);
    }
  }

  /**
   * @description Open the add-source form and focus its path input
   * @return {void}
   * @method startAdd
   */
  startAdd(): void {
    this.addingSource.set(true);
    this.addScope.set("user");
    this.addDialect.set("claude-code");
    this.addPath.set("");
    this.addPathTouched.set(false);
    this.focus("hooks-add-path");
  }

  /**
   * @description Close the add-source form without adding a source
   * @return {void}
   * @method cancelAdd
   */
  cancelAdd(): void {
    this.addingSource.set(false);
    this.addPath.set("");
    this.addPathTouched.set(false);
    this.focus("hooks-add-source");
  }

  /**
   * @description Append the add-source draft to the configured sources
   * @return {void}
   * @method addSource
   */
  addSource(): void {
    this.addPathTouched.set(true);
    const path = this.addPath().trim();
    if (path.length === 0) return;
    const scope = this.addScope();
    const dialect = this.addDialect();
    let id = "";
    do {
      this.sourceSequence += 1;
      id = `${scope}-${dialect}-${this.sourceSequence}`;
    } while (this.draftSources().some((source) => source.id === id));
    this.draftSources.update((sources) => [
      ...sources,
      { id, scope, dialect, path },
    ]);
    this.addingSource.set(false);
    this.addPath.set("");
    this.addPathTouched.set(false);
    this.focusAfterReload(`hooks-remove-${id}`);
    this.commit();
  }

  /**
   * @description Ask the confirmation before removing a source
   * @param {string} id - configured source id.
   * @return {void}
   * @method requestRemove
   */
  requestRemove(id: string): void {
    this.pendingRemovalId.set(id);
    this.focusAfterReload(`hooks-remove-confirm-button-${id}`);
  }

  /**
   * @description Cancel the pending source removal
   * @return {void}
   * @method cancelRemove
   */
  cancelRemove(): void {
    const id = this.pendingRemovalId();
    this.pendingRemovalId.set(null);
    if (id) this.focusAfterReload(`hooks-remove-${id}`);
  }

  /**
   * @description Remove the confirmed source from the configured list
   * @summary Focus moves to the `Add source` control after the row leaves.
   * @return {void}
   * @method confirmRemove
   */
  confirmRemove(): void {
    const id = this.pendingRemovalId();
    if (!id) return;
    this.draftSources.update((sources) =>
      sources.filter((source) => source.id !== id)
    );
    this.pendingRemovalId.set(null);
    this.focus("hooks-add-source");
    this.commit();
  }

  /**
   * @description Whether the add-source path input currently shows an error
   * @return {boolean} true when touched and not a valid hook path.
   * @method addPathInvalid
   */
  addPathInvalid(): boolean {
    return (
      this.addPathTouched() &&
      (this.addPath().trim().length === 0 || !isValidHookPath(this.addPath().trim()))
    );
  }

  /**
   * @description Validation error code of one source path, when present
   * @param {HookSourceConfig} source - configured source.
   * @return {string | undefined} the validation code, when invalid.
   * @method sourcePathError
   */
  sourcePathError(source: HookSourceConfig): string | undefined {
    const index = this.draftSources().findIndex(
      (entry) => entry.id === source.id
    );
    if (index < 0) return undefined;
    const key = `sources.${index}.path`;
    const errors = this.errors() as Record<string, string>;
    return errors[key];
  }

  /**
   * @description i18n key of one field validation error
   * @param {string} field - settings field key.
   * @return {string} the translation key, or an empty string when valid.
   * @method errorKey
   */
  errorKey(field: string): string {
    const errors = this.errors() as Record<string, string>;
    return errors[field] ? `settings.hooks.errors.${errors[field]}` : "";
  }

  /**
   * @description i18n key of one source status badge
   * @param {HookSourceStatus} status - source status.
   * @return {string} the translation key.
   * @method statusKey
   */
  statusKey(status: HookSourceStatus): string {
    return `settings.hooks.status.${status}`;
  }

  /**
   * @description i18n key of one scope badge
   * @param {HookSourceScope} scope - source scope.
   * @return {string} the translation key.
   * @method scopeKey
   */
  scopeKey(scope: HookSourceScope): string {
    return scope === "project"
      ? "settings.hooks.scope.project"
      : "settings.hooks.scope.user";
  }

  /**
   * @description i18n key of one dialect badge
   * @param {HookDialect} dialect - source dialect.
   * @return {string} the translation key.
   * @method dialectKey
   */
  dialectKey(dialect: HookDialect): string {
    return dialect === "codex"
      ? "settings.hooks.dialect.codex"
      : "settings.hooks.dialect.claudeCode";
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
   * @description Static DOM id of a source row element
   * @param {string} id - source id.
   * @return {string} the row element id.
   * @method rowId
   */
  rowId(id: string): string {
    return `${this.uid()}-source-${id}`;
  }

  /**
   * @description Compose the ids describing a field
   * @param {string} key - field key.
   * @param {boolean} [withHint] - whether the field renders a hint.
   * @return {string | undefined} the `aria-describedby` value, when non-empty.
   * @method describedBy
   */
  describedBy(key: string, withHint = true): string | undefined {
    const ids = [
      ...(withHint ? [this.fieldHintId(key)] : []),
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
   * @description Save on Enter in a text field; the native submit never leaves the page
   * @param {Event} event - the submit or Enter key event.
   * @return {void}
   * @method handleSubmit
   */
  handleSubmit(event: Event): void {
    if (!(event.target instanceof HTMLInputElement) && event.type !== "submit") return;
    event.preventDefault();
    this.commit();
  }

  /**
   * @description Update the add-source scope selection
   * @param {unknown} value - the library select event detail.
   * @return {void}
   * @method handleAddScope
   */
  handleAddScope(value: unknown): void {
    const normalized = this.valueOf(value);
    this.addScope.set(normalized === "project" ? "project" : "user");
  }

  /**
   * @description Update the add-source dialect selection
   * @param {unknown} value - the library select event detail.
   * @return {void}
   * @method handleAddDialect
   */
  handleAddDialect(value: unknown): void {
    const normalized = this.valueOf(value);
    this.addDialect.set(normalized === "codex" ? "codex" : "claude-code");
  }

  /**
   * @description Update the add-source path input and mark it touched
   * @param {unknown} value - the library input event detail.
   * @return {void}
   * @method handleAddPath
   */
  handleAddPath(value: unknown): void {
    this.addPath.set(this.valueOf(value));
    this.addPathTouched.set(true);
  }

  /**
   * @description Focus the first focusable element matching a test id
   * @param {string} selector - the `data-testid` value to focus.
   * @return {void}
   * @method focus
   * @private
   */
  private focus(selector: string): void {
    setTimeout(() => {
      const root = this.host.nativeElement;
      const candidates = [
        root.querySelector<HTMLElement>(`[data-testid="${selector}"]`),
        root.querySelector<HTMLElement>(`[data-testid="${selector}"] input`),
        root.querySelector<HTMLElement>(`[data-testid="${selector}"] button`),
      ].filter((entry): entry is HTMLElement => Boolean(entry));
      const target = candidates.find((entry) => entry.tabIndex >= 0) ?? candidates[0];
      target?.focus();
    }, 0);
  }

  private focusAfterReload(selector: string): void {
    this.focus(selector);
  }
}
