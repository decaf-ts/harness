/**
 * @module harness-ui/projects/harness-project-settings/harness-project-settings.component
 * @description Settings of one harness project.
 * @summary Renders the facts, folders, defaults of new conversations, keys,
 * integrations, budget, work and changes of a project in the cards of the
 * settings kit. With a project id it reads `GET /projects/:id/overview` and
 * draws no selector; without one it picks the project from `GET /projects`.
 * Every visual class comes from {@link harnessProjectSettingsTheme} and the
 * kit; the component implements {@link IDecafComponent}, carries `@Dynamic()`
 * and OnPush, and follows {@link NgxMediaService}.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfProgressComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfHarnessFolderFieldComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  HarnessScopedCredentialsComponent,
  HarnessScopedIntegrationsComponent,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import {
  HARNESS_PAGE_UPDATES,
  HARNESS_PROVIDERS_API,
  HarnessUiApi,
  harnessErrorMessage,
  isPluginActive,
} from "@decaf-ts/harness-core/ui/common";
import type {
  ChangeRecordView,
  ProjectApprovalMode,
  ProjectDefaults,
  ProjectDetail,
  ProjectLine,
  ProjectView,
  UpdateProjectRequest,
  WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { PROJECT_UPDATES } from "@decaf-ts/harness/shared";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import type { WritableSignal } from "@angular/core";
import { HarnessWorkspacePickerComponent } from "../harness-workspace-picker/harness-workspace-picker.component";
import { ago, formatMoney } from "../../helpers/format";
import type { IHarnessProjectSettingsTheme } from "./theme";
import { harnessProjectSettingsTheme } from "./theme";

/** Editable facts of the About card. */
interface IAboutBaseline {
  name: string;
  key: string;
  description: string;
  branch: string;
  billingCode: string;
}

/** Rows read for each page of the changes list. */
const CHANGES_PAGE = 10;

