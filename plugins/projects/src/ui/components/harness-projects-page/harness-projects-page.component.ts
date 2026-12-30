/**
 * @module harness-ui/projects/harness-projects-page/harness-projects-page.component
 * @description Harness projects page (`ngx-decaf-harness-projects-page`).
 * @summary Data-backed projects screen of the harness workspace. It reads the projects overview from
 * the server and draws the sidebar with the pinned, all and archived projects, the four tiles of
 * the month, the project cards, the cross-project activity table with its period and agent fields,
 * and the inspector of the chosen project with its pause and pin switches. It creates a project
 * with folders from the registry or from the disk, pauses a project with a confirmation window and
 * resumes it (asking for the PIN or credential on a `401`), and restores an archived one. The
 * numbers come from `HarnessUiApi.projectsOverview`; nothing is added up in the browser. The
 * chosen project lives in `?project=<id>` and choosing writes it with `replaceUrl: true`.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { Router } from "@angular/router";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfProgressComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessApprovalService,
  DcfHarnessModalComponent,
  DcfHarnessModalSectionComponent,
  HarnessInnerAriaDirective,
  HarnessUiApi,
  HARNESS_PAGE_UPDATES,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessFolderFieldComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  harnessSettingsCardSurfaceClass,
} from "@decaf-ts/harness-core/ui";
import { BOARD_UPDATES, PROJECT_UPDATES } from "@decaf-ts/harness/shared";
import type {
  CreateProjectRequest,
  ProjectLine,
  ProjectMoney,
  ProjectsOverview,
  WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { HarnessWorkspacePickerComponent } from "../harness-workspace-picker/harness-workspace-picker.component";
import { projectsAddress } from "../../helpers/address";
import { ago, formatMoney } from "../../helpers/format";
import type { IHarnessProjectsPageTheme, ProjectHealthTone } from "./theme";
import { harnessProjectsPageTheme } from "./theme";

/** A folder chosen for the new project, with the label shown in its line. */
interface IChosenFolder {
  readonly id: string;
  readonly title: string;
}

