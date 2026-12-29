/**
 * @module harness-hooks/ui/components/harness-hooks-settings/harness-hooks-settings.component
 * @description Hooks settings section (`ngx-decaf-harness-hooks-settings`).
 * @summary The managed hooks of a scope (user or a project) with a switch each, create,
 * edit and delete, and the hooks found in Claude Code and Codex. The settings card
 * draws the wait and the failure; the list names the refresh button of the heading
 * and the search field. The title, the buttons, the scope, the count and the search
 * are in the layout model and reach this list through `HooksSectionHandler`. Switching
 * a hook on, and importing one, asks a confirmation that shows the exact command.
 * The master switch, the defaults and the source files are in the other tab
 * (`DcfHarnessHooksAdvancedComponent`).
 */
import { SlicePipe } from "@angular/common";
import { toSignal } from "@angular/core/rxjs-interop";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterEveryRender,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessModalComponent, HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNoticesService } from "@decaf-ts/harness-core/ui/shell";
import {
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  focusAfterDelete,
  harnessSettingsRowButtonClass,
  nameRefreshButton,
  nameSettingsSearch,
} from "@decaf-ts/harness-core/ui";
import type { HookDialect, HooksSettingsTransport } from "../../../shared/contracts";
import {
  HOOK_EVENTS,
  validateHookInput,
  type HookEntriesResponse,
  type HookEntry,
  type HookScopeRef,
  type LegacyHookCandidate,
  type ProjectHookFile,
} from "../../../shared/store";
import { normalizeHooksSettings } from "../../../shared/settings";
import { HooksSettingsClient } from "../../transport/hooks-settings.client";
import { HOOKS_SETTINGS_TRANSPORT } from "../../transport/hooks-settings.transport";
import { HooksSectionHandler } from "../../handlers/section.handler";
import { harnessHooksSettingsTheme, type IHarnessHooksSettingsTheme } from "./theme";

/** State of the new/edit dialog. */
export interface IHookForm {
  readonly id?: string;
  readonly event: string;
  readonly matcher: string;
  readonly command: string;
  readonly timeoutSec: string;
  readonly dialect: HookDialect;
  readonly enable: boolean;
}

/** The action waiting on the risk confirmation. */
export interface IHookConfirm {
  readonly kind: "enable" | "import";
  readonly event: string;
  readonly matcher?: string;
  readonly command: string;
  /** Busy key of the row the action belongs to. */
  readonly key: string;
  readonly run: () => Promise<unknown>;
}

const PREFIX = "settings.hooks.manage.";

const KNOWN_ERRORS = [
  "badRequest",
  "invalidEvent",
  "invalidMatcher",
  "unknownProject",
  "notFound",
  "duplicate",
  "operationFailed",
  "confirmationRequired",
];

let nextUid = 0;

/** The stable code of a failed request, or its message. */
function codeOf(error: unknown): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === "string" && detail) return detail;
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description Hooks settings section of the settings page
 * @class DcfHarnessHooksSettingsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-hooks-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfHarnessSettingsEmptyComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    SlicePipe,
  ],
  templateUrl: "./harness-hooks-settings.component.html",
  styleUrl: "./harness-hooks-settings.component.scss",
})
export class DcfHarnessHooksSettingsComponent implements IDecafComponent, OnInit, OnDestroy {
  /** Theme slots of the section. */
  readonly theme: IHarnessHooksSettingsTheme = harnessHooksSettingsTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injectedTransport = inject(HOOKS_SETTINGS_TRANSPORT, { optional: true });

  private readonly defaultBase = inject(HARNESS_UI_API_BASE, { optional: true });
  private readonly defaultToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly notices = inject(DcfHarnessNoticesService, { optional: true });
  private readonly injector = inject(Injector);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id; feeds every generated DOM id. */
  readonly uid = input(`harness-hooks-${nextUid++}`);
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