/**
 * @description Settings of one project (`ngx-decaf-harness-project-settings`).
 * @summary Draws the cards About, Folders, New conversations, Keys,
 * Integrations, Budget, Work of this project and Changes, in that order.
 * @class HarnessProjectSettings
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-project-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfProgressComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    DcfHarnessFolderFieldComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    HarnessScopedCredentialsComponent,
    HarnessScopedIntegrationsComponent,
    HarnessWorkspacePickerComponent,
    ReactiveFormsModule,
  ],
  templateUrl: "./harness-project-settings.component.html",
  styleUrl: "./harness-project-settings.component.scss",
})
// catalog-registered component id is HarnessProjectSettings
export class HarnessProjectSettings implements IDecafComponent {
  /** Theme slots of the project settings section. */
  readonly theme: IHarnessProjectSettingsTheme = harnessProjectSettingsTheme;
  readonly harnessSettingsRowTheme = harnessSettingsRowTheme;
  readonly harnessSettingsRowsClass = harnessSettingsRowsClass;
  readonly harnessSettingsRowButtonClass = harnessSettingsRowButtonClass;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  private readonly providersApi = inject(HARNESS_PROVIDERS_API, { optional: true });
  private readonly injector = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router, { optional: true });

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-project-settings-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);
  /** Project read from `GET /projects/:id/overview`; without it a selector picks one. */
  readonly projectId = input<string | null>(null);
  /** Emitted after a change of the project was saved. */
  readonly savedEvent = output<void>();
  /** Emitted when the person turns the paused switch on. */
  readonly pauseEvent = output<ProjectLine>();
  /** Emitted when the person turns the paused switch off. */
  readonly resumeEvent = output<ProjectLine>();
  /** Failure of a pause or resume asked from this card, owned by the page that runs it. */
  readonly workFailure = input<string | null>(null);

  /** Projects offered by the selector when no id was given. */
  readonly projects = signal<ProjectView[]>([]);
  /** Registered workspaces backing the folder pickers. */
  readonly workspaces = signal<WorkspaceView[]>([]);
  /** Project on screen. */
  readonly detail = signal<ProjectDetail | null>(null);
  /** Whether the project is being read. */
  readonly loading = signal(false);
  /** Failure reading the project; the first card shows it with Retry. */
  readonly loadError = signal<string | null>(null);
  /** Selected id in selector mode. */
  readonly selectedId = signal<string | null>(null);

  readonly name = signal("");
  readonly key = signal("");
  readonly description = signal("");
  readonly branch = signal("");
  readonly billingCode = signal("");
  private readonly baseline = signal<IAboutBaseline>({
    name: "",
    key: "",
    description: "",
    branch: "",
    billingCode: "",
  });
  readonly savingAbout = signal(false);
  readonly saved = signal(false);
  readonly aboutError = signal<string | null>(null);
  readonly keyError = signal<string | null>(null);

  readonly foldersError = signal<string | null>(null);
  readonly folderBusy = signal<string | null>(null);
  /** Picker of a registered folder to add. */
  readonly folderPicker = new FormControl<string>("", { nonNullable: true });
  readonly diskPath = signal("");
  readonly addingFolder = signal(false);
  readonly diskError = signal("");

  readonly defaultsError = signal<string | null>(null);
  readonly defaultsSaving = signal(false);
  readonly providers = signal<LlmProviderDescriptor[]>([]);
  readonly defaultModel = signal("");
  readonly defaultMode = signal("");

  readonly workError = signal<string | null>(null);
  readonly workBusy = signal(false);

  /** Reason a 403 locked the controls of the page. */
  readonly restricted = signal<string | null>(null);

  readonly changesRows = signal<ChangeRecordView[]>([]);
  readonly changesTotal = signal(0);
  readonly changesLoading = signal(false);
  readonly changesError = signal<string | null>(null);
  readonly changesMoreReason = signal<string | null>(null);
  readonly changesMoreLoading = signal(false);
  readonly now = signal(Date.now());
  private changesPage = 1;

  private loadedDetailId: string | null = null;
  private detailSeq = 0;
  private changesSeq = 0;

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());

  /** Project whose settings are on screen. */
  readonly current = computed(() => this.detail());

  /** Whether the project is archived: every field is disabled but Restore. */
  readonly archived = computed(() => this.detail()?.archivedAt !== undefined);

  /** Whether fields are locked by the archive or by a limited device. */
  readonly locked = computed(() => this.archived() || this.restricted() !== null);

  /** Main folder of the project, consulted for inherited bindings. */
  readonly mainWorkspaceId = computed(
    () => this.detail()?.folderList.find((folder) => folder.main)?.id ?? null
  );

  /** Whether the usage plugin is on and the budget can be changed there. */
  readonly usageActive = computed(() => isPluginActive("usage"));

  /** Model options: `No default` and one entry for each offered model. */
  readonly modelOptions = computed(() => [
    { value: "", text: this.translate.instant("harness.projects.settings.none") },
    ...this.providers().flatMap((provider) =>
      (provider.models ?? []).map((model) => ({
        value: `${provider.id}/${model}`,
        text: `${provider.id} / ${model}`,
      }))
    ),
  ]);

  /** Approval mode options: `No default` and the four modes. */
  readonly modeOptions = [
    { value: "", text: "harness.projects.settings.none" },
    { value: "agent", text: "harness.workspace.approval.mode.agent" },
    { value: "edits", text: "harness.workspace.approval.mode.edits" },
    { value: "auto", text: "harness.workspace.approval.mode.auto" },
    { value: "full", text: "harness.workspace.approval.mode.full" },
  ];

  /** Options of the project selector. */
  readonly projectOptions = computed(() =>
    this.projects().map((project) => ({
      value: project.id,
      text: `${project.name} (${project.key})`,
    }))
  );

  /** Whether the About fields differ from what the server holds. */
  readonly aboutDirty = computed(() => Object.keys(this.aboutBody()).length > 0);

  /** Uid-derived id of the project selector. */
  readonly projectSelectId = computed(() => `${this.uid()}-project`);
  /** Uid-derived id of the folder picker control. */
  readonly folderPickerId = computed(() => `${this.uid()}-folder`);
  /** Uid-derived id of the paused switch. */
  readonly pausedId = computed(() => `${this.uid()}-paused`);
  /** Draw count of the paused switch; a new draw restores the stored state when the window closes. */
  protected readonly pauseKey = signal(0);
  /** Uid-derived id of the name input. */
  readonly nameInputId = computed(() => `${this.uid()}-name`);
  /** Uid-derived id of the key input. */
  readonly keyInputId = computed(() => `${this.uid()}-key`);
  /** Uid-derived id of the branch input. */
  readonly branchInputId = computed(() => `${this.uid()}-branch`);
  /** Uid-derived id of the billing code input. */
  readonly billingInputId = computed(() => `${this.uid()}-billing`);
  /** Uid-derived id of the description text area. */
  readonly descriptionInputId = computed(() => `${this.uid()}-description`);

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark)
      );
    });
    effect(() => {
      const locked = this.locked();
      untracked(() => {
        if (locked) this.folderPicker.disable({ emitEvent: false });
        else this.folderPicker.enable({ emitEvent: false });
      });
    });
    effect(() => {
      const id = this.projectId();
      untracked(() => {
        if (id) {
          this.selectedId.set(id);
          this.loadDetail(id);
        } else {
          this.loadProjects();
        }
      });
    });
    this.folderPicker.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((workspaceId) => {
        if (!workspaceId) return;
        this.folderPicker.setValue("", { emitEvent: false });
        this.addFolderWorkspace(workspaceId);
      });
    const updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
    if (updates) {
      const stop = updates.observe(PROJECT_UPDATES, "all", () => {
        const id = this.detailId();
        if (id) this.loadDetail(id, true);
      });
      this.destroyRef.onDestroy(stop);
    }
    this.loadWorkspaces();
    this.loadProviders();
  }

  /** Text of a library input or select event. */
  textOf(event: unknown): string {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    return value === null || value === undefined ? "" : String(value);
  }

  /** Sets the name field. */
  onName(value: unknown): void {
    this.name.set(this.textOf(value));
    this.saved.set(false);
  }

  /** Sets the key field and clears its refusal. */
  onKey(value: unknown): void {
    this.key.set(this.textOf(value));
    this.keyError.set(null);
    this.saved.set(false);
  }

  /** Sets the description field. */
  onDescription(value: unknown): void {
    this.description.set(this.textOf(value));
    this.saved.set(false);
  }

  /** Sets the branch field. */
  onBranch(value: unknown): void {
    this.branch.set(this.textOf(value));
    this.saved.set(false);
  }

  /** Sets the billing code field. */
  onBillingCode(value: unknown): void {
    this.billingCode.set(this.textOf(value));
    this.saved.set(false);
  }

  /** Selects a project in the selector mode. */
  selectProject(id: string): void {
    if (!id || id === this.selectedId()) return;
    this.selectedId.set(id);
    this.loadDetail(id);
  }

  /** Reads again the project on screen after a failure. */
  retry(): void {
    const id = this.detailId();
    if (id) this.loadDetail(id);
  }

  /** Reads the project list of the selector mode. */
  loadProjects(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api
      .projects()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (projects) => {
          this.projects.set(projects);
          this.loading.set(false);
          const first = projects[0];
          if (first) {
            this.selectedId.set(first.id);
            this.loadDetail(first.id);
          }
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.loadError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * Reads one project with its folders, budget, defaults and changes.
   * @param {string} id - project id.
   * @param {boolean} [keepTyped] - keep the About fields and Saved status when the answer matches the last saved values.
   */
  loadDetail(id: string, keepTyped = false): void {
    const seq = ++this.detailSeq;
    const same = this.loadedDetailId === id && this.detail() !== null;
    this.loadedDetailId = id;
    if (!same) this.detail.set(null);
    this.loading.set(!same);
    this.loadError.set(null);
    this.api
      .projectDetail(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          if (seq !== this.detailSeq) return;
          this.applyDetail(detail, keepTyped);
          this.loading.set(false);
          this.loadChanges();
        },
        error: (error: unknown) => {
          if (seq !== this.detailSeq) return;
          this.loading.set(false);
          this.detail.set(null);
          this.loadError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Reads the registered workspaces. */
  loadWorkspaces(): void {
    this.api
      .workspaces()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workspaces) => this.workspaces.set(workspaces),
        error: () => this.workspaces.set([]),
      });
  }

  /** Reads the offered AI providers for the default model select. */
  loadProviders(): void {
    if (!this.providersApi) return;
    void this.providersApi
      .aiProviders()
      .then((providers) => this.providers.set(providers))
      .catch(() => this.providers.set([]));
  }

  /** Saves only the About fields that changed; typed values stay on a refusal. */
  saveAbout(): void {
    const id = this.detailId();
    if (!id || this.locked() || this.savingAbout()) return;
    const body = this.aboutBody();
    if (!Object.keys(body).length) return;
    this.savingAbout.set(true);
    this.aboutError.set(null);
    this.keyError.set(null);
    this.saved.set(false);
    this.api
      .updateProject(id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.savingAbout.set(false);
          this.saved.set(true);
          this.detail.update((detail) =>
            detail
              ? {
                  ...detail,
                  name: updated.name,
                  key: updated.key,
                  description: updated.description,
                  branch: updated.defaultBranch,
                  billingCode: updated.billingCode,
                }
              : detail
          );
          this.baseline.set({
            name: updated.name ?? "",
            key: updated.key ?? "",
            description: updated.description ?? "",
            branch: updated.defaultBranch ?? "",
            billingCode: updated.billingCode ?? "",
          });
          this.name.set(updated.name ?? "");
          this.key.set(updated.key ?? "");
          this.description.set(updated.description ?? "");
          this.branch.set(updated.defaultBranch ?? "");
          this.billingCode.set(updated.billingCode ?? "");
          this.savedEvent.emit();
        },
        error: (error: unknown) => {
          this.savingAbout.set(false);
          const message = harnessErrorMessage(error);
          const status = this.statusOf(error);
          if (status === 409 && /key/i.test(message)) this.keyError.set(message);
          else this.cardError(this.aboutError, error, message);
        },
      });
  }

  /** Adds a registered folder; a folder of another project is asked before moving. */
  addFolderWorkspace(workspaceId: string, move = false): void {
    const id = this.detailId();
    if (!id || !workspaceId || this.locked() || this.folderBusy()) return;
    this.folderBusy.set(workspaceId);
    this.foldersError.set(null);
    this.api
      .addProjectWorkspace(id, workspaceId, move)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.folderBusy.set(null);
          this.savedEvent.emit();
          this.loadDetail(id);
        },
        error: (error: unknown) => {
          const message = harnessErrorMessage(error);
          if (!move && this.statusOf(error) === 409 && /belongs to the project/i.test(message)) {
            this.folderBusy.set(null);
            void this.askMoveFolder(workspaceId, message);
            return;
          }
          this.folderBusy.set(null);
          this.cardError(this.foldersError, error, message);
        },
      });
  }

  /** Registers the typed disk folder in this project. */
  addDiskFolder(): void {
    const path = this.diskPath().trim();
    const id = this.detailId();
    if (!path || !id || this.addingFolder() || this.locked()) return;
    this.addingFolder.set(true);
    this.diskError.set("");
    this.api
      .createWorkspace({ path, projectId: id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.addingFolder.set(false);
          const workspace = value.workspace;
          if (!this.workspaces().some((entry) => entry.workspaceId === workspace.workspaceId)) {
            this.workspaces.update((list) => [...list, workspace]);
          }
          this.diskPath.set("");
          this.addFolderWorkspace(workspace.workspaceId);
        },
        error: (error: unknown) => {
          this.addingFolder.set(false);
          this.diskError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Takes a folder out of the project. */
  removeFolder(workspaceId: string): void {
    const id = this.detailId();
    if (!id || this.locked() || this.folderBusy()) return;
    this.folderBusy.set(workspaceId);
    this.foldersError.set(null);
    this.api
      .removeProjectWorkspace(id, workspaceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.folderBusy.set(null);
          this.savedEvent.emit();
          this.loadDetail(id);
        },
        error: (error: unknown) => {
          this.folderBusy.set(null);
          this.cardError(this.foldersError, error, harnessErrorMessage(error));
        },
      });
  }

  /** Replaces the default model of new conversations. */
  setDefaultModel(value: unknown): void {
    this.defaultModel.set(this.textOf(value));
    this.saveDefaults();
  }

  /** Replaces the default approval mode of new conversations. */
  setDefaultMode(value: unknown): void {
    this.defaultMode.set(this.textOf(value));
    this.saveDefaults();
  }

  /** Saves the whole defaults object; an empty one is sent as `null` to clear it. */
  saveDefaults(): void {
    const id = this.detailId();
    if (!id || this.locked() || this.defaultsSaving()) return;
    const defaults: ProjectDefaults = {};
    const selected = this.defaultModel();
    if (selected) {
      const cut = selected.indexOf("/");
      defaults.provider = selected.slice(0, cut);
      defaults.model = selected.slice(cut + 1);
    }
    const mode = this.defaultMode();
    if (mode) defaults.approvalMode = mode as ProjectApprovalMode;
    const body = Object.keys(defaults).length ? defaults : null;
    this.defaultsSaving.set(true);
    this.defaultsError.set(null);
    this.api
      .updateProject(id, { defaults: body })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.defaultsSaving.set(false);
          this.detail.update((detail) =>
            detail ? { ...detail, defaults: updated.defaults } : detail
          );
          this.syncDefaults(updated.defaults);
          this.savedEvent.emit();
        },
        error: (error: unknown) => {
          this.defaultsSaving.set(false);
          this.cardError(this.defaultsError, error, harnessErrorMessage(error));
        },
      });
  }

  /** Turns the paused switch of the project; the page owns its window. */
  onPauseToggle(event: unknown): void {
    const project = this.detail();
    if (!project || this.locked()) return;
    const checked = this.checkedOf(event);
    if (checked) this.pauseEvent.emit(project);
    else this.resumeEvent.emit(project);
    this.pauseKey.update((value) => value + 1);
  }

  /** Asks and archives the project. */
  async archive(): Promise<void> {
    const project = this.detail();
    const id = this.detailId();
    if (!id || !project || this.locked() || this.workBusy()) return;
    const confirmed = await this.confirm(
      this.translate.instant("harness.projects.archive.title", { name: project.name }),
      this.translate.instant("harness.projects.archive.text")
    );
    if (!confirmed) return;
    this.workBusy.set(true);
    this.workError.set(null);
    this.api
      .archiveProject(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.workBusy.set(false);
          this.savedEvent.emit();
          this.loadDetail(id);
        },
        error: (error: unknown) => {
          this.workBusy.set(false);
          this.cardError(this.workError, error, harnessErrorMessage(error));
        },
      });
  }

  /** Restores the archived project. */
  restore(): void {
    const id = this.detailId();
    if (!id || this.workBusy()) return;
    this.workBusy.set(true);
    this.workError.set(null);
    this.api
      .restoreProject(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.workBusy.set(false);
          this.savedEvent.emit();
          this.loadDetail(id);
        },
        error: (error: unknown) => {
          this.workBusy.set(false);
          this.cardError(this.workError, error, harnessErrorMessage(error));
        },
      });
  }

  /** Opens the budget screen of the project, when the usage plugin is on. */
  changeBudget(): void {
    const id = this.detailId();
    if (!id || !this.usageActive() || this.locked()) return;
    void this.router?.navigateByUrl(`/usage?view=budgets&project=${encodeURIComponent(id)}`);
  }

  /** Percentage of the budget spent, 0 to 100. */
  budgetPercent(): number {
    const budget = this.detail()?.budget;
    if (!budget || budget.limit <= 0) return 0;
    return Math.min(100, Math.max(0, (budget.spent / budget.limit) * 100));
  }

  /** Budget line of the project: spent and limit, or the no-budget text. */
  budgetText(): string {
    const budget = this.detail()?.budget;
    if (!budget) return this.translate.instant("harness.projects.inspector.noBudget");
    return `${this.money(budget.spent, budget.currency)} / ${this.money(budget.limit, budget.currency)}`;
  }

  /** Reads the first page of the changes of the project. */
  loadChanges(): void {
    const id = this.detailId();
    if (!id) return;
    const seq = ++this.changesSeq;
    this.changesPage = 1;
    this.changesLoading.set(true);
    this.changesError.set(null);
    this.changesMoreReason.set(null);
    this.changesMoreLoading.set(false);
    this.api
      .changes("project", id, 1, CHANGES_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.changesSeq) return;
          this.changesRows.set(result.rows);
          this.changesTotal.set(result.total);
          this.changesLoading.set(false);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.changesSeq) return;
          this.changesLoading.set(false);
          this.changesError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Reads the next page of changes and adds the rows not on screen yet. */
  loadMoreChanges(): void {
    const id = this.detailId();
    if (!id || this.changesLoading() || this.changesMoreLoading()) return;
    if (this.changesRows().length >= this.changesTotal()) return;
    const seq = this.changesSeq;
    const page = this.changesPage + 1;
    this.changesMoreLoading.set(true);
    this.changesMoreReason.set(null);
    this.api
      .changes("project", id, page, CHANGES_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.changesSeq) return;
          this.changesRows.update((rows) => {
            const seen = new Set(rows.map((row) => row.id));
            return [...rows, ...result.rows.filter((row) => !seen.has(row.id))];
          });
          this.changesTotal.set(result.total);
          this.changesPage = page;
          this.changesMoreLoading.set(false);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.changesSeq) return;
          this.changesMoreLoading.set(false);
          this.changesMoreReason.set(harnessErrorMessage(error));
        },
      });
  }

  /** Who did the change: the person, a device by name, or the program. */
  changeWho(by: string): string {
    if (by === "person") return this.translate.instant("harness.projects.changes.person");
    if (by.startsWith("device:")) {
      return this.translate.instant("harness.projects.changes.device", { name: by.slice(7) });
    }
    return this.translate.instant("harness.projects.changes.program");
  }

  /** What the change was, in the current language. */
  changeText(change: ChangeRecordView): string {
    const who = this.changeWho(change.by);
    let what: string;
    switch (change.action) {
      case "create":
        what = this.translate.instant("harness.projects.changes.create");
        break;
      case "update": {
        const fields = [...new Set([...Object.keys(change.after ?? {}), ...Object.keys(change.before ?? {})])];
        what = this.translate.instant("harness.projects.changes.update", {
          fields: fields.join(", "),
        });
        break;
      }
      case "pause":
        what = this.translate.instant("harness.projects.changes.pause");
        break;
      case "resume":
        what = this.translate.instant("harness.projects.changes.resume");
        break;
      case "archive":
        what = this.translate.instant("harness.projects.changes.archive");
        break;
      case "restore":
        what = this.translate.instant("harness.projects.changes.restore");
        break;
      default:
        what = change.action;
    }
    return `${who} · ${what}`;
  }

  /** Relative text of the moment of a change. */
  changeWhen(at: number): string {
    return ago(at, this.now(), this.translate.currentLang || this.translate.getCurrentLang() || "en");
  }

  private detailId(): string | null {
    return this.projectId() ?? this.selectedId();
  }

  private applyDetail(detail: ProjectDetail, keepTyped = false): void {
    this.detail.set(detail);
    const baseline: IAboutBaseline = {
      name: detail.name ?? "",
      key: detail.key ?? "",
      description: detail.description ?? "",
      branch: detail.branch ?? "",
      billingCode: detail.billingCode ?? "",
    };
    const current = this.baseline();
    const sameAbout =
      baseline.name === current.name &&
      baseline.key === current.key &&
      baseline.description === current.description &&
      baseline.branch === current.branch &&
      baseline.billingCode === current.billingCode;
    if (!(keepTyped && sameAbout)) {
      this.baseline.set(baseline);
      this.name.set(baseline.name);
      this.key.set(baseline.key);
      this.description.set(baseline.description);
      this.branch.set(baseline.branch);
      this.billingCode.set(baseline.billingCode);
      this.saved.set(false);
      this.aboutError.set(null);
      this.keyError.set(null);
    }
    this.foldersError.set(null);
    this.defaultsError.set(null);
    this.workError.set(null);
    this.diskError.set("");
    this.diskPath.set("");
    this.syncDefaults(detail.defaults);
    this.now.set(Date.now());
  }

  private syncDefaults(defaults: ProjectDefaults | undefined): void {
    this.defaultModel.set(
      defaults?.provider && defaults.model ? `${defaults.provider}/${defaults.model}` : ""
    );
    this.defaultMode.set(defaults?.approvalMode ?? "");
  }

  private aboutBody(): UpdateProjectRequest {
    const base = this.baseline();
    const body: UpdateProjectRequest = {};
    const norm = (value: string): string => value.trim();
    const name = norm(this.name());
    if (name !== norm(base.name)) body.name = name;
    const key = norm(this.key());
    if (key !== norm(base.key)) body.key = key;
    const description = norm(this.description());
    if (description !== norm(base.description)) body.description = description;
    const branch = norm(this.branch());
    if (branch !== norm(base.branch)) body.defaultBranch = branch;
    const billingCode = norm(this.billingCode());
    if (billingCode !== norm(base.billingCode)) body.billingCode = billingCode;
    return body;
  }

  private async askMoveFolder(workspaceId: string, message: string): Promise<void> {
    const name = /belongs to the project "([^"]+)"/.exec(message)?.[1] ?? "";
    const confirmed = await this.confirm(
      this.translate.instant("harness.projects.folder.move"),
      this.translate.instant("harness.projects.folder.moveConfirm", { name })
    );
    if (confirmed) this.addFolderWorkspace(workspaceId, true);
  }

  private async confirm(title: string, message: string): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title,
        message,
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }

  private money(amount: number, currency: string): string {
    return formatMoney(
      [{ amount, currency }],
      this.translate.currentLang || this.translate.getCurrentLang() || "en"
    );
  }

  private statusOf(error: unknown): number | undefined {
    const status = (error as { status?: unknown } | null)?.status;
    return typeof status === "number" ? status : undefined;
  }

  private cardError(target: WritableSignal<string | null>, error: unknown, message: string): void {
    if (this.statusOf(error) === 403) this.restricted.set(message);
    target.set(message);
  }

  private checkedOf(event: unknown): boolean {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    return value === true || String(value) === "true";
  }
}