/**
 * @description Harness projects page (`ngx-decaf-harness-projects-page`).
 * @summary Shows the projects of the month from `GET /projects/overview`: the pinned, all and
 * archived rows of the sidebar, the four tiles, the project cards, the cross-project activity
 * table (with its own period and agent reading) and the inspector of the chosen project. Creates a
 * project with registered and disk folders in a modal, pauses a project with a confirmation
 * modal, resumes it through the shared approval question on a `401`, restores archived projects
 * and pins or unpins them. Every visual class comes from {@link harnessProjectsPageTheme}, the
 * host palette follows {@link NgxMediaService}.
 *
 * Data-testids (`harness-projects-page`, `projects-*`, `project-*`) are the verification contract.
 * @class HarnessProjectsPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-projects-page",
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
    DcfLabelComponent,
    DcfProgressComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessFolderFieldComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    HarnessInnerAriaDirective,
    HarnessWorkspacePickerComponent,
    ReactiveFormsModule,
  ],
  templateUrl: "./harness-projects-page.component.html",
  styleUrl: "./harness-projects-page.component.scss",
})
export class HarnessProjectsPage implements IDecafComponent {
  /** Theme slots of the projects page. */
  readonly theme: IHarnessProjectsPageTheme = harnessProjectsPageTheme;
  /** Shared card surface class of the kit, applied to every project card. */
  readonly cardSurface = harnessSettingsCardSurfaceClass;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router, { optional: true });
  /** The shared approval question flow for a resume refused with `401`. */
  protected readonly approval = inject(DcfHarnessApprovalService).owner();

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-projects-page-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  readonly overview = signal<ProjectsOverview | null>(null);
  readonly activity = signal<ProjectsOverview | null>(null);
  readonly workspaces = signal<WorkspaceView[]>([]);
  readonly search = signal("");
  readonly selectedProjectId = signal<string | null>(null);
  readonly showArchived = signal(false);
  readonly period = signal("");
  readonly agentFilter = signal("");
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly now = signal(Date.now());
  readonly actionError = signal<string | null>(null);
  readonly resumeError = signal<string | null>(null);
  readonly busyProjectId = signal<string | null>(null);
  readonly pausing = signal(false);
  readonly pauseOpen = signal(false);
  readonly pauseTarget = signal<ProjectLine | null>(null);
  readonly createOpen = signal(false);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  readonly keyError = signal<string | null>(null);
  readonly chosenFolders = signal<IChosenFolder[]>([]);
  readonly addingFolder = signal(false);
  readonly diskError = signal("");

  /** Registered workspace chosen in the picker of the new-project window. */
  readonly pickerControl = new FormControl<string>("", { nonNullable: true });
  /** Path of a folder of the disk to register and add. */
  readonly diskPath = signal("");

  readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(160)]],
    key: ["", [Validators.required, Validators.maxLength(12)]],
    description: [""],
    defaultBranch: [""],
  });

  private keyEdited = false;
  private overviewSeq = 0;
  private activitySeq = 0;

  /** Lines of the overview, always of the month. */
  readonly lines = computed(() => this.overview()?.projects ?? []);
  /** Totals of the overview, always of the month with no agent filter. */
  readonly totals = computed(() => this.overview()?.totals ?? null);
  /** Whether the table reads a period and agent of its own. */
  readonly filtered = computed(() => Boolean(this.period() || this.agentFilter()));
  /** Lines shown in the table: the filtered reading or the overview lines. */
  readonly tableLines = computed(() =>
    this.filtered() ? (this.activity()?.projects ?? []) : this.lines()
  );
  /** Projects matching the search, of any state. */
  readonly searched = computed(() => this.applySearch(this.lines()));
  /** Pinned, non-archived projects first. */
  readonly pinnedProjects = computed(() =>
    this.sortPinned(this.searched().filter((line) => line.pinned && line.archivedAt === undefined))
  );
  /** Non-pinned, non-archived projects. */
  readonly allProjects = computed(() =>
    this.sortPinned(this.searched().filter((line) => !line.pinned && line.archivedAt === undefined))
  );
  /** Archived projects, shown only when asked. */
  readonly archivedProjects = computed(() =>
    this.sortPinned(this.searched().filter((line) => line.archivedAt !== undefined))
  );
  /** Projects drawn as cards. */
  readonly cardProjects = computed(() =>
    this.sortPinned(
      this.searched().filter((line) => line.archivedAt === undefined || this.showArchived())
    )
  );
  /** Projects shown in the activity table. */
  readonly tableProjects = computed(() => this.applySearch(this.tableLines()));
  /** Chosen project, falling back to the first line. */
  readonly selectedProject = computed<ProjectLine | null>(() => {
    const id = this.selectedProjectId();
    const lines = this.lines();
    return lines.find((line) => line.id === id) ?? lines[0] ?? null;
  });
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());

  /** Uid-derived id of the sidebar search input. */
  readonly searchInputId = computed(() => `${this.uid()}-search`);
  /** Uid-derived id of the new-project name input. */
  readonly nameInputId = computed(() => `${this.uid()}-name`);
  /** Uid-derived id of the new-project key input. */
  readonly keyInputId = computed(() => `${this.uid()}-key`);
  /** Uid-derived id of the new-project description field. */
  readonly descriptionInputId = computed(() => `${this.uid()}-description`);
  /** Uid-derived id of the new-project branch input. */
  readonly branchInputId = computed(() => `${this.uid()}-branch`);
  /** Uid-derived id of the workspace picker control. */
  readonly pickerControlId = computed(() => `${this.uid()}-workspace-picker`);
  /** Uid-derived id of the show-archived checkbox. */
  readonly showArchivedId = computed(() => `${this.uid()}-show-archived`);

  /** Period options of the activity table, translated. */
  readonly periodOptions = computed(() => [
    { value: "", text: this.translate.instant("harness.projects.activity.month") },
    { value: "7", text: this.translate.instant("harness.projects.activity.days7") },
    { value: "30", text: this.translate.instant("harness.projects.activity.days30") },
  ]);
  /** Agent options of the activity table, translated. */
  readonly agentOptions = computed(() => {
    const names = new Map<string, string>();
    for (const line of this.lines()) {
      for (const agent of line.agents) names.set(agent.id, agent.name);
    }
    return [
      { value: "", text: this.translate.instant("harness.projects.activity.allAgents") },
      ...[...names.entries()].map(([value, name]) => ({ value, text: name })),
    ];
  });

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark)
      );
    });
    this.destroyRef.onDestroy(() => this.approval.release());
    const initial = this.initialProject();
    if (initial) this.selectedProjectId.set(initial);
    this.form.controls.name.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        if (!this.keyEdited) {
          this.form.controls.key.setValue(this.deriveKey(name), { emitEvent: false });
        }
      });
    this.pickerControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        if (!id) return;
        const workspace = this.workspaces().find((entry) => entry.workspaceId === id);
        if (workspace) this.addFolder(workspace.workspaceId, workspace.title || workspace.path);
        this.pickerControl.setValue("", { emitEvent: false });
      });
    const updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
    if (updates) {
      const projectStop = updates.observe(PROJECT_UPDATES, "all", () => this.load());
      const boardStop = updates.observe(BOARD_UPDATES, "all", () => this.load());
      this.destroyRef.onDestroy(() => {
        projectStop();
        boardStop();
      });
    }
    this.load();
  }

  /**
   * @description The project named in the address, when one is.
   * @return {string | null} the `?project` id, or `null`.
   * @method
   */
  private initialProject(): string | null {
    const router = this.routerOrNull();
    if (!router) return null;
    return projectsAddress(router.url).project;
  }

  /** Router of the page, or `null` outside the application router. */
  private routerOrNull(): Router | null {
    return this.router ?? null;
  }

  /**
   * @description Reloads the overview and the activity reading
   * @summary An older answer never replaces a newer one; while a reading after the first runs, what is on
   * screen stays.
   * @return {void}
   * @method
   */
  load(): void {
    const seq = ++this.overviewSeq;
    if (!this.overview()) this.loading.set(true);
    this.error.set(null);
    this.api
      .projectsOverview()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          if (seq !== this.overviewSeq) return;
          this.overview.set(overview);
          this.now.set(Date.now());
          this.loading.set(false);
          const selected = this.selectedProjectId();
          if (!selected || !overview.projects.some((line) => line.id === selected)) {
            this.selectedProjectId.set(overview.projects[0]?.id ?? null);
          }
          if (this.filtered()) this.loadActivity();
          else {
            this.activitySeq += 1;
            this.activity.set(overview);
          }
        },
        error: (error: unknown) => {
          if (seq !== this.overviewSeq) return;
          this.loading.set(false);
          this.error.set(harnessErrorMessage(error));
          this.overview.set(null);
        },
      });
  }

  /**
   * @description Reads the activity table with the chosen period and agent
   * @summary The same object while no period or agent is chosen; a second reading with its own counter
   * otherwise. A failed reading keeps the rows on screen and shows its reason in the action alert.
   * @return {void}
   * @method
   */
  loadActivity(): void {
    if (!this.overview()) return;
    if (!this.filtered()) {
      this.activitySeq += 1;
      this.activity.set(this.overview());
      return;
    }
    const seq = ++this.activitySeq;
    const filter: { days?: number; agentId?: string } = {};
    if (this.period()) filter.days = Number(this.period());
    if (this.agentFilter()) filter.agentId = this.agentFilter();
    this.api
      .projectsOverview(filter)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.activitySeq) return;
          this.activity.set(result);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.activitySeq) return;
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Updates the sidebar search term.
   * @param {string} value - the search input value.
   * @return {void}
   * @method
   */
  onSearch(value: string): void {
    this.search.set(value ?? "");
  }

  /**
   * @description Chooses a project and writes it in the address.
   * @param {ProjectLine} project - the chosen project.
   * @return {void}
   * @method
   */
  selectProject(project: ProjectLine): void {
    this.selectedProjectId.set(project.id);
    const router = this.routerOrNull();
    if (!router) return;
    const parsed = new URL(router.url || "/projects", "http://harness.local");
    parsed.searchParams.set("project", project.id);
    void router.navigateByUrl(parsed.pathname + parsed.search + parsed.hash, { replaceUrl: true });
  }

  /**
   * @description Shows or hides the archived projects of the sidebar.
   * @param {unknown} event - the checkbox change event.
   * @return {void}
   * @method
   */
  setShowArchived(event: unknown): void {
    this.showArchived.set(this.isChecked(event));
  }

  /**
   * @description Sets the period of the activity table and reads it again.
   * @param {unknown} event - the select change event.
   * @return {void}
   * @method
   */
  setPeriod(event: unknown): void {
    this.period.set(this.textOf(event));
    this.loadActivity();
  }

  /**
   * @description Sets the agent of the activity table and reads it again.
   * @param {unknown} event - the select change event.
   * @return {void}
   * @method
   */
  setAgent(event: unknown): void {
    this.agentFilter.set(this.textOf(event));
    this.loadActivity();
  }

  /** Opens the new-project window with a blank form and reads the registered workspaces. */
  openCreate(): void {
    this.keyEdited = false;
    this.formError.set(null);
    this.keyError.set(null);
    this.diskError.set("");
    this.chosenFolders.set([]);
    this.form.reset({ name: "", key: "", description: "", defaultBranch: "" });
    this.pickerControl.setValue("", { emitEvent: false });
    this.diskPath.set("");
    this.createOpen.set(true);
    this.loadWorkspaces();
    setTimeout(() => {
      const control = this.host.nativeElement.querySelector<HTMLElement>(
        `[data-testid="projects-create-name"] input`
      );
      control?.focus();
    }, 0);
  }

  /** Closes the new-project window when the user leaves it. */
  closeCreate(): void {
    this.createOpen.set(false);
  }

  /** Cancels the new-project window. */
  cancelCreate(): void {
    if (this.saving()) return;
    this.createOpen.set(false);
  }

  /** Reads the registered workspaces backing the picker of the new-project window. */
  loadWorkspaces(): void {
    this.api
      .workspaces()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workspaces) => this.workspaces.set(workspaces),
        error: () => this.workspaces.set([]),
      });
  }

  /** Marks that the person typed in the key field, so the name no longer fills it. */
  onKeyInput(): void {
    this.keyEdited = true;
  }

  /**
   * @description Takes one folder out of the new project.
   * @param {string} id - workspace id of the folder.
   * @return {void}
   * @method
   */
  removeFolder(id: string): void {
    this.chosenFolders.update((list) => list.filter((folder) => folder.id !== id));
  }

  /** Registers the disk folder typed in the field and adds it to the new project. */
  addDiskFolder(): void {
    const path = this.diskPath().trim();
    if (!path || this.addingFolder()) return;
    this.addingFolder.set(true);
    this.diskError.set("");
    this.api
      .createWorkspace({ path })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.addingFolder.set(false);
          const workspace = value.workspace;
          if (!this.workspaces().some((entry) => entry.workspaceId === workspace.workspaceId)) {
            this.workspaces.update((list) => [...list, workspace]);
          }
          this.addFolder(workspace.workspaceId, workspace.title || workspace.path);
          this.diskPath.set("");
        },
        error: (error: unknown) => {
          this.addingFolder.set(false);
          this.diskError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Creates the project with the typed fields and the chosen folders.
   * @summary One request for one press. A `409` of the key shows beside the key field; the rest of the
   * failures show in the alert and what was typed stays.
   * @return {void}
   * @method
   */
  create(): void {
    if (this.form.invalid || this.saving()) return;
    const value = this.form.getRawValue();
    const body: CreateProjectRequest = {
      name: value.name.trim(),
      key: value.key.trim(),
      ...(value.description.trim() ? { description: value.description.trim() } : {}),
      ...(value.defaultBranch.trim() ? { defaultBranch: value.defaultBranch.trim() } : {}),
      workspaceIds: this.chosenFolders().map((folder) => folder.id),
    };
    this.saving.set(true);
    this.formError.set(null);
    this.keyError.set(null);
    this.api
      .createProject(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.createOpen.set(false);
          this.load();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          const message = harnessErrorMessage(error);
          const status = (error as { status?: unknown } | null)?.status;
          if (status === 409 && /key/i.test(message)) this.keyError.set(message);
          else this.formError.set(message);
        },
      });
  }

  /**
   * @description Opens the pause confirmation window of a project.
   * @param {ProjectLine} project - the project to pause.
   * @return {void}
   * @method
   */
  askPause(project: ProjectLine): void {
    this.pauseTarget.set(project);
    this.pauseOpen.set(true);
  }

  /** Closes the pause confirmation window without acting. */
  cancelPause(): void {
    this.pauseOpen.set(false);
    this.pauseTarget.set(null);
  }

  /**
   * @description Pauses the project of the window, with or without stopping what runs.
   * @param {boolean} stop - whether to stop the tasks and runs at work.
   * @return {void}
   * @method
   */
  confirmPause(stop: boolean): void {
    const project = this.pauseTarget();
    if (!project || this.pausing()) return;
    this.pausing.set(true);
    this.actionError.set(null);
    const request = stop
      ? this.api.pauseProject(project.id, true)
      : this.api.pauseProject(project.id);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.pausing.set(false);
        this.pauseOpen.set(false);
        this.pauseTarget.set(null);
        this.load();
      },
      error: (error: unknown) => {
        this.pausing.set(false);
        this.pauseOpen.set(false);
        this.pauseTarget.set(null);
        this.actionError.set(harnessErrorMessage(error));
      },
    });
  }

  /**
   * @description Handles the paused switch of the inspector.
   * @param {ProjectLine} project - the project of the switch.
   * @param {unknown} event - the checkbox change event.
   * @return {void}
   * @method
   */
  handlePauseToggle(project: ProjectLine, event: unknown): void {
    const on = this.isChecked(event);
    const paused = project.pausedAt !== undefined;
    if (on === paused || this.isBusy(project)) return;
    if (on) this.askPause(project);
    else this.resume(project);
  }

  /**
   * @description Resumes a paused project, asking for the approval on a `401`.
   * @param {ProjectLine} project - the project to resume.
   * @return {void}
   * @method
   */
  resume(project: ProjectLine): void {
    this.busyProjectId.set(project.id);
    this.actionError.set(null);
    this.resumeError.set(null);
    const headers = this.approval.headers();
    const request =
      headers.pin || headers.token
        ? this.api.resumeProject(project.id, headers)
        : this.api.resumeProject(project.id);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busyProjectId.set(null);
        if (result.failed.length) {
          const names = result.failed
            .map((failure) => `${failure.taskId} (${failure.why})`)
            .join(", ");
          this.resumeError.set(
            this.translate.instant("harness.projects.resume.failed", { names })
          );
        }
        this.load();
      },
      error: (error: unknown) => {
        this.busyProjectId.set(null);
        void this.approval
          .request(
            error,
            () => firstValueFrom(this.api.approvalAccess()),
            () => this.resume(project)
          )
          .then((asked) => {
            if (!asked) this.actionError.set(harnessErrorMessage(error));
          });
      },
    });
  }

  /**
   * @description Restores an archived project.
   * @param {ProjectLine} project - the archived project.
   * @return {void}
   * @method
   */
  restore(project: ProjectLine): void {
    this.busyProjectId.set(project.id);
    this.actionError.set(null);
    this.api
      .restoreProject(project.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyProjectId.set(null);
          this.load();
        },
        error: (error: unknown) => {
          this.busyProjectId.set(null);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Pins or unpins a project.
   * @param {ProjectLine} project - the project of the switch.
   * @param {unknown} event - the checkbox change event.
   * @return {void}
   * @method
   */
  handlePinToggle(project: ProjectLine, event: unknown): void {
    const on = this.isChecked(event);
    if (on === project.pinned || this.isBusy(project)) return;
    this.busyProjectId.set(project.id);
    this.actionError.set(null);
    this.api
      .updateProject(project.id, { pinned: on })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyProjectId.set(null);
          this.load();
        },
        error: (error: unknown) => {
          this.busyProjectId.set(null);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Whether an action of the project is in flight.
   * @param {ProjectLine} project - the project.
   * @return {boolean} true while busy.
   * @method
   */
  isBusy(project: ProjectLine): boolean {
    return this.busyProjectId() === project.id;
  }

  /**
   * @description Money line of a project or total, in the current language.
   * @param {readonly ProjectMoney[]} amounts - the amounts.
   * @param {boolean} [priceUnknown=false] - whether some calls had no known price.
   * @return {string} the formatted money text.
   * @method
   */
  money(amounts: readonly ProjectMoney[], priceUnknown = false): string {
    return formatMoney(
      amounts,
      this.language(),
      priceUnknown,
      this.translate.instant("harness.projects.priceUnknown")
    );
  }

  /**
   * @description One amount in its currency, in the current language.
   * @param {number} amount - the amount.
   * @param {string} currency - currency code.
   * @return {string} the formatted amount.
   * @method
   */
  amount(amount: number, currency: string): string {
    return formatMoney([{ amount, currency }], this.language());
  }

  /**
   * @description Spend and budget of a project written together.
   * @param {ProjectLine} project - the project with a budget.
   * @return {string} `spent / limit`.
   * @method
   */
  budgetText(project: ProjectLine): string {
    const budget = project.budget;
    if (!budget) return "";
    return `${this.amount(budget.spent, budget.currency)} / ${this.amount(budget.limit, budget.currency)}`;
  }

  /**
   * @description Percentage of the budget spent.
   * @param {ProjectLine} project - the project.
   * @return {number} 0 to 100.
   * @method
   */
  budgetPercent(project: ProjectLine): number {
    const budget = project.budget;
    if (!budget || budget.limit <= 0) return 0;
    return Math.min(100, Math.max(0, (budget.spent / budget.limit) * 100));
  }

  /**
   * @description Relative text of a past moment.
   * @param {number} at - moment in epoch milliseconds.
   * @return {string} the relative text.
   * @method
   */
  agoText(at: number): string {
    return ago(at, this.now(), this.language());
  }

  /**
   * @description Health tone of a project.
   * @param {ProjectLine} project - the project.
   * @return {ProjectHealthTone} its stored or derived health.
   * @method
   */
  healthTone(project: ProjectLine): ProjectHealthTone {
    return project.health;
  }

  /**
   * @description Translation key of the health label of a project.
   * @param {ProjectLine} project - the project.
   * @return {string} `harness.projects.health.<health>`.
   * @method
   */
  healthLabel(project: ProjectLine): string {
    return `harness.projects.health.${project.health}`;
  }

  /**
   * @description Health line of a project card: the label, then what runs or what needs attention.
   * @param {ProjectLine} project - the project.
   * @return {string} the translated line.
   * @method
   */
  healthLine(project: ProjectLine): string {
    const label = this.translate.instant(this.healthLabel(project));
    if (project.health === "healthy") {
      return `${label} · ${project.running} ${this.translate.instant("harness.projects.card.running")}`;
    }
    if (project.health === "attention" && project.reasons.length) {
      const reasons = project.reasons
        .map((reason) => this.translate.instant(`harness.projects.reason.${reason}`))
        .join(", ");
      return `${label} · ${reasons}`;
    }
    return label;
  }

  /**
   * @description Badge colour of the state of a project card.
   * @param {ProjectLine} project - the project.
   * @return {'primary' | 'warning' | 'light'} the badge colour.
   * @method
   */
  cardBadgeColor(project: ProjectLine): "primary" | "warning" | "light" {
    if (project.archivedAt !== undefined) return "light";
    if (project.pausedAt !== undefined) return "warning";
    return "primary";
  }

  /**
   * @description Translation key of the state badge of a project card, when it has one.
   * @param {ProjectLine} project - the project.
   * @return {string | null} the key, or `null`.
   * @method
   */
  cardBadgeKey(project: ProjectLine): string | null {
    if (project.archivedAt !== undefined) return "harness.projects.card.archived";
    if (project.pausedAt !== undefined) return "harness.projects.card.paused";
    if (project.id === this.selectedProject()?.id) return "harness.projects.card.current";
    return null;
  }

  /**
   * @description Badge colour of the health column of the table.
   * @param {ProjectLine} project - the project.
   * @return {'success' | 'warning' | 'light'} the badge colour.
   * @method
   */
  tableHealthColor(project: ProjectLine): "success" | "warning" | "light" {
    if (project.health === "healthy") return "success";
    if (project.health === "archived") return "light";
    return "warning";
  }

  /**
   * @description Initials of a name for its mark or avatar.
   * @param {string} label - the name.
   * @return {string} one or two capitals.
   * @method
   */
  initials(label: string): string {
    const words = label
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return "–";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  /**
   * @description Palette tone painted on a project's mark, dot and avatar.
   * @param {ProjectLine} project - the project.
   * @return {string} the theme class string of the selected tone.
   * @method
   */
  projectMarkTone(project: ProjectLine): string {
    let hash = 0;
    for (const char of project.name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
    return this.theme.markTones[hash % this.theme.markTones.length];
  }

  /**
   * @description Uid-derived id of a card name element.
   * @param {ProjectLine} project - the project.
   * @return {string} the DOM id.
   * @method
   */
  cardNameId(project: ProjectLine): string {
    return `${this.uid()}-card-name-${project.id}`;
  }

  /**
   * @description Uid-derived id of the paused switch of a project.
   * @param {ProjectLine} project - the project.
   * @return {string} the control id.
   * @method
   */
  pausedId(project: ProjectLine): string {
    return `${this.uid()}-paused-${project.id}`;
  }

  /**
   * @description Uid-derived id of the pin switch of a project.
   * @param {ProjectLine} project - the project.
   * @return {string} the control id.
   * @method
   */
  pinnedId(project: ProjectLine): string {
    return `${this.uid()}-pinned-${project.id}`;
  }

  /**
   * @description Text of a select change event.
   * @param {unknown} event - the event.
   * @return {string} its value as text.
   * @method
   */
  textOf(event: unknown): string {
    const value = this.eventValue(event);
    return value === null || value === undefined ? "" : String(value);
  }

  private eventValue(event: unknown): unknown {
    return event && typeof event === "object" && "value" in event
      ? (event as { value?: unknown }).value
      : event;
  }

  private isChecked(event: unknown): boolean {
    const value = this.eventValue(event);
    return value === true || String(value) === "true";
  }

  private language(): string {
    return this.translate.currentLang || this.translate.getCurrentLang() || "en";
  }

  private deriveKey(name: string): string {
    return (name ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  }

  private addFolder(id: string, title: string): void {
    if (this.chosenFolders().some((folder) => folder.id === id)) return;
    this.chosenFolders.update((list) => [...list, { id, title }]);
  }

  private applySearch(lines: readonly ProjectLine[]): ProjectLine[] {
    const query = this.search().trim().toLowerCase();
    if (!query) return [...lines];
    return lines.filter(
      (line) =>
        line.name.toLowerCase().includes(query) ||
        line.key.toLowerCase().includes(query) ||
        (line.description ?? "").toLowerCase().includes(query)
    );
  }

  private sortPinned(lines: readonly ProjectLine[]): ProjectLine[] {
    return [...lines].sort((left, right) => {
      if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
      return left.name.localeCompare(right.name);
    });
  }
}
