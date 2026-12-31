/**
 * @module harness-workspaces/ui/components/checks
 * @description The Checks section of the settings and the Checks tab of the right panel: the checks of a workspace.
 * @summary Lists the checks of the workspace chosen in a settings card, each row a settings item with its command,
 * its time limit and its last result, and a menu with Run, See the log, Edit and Remove. Suggest proposes the checks of
 * the project, Add check and Edit open the window of one check (or of the setup), and a row or Run all runs them with
 * Stop while they run. A second card edits the setup and a third shows the state of `.harness/checks.json`, writes it,
 * reads its commands and approves it by its hash. The title, the Suggest, Refresh and Add check buttons and the filter
 * line (workspace select and count) live in the `ChecksLayoutModel`. Every change saves the whole stored list with the
 * `updatedAt` it was read at; a `409` reads again, keeps the window and what was typed, and a second Save puts the
 * change over the new list. Orders that need the human check ask for the PIN or the configured credential on a `401`
 * and repeat themselves. The checks change in another place by the `WorkspaceChecks` update item.
 * Drawn as the right panel tab (`place` `"panel"`, the default), it shows only the checks card with the menu of Run and
 * See the log, why nothing may run, the link to Settings > Checks and a second card with the runs of before (10,
 * "Show more", then the scroll), the title of their task when the board plugin is on; the workspace is the `workspaceId`
 * input and the tab follows its changes.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  InjectionToken,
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
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessApprovalService,
  DcfHarnessModalComponent,
  DcfHarnessModalSectionComponent,
  HarnessInViewDirective,
  HarnessUiApi,
  harnessErrorMessage,
  isPluginActive,
  type CheckRunResult,
  type CheckRunView,
  type ChecksSuggestion,
  type ChecksView,
  type HarnessApprovalHeaders,
  type HarnessApprovalOwner,
  type WorkspaceCheck,
  type WorkspaceChecksSaveRequest,
  type WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsPreviewComponent,
  harnessSettingsCardsClass,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
  nameRefreshButton,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessMenuComponent, type IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { WORKSPACE_CHECKS_UPDATES } from "@decaf-ts/harness/shared";
import { firstValueFrom, forkJoin, type Observable } from "rxjs";
import { ChecksSectionHandler } from "../../handlers/checks-section.handler";
import { SessionPages } from "../../services/session-pages";
import {
  workspacesChecksTheme,
  type IHarnessWorkspacesChecksTheme,
  type WorkspacesCheckResultColor,
} from "./theme";

/** Where the component is drawn: the settings section or the right panel. */
export type ChecksPlace = "settings" | "panel";

/** Color of the badge of each result of a check. */
export const workspacesChecksResultColors = {
  running: "primary",
  pass: "success",
  fail: "error",
  timeout: "warning",
  stopped: "light",
} as const satisfies Record<CheckRunResult, WorkspacesCheckResultColor>;

/** Messages of the fields of the check window. */
interface ICheckFieldErrors {
  name?: string;
  command?: string;
  time?: string;
  general?: string;
}

/** Name pattern of a check, as the server and the file rule accept it. */
const CHECK_NAME = /^[a-z0-9-]{1,40}$/;
/** Longest command text, as the server accepts it. */
const MAX_COMMAND = 2000;
/** Highest time limit of a check and of the setup, in minutes. */
const MAX_CHECK_MINUTES = 60;
const MAX_SETUP_MINUTES = 120;
/** Most checks a workspace may hold. */
const MAX_CHECKS = 10;

/** HTTP status of a refused request, from an HTTP error or a harness error. */
function statusOf(error: unknown): number | undefined {
  const candidate = error as { status?: unknown; code?: unknown } | null;
  const value = typeof candidate?.status === "number" ? candidate.status : candidate?.code;
  return typeof value === "number" ? value : undefined;
}

/** Text of the value of a library field event. */
function valueOf(event: unknown): string {
  const value = event && typeof event === "object" && "value" in event ? (event as { value?: unknown }).value : event;
  return value === undefined || value === null ? "" : String(value);
}

/**
 * @description Ask the person before removing a check of the workspace
 * @param {TranslateService} translate - the translation service.
 * @param {EnvironmentInjector} injector - the injector of the section.
 * @param {string} name - the check to remove.
 * @return {Promise<boolean>} true when the person confirmed.
 * @function confirmCheckRemove
 */
export async function confirmCheckRemove(
  translate: TranslateService,
  injector: EnvironmentInjector,
  name: string
): Promise<boolean> {
  const modal = await presentModalConfirm(
    {
      title: translate.instant("harness.workspaces.checks.remove"),
      message: translate.instant("harness.workspaces.checks.removeQuestion", { name }),
      translatable: false,
      role: "delete",
      buttonColor: "error",
    } as unknown as Parameters<typeof presentModalConfirm>[0],
    undefined,
    injector
  );
  await modal.present();
  const { role } = await modal.onDidDismiss();
  return role === "confirm";
}