  /** Selected project; empty is the user scope. */
  readonly workspaceId = signal("");
  /** Selected project file. */
  readonly file = signal<ProjectHookFile>("settings.json");
  /** Listing of the selected scope. */
  readonly data = signal<HookEntriesResponse | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** `false` while the hooks plugin is off: its routes do not exist then. */
  readonly pluginOn = signal(true);
  /** `false` while the master switch is off: nothing runs. */
  readonly hooksOn = signal(true);
  /** Text of the event/command filter. */
  readonly filter = signal("");
  /** Key of the action in flight. */
  readonly busy = signal("");
  /** Translation key of the last success. */
  readonly success = signal("");
  /** Code of the last failed action, shown in the error dialog. */
  readonly failure = signal("");
  readonly form = signal<IHookForm | null>(null);
  /** Field errors of the dialog, as translation keys. */
  readonly formErrors = signal<Partial<Record<"event" | "matcher" | "command" | "timeoutSec" | "general", string>>>({});
  readonly pending = signal<IHookConfirm | null>(null);
  readonly acknowledged = signal(false);
  readonly deleting = signal<HookEntry | null>(null);

  private sequence = 0;

  /** Whether a project scope is selected. */
  readonly isProject = computed(() => this.workspaceId() !== "");
  /** Scope of every request. */
  readonly scope = computed<HookScopeRef>(() =>
    this.workspaceId() ? { workspaceId: this.workspaceId(), file: this.file() } : {}
  );
  readonly projects = computed(() => this.data()?.projects ?? []);
  /** `User` plus every registered project. */
  readonly scopeOptions = computed(() => [
    { value: "user", text: `${PREFIX}scopeUser` },
    ...this.projects().map((project) => ({ value: project.id, text: project.name })),
  ]);
  readonly fileOptions = [
    { value: "settings.json", text: "settings.json" },
    { value: "settings.local.json", text: "settings.local.json" },
  ];
  readonly eventOptions = HOOK_EVENTS.map((event) => ({ value: event, text: event }));
  readonly dialectOptions = [
    { value: "claude-code", text: "Claude Code" },
    { value: "codex", text: "Codex" },
  ];
  readonly entries = computed(() => this.matching(this.data()?.entries ?? []));
  readonly legacy = computed(() => this.matching(this.data()?.legacy ?? []));
  /** Characters the timeout field drops. */
  readonly digits = /\D/g;
  readonly total = computed(() => this.data()?.entries.length ?? 0);
  /** The project file state when it holds commands nobody trusted yet. */
  readonly untrusted = computed(() => {
    const state = this.data()?.projectFile;
    return state && !state.trusted && state.commands.length ? state : null;
  });

