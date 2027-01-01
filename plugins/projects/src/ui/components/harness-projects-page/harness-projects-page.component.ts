/**
 * @module harness-ui/projects/harness-projects-page/harness-projects-page.component
 * @description Harness projects page (`ngx-decaf-harness-projects-page`).
 * @summary Data-backed projects screen of the harness workspace. On `/projects` it reads the
 * projects overview from the server and draws the sidebar with the Views rows and the pinned, all
 * and archived projects, the four tiles of the month, the project cards, the cross-project activity
 * table with its period and agent fields, and the inspector of the chosen project with its pause
 * and pin switches. On `/projects?view=tasks|attention` the centre lists the tasks of all projects
 * (filtered by `?project`, 50 rows a page and Show more); on `/projects/:projectId` it shows the
 * overview of that project (tiles, folders, last tasks, last conversations, integrations) or its
 * tasks, reading the address at each navigation. It creates a project with folders from the
 * registry or from the disk, pauses a project with a confirmation window and resumes it (asking for
 * the PIN or credential on a `401`), and restores an archived one. The numbers come from
 * `HarnessUiApi.projectsOverview`, `projectDetail` and `projectTasks`; nothing is added up in the
 * browser. On `/projects` the chosen project lives in `?project=<id>` and choosing writes it with
 * `replaceUrl: true`.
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
import { NavigationEnd, Router } from "@angular/router";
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
  isPluginActive,
} from "@decaf-ts/harness-core/ui/common";
import type { HarnessApprovalHeaders } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import {
  DcfHarnessFolderFieldComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  harnessSettingsCardSurfaceClass,
} from "@decaf-ts/harness-core/ui";
import { BOARD_UPDATES, PROJECT_UPDATES } from "@decaf-ts/harness/shared";
import type {
  CreateProjectRequest,
  ProjectDetail,
  ProjectLine,
  ProjectMoney,
  ProjectTaskRow,
  ProjectsOverview,
  WorkspaceView,
} from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { filter, firstValueFrom } from "rxjs";
import { HarnessWorkspacePickerComponent } from "../harness-workspace-picker/harness-workspace-picker.component";
import { HarnessProjectSettings } from "../harness-project-settings/harness-project-settings.component";
import { projectsAddress, projectsScreen } from "../../helpers/address";
import type { ProjectsAddressParts } from "../../helpers/address";
import { ago, formatMoney } from "../../helpers/format";
import { downloadProjectsCsv } from "../../helpers/export";
import type { IHarnessProjectsPageTheme, ProjectHealthTone } from "./theme";
import { harnessProjectsPageTheme } from "./theme";

/** A folder chosen for the new project, with the label shown in its line. */
interface IChosenFolder {
  readonly id: string;
  readonly title: string;
}

/** Query of a list of tasks drawn in the centre of the page. */
interface ITaskListQuery {
  readonly view: "open" | "attention";
  readonly projectId?: string;
}

/** Rows read for each page of a list of tasks. */
const TASK_PAGE = 50;
/** Most rows one request of a list of tasks asks for. */
const TASK_PAGE_MAX = 100;