/**
 * @description Removal question of a check, overridden in tests
 * @summary `(translate, injector, name) => Promise<boolean>`; the default draws the library confirmation.
 * @const HARNESS_WORKSPACES_CHECKS_CONFIRM
 */
export const HARNESS_WORKSPACES_CHECKS_CONFIRM = new InjectionToken<
  (translate: TranslateService, injector: EnvironmentInjector, name: string) => Promise<boolean>
>("HARNESS_WORKSPACES_CHECKS_CONFIRM", {
  providedIn: "root",
  factory: () => confirmCheckRemove,
});

/**
 * @description Checks section (`ngx-decaf-harness-workspaces-checks`).
 * @class DcfHarnessWorkspacesChecksComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-checks",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    RouterLink,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsPreviewComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessMenuComponent,
    HarnessInViewDirective,
  ],
  templateUrl: "./checks.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesChecksComponent implements IDecafComponent, OnInit {
  /** Theme slots of the section. */
  readonly theme: IHarnessWorkspacesChecksTheme = workspacesChecksTheme;
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workspaces-checks-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette. */
  readonly enableDarkMode = input(true);
  /** Place that draws the component: the settings page or the right panel tab. */
  readonly place = input<ChecksPlace>("panel");
  /** Workspace whose checks are shown; wins over every other choice of a workspace. */
  readonly workspaceId = input<string | undefined>(undefined);
  /** Whether the component draws the right panel tab. */
  protected readonly panelMode = computed(() => this.place() === "panel");

  /** Registered workspaces, from the baseline. */
  protected readonly workspaces = signal<WorkspaceView[]>([]);
  /** Workspace chosen in the filter line. */
  readonly selectedWorkspaceId = signal<string | null>(null);
  /** Checks view of the workspace chosen. */
  protected readonly view = signal<ChecksView | null>(null);
  /** Newest run of each check, without the log. */
  protected readonly last = signal<readonly CheckRunView[]>([]);
  /** First read in flight. */
  protected readonly loading = signal(false);
  /** Why the checks could not be read. */
  protected readonly error = signal<string | null>(null);
  /** Refusal of the last order, shown in the card. */
  protected readonly actionError = signal<string | null>(null);
  /** Check whose row menu is open. */
  protected readonly menuFor = signal<string | null>(null);
  /** Whether a remove question draws the window. */
  protected readonly editOpen = signal(false);
  /** What the edit window edits: a check or the setup. */
  protected readonly editMode = signal<"check" | "setup" | null>(null);
  /** Present name of the check edited, when it was one. */
  protected readonly editOriginal = signal<string | null>(null);
  protected readonly editName = signal("");
  protected readonly editCommand = signal("");
  protected readonly editTime = signal("");
  protected readonly editErrors = signal<ICheckFieldErrors>({});
  protected readonly editConflict = signal<string | null>(null);
  protected readonly editBusy = signal(false);
  protected readonly suggestOpen = signal(false);
  protected readonly suggestion = signal<ChecksSuggestion | null>(null);
  protected readonly suggestBusy = signal(false);
  protected readonly suggestConflict = signal<string | null>(null);
  protected readonly logOpen = signal(false);
  protected readonly logHeading = signal("");
  protected readonly logPath = signal("");
  protected readonly logContent = signal("");
  /** Titles of the tasks of the runs of the history, by task id. */
  protected readonly taskTitles = signal<ReadonlyMap<string, string>>(new Map());
  /** History pages of the runs of the workspace, in the panel. */
  protected readonly history = signal<SessionPages<CheckRunView> | null>(null);
  /** Theme of a row of the list: text on the left, controls on the right. */
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  protected readonly rowsClass = harnessSettingsRowsClass;
  protected readonly cardsClass = harnessSettingsCardsClass;
  /** The shared approval question of this screen. */
  protected readonly approval: HarnessApprovalOwner = inject(DcfHarnessApprovalService).owner();

  /** Options of the workspace select: the titles of the workspaces, not translated. */
  readonly workspaceOptions = computed(() => this.workspaces().map((ws) => ({ value: ws.workspaceId, text: ws.title })));
  /** Checks that the source that wins offers; read by the filter line count and by the cards. */
  protected readonly checks = computed<readonly WorkspaceCheck[]>(() => this.view()?.checks ?? []);
  /** Number of checks of the workspace chosen; read by the filter line. */
  readonly count = computed(() => this.checks().length);
  /** Setup command of the view, when there is one. */
  protected readonly setup = computed(() => this.view()?.setup);
  /** Time limit of the setup, in minutes. */
  protected readonly setupMinutes = computed(() => this.view()?.setupMinutes ?? 30);
  /** Whether the file of the repository rules the page. */
  protected readonly fileRules = computed(() => this.view()?.source === "file");
  /** Why the file of the repository is wrong, as the view answered it. */
  protected readonly fileErrorReason = computed(
    () => (this.view()?.source === "file" ? this.view()?.file?.error : undefined) ?? ""
  );
  /** State of the checks file of the folder. */
  protected readonly fileState = computed<"none" | "approved" | "pending" | "wrong">(() => {
    const view = this.view();
    if (!view || view.source !== "file" || !view.file) return "none";
    if (view.file.error) return "wrong";
    return view.file.approved ? "approved" : "pending";
  });
  /** Commands of the file, setup first; read while it waits for approval. */
  protected readonly fileLines = computed<readonly string[]>(() => {
    const file = this.view()?.source === "file" ? this.view()?.file : undefined;
    if (!file) return [];
    return [...(file.setup ? [file.setup] : []), ...file.checks.map((check) => check.run)];
  });
  /** Whether the checks may run now. */
  protected readonly canRun = computed(() => {
    const view = this.view();
    if (!view || view.running) return false;
    if (view.source === "file" && (!view.file?.approved || Boolean(view.file?.error))) return false;
    return view.checks.length > 0;
  });
  /** Whether Suggest may be used: a workspace is chosen and no file rules. */
  protected readonly canSuggest = computed(() => !!this.selectedWorkspaceId() && !this.fileRules());
  /** Whether a check may be added: Suggest is possible and there is room for one more. */
  protected readonly canAdd = computed(() => this.canSuggest() && this.checks().length < MAX_CHECKS);
  /** Whether the file may be written: there are stored checks. */
  protected readonly canWriteFile = computed(
    () => this.view()?.source === "stored" && (this.view()?.checks?.length ?? 0) > 0
  );
  /** What says why nothing may run in the panel: the file waits for approval or is wrong. */
  protected readonly panelBlocked = computed<"pending" | "wrong" | null>(() => {
    if (!this.panelMode()) return null;
    const state = this.fileState();
    return state === "pending" || state === "wrong" ? state : null;
  });
  /** Title of the workspace whose stored row answers, when it is the main copy of the repository. */
  protected readonly mainCopyName = computed<string | null>(() => {
    const view = this.view();
    if (view?.source !== "stored" || !view.ownerWorkspaceId || view.ownerWorkspaceId === view.workspaceId) return null;
    return this.workspaces().find((ws) => ws.workspaceId === view.ownerWorkspaceId)?.title ?? view.ownerWorkspaceId;
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly confirm = inject(HARNESS_WORKSPACES_CHECKS_CONFIRM);
  private stopObserve: (() => void) | undefined;
  private readSeq = 0;
  private loadSeq = 0;
  private logSeq = 0;
  private destroyed = false;
  private readonly taskAsked = new Set<string>();

  constructor() {
    ChecksSectionHandler.list.set(this);
    // The refresh button is drawn by the layout, outside the cards: the library icon translates
    // no label, so it is named here, in the language of the moment.
    const refreshLabel = toSignal(this.translate.stream("harness.workspaces.checks.refresh"), { initialValue: "" });
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, refreshLabel());
    });
    effect(() => {
      ChecksSectionHandler.suggestButton()?.disabled.set(!this.canSuggest());
      ChecksSectionHandler.addButton()?.disabled.set(!this.canAdd());
    });
    // The panel follows the workspace of the conversation on screen.
    effect(() => {
      if (!this.panelMode()) return;
      const id = this.workspaceId();
      untracked(() => this.openPanelWorkspace(id));
    });
    // Reads once the title of each task the history names, while the board plugin is on.
    effect(() => {
      if (!this.panelMode()) return;
      const workspace = this.selectedWorkspaceId();
      const rows = this.history()?.rows() ?? [];
      if (!workspace || !rows.length) return;
      const unknown = [
        ...new Set(rows.map((row) => row.taskId).filter((id): id is string => Boolean(id))),
      ].filter((id) => !this.taskTitles().has(id) && !this.taskAsked.has(id));
      if (!unknown.length) return;
      untracked(() => void this.readTaskTitles(workspace, unknown));
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.stopObserve?.();
      this.stopObserve = undefined;
      this.history()?.stop();
      this.approval.release();
      if (ChecksSectionHandler.list() === this) ChecksSectionHandler.list.set(undefined);
      if (ChecksSectionHandler.suggestButton()) ChecksSectionHandler.suggestButton.set(undefined);
      if (ChecksSectionHandler.addButton()) ChecksSectionHandler.addButton.set(undefined);
    });
  }

  /** Reads the workspaces and the checks of the workspace chosen when the section opens; the panel follows its input. */
  ngOnInit(): void {
    if (!this.panelMode()) void this.load();
  }

  /** Reads the registered workspaces and the checks of the workspace chosen again. */
  async load(): Promise<void> {
    if (this.destroyed) return;
    const generation = ++this.loadSeq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const baseline = await firstValueFrom(this.api.workspaceBaseline());
      if (this.destroyed || generation !== this.loadSeq) return;
      const items = Array.isArray(baseline?.items) ? baseline.items : [];
      this.workspaces.set(items);
      const chosen = this.chooseWorkspace(baseline, items);
      if (!chosen) {
        this.stopObserve?.();
        this.stopObserve = undefined;
        this.selectedWorkspaceId.set(null);
        this.view.set(null);
        this.last.set([]);
        this.loading.set(false);
        return;
      }
      if (chosen !== this.selectedWorkspaceId()) this.selectWorkspace(chosen);
      else await this.read(chosen, true);
    } catch (error) {
      if (this.destroyed || generation !== this.loadSeq) return;
      this.serverError(error);
    }
  }

  /** Reads the checks and the last runs of the workspace chosen again; called by the Refresh button. */
  refresh(): void {
    void this.load();
  }

  /** Reads the workspaces and the checks again; called by Retry of the card. */
  protected retry(): void {
    if (this.panelMode()) {
      const id = this.selectedWorkspaceId();
      if (id) void this.read(id, true);
      return;
    }
    void this.load();
  }

  /** Follows the workspace of the conversation on screen in the panel: another one replaces the checks and closes the log. */
  private openPanelWorkspace(id: string | undefined): void {
    if (this.destroyed) return;
    if (!id) {
      this.closeLog();
      this.stopObserve?.();
      this.stopObserve = undefined;
      this.selectedWorkspaceId.set(null);
      this.view.set(null);
      this.last.set([]);
      this.loading.set(false);
      this.error.set(null);
      this.actionError.set(null);
      this.menuFor.set(null);
      this.resetHistory();
      return;
    }
    if (id === this.selectedWorkspaceId()) return;
    this.closeLog();
    this.selectWorkspace(id);
    this.openHistory(id);
  }

  /** Reads the first page of the runs of a workspace in the panel. */
  private openHistory(id: string): void {
    this.resetHistory();
    const pages = new SessionPages<CheckRunView>(
      (query) => this.api.workspaceCheckRuns(id, query),
      this.destroyRef,
      (row) => row.id
    );
    this.history.set(pages);
    pages.more();
  }

  /** Drops the history on screen and what was read of its task titles. */
  private resetHistory(): void {
    this.history()?.stop();
    this.history.set(null);
    this.taskAsked.clear();
    this.taskTitles.set(new Map());
  }

  /** Reads the titles of the tasks of the history once, for the ids not known yet; the first 8 characters when none answers. */
  private async readTaskTitles(workspaceId: string, ids: readonly string[]): Promise<void> {
    if (!isPluginActive("board")) return;
    for (const id of ids) this.taskAsked.add(id);
    try {
      const listed = await firstValueFrom(this.api.tasks({ workspaceId }));
      if (this.destroyed) return;
      this.taskTitles.update((current) => {
        const next = new Map(current);
        for (const id of ids) next.set(id, listed.find((task) => task.id === id)?.title ?? id.slice(0, 8));
        return next;
      });
    } catch {
      this.taskTitles.update((current) => {
        const next = new Map(current);
        for (const id of ids) if (!next.has(id)) next.set(id, id.slice(0, 8));
        return next;
      });
    }
  }

  /**
   * @description Shows the checks of a workspace; a choice writes nothing
   * @param {string} id - the workspace id.
   * @return {void}
   */
  selectWorkspace(id: string): void {
    if (this.destroyed || !id || id === this.selectedWorkspaceId()) return;
    this.selectedWorkspaceId.set(id);
    this.view.set(null);
    this.last.set([]);
    this.menuFor.set(null);
    this.actionError.set(null);
    const previous = this.stopObserve;
    // The new item is observed before the old one is left.
    this.stopObserve = this.updates.observe(WORKSPACE_CHECKS_UPDATES, id, () => {
      if (this.destroyed || this.selectedWorkspaceId() !== id) return;
      void this.read(id, false);
      if (this.panelMode()) this.history()?.reload();
    });
    previous?.();
    void this.read(id, true);
  }

  /** Workspace to show at start: the input, `?workspace=` when it is listed, the active one of the baseline, else the first. */
  private chooseWorkspace(baseline: { activeWorkspaceId?: string } | null | undefined, items: readonly WorkspaceView[]): string | null {
    const ids = items.map((item) => item.workspaceId);
    const fromInput = this.workspaceId();
    if (fromInput) return fromInput;
    const fromAddress = this.route?.snapshot?.queryParamMap?.get("workspace") ?? null;
    if (fromAddress && ids.includes(fromAddress)) return fromAddress;
    const active = baseline?.activeWorkspaceId;
    if (active && ids.includes(active)) return active;
    return ids[0] ?? null;
  }

  /** Reads the checks and last runs of one workspace; a late answer of another workspace is dropped. */
  private async read(id: string, showLoading: boolean): Promise<void> {
    const seq = ++this.readSeq;
    if (showLoading) {
      this.loading.set(true);
      this.error.set(null);
    }
    try {
      const answer = await firstValueFrom(
        forkJoin({ view: this.api.workspaceChecks(id), last: this.api.lastWorkspaceChecks(id) })
      );
      if (this.destroyed || seq !== this.readSeq || this.selectedWorkspaceId() !== id) return;
      this.applyView(answer.view);
      this.last.set(Array.isArray(answer.last) ? answer.last : []);
      this.loading.set(false);
    } catch (error) {
      if (this.destroyed || seq !== this.readSeq || this.selectedWorkspaceId() !== id) return;
      this.serverError(error);
    }
  }

  /** Applies the checks view an order answered. */
  private applyView(view: ChecksView | null): void {
    this.view.set(view);
    this.error.set(null);
  }

  /** Says in the card that the read failed. */
  private serverError(error: unknown): void {
    this.error.set(harnessErrorMessage(error));
    this.loading.set(false);
  }

  /** Last run of one check, when it ran here. */
  protected lastOf(name: string): CheckRunView | undefined {
    return this.last().find((run) => run.name === name);
  }

  /** Color of the badge of a result. */
  protected resultColor(result: CheckRunResult): WorkspacesCheckResultColor {
    return workspacesChecksResultColors[result] ?? "light";
  }

  /** Formatted date of a timestamp, as the projects section writes it. */
  protected dateOf(value: string | number): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(this.translate.currentLang || undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  /** Text of a library field event. */
  protected stringOf(event: unknown): string {
    return valueOf(event);
  }

  /** Opens or closes the row menu of one check. */
  protected toggleMenu(name: string): void {
    this.menuFor.update((current) => (current === name ? null : name));
  }

  /** Rows of the menu of one check: only Run and See the log in the panel. */
  protected menuItems(check: WorkspaceCheck): readonly IHarnessMenuItem[] {
    const last = this.lastOf(check.name);
    const rules = this.fileRules();
    const items: IHarnessMenuItem[] = [];
    if (!this.view()?.running) {
      items.push({
        id: "run",
        icon: "player-play",
        label: "harness.workspaces.checks.run",
        disabled: rules && !this.fileApproved(),
      });
    }
    if (last) items.push({ id: "log", icon: "file-text", label: "harness.workspaces.checks.log" });
    if (!this.panelMode() && !rules) {
      items.push({ id: "edit", icon: "pencil", label: "harness.workspaces.checks.edit" });
      items.push({
        id: "remove",
        icon: "trash",
        label: "harness.workspaces.checks.remove",
        danger: true,
        separatorBefore: true,
      });
    }
    return items;
  }

  /** Title of the empty state of the checks card. */
  protected emptyTitle(): string {
    const hasWorkspace = this.panelMode() ? Boolean(this.selectedWorkspaceId()) : this.workspaces().length > 0;
    return hasWorkspace ? "harness.workspaces.checks.empty" : "harness.workspaces.checks.noWorkspace";
  }

  /** Help of the empty state of the checks card; none in the panel, which offers no Suggest. */
  protected emptySubtitle(): string {
    if (this.panelMode()) return "";
    return this.workspaces().length ? "harness.workspaces.checks.emptyHelp" : "";
  }

  /** Who ran a row of the history: the title of its task, or that the person ran it. */
  protected ownerText(run: CheckRunView): string {
    if (!run.taskId) return this.translate.instant("harness.workspaces.checks.ofPerson");
    const title = this.taskTitles().get(run.taskId) ?? run.taskId.slice(0, 8);
    return this.translate.instant("harness.workspaces.checks.ofTask", { title });
  }

  /** Accessible name of the log button of a row of the history. */
  protected logLabel(run: CheckRunView): string {
    return `${this.translate.instant("harness.workspaces.checks.log")} ${run.name}`;
  }

  /** Whether the file exists and is approved. */
  private fileApproved(): boolean {
    const view = this.view();
    return view?.source === "file" && Boolean(view.file?.approved) && !view.file?.error;
  }

  /** Runs the chosen row of a check menu. */
  protected runMenu(check: WorkspaceCheck, item: IHarnessMenuItem): void {
    this.menuFor.set(null);
    switch (item.id) {
      case "run":
        this.runOne(check.name);
        break;
      case "log": {
        const last = this.lastOf(check.name);
        if (last) this.openLog(last);
        break;
      }
      case "edit":
        this.openEdit(check);
        break;
      case "remove":
        void this.requestRemove(check);
        break;
    }
  }

  /** Runs one check of the workspace. */
  protected runOne(name: string): void {
    const id = this.selectedWorkspaceId();
    if (!id) return;
    this.order(
      (approval) => this.api.runWorkspaceChecks(id, [name], approval),
      () => void this.read(id, false)
    );
  }

  /** Runs all the checks of the workspace. */
  protected runAll(): void {
    const id = this.selectedWorkspaceId();
    if (!id || !this.canRun()) return;
    this.order(
      (approval) => this.api.runWorkspaceChecks(id, undefined, approval),
      () => void this.read(id, false)
    );
  }

  /** Stops the run of the person in the workspace. */
  protected stop(): void {
    const id = this.selectedWorkspaceId();
    if (!id) return;
    this.order(
      (approval) => this.api.stopWorkspaceChecks(id, approval),
      () => void this.read(id, false)
    );
  }

  /** Sends one order that needs the human check; a `401` asks for the credential and repeats it. */
  private order<T>(
    run: (approval?: HarnessApprovalHeaders) => Observable<T>,
    next: (value: T) => void,
    fail?: (error: unknown) => void
  ): void {
    this.actionError.set(null);
    const approval = this.approval.headers();
    const request = approval.pin || approval.token ? run(approval) : run();
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        if (!this.destroyed) next(value);
      },
      error: (error: unknown) => {
        if (this.destroyed) return;
        if (statusOf(error) === 401) {
          void this.approval.request(
            error,
            () => firstValueFrom(this.api.approvalAccess()),
            () => {
              if (!this.destroyed) this.order(run, next, fail);
            }
          );
          return;
        }
        if (fail) fail(error);
        else this.failOrder(error);
      },
    });
  }

  /** Closes the approval question without repeating the order, releasing the window that asked it. */
  protected cancelApproval(): void {
    if (this.editOpen()) this.editBusy.set(false);
    if (this.suggestOpen()) this.suggestBusy.set(false);
    this.approval.cancel();
  }

  /** Says in the card that an order was not done, with the reason of the server. */
  private failOrder(error: unknown): void {
    this.actionError.set(
      this.translate.instant("harness.workspaces.checks.failed", { reason: harnessErrorMessage(error) })
    );
  }

  /** Body of a save: the list, setup and minutes, with the row time that was read. */
  private bodyOf(checks: readonly WorkspaceCheck[], setup: string | undefined, setupMinutes: number): WorkspaceChecksSaveRequest {
    const view = this.view();
    return {
      ...(setup ? { setup } : {}),
      setupMinutes,
      checks: [...checks],
      ...(view?.updatedAt !== undefined ? { updatedAt: view.updatedAt } : {}),
    };
  }

  /** Saves the whole stored list; a `409` reads again and calls `conflict`, a `400` calls `invalid`. */
  private saveChange(
    body: WorkspaceChecksSaveRequest,
    done: (view: ChecksView) => void,
    conflict: () => void,
    invalid: (message: string) => void
  ): void {
    const id = this.selectedWorkspaceId();
    if (!id) return;
    this.order(
      (approval) => this.api.saveWorkspaceChecks(id, body, approval),
      (view) => {
        this.applyView(view);
        done(view);
      },
      (error) => {
        const status = statusOf(error);
        if (status === 409) {
          conflict();
          return;
        }
        if (status === 400) {
          invalid(harnessErrorMessage(error));
          return;
        }
        this.failOrder(error);
      }
    );
  }

  /** Opens the window of a new check. */
  openAdd(): void {
    if (!this.canAdd()) return;
    this.actionError.set(null);
    this.editMode.set("check");
    this.editOriginal.set(null);
    this.editName.set("");
    this.editCommand.set("");
    this.editTime.set("10");
    this.editErrors.set({});
    this.editConflict.set(null);
    this.editOpen.set(true);
  }

  /** Opens the window of one check. */
  protected openEdit(check: WorkspaceCheck): void {
    this.actionError.set(null);
    this.editMode.set("check");
    this.editOriginal.set(check.name);
    this.editName.set(check.name);
    this.editCommand.set(check.run);
    this.editTime.set(String(check.minutes));
    this.editErrors.set({});
    this.editConflict.set(null);
    this.editOpen.set(true);
  }

  /** Opens the window of the setup. */
  protected openSetup(): void {
    if (this.fileRules()) return;
    this.actionError.set(null);
    this.editMode.set("setup");
    this.editOriginal.set(null);
    this.editName.set("");
    this.editCommand.set(this.view()?.setup ?? "");
    this.editTime.set(String(this.view()?.setupMinutes ?? 30));
    this.editErrors.set({});
    this.editConflict.set(null);
    this.editOpen.set(true);
  }

  /** Highest time limit of the window open: 120 for the setup, 60 for a check. */
  protected editMaxMinutes(): number {
    return this.editMode() === "setup" ? MAX_SETUP_MINUTES : MAX_CHECK_MINUTES;
  }

  /** Title of the edit window. */
  protected editTitle(): string {
    return this.translate.instant(
      this.editMode() === "setup" ? "harness.workspaces.checks.setup" : "harness.workspaces.checks.editTitle"
    );
  }

  /** Closes the edit window without saving. */
  protected closeEdit(): void {
    if (this.editBusy()) return;
    this.editOpen.set(false);
    this.resetEdit();
  }

  /** Clears what the edit window held. */
  private resetEdit(): void {
    this.editMode.set(null);
    this.editOriginal.set(null);
    this.editErrors.set({});
    this.editConflict.set(null);
  }

  /** Says what a `400` of the server names: a field of the window, else under the fields. */
  private applyServerValidation(message: string, mode: "check" | "setup"): void {
    const field: keyof ICheckFieldErrors =
      mode === "check" && /\bname\b/i.test(message)
        ? "name"
        : /\brun\b/i.test(message)
          ? "command"
          : /\bsetupMinutes\b/i.test(message) || /minutes\b/i.test(message)
            ? "time"
            : mode === "setup" && /\bsetup\b/i.test(message)
              ? "command"
              : "general";
    this.editErrors.set({ [field]: message });
  }

  /** Validates the window and saves the whole list with its change over what was read last. */
  protected saveEdit(): void {
    const mode = this.editMode();
    const id = this.selectedWorkspaceId();
    if (!mode || !id || this.editBusy()) return;
    this.actionError.set(null);
    const rawCommand = this.editCommand();
    const command = rawCommand.trim();
    const name = this.editName();
    const max = this.editMaxMinutes();
    const timeText = this.editTime().trim();
    const minutes = Number(timeText);
    const errors: ICheckFieldErrors = {};
    if (mode === "check") {
      if (!CHECK_NAME.test(name)) {
        errors.name = this.translate.instant("harness.workspaces.checks.nameWrong");
      } else if ((this.view()?.checks ?? []).some((check) => check.name === name && check.name !== this.editOriginal())) {
        errors.name = this.translate.instant("harness.workspaces.checks.nameTaken");
      }
      if (!command || rawCommand.length > MAX_COMMAND) {
        errors.command = this.translate.instant("harness.workspaces.checks.commandWrong");
      }
    } else if (rawCommand.length > MAX_COMMAND) {
      errors.command = this.translate.instant("harness.workspaces.checks.commandWrong");
    }
    if (!timeText || !Number.isInteger(minutes) || minutes < 1 || minutes > max) {
      errors.time = this.translate.instant("harness.workspaces.checks.timeWrong", { n: max });
    }
    if (Object.keys(errors).length) {
      this.editErrors.set(errors);
      return;
    }
    const view = this.view();
    const checksNow = view?.checks ?? [];
    const setup = mode === "setup" ? command || undefined : view?.setup;
    const setupMinutes = mode === "setup" ? minutes : (view?.setupMinutes ?? 30);
    let checks: WorkspaceCheck[] = checksNow;
    if (mode === "check") {
      const entry: WorkspaceCheck = { name, run: command, minutes };
      const original = this.editOriginal();
      const index = original === null ? -1 : checksNow.findIndex((check) => check.name === original);
      checks = index >= 0 ? checksNow.map((check, at) => (at === index ? entry : check)) : [...checksNow, entry];
    }
    this.editBusy.set(true);
    this.editErrors.set({});
    this.editConflict.set(null);
    this.saveChange(
      this.bodyOf(checks, setup, setupMinutes),
      () => {
        this.editBusy.set(false);
        this.editOpen.set(false);
        this.resetEdit();
      },
      () => {
        void this.read(id, false).then(() => {
          if (this.destroyed) return;
          this.editBusy.set(false);
          this.editConflict.set(this.translate.instant("harness.workspaces.checks.changedMeanwhile"));
        });
      },
      (message) => {
        this.editBusy.set(false);
        this.applyServerValidation(message, mode);
      }
    );
  }

  /** Opens the suggestion window from the server. */
  async openSuggest(): Promise<void> {
    const id = this.selectedWorkspaceId();
    if (!id || !this.canSuggest()) return;
    this.actionError.set(null);
    try {
      const result = await firstValueFrom(this.api.suggestWorkspaceChecks(id));
      if (this.destroyed || id !== this.selectedWorkspaceId()) return;
      this.suggestion.set(result ?? { setupMinutes: 30, checks: [] });
      this.suggestConflict.set(null);
      this.suggestOpen.set(true);
    } catch (error) {
      if (!this.destroyed) this.failOrder(error);
    }
  }

  /** Whether a suggestion has something to store. */
  protected hasSuggestion(result: ChecksSuggestion | null): boolean {
    return Boolean(result && (result.setup || result.checks.length));
  }

  /** Whether the workspace has checks now, which a suggestion replaces. */
  protected suggestReplaces(): boolean {
    return this.checks().length > 0;
  }

  /** Label of the setup row of the suggestion, as given. */
  protected setupLabel(): string {
    return this.translate.instant("harness.workspaces.checks.setup");
  }

  /** Closes the suggestion window without storing. */
  protected closeSuggest(): void {
    if (this.suggestBusy()) return;
    this.suggestOpen.set(false);
    this.suggestion.set(null);
    this.suggestConflict.set(null);
  }

  /** Stores the suggestion as the whole list, when the person confirmed it. */
  protected useSuggestion(): void {
    const id = this.selectedWorkspaceId();
    const result = this.suggestion();
    if (!id || !result || !this.hasSuggestion(result) || this.suggestBusy()) return;
    this.suggestBusy.set(true);
    this.suggestConflict.set(null);
    this.saveChange(
      this.bodyOf(result.checks, result.setup, result.setupMinutes),
      () => {
        this.suggestBusy.set(false);
        this.suggestOpen.set(false);
        this.suggestion.set(null);
      },
      () => {
        void this.read(id, false).then(() => {
          if (this.destroyed) return;
          this.suggestBusy.set(false);
          this.suggestConflict.set(this.translate.instant("harness.workspaces.checks.changedMeanwhile"));
        });
      },
      (message) => {
        this.suggestBusy.set(false);
        this.actionError.set(this.translate.instant("harness.workspaces.checks.failed", { reason: message }));
      }
    );
  }

  /** Asks before removing a check, then saves the list without it. */
  private async requestRemove(check: WorkspaceCheck): Promise<void> {
    const id = this.selectedWorkspaceId();
    if (!id) return;
    this.actionError.set(null);
    const confirmed = await this.confirm(this.translate, this.injector, check.name);
    if (!confirmed || this.destroyed) return;
    const view = this.view();
    if (!view) return;
    const checks = (view.checks ?? []).filter((entry) => entry.name !== check.name);
    this.saveChange(
      this.bodyOf(checks, view.setup, view.setupMinutes ?? 30),
      () => undefined,
      () => {
        void this.read(id, false).then(() => {
          if (!this.destroyed) {
            this.actionError.set(this.translate.instant("harness.workspaces.checks.changedMeanwhile"));
          }
        });
      },
      (message) => this.actionError.set(this.translate.instant("harness.workspaces.checks.failed", { reason: message }))
    );
  }

  /** Writes `.harness/checks.json` from the stored checks and approves it. */
  protected writeFile(): void {
    const id = this.selectedWorkspaceId();
    if (!id || !this.canWriteFile()) return;
    this.order(
      (approval) => this.api.writeWorkspaceChecks(id, approval),
      (view) => this.applyView(view)
    );
  }

  /** Approves the checks file of the workspace by the hash on the screen; a `409` reads it again. */
  protected approveFile(): void {
    const id = this.selectedWorkspaceId();
    const file = this.view()?.source === "file" ? this.view()?.file : undefined;
    if (!id || !file) return;
    const hash = file.hash;
    this.order(
      (approval) => this.api.approveWorkspaceChecks(id, hash, approval),
      (view) => this.applyView(view),
      (error) => {
        if (statusOf(error) === 409) {
          void this.read(id, false).then(() => {
            if (!this.destroyed) this.actionError.set(this.translate.instant("harness.workspaces.checks.fileChanged"));
          });
          return;
        }
        this.failOrder(error);
      }
    );
  }

  /** Reads the text under the file label of its state. */
  protected fileHelper(): string {
    switch (this.fileState()) {
      case "approved":
        return this.translate.instant("harness.workspaces.checks.fileApproved");
      case "pending":
        return this.translate.instant("harness.workspaces.checks.filePending");
      default:
        return this.translate.instant("harness.workspaces.checks.fileNone");
    }
  }

  /** Text that says the file is wrong, with its reason. */
  protected fileWrongText(): string {
    const reason = (this.view()?.source === "file" ? this.view()?.file?.error : undefined) ?? "";
    return this.translate.instant("harness.workspaces.checks.fileWrong", { reason });
  }

  /** Opens the window with the whole log of one run. */
  protected openLog(run: CheckRunView): void {
    const id = this.selectedWorkspaceId();
    if (!id) return;
    this.actionError.set(null);
    const seq = ++this.logSeq;
    firstValueFrom(this.api.workspaceCheckLog(id, run.id))
      .then((answer) => {
        if (this.destroyed || seq !== this.logSeq || this.selectedWorkspaceId() !== id) return;
        this.logHeading.set(this.translate.instant("harness.workspaces.checks.logTitle", { name: run.name }));
        const cut = answer?.cut ? ` ${this.translate.instant("harness.workspaces.checks.logCut")}` : "";
        this.logPath.set(`${run.command}${cut}`);
        this.logContent.set(
          answer?.log ? answer.log : this.translate.instant("harness.workspaces.checks.logEmpty")
        );
        this.logOpen.set(true);
      })
      .catch((error: unknown) => {
        if (this.destroyed || seq !== this.logSeq || this.selectedWorkspaceId() !== id) return;
        this.failOrder(error);
      });
  }

  /** Closes the log window, dropping an answer still on its way. */
  protected closeLog(): void {
    this.logSeq += 1;
    this.logOpen.set(false);
  }
}