  /** Follows the media service's dark palette on the host element. */
  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark)
      );
    });
    const translate = inject(TranslateService);
    const refresh = toSignal(translate.stream(`${PREFIX}refresh`), { initialValue: "" });
    const search = toSignal(translate.stream(`${PREFIX}filter`), { initialValue: "" });
    // After every render, because the heading and the search may be drawn after this list.
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, refresh());
      nameSettingsSearch(this.host.nativeElement, search());
    });
  }

  /** Loads the user scope. */
  ngOnInit(): void {
    HooksSectionHandler.list.set(this);
    void this.load();
  }

  ngOnDestroy(): void {
    HooksSectionHandler.list.update((list) => (list === this ? undefined : list));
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

  private matching<T extends { event: string; command: string }>(rows: readonly T[]): T[] {
    const needle = this.filter().trim().toLocaleLowerCase();
    return rows.filter((row) =>
      `${row.event}\n${row.command}`.toLocaleLowerCase().includes(needle)
    );
  }

  /**
   * @description Read the plugin state and the hooks of the selected scope
   * @param {boolean} [quiet] - keeps the rows on screen, with the focus, while they are read again.
   * @return {Promise<void>} resolves once the state is updated.
   * @method load
   */
  async load(quiet = false): Promise<void> {
    const sequence = ++this.sequence;
    if (!quiet) this.loading.set(true);
    this.failed.set(false);
    try {
      const transport = this.transport();
      const status = await transport.pluginStatus();
      const on = status?.enabled === true;
      const data = on ? await transport.entries(this.scope()) : null;
      // The saved settings are served by the plugin, so only while it is on.
      const saved = on ? (await transport.sources()).settings : status?.config;
      if (sequence !== this.sequence) return;
      this.pluginOn.set(on);
      this.hooksOn.set(normalizeHooksSettings(saved).enabled);
      this.data.set(data);
    } catch {
      if (sequence === this.sequence) this.failed.set(true);
    } finally {
      if (sequence === this.sequence) this.loading.set(false);
    }
  }

  /**
   * @description Turn the plugin and the master switch on
   * @return {Promise<void>} resolves once reloaded.
   * @method turnOn
   */
  async turnOn(): Promise<void> {
    await this.act("turn-on", "turnedOn", async () => {
      const transport = this.transport();
      const status = await transport.pluginStatus();
      // The settings route exists only while the plugin is on.
      if (!status?.enabled) await transport.enablePlugin();
      const { settings } = await transport.sources();
      await transport.saveConfig({ ...normalizeHooksSettings(settings), enabled: true });
      HooksSectionHandler.settings()?.turnedOn();
    });
  }

  /** Runs one action with the busy, success and error-dialog feedback, then reloads. */
  private async act(key: string, success: string, action: () => Promise<unknown>): Promise<void> {
    this.busy.set(key);
    this.success.set("");
    try {
      await action();
      this.success.set(PREFIX + success);
    } catch (error: unknown) {
      this.failure.set(codeOf(error));
    } finally {
      this.busy.set("");
    }
    await this.load(true);
  }

  /**
   * @description Select the user scope or a project
   * @param {unknown} value - library select event.
   * @return {void}
   * @method selectScope
   */
  selectScope(value: unknown): void {
    const next = this.valueOf(value);
    const workspaceId = next === "user" ? "" : next;
    if (workspaceId === this.workspaceId()) return;
    this.workspaceId.set(workspaceId);
    this.file.set("settings.json");
    void this.load();
  }

  /**
   * @description Select the project settings file
   * @param {unknown} value - library select event.
   * @return {void}
   * @method selectFile
   */
  selectFile(value: unknown): void {
    const next = this.valueOf(value) === "settings.local.json" ? "settings.local.json" : "settings.json";
    if (next === this.file()) return;
    this.file.set(next);
    void this.load();
  }

  /**
   * @description Switch a row off at once, or ask before switching it on
   * @param {HookEntry} row - the hook.
   * @return {void}
   * @method toggle
   */
  toggle(row: HookEntry): void {
    const key = `row:${row.id}`;
    const scope = this.scope();
    if (row.enabled) {
      void this.act(key, "updated", () => this.transport().updateHook(row.id, { ...scope, enabled: false }));
      return;
    }
    this.ask({
      kind: "enable",
      event: row.event,
      matcher: row.matcher,
      command: row.command,
      key,
      run: () => this.transport().updateHook(row.id, { ...scope, enabled: true, confirmed: true }),
    });
  }

  /**
   * @description Ask before importing a candidate; it is stored switched off
   * @param {LegacyHookCandidate} candidate - the found hook.
   * @return {void}
   * @method requestImport
   */
  requestImport(candidate: LegacyHookCandidate): void {
    const scope = this.scope();
    this.ask({
      kind: "import",
      event: candidate.event,
      matcher: candidate.matcher,
      command: candidate.command,
      key: candidate.candidateId,
      run: () => this.transport().importHook({ ...scope, candidateId: candidate.candidateId }),
    });
  }

  private ask(confirm: IHookConfirm): void {
    this.acknowledged.set(false);
    this.pending.set(confirm);
  }

  /**
   * @description Run the confirmed action
   * @return {Promise<void>} resolves once reloaded.
   * @method confirm
   */
  async confirm(): Promise<void> {
    const pending = this.pending();
    if (!pending || !this.acknowledged()) return;
    this.pending.set(null);
    if (this.form()) return this.save(true);
    await this.act(pending.key, pending.kind === "import" ? "imported" : "updated", pending.run);
  }

  /** Label of the selected scope in the dialogs. */
  projectName(): string {
    const project = this.projects().find((entry) => entry.id === this.workspaceId());
    return project ? `${project.name} · ${this.file()}` : "";
  }

  /**
   * @description Open the dialog for a new hook, or for a row
   * @param {HookEntry} [row] - the hook to edit.
   * @return {void}
   * @method openForm
   */
  openForm(row?: HookEntry): void {
    this.formErrors.set({});
    this.form.set({
      id: row?.id,
      event: row?.event ?? "PreToolUse",
      matcher: row?.matcher ?? "",
      command: row?.command ?? "",
      timeoutSec: row?.timeoutSec === undefined ? "" : String(row.timeoutSec),
      dialect: row?.dialect ?? "claude-code",
      enable: row?.enabled ?? false,
    });
  }

  /**
   * @description Change one field of the dialog
   * @param {Partial<IHookForm>} patch - changed fields.
   * @return {void}
   * @method patchForm
   */
  patchForm(patch: Partial<IHookForm>): void {
    const form = this.form();
    if (form) this.form.set({ ...form, ...patch });
  }

  /**
   * @description Validate the dialog, then confirm or save
   * @summary Field errors come before any confirmation.
   * @return {void}
   * @method submit
   */
  submit(): void {
    const form = this.form();
    if (!form) return;
    const check = validateHookInput(this.formInput(form));
    if (!check.ok) {
      const key = {
        invalidEvent: "invalidEvent",
        invalidMatcher: "invalidMatcher",
      }[check.code as string];
      this.formErrors.set({
        [check.field === "dialect" ? "general" : check.field]:
          PREFIX + (key ?? (check.field === "timeoutSec" ? "invalidTimeout" : "emptyCommand")),
      });
      return;
    }
    this.formErrors.set({});
    if (!form.enable) {
      void this.save(false);
      return;
    }
    this.ask({
      kind: "enable",
      event: form.event,
      matcher: form.matcher || undefined,
      command: form.command,
      key: "save",
      run: () => Promise.resolve(),
    });
  }

  private formInput(form: IHookForm) {
    return {
      event: form.event,
      matcher: form.matcher || undefined,
      command: form.command,
      timeoutSec: form.timeoutSec.trim() === "" ? undefined : Number(form.timeoutSec),
      dialect: form.dialect,
    };
  }

  private async save(confirmed: boolean): Promise<void> {
    const form = this.form();
    if (!form) return;
    const fields = this.formInput(form);
    this.busy.set("save");
    this.success.set("");
    try {
      if (form.id) {
        await this.transport().updateHook(form.id, {
          ...this.scope(),
          ...fields,
          matcher: fields.matcher ?? null,
          timeoutSec: fields.timeoutSec ?? null,
          enabled: form.enable,
          confirmed,
        });
      } else {
        await this.transport().createHook({ ...this.scope(), ...fields, confirmed });
      }
      this.form.set(null);
      this.success.set(`${PREFIX}saved`);
    } catch (error: unknown) {
      this.formErrors.set({ general: this.errorKey(codeOf(error)) });
      return;
    } finally {
      this.busy.set("");
    }
    await this.load();
  }

  /**
   * @description Delete the hook shown in the delete dialog
   * @return {Promise<void>} resolves once reloaded.
   * @method confirmDelete
   */
  async confirmDelete(): Promise<void> {
    const row = this.deleting();
    if (!row) return;
    const scope = this.scope();
    const index = this.entries().indexOf(row);
    this.deleting.set(null);
    await this.act(`row:${row.id}`, "deleted", () => this.transport().deleteHook(row.id, scope));
    // A refused delete opens the error window, which takes the focus itself.
    if (this.failure()) return;
    const host = this.host.nativeElement;
    focusAfterDelete(this.injector, host, "hooks-delete", index, () =>
      // Drawn by the layout, outside this list.
      (host.closest(".ion-page") ?? host.ownerDocument).querySelector<HTMLElement>('input[type="search"]')
    );
  }

  /**
   * @description Trust the project file at the sha256 shown on screen
   * @return {Promise<void>} resolves once reloaded.
   * @method trust
   */
  async trust(): Promise<void> {
    const state = this.untrusted();
    if (!state) return;
    await this.act("trust", "trusted", () =>
      this.transport().trust({
        workspace: state.workspace,
        sourceId: state.sourceId,
        sha256: state.sha256,
      })
    );
  }

  /**
   * @description Translation key of a failure code
   * @param {string} code - server code.
   * @return {string} the key, or the generic one.
   * @method errorKey
   */
  errorKey(code: string): string {
    return `${PREFIX}errors.${KNOWN_ERRORS.includes(code) ? code : "generic"}`;
  }

  /**
   * @description Value carried by a library field event
   * @param {unknown} event - the event detail or bare value.
   * @return {string} the value as text.
   * @method valueOf
   */
  valueOf(event: unknown): string {
    const raw =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    return raw === null || raw === undefined ? "" : String(raw);
  }
}