/**
 * @description Harness projects page (`ngx-decaf-harness-projects-page`).
 * @summary Shows the projects of the month from `GET /projects/overview`: the pinned, all and
 * archived rows of the sidebar, the Views block (`Portfolio`, `Portfolio spend` while the usage
 * plugin is on, `All open tasks` and `Needs attention`), the four tiles, the project cards, the
 * cross-project activity table (with its own period and agent reading) and the inspector of the
 * chosen project. On `/projects?view=tasks|attention` the centre lists the tasks of all projects
 * (50 rows a page and Show more); on `/projects/:projectId` it shows the overview of that project
 * (tiles, folders, last tasks, last conversations, integrations) or its tasks, reads the address
 * at each navigation and reports an unknown project. Creates a project with registered and disk
 * folders in a modal, pauses a project with a confirmation modal, resumes it through the shared
 * approval question on a `401`, restores archived projects and pins or unpins them. Every visual
 * class comes from {@link harnessProjectsPageTheme}, the host palette follows
 * {@link NgxMediaService}.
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
    DcfHarnessMenuComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    HarnessInnerAriaDirective,
    HarnessProjectSettings,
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
  /** Failure of a pause or resume asked from the settings card, drawn in its Work card. */
  readonly settingsWorkError = signal<string | null>(null);
  private pauseFromSettings = false;
  readonly busyProjectId = signal<string | null>(null);
  readonly pausing = signal(false);
  readonly pauseOpen = signal(false);
  readonly pauseTarget = signal<ProjectLine | null>(null);
  /** Projects paused together from the bulk menu; empty for the switch of one project. */
  readonly pauseBatch = signal<ProjectLine[]>([]);
  /** Whether the cards show their selection boxes and the bulk bar is drawn. */
  readonly selecting = signal(false);
  /** Ids of the chosen projects of the cards. */
  readonly bulkSelected = signal<ReadonlySet<string>>(new Set());
  /** Whether the actions menu over the cards is open. */
  readonly bulkMenuOpen = signal(false);
  /** Projects of the Archive window of the bulk menu. */
  readonly bulkArchiveTargets = signal<ProjectLine[]>([]);
  readonly bulkArchiveOpen = signal(false);
  /** Whether a bulk action runs over its chosen projects. */
  readonly bulkWorking = signal(false);
  /** Failure of a bulk action: the projects not done, with their reasons. */
  readonly bulkError = signal<string | null>(null);
  readonly createOpen = signal(false);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  readonly keyError = signal<string | null>(null);
  readonly chosenFolders = signal<IChosenFolder[]>([]);
  readonly addingFolder = signal(false);
  readonly diskError = signal("");
  /** Parts of the address: path project, view and chosen project. */
  readonly address = signal<ProjectsAddressParts>(projectsAddress("/projects"));
  /** One project read from `GET /projects/:id/overview`. */
  readonly detail = signal<ProjectDetail | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);
  readonly detailUnknown = signal(false);
  /** Rows of the list of tasks on screen. */
  readonly taskRows = signal<ProjectTaskRow[]>([]);
  readonly taskTotal = signal(0);
  readonly taskLoading = signal(false);
  readonly taskError = signal<string | null>(null);
  /** Why the next page of tasks could not be read. */
  readonly taskMoreReason = signal<string | null>(null);
  readonly taskMoreLoading = signal(false);
  /** Whether the usage plugin offers its row of the Views block. */
  readonly usageActive = computed(() => isPluginActive("usage"));
  /** Whether the board plugin can open the card of a task. */
  readonly boardActive = computed(() => isPluginActive("board"));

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
  /** Leaves the selection on Escape when no window is open. */
  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.selecting()) return;
    if (this.pauseOpen() || this.createOpen() || this.bulkArchiveOpen() || this.approval.prompt()) return;
    this.leaveSelection();
  };
  private overviewSeq = 0;
  private activitySeq = 0;
  private detailSeq = 0;
  private detailId: string | null = null;
  private taskSeq = 0;
  private taskPage = 1;
  private lastCentreKey = "";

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
  /** Projects of the search, which Export writes to the file. */
  readonly exportLines = computed(() => this.searched());
  /** Chosen projects that the search still shows on the cards. */
  readonly chosenProjects = computed(() =>
    this.cardProjects().filter((line) => this.bulkSelected().has(line.id))
  );
  /** Tasks at work of the projects paused together, or of the one project of the switch. */
  readonly pauseRunning = computed(() =>
    this.pauseBatch().length
      ? this.pauseBatch().reduce((sum, line) => sum + line.running, 0)
      : (this.pauseTarget()?.running ?? 0)
  );
  /** Tasks at work of the projects the Archive window will archive. */
  readonly bulkArchiveRunning = computed(() =>
    this.bulkArchiveTargets().reduce((sum, line) => sum + line.running, 0)
  );
  /** Blocked tasks of the projects the Archive window will archive. */
  readonly bulkArchiveBlocked = computed(() =>
    this.bulkArchiveTargets().reduce((sum, line) => sum + line.blocked, 0)
  );
  /** Chosen project, falling back to the first line; a project of the path is never replaced. */
  readonly selectedProject = computed<ProjectLine | null>(() => {
    const lines = this.lines();
    const pathId = this.address().projectId;
    if (pathId) return lines.find((line) => line.id === pathId) ?? null;
    const id = this.selectedProjectId();
    return lines.find((line) => line.id === id) ?? lines[0] ?? null;
  });
  /** Centre named by the address: the portfolio, a list of tasks or one project. */
  readonly screen = computed(() => projectsScreen(this.address()));
  /** Whether the address names one project. */
  readonly onProject = computed(() => this.address().projectId !== null);
  /** View of the project of the address: `overview`, `tasks` or `settings`. */
  readonly activeProjectView = computed<"overview" | "tasks" | "settings">(() => {
    const screen = this.screen();
    if (screen === "project-tasks") return "tasks";
    if (screen === "project-settings") return "settings";
    return "overview";
  });
  /** Key of the centre read again when the address changes it. */
  readonly centreKey = computed(() => {
    const screen = this.screen();
    if (screen === "portfolio") return "portfolio";
    if (screen === "tasks" || screen === "attention") {
      return `${screen}:${this.address().project ?? ""}`;
    }
    return `${screen}:${this.address().projectId ?? ""}`;
  });
  /** Query of the list of tasks on screen, or `null` when the centre is not a list. */
  readonly listQuery = computed<ITaskListQuery | null>(() => {
    const screen = this.screen();
    if (screen === "tasks" || screen === "attention") {
      const projectId = this.address().project;
      return {
        view: screen === "attention" ? "attention" : "open",
        ...(projectId ? { projectId } : {}),
      };
    }
    if (screen === "project-tasks") {
      const projectId = this.address().projectId;
      return { view: "open", ...(projectId ? { projectId } : {}) };
    }
    return null;
  });
  /** Translation key of the heading of the list of tasks on screen. */
  readonly listTitleKey = computed(() =>
    this.listQuery()?.view === "attention"
      ? "harness.projects.sidebar.attention"
      : "harness.projects.sidebar.openTasks"
  );
  /** Translation key of the empty text of the list of tasks on screen. */
  readonly listEmptyKey = computed(() =>
    this.listQuery()?.view === "attention"
      ? "harness.projects.attention.none"
      : "harness.projects.tasks.none"
  );
  /** Options of the project field of the title line. */
  readonly projectOptions = computed(() =>
    this.lines().map((line) => ({ value: line.id, text: line.name }))
  );
  /** Project shown in the project field of the title line. */
  readonly projectFieldValue = computed(() => this.address().projectId ?? "");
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
  /** Uid-derived id of the project field of the title line. */
  readonly projectFieldId = computed(() => `${this.uid()}-project`);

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
    window.addEventListener("keydown", this.onWindowKeyDown);
    this.destroyRef.onDestroy(() => window.removeEventListener("keydown", this.onWindowKeyDown));
    const initial = projectsAddress(this.routerOrNull()?.url ?? "/projects");
    this.address.set(initial);
    this.syncSelection(initial);
    this.lastCentreKey = this.centreKey();
    this.startCentre();
    const router = this.routerOrNull();
    if (router?.events?.pipe) {
      router.events
        .pipe(
          filter((event) => event instanceof NavigationEnd),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((event) =>
          this.applyAddress(projectsAddress((event as NavigationEnd).urlAfterRedirects))
        );
    }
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
      const projectStop = updates.observe(PROJECT_UPDATES, "all", () => {
        this.load();
        const id = this.address().projectId;
        if (id) this.loadDetail(id);
      });
      const boardStop = updates.observe(BOARD_UPDATES, "all", () => {
        this.load();
        if (this.screen() === "overview" && this.address().projectId) {
          this.loadDetail(this.address().projectId as string);
        }
        this.refreshTasks();
      });
      this.destroyRef.onDestroy(() => {
        projectStop();
        boardStop();
      });
    }
    this.load();
  }

  /** Router of the page, or `null` outside the application router. */
  private routerOrNull(): Router | null {
    return this.router ?? null;
  }

  /**
   * @description Takes the parts of a new address: the selection and, when the centre changes, its reading.
   * @param {ProjectsAddressParts} parts - the parts read from the router.
   * @return {void}
   * @method
   */
  private applyAddress(parts: ProjectsAddressParts): void {
    this.address.set(parts);
    this.syncSelection(parts);
    const key = this.centreKey();
    if (key === this.lastCentreKey) return;
    this.lastCentreKey = key;
    this.startCentre();
  }

  /**
   * @description Keeps the chosen project in line with the address.
   * @param {ProjectsAddressParts} parts - the parts read from the router.
   * @return {void}
   * @method
   */
  private syncSelection(parts: ProjectsAddressParts): void {
    if (parts.projectId) this.selectedProjectId.set(parts.projectId);
    else if (parts.project) this.selectedProjectId.set(parts.project);
    else this.selectedProjectId.set(null);
  }

  /** Reads again the centre named by the address: one project or a list of tasks. */
  private startCentre(): void {
    const screen = this.screen();
    if (screen === "overview" || screen === "project-tasks") {
      const id = this.address().projectId;
      if (id) this.loadDetail(id);
      if (screen === "project-tasks") this.loadTasks();
      else this.clearTasks();
    } else if (screen === "project-settings") {
      this.clearDetail();
      this.clearTasks();
    } else if (screen === "tasks" || screen === "attention") {
      this.clearDetail();
      this.loadTasks();
    } else {
      this.clearDetail();
      this.clearTasks();
    }
  }

  /**
   * @description Reads one project with its folders, last tasks and last conversations.
   * @summary An older answer never replaces a newer one; while a project is on screen, a
   * second reading keeps it until the answer arrives. A `404` marks the project unknown.
   * @param {string} id - the project id.
   * @return {void}
   * @method
   */
  loadDetail(id: string): void {
    const seq = ++this.detailSeq;
    const same = this.detailId === id && this.detail() !== null;
    this.detailId = id;
    if (!same) this.detail.set(null);
    this.detailLoading.set(!same);
    this.detailError.set(null);
    this.detailUnknown.set(false);
    this.api
      .projectDetail(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          if (seq !== this.detailSeq) return;
          this.detail.set(detail);
          this.detailLoading.set(false);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.detailSeq) return;
          this.detailLoading.set(false);
          this.detail.set(null);
          const status = (error as { status?: unknown } | null)?.status;
          if (status === 404) {
            this.detailUnknown.set(true);
            return;
          }
          this.detailError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Reads again the project of the address after a failed reading. */
  retryDetail(): void {
    const id = this.address().projectId;
    if (id) this.loadDetail(id);
  }

  /** Title of a folder of a project by its id, falling back to the id. */
  folderTitle(project: ProjectDetail, id: string): string {
    return project.folderList.find((folder) => folder.id === id)?.title ?? id;
  }

  /** Forgets the project on screen. */
  private clearDetail(): void {
    this.detailSeq += 1;
    this.detailId = null;
    this.detail.set(null);
    this.detailLoading.set(false);
    this.detailError.set(null);
    this.detailUnknown.set(false);
  }

  /**
   * @description Reads the first page of the list of tasks on screen.
   * @summary 50 rows for a page; the total of the filter comes with them.
   * @return {void}
   * @method
   */
  loadTasks(): void {
    const query = this.listQuery();
    if (!query) {
      this.clearTasks();
      return;
    }
    const seq = ++this.taskSeq;
    this.taskPage = 1;
    this.taskRows.set([]);
    this.taskTotal.set(0);
    this.taskError.set(null);
    this.taskMoreReason.set(null);
    this.taskMoreLoading.set(false);
    this.taskLoading.set(true);
    this.api
      .projectTasks({ ...query, page: 1, limit: TASK_PAGE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.taskSeq) return;
          this.taskRows.set(this.dedupeRows(result.rows));
          this.taskTotal.set(result.total);
          this.taskLoading.set(false);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.taskSeq) return;
          this.taskLoading.set(false);
          this.taskError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Reads the next page of the list of tasks and adds the rows not on screen yet.
   * @summary A failed page keeps the rows and says why under them.
   * @return {void}
   * @method
   */
  loadMoreTasks(): void {
    const query = this.listQuery();
    if (!query || this.taskLoading() || this.taskMoreLoading()) return;
    if (this.taskRows().length >= this.taskTotal()) return;
    const seq = this.taskSeq;
    const page = this.taskPage + 1;
    this.taskMoreLoading.set(true);
    this.taskMoreReason.set(null);
    this.api
      .projectTasks({ ...query, page, limit: TASK_PAGE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.taskSeq) return;
          this.taskRows.update((rows) => this.mergeRows(rows, result.rows));
          this.taskTotal.set(result.total);
          this.taskPage = page;
          this.taskMoreLoading.set(false);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.taskSeq) return;
          this.taskMoreLoading.set(false);
          this.taskMoreReason.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Reads again in one request what is on screen of the list of tasks.
   * @summary `limit` is the number of rows on screen, at most 100; the rest is dropped.
   * @return {void}
   * @method
   */
  private refreshTasks(): void {
    const query = this.listQuery();
    if (!query) return;
    const rows = this.taskRows();
    const limit = rows.length ? Math.min(rows.length, TASK_PAGE_MAX) : TASK_PAGE;
    const seq = ++this.taskSeq;
    this.taskMoreLoading.set(false);
    this.taskMoreReason.set(null);
    this.api
      .projectTasks({ ...query, page: 1, limit })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (seq !== this.taskSeq) return;
          const merged = this.dedupeRows(result.rows);
          this.taskRows.set(merged);
          this.taskTotal.set(result.total);
          this.taskPage = Math.max(1, Math.floor(merged.length / TASK_PAGE));
          this.taskLoading.set(false);
          this.taskError.set(null);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          if (seq !== this.taskSeq) return;
          this.taskLoading.set(false);
          const message = harnessErrorMessage(error);
          if (rows.length) this.taskMoreReason.set(message);
          else this.taskError.set(message);
        },
      });
  }

  /** Forgets the list of tasks on screen. */
  private clearTasks(): void {
    this.taskSeq += 1;
    this.taskPage = 1;
    this.taskRows.set([]);
    this.taskTotal.set(0);
    this.taskLoading.set(false);
    this.taskError.set(null);
    this.taskMoreReason.set(null);
    this.taskMoreLoading.set(false);
  }

  private dedupeRows(rows: readonly ProjectTaskRow[]): ProjectTaskRow[] {
    const seen = new Set<string>();
    const result: ProjectTaskRow[] = [];
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      result.push(row);
    }
    return result;
  }

  private mergeRows(
    current: readonly ProjectTaskRow[],
    next: readonly ProjectTaskRow[]
  ): ProjectTaskRow[] {
    return this.dedupeRows([...current, ...next]);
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
          if (
            !this.address().projectId &&
            (!selected || !overview.projects.some((line) => line.id === selected))
          ) {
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
   * @description Chooses a project in the list at the left.
   * @summary On one project it opens that project with the same view; on a list of tasks of
   * `/projects` it filters the list by it, and choosing it again takes the filter away; on the
   * portfolio it fills the inspector and keeps it in `?project`.
   * @param {ProjectLine} project - the chosen project.
   * @return {void}
   * @method
   */
  selectProject(project: ProjectLine): void {
    const router = this.routerOrNull();
    const parts = this.address();
    if (parts.projectId) {
      this.selectedProjectId.set(project.id);
      if (!router) return;
      const view = this.activeProjectView();
      void router.navigateByUrl(
        `/projects/${encodeURIComponent(project.id)}${view === "overview" ? "" : `?view=${view}`}`
      );
      return;
    }
    const screen = this.screen();
    if (screen === "tasks" || screen === "attention") {
      const removing = parts.project === project.id;
      this.selectedProjectId.set(removing ? null : project.id);
      if (!router) return;
      const parsed = new URL(router.url || "/projects", "http://harness.local");
      if (removing) parsed.searchParams.delete("project");
      else parsed.searchParams.set("project", project.id);
      void router.navigateByUrl(parsed.pathname + parsed.search + parsed.hash, {
        replaceUrl: true,
      });
      return;
    }
    this.selectedProjectId.set(project.id);
    if (!router) return;
    const parsed = new URL(router.url || "/projects", "http://harness.local");
    parsed.searchParams.set("project", project.id);
    void router.navigateByUrl(parsed.pathname + parsed.search + parsed.hash, { replaceUrl: true });
  }

  /**
   * @description Opens the address of a view of the left list.
   * @param {("portfolio"|"tasks"|"attention")} view - the view chosen.
   * @return {void}
   * @method
   */
  selectView(view: "portfolio" | "tasks" | "attention"): void {
    const url = view === "portfolio" ? "/projects" : `/projects?view=${view}`;
    void this.routerOrNull()?.navigateByUrl(url);
  }

  /**
   * @description Whether a view of the left list is the present one.
   * @param {("portfolio"|"tasks"|"attention")} view - the view.
   * @return {boolean} true when the address is in that view.
   * @method
   */
  isViewActive(view: "portfolio" | "tasks" | "attention"): boolean {
    const screen = this.screen();
    if (view === "portfolio") return screen === "portfolio";
    if (view === "tasks") return screen === "tasks";
    return screen === "attention";
  }

  /** Opens the usage page from "Portfolio spend". */
  openSpend(): void {
    void this.routerOrNull()?.navigateByUrl("/usage");
  }

  /**
   * @description Changes the project of the title line, keeping the view.
   * @param {unknown} event - the select change event.
   * @return {void}
   * @method
   */
  setProject(event: unknown): void {
    const id = this.textOf(event);
    if (!id || id === this.address().projectId) return;
    this.selectedProjectId.set(id);
    const router = this.routerOrNull();
    if (!router) return;
    const view = this.activeProjectView();
    void router.navigateByUrl(
      `/projects/${encodeURIComponent(id)}${view === "overview" ? "" : `?view=${view}`}`
    );
  }

  /**
   * @description Opens a view of the project of the address.
   * @param {("overview"|"tasks"|"settings")} view - the view chosen.
   * @return {void}
   * @method
   */
  selectProjectView(view: "overview" | "tasks" | "settings"): void {
    const id = this.address().projectId;
    if (!id || this.activeProjectView() === view) return;
    void this.routerOrNull()?.navigateByUrl(
      `/projects/${encodeURIComponent(id)}${view === "overview" ? "" : `?view=${view}`}`
    );
  }

  /** Opens the overview of the chosen project from the inspector of `/projects`. */
  openProjectOverview(): void {
    const id = this.selectedProject()?.id;
    if (id) void this.routerOrNull()?.navigateByUrl(`/projects/${encodeURIComponent(id)}`);
  }

  /** Opens the list of all tasks of the project on screen. */
  openProjectTasks(): void {
    const id = this.address().projectId;
    if (id) void this.routerOrNull()?.navigateByUrl(`/projects/${encodeURIComponent(id)}?view=tasks`);
  }

  /** Opens the settings of the chosen project, or of the project on screen. */
  openProjectSettings(): void {
    const id = this.address().projectId ?? this.selectedProject()?.id;
    if (id) void this.routerOrNull()?.navigateByUrl(`/projects/${encodeURIComponent(id)}?view=settings`);
  }

  /** Reloads the overview after the settings saved a change. */
  handleSettingsSaved(): void {
    this.load();
  }

  /**
   * @description Defaults of new conversations of a project, as one line
   * @param {ProjectLine} project - the project.
   * @return {string} model and approval mode, or the no-default text.
   * @method
   */
  defaultsText(project: ProjectLine): string {
    const defaults = project.defaults;
    const parts: string[] = [];
    if (defaults?.provider && defaults.model) parts.push(`${defaults.provider} / ${defaults.model}`);
    if (defaults?.approvalMode) {
      parts.push(this.translate.instant(`harness.workspace.approval.mode.${defaults.approvalMode}`));
    }
    return parts.length ? parts.join(" · ") : this.translate.instant("harness.projects.settings.none");
  }

  /** Returns to the list of projects from an unknown project or a view of the left list. */
  backToProjects(): void {
    void this.routerOrNull()?.navigateByUrl("/projects");
  }

  /**
   * @description Opens the workspace page of a folder of the project.
   * @param {string} id - workspace id of the folder.
   * @return {void}
   * @method
   */
  openFolder(id: string): void {
    void this.routerOrNull()?.navigateByUrl(`/workspace/${encodeURIComponent(id)}`);
  }

  /**
   * @description Opens the workspace page of a conversation of the project.
   * @param {ProjectDetail["conversations"][number]} conversation - the conversation.
   * @return {void}
   * @method
   */
  openConversation(conversation: ProjectDetail["conversations"][number]): void {
    void this.routerOrNull()?.navigateByUrl(
      `/workspace/${encodeURIComponent(conversation.folderId)}?sessionId=${encodeURIComponent(conversation.id)}`
    );
  }

  /**
   * @description Whether a task can open its card in the page of orchestration.
   * @param {ProjectTaskRow} task - the task row.
   * @return {boolean} true with a folder and the board plugin on.
   * @method
   */
  canOpenTask(task: ProjectTaskRow): boolean {
    return Boolean(task.folderId) && this.boardActive();
  }

  /**
   * @description Opens the card of a task in the page of orchestration of its folder.
   * @param {ProjectTaskRow} task - the task row.
   * @return {void}
   * @method
   */
  openTask(task: ProjectTaskRow): void {
    if (!this.canOpenTask(task) || !task.folderId) return;
    void this.routerOrNull()?.navigateByUrl(
      `/orchestration/${encodeURIComponent(task.folderId)}?task=${encodeURIComponent(task.id)}`
    );
  }

  /**
   * @description Badge colour of the state of a task.
   * @param {string} status - the task status.
   * @return {("primary"|"warning"|"error"|"light")} the badge colour.
   * @method
   */
  taskStatusColor(status: string): "primary" | "warning" | "error" | "light" {
    if (status === "in_progress") return "primary";
    if (status === "in_review") return "warning";
    if (status === "blocked") return "error";
    return "light";
  }

  /**
   * @description Translation key of the state of a task.
   * @param {string} status - the task status.
   * @return {string} its `harness.projects.tasks.status.*` key.
   * @method
   */
  taskStatusKey(status: string): string {
    return `harness.projects.tasks.status.${status}`;
  }

  /**
   * @description What is left of the monthly budget of a project.
   * @param {ProjectDetail} project - the project.
   * @return {string} the formatted amount, or a dash when it has no budget.
   * @method
   */
  detailBudgetLeft(project: ProjectDetail): string {
    const budget = project.budget;
    if (!budget) return "—";
    return this.amount(budget.left, budget.currency);
  }

  /**
   * @description The line under the budget-left tile of a project.
   * @param {ProjectDetail} project - the project.
   * @return {string} spent and limit, or the no-budget text.
   * @method
   */
  detailBudgetNote(project: ProjectDetail): string {
    return project.budget
      ? this.budgetText(project)
      : this.translate.instant("harness.projects.inspector.noBudget");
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

  /** Enters or leaves the selection of the cards. */
  toggleSelecting(): void {
    if (this.selecting()) this.leaveSelection();
    else {
      this.selecting.set(true);
      this.bulkError.set(null);
    }
  }

  /** Leaves the selection, dropping the chosen projects and closing its menu. */
  leaveSelection(): void {
    this.selecting.set(false);
    this.bulkSelected.set(new Set());
    this.bulkMenuOpen.set(false);
  }

  /**
   * @description Whether a project card is chosen
   * @param {ProjectLine} project - the project of the card.
   * @return {boolean} true when its box is checked.
   * @method
   */
  isChosen(project: ProjectLine): boolean {
    return this.bulkSelected().has(project.id);
  }

  /**
   * @description Uid-derived id of the selection box of a project card
   * @param {ProjectLine} project - the project of the card.
   * @return {string} the control id.
   * @method
   */
  selectId(project: ProjectLine): string {
    return `${this.uid()}-select-${project.id}`;
  }

  /**
   * @description Checks or unchecks a project card in the selection
   * @param {ProjectLine} project - the project of the card.
   * @param {unknown} event - the checkbox change event.
   * @return {void}
   * @method
   */
  toggleChosen(project: ProjectLine, event: unknown): void {
    const on = this.isChecked(event);
    this.bulkSelected.update((current) => {
      const next = new Set(current);
      if (on) next.add(project.id);
      else next.delete(project.id);
      return next;
    });
    this.bulkError.set(null);
  }

  /** Opens or closes the actions menu over the cards. */
  toggleBulkMenu(): void {
    if (!this.chosenProjects().length || this.bulkWorking()) return;
    this.bulkMenuOpen.update((open) => !open);
  }

  /**
   * @description Rows of the actions menu over the cards
   * @return {readonly IHarnessMenuItem[]} Pause, Resume and Archive.
   * @method
   */
  bulkMenuItems(): readonly IHarnessMenuItem[] {
    return [
      { id: "pause", icon: "player-pause", label: "harness.projects.pause.confirm" },
      { id: "resume", icon: "player-play", label: "harness.projects.bulk.resume" },
      {
        id: "archive",
        icon: "archive",
        label: "harness.projects.archive.action",
        danger: true,
        separatorBefore: true,
      },
    ];
  }

  /**
   * @description Runs the action chosen in the menu over the cards
   * @param {IHarnessMenuItem} item - the chosen row.
   * @return {void}
   * @method
   */
  runBulkAction(item: IHarnessMenuItem): void {
    this.bulkMenuOpen.set(false);
    if (!this.chosenProjects().length) return;
    if (item.id === "pause") this.askBulkPause();
    else if (item.id === "resume") this.resumeChosen();
    else if (item.id === "archive") this.askBulkArchive();
  }

  /** Opens the pause window for the chosen projects. */
  askBulkPause(): void {
    const projects = this.chosenProjects();
    if (!projects.length) return;
    this.pauseTarget.set(null);
    this.pauseBatch.set(projects);
    this.pauseFromSettings = false;
    this.pauseOpen.set(true);
  }

  /** Downloads the projects the search shows as CSV. */
  exportProjects(): void {
    if (!this.exportLines().length) return;
    downloadProjectsCsv(this.exportLines());
  }

  /**
   * @description Opens the Archive window for the chosen projects
   * @return {void}
   * @method
   */
  askBulkArchive(): void {
    const projects = this.chosenProjects();
    if (!projects.length) return;
    this.bulkError.set(null);
    this.bulkArchiveTargets.set(projects);
    this.bulkArchiveOpen.set(true);
  }

  /** Closes the Archive window of the bulk menu without acting. */
  cancelBulkArchive(): void {
    if (this.bulkWorking()) return;
    this.bulkArchiveOpen.set(false);
    this.bulkArchiveTargets.set([]);
  }

  /** Archives the projects of the Archive window, one after the other. */
  confirmBulkArchive(): void {
    const projects = this.bulkArchiveTargets();
    if (!projects.length || this.bulkWorking()) return;
    this.bulkWorking.set(true);
    this.bulkError.set(null);
    this.runBulkArchive(projects, []);
  }

  /**
   * @description Resumes the chosen projects, asking once for the approval when a `401` asks for it
   * @return {void}
   * @method
   */
  resumeChosen(): void {
    const projects = this.chosenProjects();
    if (!projects.length || this.bulkWorking()) return;
    this.bulkWorking.set(true);
    this.bulkError.set(null);
    this.runBulkResume(projects, []);
  }

  private runBulkPause(projects: readonly ProjectLine[], stop: boolean, failures: string[]): void {
    if (!projects.length) {
      this.pausing.set(false);
      this.pauseOpen.set(false);
      this.pauseTarget.set(null);
      this.pauseBatch.set([]);
      this.pauseFromSettings = false;
      this.finishBulk(failures);
      return;
    }
    const [project, ...rest] = projects;
    const request = stop
      ? this.api.pauseProject(project.id, true)
      : this.api.pauseProject(project.id);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.runBulkPause(rest, stop, failures),
      error: (error: unknown) => {
        failures.push(`${project.name} (${harnessErrorMessage(error)})`);
        this.runBulkPause(rest, stop, failures);
      },
    });
  }

  private runBulkArchive(projects: readonly ProjectLine[], failures: string[]): void {
    if (!projects.length) {
      this.bulkArchiveOpen.set(false);
      this.bulkArchiveTargets.set([]);
      this.finishBulk(failures);
      return;
    }
    const [project, ...rest] = projects;
    this.api
      .archiveProject(project.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.runBulkArchive(rest, failures),
        error: (error: unknown) => {
          failures.push(`${project.name} (${harnessErrorMessage(error)})`);
          this.runBulkArchive(rest, failures);
        },
      });
  }

  private runBulkResume(
    projects: readonly ProjectLine[],
    failures: string[],
    carried?: HarnessApprovalHeaders
  ): void {
    if (!projects.length) {
      this.finishBulk(failures);
      return;
    }
    const [project, ...rest] = projects;
    const headers = carried ?? this.approval.headers();
    const request =
      headers.pin || headers.token
        ? this.api.resumeProject(project.id, headers)
        : this.api.resumeProject(project.id);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        if (result.failed.length) {
          const reason = result.failed
            .map((failure) => `${failure.taskId} (${failure.why})`)
            .join(", ");
          failures.push(`${project.name} (${reason})`);
        }
        this.runBulkResume(rest, failures, headers);
      },
      error: (error: unknown) => {
        void this.approval
          .request(
            error,
            () => firstValueFrom(this.api.approvalAccess()),
            () => this.runBulkResume(projects, failures)
          )
          .then((asked) => {
            if (asked) return;
            failures.push(`${project.name} (${harnessErrorMessage(error)})`);
            this.runBulkResume(rest, failures, headers);
          });
      },
    });
  }

  /**
   * @description Closes the approval question and stops the bulk resume it belonged to, leaving the rest untouched
   * @return {void}
   * @method
   */
  cancelApproval(): void {
    this.approval.cancel();
    if (this.bulkWorking()) this.finishBulk([]);
  }

  private finishBulk(failures: readonly string[]): void {
    this.bulkWorking.set(false);
    this.bulkError.set(
      failures.length
        ? this.translate.instant("harness.projects.bulk.failed", { names: failures.join(", ") })
        : null
    );
    this.load();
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
      .createWorkspace({ path, projectId: null })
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
  askPause(project: ProjectLine, fromSettings = false): void {
    this.pauseTarget.set(project);
    this.pauseBatch.set([]);
    this.pauseOpen.set(true);
    this.pauseFromSettings = fromSettings;
    if (fromSettings) this.settingsWorkError.set(null);
  }

  /** Closes the pause confirmation window without acting. */
  cancelPause(): void {
    if (this.pausing()) return;
    this.pauseOpen.set(false);
    this.pauseTarget.set(null);
    this.pauseBatch.set([]);
    this.pauseFromSettings = false;
  }

  /**
   * @description Pauses the project of the window, or the projects of the bulk menu, with or without stopping what runs.
   * @param {boolean} stop - whether to stop the tasks and runs at work.
   * @return {void}
   * @method
   */
  confirmPause(stop: boolean): void {
    const batch = this.pauseBatch();
    if (batch.length) {
      if (this.pausing()) return;
      this.pausing.set(true);
      this.bulkWorking.set(true);
      this.bulkError.set(null);
      this.runBulkPause(batch, stop, []);
      return;
    }
    const project = this.pauseTarget();
    if (!project || this.pausing()) return;
    const fromSettings = this.pauseFromSettings;
    this.pausing.set(true);
    if (fromSettings) this.settingsWorkError.set(null);
    else this.actionError.set(null);
    const request = stop
      ? this.api.pauseProject(project.id, true)
      : this.api.pauseProject(project.id);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.pausing.set(false);
        this.pauseOpen.set(false);
        this.pauseTarget.set(null);
        this.pauseBatch.set([]);
        this.pauseFromSettings = false;
        this.load();
      },
      error: (error: unknown) => {
        this.pausing.set(false);
        this.pauseOpen.set(false);
        this.pauseTarget.set(null);
        this.pauseBatch.set([]);
        this.pauseFromSettings = false;
        const message = harnessErrorMessage(error);
        if (fromSettings) this.settingsWorkError.set(message);
        else this.actionError.set(message);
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
  resume(project: ProjectLine, fromSettings = false): void {
    this.busyProjectId.set(project.id);
    if (fromSettings) this.settingsWorkError.set(null);
    else {
      this.actionError.set(null);
      this.resumeError.set(null);
    }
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
          const message = this.translate.instant("harness.projects.resume.failed", { names });
          if (fromSettings) this.settingsWorkError.set(message);
          else this.resumeError.set(message);
        }
        this.load();
      },
      error: (error: unknown) => {
        this.busyProjectId.set(null);
        void this.approval
          .request(
            error,
            () => firstValueFrom(this.api.approvalAccess()),
            () => this.resume(project, fromSettings)
          )
          .then((asked) => {
            if (asked) return;
            const message = harnessErrorMessage(error);
            if (fromSettings) this.settingsWorkError.set(message);
            else this.actionError.set(message);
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
