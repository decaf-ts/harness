/**
 * @module harness-ui/board/harness-board-page/harness-board-page.component
 * @description Harness board page (`ngx-decaf-harness-board-page`).
 * @summary Standalone kanban page for the harness task board. Renders a page toolbar (scope,
 * sources intake, new task), the columns of the workspace or of its whole project and a right-hand
 * task drawer through the external template and the {@link harnessBoardPageTheme} slots; the host
 * palette follows {@link NgxMediaService}. Every read and write goes through {@link HarnessUiApi};
 * the server owns transition validation, so a rejected move is surfaced as an alert and the board
 * reloads. It follows the `Board` update item and reads the board again when a task changes, and
 * opens the new-task window for a task created by hand. The drawer reads the thread by page and
 * the evidence through {@link DcfHarnessBoardTaskService}, and opens the read-only conversation
 * another plugin gives to the slot `orchestration.conversation`.
 */
import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  ViewContainerRef,
  computed,
  effect,
  inject,
  input,
  model,
  reflectComponentType,
  signal,
  untracked,
  viewChild,
  type ComponentRef,
  type Type,
} from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { firstValueFrom, type Observable } from "rxjs";
import { Router, ActivatedRoute } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfProgressComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfKanbanCardDirective,
  DcfKanbanBoardComponent,
  DcfKanbanColumnHeaderDirective,
  type KanbanConfig,
  type TaskMoveEvent,
  type TaskMoveRejectedEvent,
} from "@decaf-ts/for-angular/kanban";
import {
  DcfHarnessApprovalService,
  HarnessUiApi,
  componentOf,
  isPluginActive,
  requestComponent,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessChatCodeBlockComponent,
  HarnessDecisionsComponent,
  DcfHarnessMenuComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsPreviewComponent,
  harnessSettingsRowButtonClass,
  type HarnessDecision,
  type IHarnessMenuItem,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessMarkdownComponent } from "@decaf-ts/harness-core/ui/markdown";
import {
  DcfHarnessModalComponent,
  HARNESS_PAGE_UPDATES,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  CostProjection,
  HarnessCostRow,
  TaskEvidenceCheck,
  TaskFinished,
  TaskMessageView,
  TaskPullRequestBrief,
  TaskPullRequestView,
} from "@decaf-ts/harness-core/ui/common";
import type {
  BoardArchiveRequest,
  BoardColumnTasks,
  BoardColumnView,
  BoardQuery,
  BoardSourceDescriptor,
  BoardSourceSettingsView,
  BoardView,
  ChecksView,
  HarnessApprovalHeaders,
  TaskPriority,
  TaskRouteView,
  TaskStatus,
  TaskView,
  UpdateTaskRequest,
  WorkflowBlockResult,
  WorkflowRunView,
  WorkflowView,
  WorkspaceCheck,
} from "@decaf-ts/harness-core/ui/common";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { DcfHarnessBoardNewTaskComponent } from "../new-task/new-task.component";
import { HARNESS_BOARD_CONFIRM, HARNESS_BOARD_PR_FINISH } from "../../helpers/confirm";
import { shortId, relativeTime } from "../../helpers/format";
import {
  pullRequestTone,
  safeCheckLink,
  safePullRequestLink,
  type PullRequestTone,
} from "../../helpers/pull-request";
import { taskReason } from "../../helpers/reason";
import { taskActions, type TaskAction } from "../../helpers/actions";
import { conversationEntries } from "../../services/conversation.registry";
import { DcfHarnessBoardTaskService } from "../../services/task.service";
import { boardToolbarEntries, type BoardToolbarEntry } from "./toolbar.registry";
import type { IHarnessBoardPageTheme } from "./theme";
import { harnessBoardPageTheme } from "./theme";

interface TransitionAction {
  readonly kind: "move" | "approve" | "retry";
  readonly name: string;
  readonly labelKey: string;
  readonly status?: TaskStatus;
}

interface SubtaskProgress {
  readonly done: number;
  readonly total: number;
  readonly percent: number;
}

interface TaskCost {
  readonly input: number;
  readonly output: number;
  readonly total: number;
  readonly currency: string;
  readonly priceKnown: boolean;
}

interface ToolbarShown {
  readonly entry: BoardToolbarEntry;
  readonly type: Type<unknown>;
  readonly ref: ComponentRef<unknown>;
}

/** Scope of the board given to a button of another plugin in the bar. */
interface ToolbarScope {
  readonly projectId: string | null;
  readonly workspaceId: string | null;
  readonly sessionId: string | null;
}

/** Most buttons of another plugin drawn in the bar before the others go in its menu. */
const TOOLBAR_DRAWN = 3;

/** Legacy board actions a card with no team keeps, by the status it had. */
const NEXT_ACTIONS: Partial<Record<TaskStatus, TransitionAction[]>> = {
  backlog: [
    { kind: "move", name: "todo", status: "todo", labelKey: "harness.board.action.start" },
  ],
  todo: [
    { kind: "move", name: "in_progress", status: "in_progress", labelKey: "harness.board.action.run" },
  ],
  in_progress: [
    { kind: "move", name: "in_review", status: "in_review", labelKey: "harness.board.action.toReview" },
  ],
};

/** Most files listed in the summary of a finished task. */
const SUMMARY_FILES_SHOWN = 20;

/** Cards of a column in one page. */
const PAGE_SIZE = 50;

/** Most cards of a column the board answers in one read. */
const MAX_PAGE_SIZE = 200;

/** Time after the last key before the text filter is sent. */
const TEXT_FILTER_DELAY = 250;

/** HTTP status of a refused request, from an HTTP error or a harness error. */
function statusOf(error: unknown): number | undefined {
  const candidate = error as { status?: unknown; code?: unknown } | null;
  const value = typeof candidate?.status === "number" ? candidate.status : candidate?.code;
  return typeof value === "number" ? value : undefined;
}

/**
 * @description Harness board page (`ngx-decaf-harness-board-page`).
 * @summary Standalone kanban page for the harness task board. Renders a page
 * toolbar (scope, sources intake, new task), the workspace- or project-scoped
 * columns, and a right-hand task drawer with the assigned agent, description,
 * criteria, the change, the evidence, the thread by page, the budget, the
 * message to the agent and its actions. All reads and writes go through
 * {@link HarnessUiApi}; the server owns transition validation, so a rejected
 * move is surfaced as an alert and the board reloads. It follows the `Board`
 * update item through `HARNESS_PAGE_UPDATES` and reads the board again when a
 * task changes, keeping the columns already on screen. Every visual class comes
 * from {@link harnessBoardPageTheme}, the component implements
 * {@link IDecafComponent}, and the host palette follows {@link NgxMediaService}.
 * @class HarnessBoardPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-board-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DcfHarnessBoardTaskService],
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessBoardNewTaskComponent,
    DcfHarnessChatCodeBlockComponent,
    HarnessDecisionsComponent,
    DcfHarnessMarkdownComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsPreviewComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfKanbanBoardComponent,
    DcfKanbanCardDirective,
    DcfKanbanColumnHeaderDirective,
    DcfLabelComponent,
    DcfProgressComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
  ],
  templateUrl: "./harness-board-page.component.html",
  styleUrl: "./harness-board-page.component.scss",
})
export class HarnessBoardPage implements IDecafComponent {
  /** Theme slots of the board page. */
  readonly theme: IHarnessBoardPageTheme = harnessBoardPageTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly confirmBoard = inject(HARNESS_BOARD_CONFIRM);
  private readonly confirmPullRequestFinish = inject(HARNESS_BOARD_PR_FINISH);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  /** The shared approval question flow for a wide route. */
  protected readonly approval = inject(DcfHarnessApprovalService).owner();
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });

  /** Thread and evidence of the open task. */
  protected readonly drawer = inject(DcfHarnessBoardTaskService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-board-page-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  readonly projectId = input<string | null>(null);
  /** Workspace the board reads when its scope is `workspace`. */
  readonly workspaceId = input<string | null>(null);
  /** Conversation the board reads when it is this orchestration's; `null` leaves its scope on the workspace. */
  readonly sessionId = input<string | null>(null);
  /** Task whose drawer is open when the board mounts or the address names it. */
  readonly selectedTaskId = input<string | null>(null);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly busy = signal(false);
  readonly view = signal<BoardView | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly costRows = signal<readonly HarnessCostRow[]>([]);
  /** Whether the board shows the tasks of an orchestration, of the workspace or of its whole project. */
  readonly scope = signal<"conversation" | "workspace" | "project">("workspace");
  /** Project of the tasks shown, kept when found so the project scope can read them; follows the first task with a project while the scope is `workspace`. */
  readonly knownProjectId = signal<string | null>(null);
  /** Whether the new-task window is open. */
  readonly creating = signal(false);
  /** Whether the checks window is open. */
  readonly checksOpen = signal(false);
  /** Task whose checks are in the window. */
  readonly checksTaskId = signal<string | null>(null);
  /** Whether the checks of the task are being read. */
  readonly checksLoading = signal(false);
  /** Whether the approval of the checks is in flight. */
  readonly checksApproving = signal(false);
  /** Failure of the last check read or approval. */
  readonly checksError = signal<string | null>(null);
  /** Checks of the folder of the task shown in the window. */
  readonly checksView = signal<ChecksView | null>(null);
  /** Whether the window with the whole log of a check run is open. */
  readonly checkLogOpen = signal(false);
  /** Heading of the log window. */
  readonly checkLogHeading = signal("");
  /** Path line of the log window: the cut note, or why the whole log is gone. */
  readonly checkLogPath = signal<string | undefined>(undefined);
  /** Text of the log window. */
  readonly checkLogContent = signal("");
  /** Run whose log is being read, or `null`. */
  readonly checkLogBusy = signal<string | null>(null);
  private checkLogRequest = 0;
  private checkLogTaskId: string | null = null;
  /** Agent filter of the bar: `""` all, `none` the cards without an agent, else a profile id. */
  readonly agentFilter = signal("");
  /** Source filter of the bar: `""` all, else a source id. */
  readonly sourceFilter = signal("");
  /** Label filter of the bar: `""` all, else one label. */
  readonly labelFilter = signal("");
  /** Text filter of the bar, as typed. */
  readonly textFilter = signal("");
  /** Whether the board shows the cards on it or the finished cards put away. */
  readonly shown = signal<"onBoard" | "putAway">("onBoard");
  /** Task read through the API when the selected id is not among the cards on screen. */
  private readonly fetchedTask = signal<TaskView | null>(null);
  /** Whether the next page of a column is being read. */
  protected readonly moreBusy = signal<string | null>(null);
  /** Parent task of the subtask the new-task window is adding; `null` creates a main task. */
  readonly divideParent = signal<TaskView | null>(null);
  /** Whether the actions menu of the drawer is open. */
  readonly menuOpen = signal(false);
  /** The open menu of a column and the button it hangs from. */
  protected readonly columnMenu = signal<{ column: BoardColumnView; anchor: HTMLElement } | null>(null);
  /** Column the open menu acts on; kept when the menu emits its close before the select. */
  private readonly columnMenuTarget = signal<BoardColumnView | null>(null);
  /** Where the buttons of the other plugins are drawn in the bar and under it. */
  private readonly toolbarHost = viewChild("toolbarHost", { read: ViewContainerRef });
  private readonly toolbarPanelHost = viewChild("toolbarPanelHost", { read: ViewContainerRef });
  /** Buttons the slot `board.toolbar` gives while their plugin is on, by order. */
  protected readonly toolbarEntries = computed<readonly BoardToolbarEntry[]>(() =>
    boardToolbarEntries().filter((entry) => Boolean(entry.injector))
  );
  /** First buttons drawn in the bar. */
  protected readonly toolbarMain = computed<readonly BoardToolbarEntry[]>(() =>
    this.toolbarEntries().slice(0, TOOLBAR_DRAWN)
  );
  /** Buttons after the first three, offered by the `...` menu. */
  protected readonly toolbarExtra = computed<readonly BoardToolbarEntry[]>(() =>
    this.toolbarEntries().slice(TOOLBAR_DRAWN)
  );
  /** Whether the menu of the extra buttons is open. */
  protected readonly toolbarMenuOpen = signal(false);
  /** Rows of the menu of the extra buttons. */
  protected readonly toolbarMenuItems = computed<readonly IHarnessMenuItem[]>(() =>
    this.toolbarExtra().map((entry) => ({
      id: entry.id,
      label: entry.menu?.title ?? entry.title ?? entry.id,
    }))
  );
  /** Extra button chosen in the menu, drawn under the bar. */
  protected readonly openedToolbar = signal<BoardToolbarEntry | null>(null);
  /** Sentence of the last card moved by the keyboard, said in the live region of the page. */
  readonly movedMessage = signal("");
  /** Scope of the board passed to the buttons of other plugins; tracked by their effects. */
  private readonly toolbarScope = computed<ToolbarScope>(() => ({
    projectId: this.projectId(),
    workspaceId: this.workspaceId(),
    sessionId: this.sessionId(),
  }));
  private readonly toolbarShown: ToolbarShown[] = [];
  private readonly toolbarPanelShown: ToolbarShown[] = [];
  /** Listener of the keys that move the focused card between columns; capture phase, so the kanban keys keep their own. */
  private readonly keydownListener = (event: KeyboardEvent): void => this.handleCardKeydown(event);
  /** Square icon button of the column header and of its menu actions. */
  protected readonly columnButtonClass = harnessSettingsRowButtonClass;
  /** Icon button of one check in the evidence. */
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  /** Whether the "What has to change?" window is open. */
  readonly changesOpen = signal(false);
  /** Text of the "What has to change?" window. */
  readonly changesText = signal("");
  /** Whether the request for changes is in flight. */
  readonly changesBusy = signal(false);
  /** Whether an order on the pull request of the open task (check, send, finish) is in flight. */
  readonly pullRequestBusy = signal(false);
  /** Message to the agent being written. */
  readonly messageText = signal("");
  /** Dollar limit typed in the drawer of the task. */
  readonly budgetUsdText = signal("");
  /** Token limit typed in the drawer of the task. */
  readonly budgetTokensText = signal("");
  /** Whether the limits of the drawer of the task are being saved. */
  readonly budgetBusy = signal(false);
  /** After-merge choice picked in the drawer of the task; `""` is the setting. */
  readonly afterMergeValue = signal("");
  /** Whether the after-merge choice of the drawer is being saved. */
  readonly afterMergeBusy = signal(false);
  /** Free answer to the open question being written. */
  readonly questionText = signal("");
  /** Whether an answer to the open question is in flight. */
  readonly questionBusy = signal(false);
  private readonly questionInput = viewChild<ElementRef<HTMLElement>>("questionInput");
  /** Whether the read-only conversation window is open. */
  readonly conversationOpen = signal(false);
  /** Conversation shown in the window. */
  readonly conversationSessionId = signal<string | null>(null);

  /** Agent profiles offered by the task drawer's assignee picker. */
  readonly agentProfiles = signal<readonly AgentProfileView[]>([]);
  /** Workflows offered by the task drawer's assignee picker. */
  readonly workflows = signal<readonly WorkflowView[]>([]);
  /** Selected agent id in the drawer. */
  readonly routingAgentId = signal("");
  /** Selected workflow id in the drawer. */
  readonly routingWorkflowId = signal("");
  /** True while a route/unroute request is in flight. */
  readonly routeBusy = signal(false);
  /** Success feedback for the last route action. */
  readonly routeStatus = signal<string | null>(null);
  /** Error feedback for the last route action. */
  readonly routeError = signal<string | null>(null);

  private lastRoutedSelectionId: string | null = null;
  private request = 0;
  private lastWorkspaceId: string | null | undefined = undefined;
  private lastSessionId: string | null | undefined = undefined;
  private textTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly requestedTaskIds = new Set<string>();

  readonly sources = computed<readonly BoardSourceDescriptor[]>(
    () => this.view()?.sources ?? []
  );

  /** Settings of the board sources of the project, read once and after a sync of this board. */
  readonly sourceSettings = signal<readonly BoardSourceSettingsView[]>([]);
  /** Whether a sync of this page ran and its update has not come yet. */
  private ownSync = false;
  /** Whether the menu of Sync is open. */
  protected readonly syncMenuOpen = signal(false);
  /** Whether the window of Bring by address is open. */
  readonly linksOpen = signal(false);
  /** Addresses typed in the window of Bring by address, one in each line. */
  readonly linksText = signal("");
  /** Addresses refused by the last Bring, with their reasons. */
  readonly linksRefused = signal<readonly { link: string; why: string }[]>([]);
  /** Whether a Bring is in flight. */
  readonly linksBusy = signal(false);
  /** Failure of the last Bring. */
  readonly linksError = signal("");

  /** Sources connected and on, offered by the Sync button of the bar. */
  readonly connectedSources = computed<readonly BoardSourceSettingsView[]>(() =>
    this.sourceSettings().filter(
      (source) => source.on && source.binding?.keySaved === true && source.binding?.enabled === true
    )
  );

  /** Label of the Sync button of the bar. */
  protected readonly syncLabel = computed(() => {
    const connected = this.connectedSources();
    if (connected.length === 1) {
      return this.translate.instant("harness.board.toolbar.syncOne", { name: connected[0].title });
    }
    return this.translate.instant("harness.board.toolbar.syncMany");
  });

  /** Tooltip of the Sync button of the bar: the last sync, when there was one. */
  protected readonly syncTitle = computed(() => {
    const times = this.connectedSources()
      .map((source) => source.last?.at)
      .filter((at): at is number => typeof at === "number");
    if (!times.length) return this.translate.instant("harness.board.sources.never");
    const last = Math.max(...times);
    return this.translate.instant("harness.board.toolbar.lastSync", {
      time: this.relativeTime(last),
    });
  });

  /** Rows of the menu of the Sync button. */
  protected readonly syncMenuItems = computed<readonly IHarnessMenuItem[]>(() => {
    const connected = this.connectedSources();
    const rows: IHarnessMenuItem[] =
      connected.length === 1
        ? [{ id: "sync", label: "harness.board.toolbar.syncNow" }]
        : connected.map((source) => ({
            id: `sync:${source.sourceId}`,
            label: this.translate.instant("harness.board.toolbar.syncOne", { name: source.title }),
            literal: true,
          }));
    rows.push({ id: "links", label: "harness.board.links.menu", separatorBefore: true });
    return rows;
  });

  readonly columns = computed(() => this.view()?.columns ?? []);

  readonly tasks = computed<readonly TaskView[]>(() =>
    this.columns().flatMap((column) => column.tasks)
  );

  /** Options of the agent filter: all, no agent, and every agent profile. */
  readonly agentFilterOptions = computed<{ value: string; text: string }[]>(() => [
    { value: "", text: "harness.board.filter.allAgents" },
    { value: "none", text: "harness.board.filter.noAgent" },
    ...this.agentProfiles().map((profile) => ({ value: profile.id, text: profile.name })),
  ]);

  /** Options of the source filter: all, and each source of the answer. */
  readonly sourceFilterOptions = computed<{ value: string; text: string }[]>(() => {
    const sources = [...new Set(this.sources().map((source) => source.id))].sort();
    return [
      { value: "", text: "harness.board.filter.allSources" },
      ...sources.map((source) => ({ value: source, text: `harness.board.source.${source}` })),
    ];
  });

  /** The source filter is drawn only with two sources or more. */
  readonly sourceFilterVisible = computed(() => this.sourceFilterOptions().length > 2);

  /** Labels of the answer, before the filters. */
  readonly labels = computed<readonly string[]>(() => this.view()?.labels ?? []);

  /** Options of the label filter: all, then each label of the answer. */
  readonly labelFilterOptions = computed<{ value: string; text: string }[]>(() => [
    { value: "", text: "harness.board.filter.allLabels" },
    ...this.labels().map((label) => ({ value: label, text: label })),
  ]);

  /** The label filter is drawn only with labels in the answer. */
  readonly labelFilterVisible = computed(() => this.labels().length > 0);

  /** Options of the shown select. */
  protected readonly shownOptions = computed<{ value: string; text: string }[]>(() => [
    { value: "onBoard", text: "harness.board.filter.onBoard" },
    { value: "putAway", text: "harness.board.filter.putAway" },
  ]);

  /** Whether a filter of the bar is on. */
  readonly filtersActive = computed(
    () =>
      Boolean(this.agentFilter()) ||
      Boolean(this.sourceFilter()) ||
      Boolean(this.labelFilter()) ||
      Boolean(this.textFilter().trim())
  );

  /** Whether the filters are on and leave no card. */
  readonly filtersLeaveNone = computed(
    () => !this.loading() && this.filtersActive() && this.tasks().length === 0
  );

  /** Text of the cost-of-today badge: the amounts of today, or `0` when nothing was spent. */
  readonly costTodayText = computed(() => {
    const cost = this.view()?.costToday;
    const amounts = cost?.amounts ?? [];
    const unknown = this.translate.instant("harness.board.budget.priceUnknown");
    const money = amounts.length
      ? amounts
          .map((entry) => this.formatMoney(entry.amount, entry.currency))
          .join(" · ")
      : "0";
    const amount =
      cost?.priceKnown === false ? `${money} ${unknown}` : money;
    return this.translate.instant("harness.board.filter.today", { amount });
  });

  /** The column the server placed each card in, by task id. */
  private readonly columnOfTask = computed(
    () =>
      new Map(
        this.columns().flatMap((column) =>
          column.tasks.map((task) => [task.id, column.id] as const)
        )
      )
  );

  readonly kanbanConfig = computed<KanbanConfig<TaskView>>(() => {
    const columnOfTask = this.columnOfTask();
    return {
      id: (task) => task.id,
      title: (task) => task.title,
      status: (task) => columnOfTask.get(task.id) ?? task.status,
      columns: this.columns().map((column) => ({
        id: column.id,
        title: this.columnTitle(column.id, column.title),
      })),
    };
  });

  readonly selectedTask = computed<TaskView | null>(() => {
    const id = this.selectedId();
    if (!id) return null;
    const onScreen = this.tasks().find((task) => task.id === id);
    if (onScreen) return onScreen;
    const fetched = this.fetchedTask();
    return fetched && fetched.id === id ? fetched : null;
  });

  /** Whether a limit of the drawer of the open task changed and can be sent. */
  readonly budgetDirty = computed<boolean>(() => {
    const task = this.selectedTask();
    if (!task) return false;
    const usd = this.budgetNumber(this.budgetUsdText());
    const tokens = this.budgetNumber(this.budgetTokensText());
    if (Number.isNaN(usd) || Number.isNaN(tokens)) return false;
    return usd !== (task.budgetUsd ?? null) || tokens !== (task.budgetTokens ?? null);
  });

  /** Newest question row of the open task's thread, when it has one. */
  readonly questionRow = computed<TaskMessageView | null>(() => {
    const rows = this.drawer.rows();
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      const row = rows[index];
      if (row.kind === "question" && row.question) return row;
    }
    return null;
  });

  /** Whether the question of the open task still waits for an answer. */
  readonly questionOpen = computed<boolean>(() => {
    const question = this.questionRow()?.question;
    return Boolean(question) && question!.answer === undefined;
  });

  /** Decisions input of the question card of the drawer. */
  readonly questionDecisions = computed<readonly HarnessDecision[]>(() => {
    const row = this.questionRow();
    if (!row?.question) return [];
    const question = row.question;
    const answered = question.answer !== undefined;
    return [
      {
        id: row.id,
        kind: "question",
        question: row.text,
        options: question.options ?? [],
        ...(question.recommendation
          ? { recommendation: question.recommendation }
          : {}),
        ...(answered ? { chosen: question.answer } : {}),
        status: answered ? "answered" : "pending",
        ...(question.answeredBy ? { decidedBy: question.answeredBy } : {}),
        createdAt: row.createdAt,
      },
    ];
  });

  /** Time the recommendation of the open question is followed, when it is set. */
  readonly questionFollowAt = computed<number | null>(() => {
    if (!this.questionOpen()) return null;
    const at = this.questionRow()?.question?.followAt;
    return typeof at === "number" ? at : null;
  });

  /** Legacy board actions of the card that has no team. */
  readonly nextActions = computed<readonly TransitionAction[]>(() => {
    const task = this.selectedTask();
    return task ? (NEXT_ACTIONS[task.status] ?? []) : [];
  });

  /** The main action and the menu rows of the open card. */
  readonly actions = computed(() => {
    const task = this.selectedTask();
    if (!task) return { menu: [] as TaskAction[], main: undefined as TaskAction | undefined };
    const own = task.teamId ? [] : this.nextActions().map((action) => action.name);
    return taskActions(task, own);
  });

  /** Rows of the actions menu: the card's actions and, for a card with no team, chat and clear; cancel last. */
  readonly menuItems = computed<readonly IHarnessMenuItem[]>(() => {
    const task = this.selectedTask();
    if (!task) return [];
    const entry = (action: TaskAction): IHarnessMenuItem => ({
      id: `action-${action.name}`,
      label: action.labelKey,
      ...(action.danger ? { danger: true } : {}),
      ...(action.separatorBefore ? { separatorBefore: true } : {}),
    });
    const rows = this.actions().menu;
    const others = rows.filter((action) => action.name !== "cancel");
    const cancel = rows.filter((action) => action.name === "cancel");
    const items: IHarnessMenuItem[] = others.map(entry);
    if (!task.teamId) {
      items.push({ id: "route-chat", label: "harness.board.drawer.chat" });
    }
    if (task.agentProfileId || task.workflowId) {
      items.push({ id: "route-clear", label: "harness.board.drawer.clearRoute" });
    }
    items.push(...cancel.map(entry));
    return items;
  });

  /** Rows of the menu of a column: rename, move left, move right, hide and all columns. */
  protected readonly columnMenuItems = computed<readonly IHarnessMenuItem[]>(() => {
    const open = this.columnMenu();
    if (!open) return [];
    const columns = this.columns();
    const index = columns.findIndex((column) => column.id === open.column.id);
    const finished = (open.column.statuses ?? [open.column.status]).some(
      (status) => status === "done" || status === "cancelled"
    );
    return [
      { id: "rename", label: "harness.board.columnMenu.rename" },
      { id: "left", label: "harness.board.columnMenu.left", disabled: index <= 0 },
      {
        id: "right",
        label: "harness.board.columnMenu.right",
        disabled: index < 0 || index >= columns.length - 1,
      },
      ...(finished
        ? [{ id: "putAway", label: "harness.board.columnMenu.putAway" }]
        : []),
      { id: "hide", label: "harness.board.columnMenu.hide" },
      { id: "all", label: "harness.board.columnMenu.all", separatorBefore: true },
    ];
  });

  /** Registered conversation screens of the slot `orchestration.conversation`. */
  protected readonly conversations = conversationEntries;

  /** The first conversation screen another plugin gives, when it is on. */
  protected readonly conversationEntry = computed(() =>
    this.conversations().find((entry) => Boolean(entry.injector))
  );

  /** The loaded component of the conversation screen, when it is on. */
  protected readonly conversationType = computed(() => {
    const entry = this.conversationEntry();
    return entry ? componentOf(entry) : undefined;
  });

  /** Inputs given to the conversation screen. */
  protected readonly conversationInputs = computed(() => ({
    sessionId: this.conversationSessionId() ?? undefined,
  }));

  /** Checks file of the folder shown in the checks window, when there is one. */
  readonly checksFile = computed(() => this.checksView()?.file ?? null);

  /** Setup command of the checks window: the file's, else the stored one. */
  readonly checksSetup = computed<string | null>(() => {
    const view = this.checksView();
    if (!view) return null;
    const file = view.file;
    if (view.source === "file" && file) return file.setup ?? null;
    return view.setup ?? null;
  });

  /** Minutes of the setup shown in the checks window. */
  readonly checksSetupMinutes = computed<number>(
    () => this.checksView()?.setupMinutes ?? 30
  );

  /** Checks of the window: the file's, else the stored ones. */
  readonly checksList = computed<readonly WorkspaceCheck[]>(() => {
    const view = this.checksView();
    if (!view) return [];
    const file = view.file;
    if (view.source === "file" && file) return file.checks ?? [];
    return view.checks ?? [];
  });

  /** Whether the checks window can only be cancelled (no file to approve, or a wrong one). */
  readonly checksOnlyCancel = computed(() => {
    const file = this.checksFile();
    return !file || Boolean(file.error);
  });

  /** Options of the drawer agent select: the placeholder entry plus one per agent profile. */
  readonly agentSelectOptions = computed<{ value: string; text: string }[]>(
    () => [
      { value: "", text: "harness.board.drawer.chooseAgent" },
      ...this.agentProfiles().map((agent) => ({
        value: agent.id,
        text: agent.name,
      })),
    ]
  );

  /** Options of the scope select: the orchestration when there is one, the workspace and, when known, its whole project. */
  readonly scopeOptions = computed<{ value: string; text: string }[]>(() => [
    ...(this.sessionId() ? [{ value: "conversation", text: "harness.board.scope.conversation" }] : []),
    { value: "workspace", text: "harness.board.scope.workspace" },
    ...(this.knownProjectId() ? [{ value: "project", text: "harness.board.scope.project" }] : []),
  ]);

  /** The scope select is drawn with two options or more. */
  readonly scopeVisible = computed(() => this.scopeOptions().length >= 2);

  /** Options of the drawer after-merge select: the setting first, then the three choices. */
  readonly afterMergeOptions = computed<{ value: string; text: string }[]>(() => [
    { value: "", text: "harness.board.folder.setting" },
    { value: "remove", text: "harness.board.folder.remove" },
    { value: "keep-branch", text: "harness.board.folder.keep-branch" },
    { value: "keep", text: "harness.board.folder.keep" },
  ]);

  /** Options of the drawer workflow select: the placeholder entry plus one per workflow. */
  readonly workflowSelectOptions = computed<{ value: string; text: string }[]>(
    () => [
      { value: "", text: "harness.board.drawer.chooseWorkflow" },
      ...this.workflows().map((workflow) => ({
        value: workflow.id,
        text: workflow.name,
      })),
    ]
  );

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.approval.release());
    this.host.nativeElement.addEventListener("keydown", this.keydownListener, true);
    this.destroyRef.onDestroy(() => {
      this.host.nativeElement.removeEventListener("keydown", this.keydownListener, true);
      this.destroyToolbar();
    });
    effect(() => {
      const projectId = this.projectId();
      untracked(() => this.loadSourceSettings(projectId));
    });
    const updates = inject(HARNESS_PAGE_UPDATES);
    const stopUpdates = updates.observe(BOARD_UPDATES, "all", () => {
      this.reload();
      if (this.ownSync) {
        this.ownSync = false;
        this.loadSourceSettings(this.projectId());
      }
    });
    this.destroyRef.onDestroy(stopUpdates);
    this.route?.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const taskId = params.get("taskId");
        if (taskId) this.selectedId.set(taskId);
      });
    this.applyAddress(this.route?.snapshot?.queryParamMap ?? null);
    this.route?.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        if (this.applyAddress(params)) this.load(false);
      });
    this.destroyRef.onDestroy(() => this.cancelTextTimer());
    effect(() => {
      const selected = this.selectedTaskId();
      if (selected) this.selectedId.set(selected);
    });
    effect(() => {
      const projectId = this.projectId();
      const workspaceId = this.workspaceId();
      untracked(() => {
        if (workspaceId !== this.lastWorkspaceId) {
          this.lastWorkspaceId = workspaceId;
          this.scope.set("workspace");
          this.knownProjectId.set(null);
        }
        // On mount the session effect below owns the first load, with the scope of the address.
        if (this.lastSessionId !== undefined) this.load();
        this.loadRoutingCatalogs(projectId ?? undefined);
      });
    });
    effect(() => {
      const sessionId = this.sessionId();
      untracked(() => {
        if (sessionId === this.lastSessionId) return;
        this.lastSessionId = sessionId;
        this.scope.set(sessionId ? "conversation" : "workspace");
        this.load();
      });
    });
    effect(() => {
      if (!this.creating()) untracked(() => this.divideParent.set(null));
    });
    effect(() => {
      const task = this.selectedTask();
      if (this.selectedId() === this.lastRoutedSelectionId) return;
      this.lastRoutedSelectionId = this.selectedId();
      this.routingAgentId.set(task?.agentProfileId ?? "");
      this.routingWorkflowId.set(task?.workflowId ?? "");
      this.routeStatus.set(null);
      this.routeError.set(null);
      this.menuOpen.set(false);
      this.messageText.set("");
      this.questionText.set("");
      this.questionBusy.set(false);
      this.budgetUsdText.set(this.budgetFieldText(task?.budgetUsd));
      this.budgetTokensText.set(this.budgetFieldText(task?.budgetTokens));
      this.budgetBusy.set(false);
      this.afterMergeValue.set(task?.afterMerge ?? "");
      this.afterMergeBusy.set(false);
      this.pullRequestBusy.set(false);
    });
    effect(() => {
      const task = this.selectedTask();
      untracked(() => {
        if (this.checkLogTaskId !== null && this.checkLogTaskId !== (task?.id ?? null)) this.closeCheckLog();
        this.drawer.open(task);
      });
    });
    effect(() => {
      const id = this.selectedId();
      const loading = this.loading();
      const tasks = this.tasks();
      const hasView = Boolean(this.view());
      untracked(() => {
        if (!id) {
          this.fetchedTask.set(null);
          return;
        }
        if (loading || !hasView) return;
        if (tasks.some((task) => task.id === id)) {
          this.fetchedTask.set(null);
          return;
        }
        this.fetchSelectedTask(id);
      });
    });
    effect(() => {
      const entry = this.conversationEntry();
      if (entry) requestComponent(entry);
    });
    effect(() => {
      const ready = this.toolbarMain()
        .map((entry) => ({ entry, type: componentOf(entry) }))
        .filter(
          (item): item is { entry: BoardToolbarEntry; type: Type<unknown> } =>
            Boolean(item.type)
        );
      const container = this.toolbarHost();
      const scope = this.toolbarScope();
      untracked(() =>
        this.fillToolbar(container, this.toolbarShown, ready, scope)
      );
    });
    effect(() => {
      for (const entry of this.toolbarEntries()) requestComponent(entry);
    });
    effect(() => {
      const opened = this.openedToolbar();
      if (opened && !this.toolbarEntries().includes(opened)) {
        untracked(() => this.openedToolbar.set(null));
      }
    });
    effect(() => {
      const entry = this.openedToolbar();
      const type = entry ? componentOf(entry) : undefined;
      const ready =
        entry && type ? [{ entry, type }] : [];
      const container = this.toolbarPanelHost();
      const scope = this.toolbarScope();
      untracked(() =>
        this.fillToolbar(container, this.toolbarPanelShown, ready, scope)
      );
    });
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
   * @description Build a uid-derived control id.
   * @param {string} key - stable suffix naming the control.
   * @return {string} the unique control id.
   */
  fieldId(key: string): string {
    return `${this.uid()}-${key}`;
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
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

  /** Reads the text of a text-area event. */
  protected textOf(value: unknown): string {
    return this.valueOf(value);
  }

  /**
   * @description Joins theme class strings, dropping the empty entries.
   * @summary Composes a base slot with the keyed tone of its state so the
   * template keeps one `[class]` binding per element.
   * @param {Array<string|null|undefined>} parts - class strings to join.
   * @return {string} the joined class string.
   * @method
   */
  protected compose(...parts: (string | null | undefined)[]): string {
    return parts.filter(Boolean).join(" ");
  }

  /**
   * @description Resolves the keyed theme entry for a visual tone.
   * @summary Returns the recorded classes when the key exists, otherwise an
   * empty string so the element keeps only its base slot.
   * @param {Readonly<Record<string, string>>} record - keyed theme record.
   * @param {string|null|undefined} key - state key selected by the template.
   * @return {string} the tone classes, or an empty string.
   * @method
   */
  protected toneClass(
    record: Readonly<Record<string, string>>,
    key: string | null | undefined
  ): string {
    return (key && record[key]) || "";
  }

  /**
   * @description Computes the card classes of a board task.
   * @summary Composes the card base with the busy and selected modifiers when
   * they apply; the modifier slots repeat the base classes they compose.
   * @param {TaskView} task - the rendered task.
   * @return {string} the card class string.
   * @method
   */
  protected cardClass(task: TaskView): string {
    const busy = this.busy();
    const selected = this.selectedId() === task.id;
    if (busy && selected)
      return `${this.theme.cardBusy} ${this.theme.cardSelected}`;
    if (busy) return this.theme.cardBusy;
    if (selected) return this.theme.cardSelected;
    return this.theme.card;
  }

  /**
   * @description Display title for a board column.
   * @summary A base column (`origin: "core"`) reads its title from the
   * `harness.board.column.<id>` key, falling back to the server title when no
   * translation exists. Any other column takes the title of the answer through
   * `translate.instant`, so a plugin may give a key or plain text.
   * @param {string} id - column id from the board contract.
   * @param {string} fallback - title of the answer.
   * @return {string} the display label.
   * @method
   */
  columnTitle(id: string, fallback: string): string {
    const column = this.columns().find((candidate) => candidate.id === id);
    if (column?.origin === "core") {
      const key = `harness.board.column.${id}`;
      const value = this.translate.instant(key);
      return typeof value === "string" && value && value !== key
        ? value
        : fallback;
    }
    return String(this.translate.instant(fallback));
  }

  /**
   * @description Display title of the first column that holds a status.
   * @param {TaskStatus} status - status of the column.
   * @return {string} the display title, by the `harness.board.column.<status>` key when no column is loaded.
   * @method
   */
  columnTitleFor(status: TaskStatus): string {
    const column = this.columns().find((candidate) => candidate.status === status);
    if (column) return this.columnTitle(column.id, column.title);
    const key = `harness.board.column.${status}`;
    const value = this.translate.instant(key);
    return typeof value === "string" && value && value !== key ? value : status;
  }

  shortId(id: string): string {
    return shortId(id);
  }

  /** Two-letter avatar initials for an agent/workflow/assignee label. */
  initials(label: string): string {
    const words = label
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return "–";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  /** Compact P-code used by the board cards, mirroring the mockups. */
  priorityCode(priority: TaskPriority): string {
    switch (priority) {
      case "critical":
        return "P0";
      case "high":
        return "P1";
      case "medium":
        return "P2";
      default:
        return "P3";
    }
  }

  /** Child tasks of a card in the same board graph. */
  childTasks(task: TaskView): readonly TaskView[] {
    return this.tasks().filter((candidate) => candidate.parentId === task.id);
  }

  subtaskProgress(task: TaskView): SubtaskProgress | null {
    const subtasks = task.subtasks;
    if (!subtasks || subtasks.total <= 0) return null;
    const done = Math.max(0, Math.min(subtasks.done, subtasks.total));
    return {
      done,
      total: subtasks.total,
      percent: Math.round((done / subtasks.total) * 100),
    };
  }

  /** First labels of a card drawn on it, at most three. */
  cardLabels(task: TaskView): readonly string[] {
    return (task.labels ?? []).slice(0, 3);
  }

  /** Text of the badge that counts the labels not drawn; empty when all fit. */
  moreLabels(task: TaskView): string {
    const extra = (task.labels ?? []).length - 3;
    return extra > 0 ? `+${extra}` : "";
  }

  /** Whether the card offers Divide: in backlog or todo, with no agent, no workflow and no subtask. */
  canDivide(task: TaskView): boolean {
    return (
      (task.status === "backlog" || task.status === "todo") &&
      !task.agentProfileId &&
      !task.workflowId &&
      !(task.subtasks?.total ?? 0)
    );
  }

  /**
   * @description Open the new-task window to add a subtask of a card.
   * @param {TaskView} task - the parent card.
   * @param {Event} [event] - the click that stops at the card.
   * @return {void}
   */
  divide(task: TaskView, event?: Event): void {
    event?.stopPropagation();
    if (this.busy()) return;
    this.divideParent.set(task);
    this.creating.set(true);
  }

  /**
   * @description Draws the buttons of another plugin in a container
   * @summary A button is created in the injector of its plugin with the three
   * inputs of the bar. One whose component throws while it is made is left out
   * with one warning in the log, and the rest stays.
   * @param {ViewContainerRef | undefined} container - where the buttons are drawn.
   * @param {ToolbarShown[]} shown - the buttons drawn there now; updated in place.
   * @param {readonly { entry: BoardToolbarEntry; type: Type<unknown> }[]} items - the buttons ready to draw.
   * @param {ToolbarScope} scope - the scope of the board given to every button.
   * @return {void}
   */
  private fillToolbar(
    container: ViewContainerRef | undefined,
    shown: ToolbarShown[],
    items: readonly { entry: BoardToolbarEntry; type: Type<unknown> }[],
    scope: ToolbarScope
  ): void {
    if (!container) return;
    const same =
      shown.length === items.length &&
      shown.every(
        (item, index) =>
          item.entry === items[index].entry && item.type === items[index].type
      );
    if (same) {
      try {
        for (const item of shown) {
          this.setToolbarInputs(item.ref, item.entry, scope);
        }
        return;
      } catch {
        // A button whose inputs no longer fit is rebuilt below and left out there if it still throws.
      }
    }
    for (const item of shown) item.ref.destroy();
    shown.length = 0;
    for (const item of items) {
      const index = container.length;
      try {
        const ref = container.createComponent(item.type, {
          environmentInjector: item.entry.injector ?? this.injector,
        });
        this.setToolbarInputs(ref, item.entry, scope);
        shown.push({ entry: item.entry, type: item.type, ref });
      } catch (error: unknown) {
        if (container.length > index) container.remove(index);
        Logging.for("harness-board").warn(
          `The board button "${item.entry.id}" could not be made: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
  }

  /** Gives a button of another plugin the scope the component declares as inputs. */
  private setToolbarInputs(
    ref: ComponentRef<unknown>,
    entry: BoardToolbarEntry,
    scope: ToolbarScope
  ): void {
    const values: Record<string, string | null> = { ...scope };
    const declared = new Set(
      reflectComponentType(ref.componentType)?.inputs.map(
        (input) => input.templateName
      ) ?? []
    );
    const names = entry.hostInputs ?? Object.keys(values);
    for (const name of names) {
      if (name in values && declared.has(name)) {
        ref.setInput(name, values[name]);
      }
    }
  }

  /** Destroys the buttons of the other plugins that are drawn. */
  private destroyToolbar(): void {
    for (const item of [...this.toolbarShown, ...this.toolbarPanelShown]) {
      item.ref.destroy();
    }
    this.toolbarShown.length = 0;
    this.toolbarPanelShown.length = 0;
  }

  /**
   * @description Opens a button of the menu of the extra ones under the bar
   * @param {IHarnessMenuItem} item - the chosen row.
   * @return {void}
   */
  protected onToolbarMenu(item: IHarnessMenuItem): void {
    this.toolbarMenuOpen.set(false);
    const id = item.id.startsWith("toolbar:")
      ? item.id.slice("toolbar:".length)
      : item.id;
    const entry = this.toolbarExtra().find((candidate) => candidate.id === id);
    if (entry) this.openedToolbar.set(entry);
  }

  /**
   * @description Moves the card that has the focus with Cmd or Ctrl and the arrows
   * @summary Cmd on a Mac and Ctrl elsewhere, with the arrow up moves the card
   * to the column before and the arrow down to the one after, through the same
   * path as a drop. Only a key on a card is taken: at the first and at the last
   * column nothing happens, and the keys of the kanban go on.
   * @param {KeyboardEvent} event - the key pressed in the page.
   * @return {void}
   */
  private handleCardKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const card = target.closest<HTMLElement>("[data-kanban-task-id]");
    if (!card) return;
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } })
        .userAgentData?.platform ??
      navigator.platform ??
      "";
    const isMac = /mac|iphone|ipad/i.test(platform);
    const modifier = isMac ? event.metaKey : event.ctrlKey;
    if (!modifier) return;
    const taskId = card.getAttribute("data-kanban-task-id");
    if (!taskId) return;
    const task = this.tasks().find((candidate) => candidate.id === taskId);
    if (!task) return;
    const columns = this.columns();
    const fromId = this.columnOfTask().get(task.id);
    const fromIndex = columns.findIndex((column) => column.id === fromId);
    if (fromIndex < 0) return;
    const toIndex = fromIndex + (event.key === "ArrowUp" ? -1 : 1);
    if (toIndex < 0 || toIndex >= columns.length) return;
    const from = columns[fromIndex];
    const to = columns[toIndex];
    event.preventDefault();
    event.stopPropagation();
    this.onMoved({
      task,
      fromColumn: from.id,
      toColumn: to.id,
      previousIndex: from.tasks.findIndex((candidate) => candidate.id === task.id),
      currentIndex: to.tasks.length,
    });
  }

  cardMeta(task: TaskView): string {
    const activity = task.activity;
    let line: string;
    if (task.status === "in_progress" && task.startedAt !== undefined) {
      line = String(
        this.translate.instant("harness.board.card.elapsed", {
          time: this.relativeTime(task.startedAt),
        })
      );
    } else if (task.workedMs !== undefined) {
      line = String(
        this.translate.instant("harness.board.card.took", {
          time: this.relativeTime(Date.now() - task.workedMs),
        })
      );
    } else if (task.source !== "local" && !task.runId) {
      line = String(
        this.translate.instant("harness.board.card.imported", {
          time: this.relativeTime(task.createdAt),
        })
      );
    } else if (activity?.state === "tool") {
      line = String(
        this.translate.instant("harness.board.card.tool", {
          tool: activity.tool ?? "",
          n: this.activityMinutes(activity.since),
        })
      );
    } else if (activity?.state === "silent") {
      line = String(
        this.translate.instant("harness.board.card.silent", {
          n: this.activityMinutes(activity.since),
        })
      );
    } else {
      line =
        task.lastActivityAt !== undefined
          ? String(
              this.translate.instant("harness.board.card.activity", {
                time: this.relativeTime(task.lastActivityAt),
              })
            )
          : `${this.translate.instant("harness.board.card.updated")} ${this.relativeTime(task.updatedAt)}`;
    }
    const parts = [line];
    if ((task.comments ?? 0) > 0) {
      parts.push(
        String(
          this.translate.instant("harness.board.card.comments", {
            n: task.comments,
          })
        )
      );
    }
    const attempts = task.attempts ?? 0;
    if (
      attempts > 0 &&
      task.status !== "done" &&
      task.status !== "cancelled"
    ) {
      parts.push(
        this.translate.instant("harness.board.card.attempt", {
          n: Math.min(attempts + 1, 3),
        })
      );
    }
    const subtasks = task.subtasks?.total ?? 0;
    if (subtasks) {
      parts.push(
        `${subtasks} ${this.translate.instant("harness.board.card.subtasks")}`
      );
    }
    return parts.join(" · ");
  }

  /**
   * @description Text of the estimate badge of a card that waits
   * @summary Only a card with a `costEstimate` and no cost of its own shows it.
   * @param {TaskView} task - the card.
   * @return {string} the translated text, or an empty string.
   */
  cardEstimateText(task: TaskView): string {
    const estimate = task.costEstimate;
    if (!estimate || this.costForTask(task)) return "";
    return String(
      this.translate.instant("harness.board.card.estimate", {
        amount: this.formatMoney(estimate.amount, estimate.currency),
      })
    );
  }

  /** Tooltip of the estimate badge: where the number comes from. */
  cardEstimateTitle(): string {
    return String(this.translate.instant("harness.board.card.estimateFrom"));
  }

  /**
   * @description Checks of the standing of a card
   * @summary Only a card in review or done shows them, and only when it has some.
   * @param {TaskView} task - the card.
   * @return {{ passed: number; total: number } | null} the counts, or `null`.
   */
  cardChecks(task: TaskView): { passed: number; total: number } | null {
    if (task.status !== "in_review" && task.status !== "done") return null;
    return task.standing?.checks ?? null;
  }

  /** Text of the checks badge of a card: how many passed of the total. */
  cardChecksText(task: TaskView): string {
    const checks = this.cardChecks(task);
    if (!checks) return "";
    return String(
      this.translate.instant("harness.board.card.checks", {
        passed: checks.passed,
        total: checks.total,
      })
    );
  }

  /** Colour of the checks badge: success when all passed, error otherwise. */
  cardChecksColor(task: TaskView): "success" | "error" {
    const checks = this.cardChecks(task);
    return checks && checks.passed === checks.total ? "success" : "error";
  }

  /**
   * @description Reviews of the standing of a card
   * @summary Only a card in review or done shows them, and only when the last round has verdicts.
   * @param {TaskView} task - the card.
   * @return {{ approved: number; changes: number } | null} the counts, or `null`.
   */
  cardReviews(task: TaskView): { approved: number; changes: number } | null {
    if (task.status !== "in_review" && task.status !== "done") return null;
    const reviews = task.standing?.reviews;
    if (!reviews || reviews.approved + reviews.changes <= 0) return null;
    return reviews;
  }

  /** Text of the reviews badge: changes asked, or reviewed when none was. */
  cardReviewsText(task: TaskView): string {
    const reviews = this.cardReviews(task);
    if (!reviews) return "";
    if (reviews.changes > 0) {
      return String(
        this.translate.instant("harness.board.card.reviewsOpen", {
          n: reviews.changes,
        })
      );
    }
    return String(
      this.translate.instant("harness.board.card.reviewsDone", {
        n: reviews.approved,
      })
    );
  }

  /** Colour of the reviews badge: warning with changes asked, success otherwise. */
  cardReviewsColor(task: TaskView): "warning" | "success" {
    return (this.cardReviews(task)?.changes ?? 0) > 0 ? "warning" : "success";
  }

  /** The state word of the activity of a task, for the card line; null when none. */
  activityKind(task: TaskView): "active" | "tool" | "silent" | null {
    return task.activity?.state ?? null;
  }

  /** Whole minutes from a time, at least one. */
  private activityMinutes(since: number): number {
    return Math.max(1, Math.floor((Date.now() - since) / 60_000));
  }

  /** Whether the note line shows on the card: only while the task runs. */
  noteVisible(task: TaskView): boolean {
    return Boolean(task.note) && task.status === "in_progress";
  }

  /** The last note and its age, in one line, for the card and the drawer. */
  noteText(task: TaskView): string {
    const note = task.note;
    if (!note) return "";
    const text = note.text.replace(/\s+/g, " ").trim();
    return String(
      this.translate.instant("harness.board.card.note", {
        time: this.relativeTime(note.at),
        text,
      })
    );
  }

  /** Whole text of the last note, for the title of the card line. */
  noteTitle(task: TaskView): string {
    return task.note?.text ?? "";
  }

  /** The model of the card badge, when it is not the one of the agent and no reserve shows. */
  cardModelText(task: TaskView): string {
    const model = task.model;
    const agent = task.agentModel;
    if (!model || !agent || task.reserve) return "";
    if (model.provider === agent.provider && model.model === agent.model) {
      return "";
    }
    return String(
      this.translate.instant("harness.board.card.model", {
        model: model.model,
      })
    );
  }

  /** The model line of the drawer and of the conversation window. */
  modelText(task: TaskView): string {
    const model = task.model;
    if (!model) return "";
    const agent = task.agentModel;
    const differs =
      Boolean(agent) &&
      (agent!.provider !== model.provider || agent!.model !== model.model);
    return String(
      this.translate.instant(
        differs ? "harness.board.drawer.modelDiffers" : "harness.board.drawer.model",
        {
          model: model.model,
          ...(differs ? { agent: agent!.model } : {}),
        }
      )
    );
  }

  /** The model line of the conversation window, for the selected task. */
  conversationModelText(): string {
    const task = this.selectedTask();
    return task ? this.modelText(task) : "";
  }

  /** What the task does now and its last note with its age, for the drawer. */
  nowText(task: TaskView): string {
    const parts: string[] = [];
    const activity = task.activity;
    if (activity?.state === "tool") {
      parts.push(
        String(
          this.translate.instant("harness.board.card.tool", {
            tool: activity.tool ?? "",
            n: this.activityMinutes(activity.since),
          })
        )
      );
    } else if (activity?.state === "silent") {
      parts.push(
        String(
          this.translate.instant("harness.board.card.silent", {
            n: this.activityMinutes(activity.since),
          })
        )
      );
    } else if (activity?.state === "active") {
      parts.push(
        String(
          this.translate.instant("harness.board.card.activity", {
            time: this.relativeTime(task.lastActivityAt ?? activity.since),
          })
        )
      );
    }
    if (task.note) parts.push(this.noteText(task));
    return parts.join(" · ");
  }

  /** The reserve model of the turn of the task, or an empty text when none. */
  reserveText(task: TaskView): string {
    const reserve = task.reserve;
    if (!reserve) return "";
    return this.translate.instant("harness.board.card.reserve", {
      model: reserve.model,
    });
  }

  /** The one line under the card that says why it is where it is. */
  reasonText(task: TaskView): string {
    const reason = taskReason(task);
    return reason ? this.translate.instant(reason.key, reason.params) : "";
  }

  relativeTime(value: number): string {
    return relativeTime(value, this.translate);
  }

  formatTime(value: number): string {
    try {
      return new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "—";
    }
  }

  isRunning(task: TaskView): boolean {
    return task.status === "in_progress" && Boolean(this.routeKind(task));
  }

  statusLabel(task: TaskView): string {
    if (task.status === "in_progress") {
      return this.translate.instant(
        this.isRunning(task)
          ? "harness.board.card.running"
          : "harness.board.status.in_progress"
      );
    }
    return this.translate.instant("harness.board.status." + task.status);
  }

  /**
   * @description Badge colour of the state of a task on a board card.
   * @param {TaskView} task - the task.
   * @return {"primary"|"info"|"success"|"error"|"light"} the badge colour of its status.
   */
  statusColor(task: TaskView): "primary" | "info" | "success" | "error" | "light" {
    switch (task.status) {
      case "done":
        return "success";
      case "in_progress":
        return "primary";
      case "blocked":
        return "error";
      case "in_review":
        return "info";
      default:
        return "light";
    }
  }

  /**
   * @description Badge colour of the priority of a task on a board card.
   * @param {TaskPriority} priority - the priority.
   * @return {"error"|"warning"|"primary"|"light"} the badge colour of that priority.
   */
  priorityColor(priority: TaskPriority): "error" | "warning" | "primary" | "light" {
    switch (priority) {
      case "critical":
        return "error";
      case "high":
        return "warning";
      case "medium":
        return "primary";
      default:
        return "light";
    }
  }

  statusGlyph(task: TaskView): string {
    if (task.status === "done") return "✓";
    if (task.status === "in_progress") return "▶";
    if (task.status === "blocked") return "!";
    return "◌";
  }

  drawerChildren(): readonly TaskView[] {
    const task = this.selectedTask();
    return task ? this.childTasks(task) : [];
  }

  /** The agent of the task above the open one, when there is one. */
  underName(task: TaskView): string | undefined {
    if (!task.parentId) return undefined;
    const parent = this.tasks().find((candidate) => candidate.id === task.parentId);
    return parent ? this.routeLabel(parent) : undefined;
  }

  /** Whether the drawer offers to give the card to an agent or a workflow. */
  routeSectionVisible(task: TaskView): boolean {
    return (
      !task.teamId &&
      !this.isRunning(task) &&
      task.status !== "done" &&
      task.status !== "cancelled"
    );
  }

  /** Whether the drawer offers the message to the agent. */
  messageVisible(task: TaskView): boolean {
    return (
      Boolean(task.agentProfileId) &&
      task.status !== "done" &&
      task.status !== "cancelled"
    );
  }

  /**
   * @description Answer the open question with the option marked in the card.
   * @param {{ id: string; option: string }} event - the question row and the marked option.
   * @return {void}
   */
  protected answerQuestion(event: { id: string; option: string }): void {
    this.sendAnswer(event.id, { option: event.option });
  }

  /**
   * @description Send the free answer of the open question.
   * @param {TaskMessageView} row - the open question row.
   * @return {void}
   */
  protected sendQuestionText(row: TaskMessageView): void {
    const text = this.questionText().trim();
    if (!text || this.questionBusy()) return;
    this.sendAnswer(row.id, { text });
  }

  /** Puts the cursor in the free answer field. */
  protected discussQuestion(): void {
    this.questionInput()?.nativeElement.querySelector("textarea")?.focus();
  }

  /** Sends an answer to the question of the open task; a refusal shows the alert and reads the thread again. */
  private sendAnswer(
    questionId: string,
    body: { option?: string; text?: string }
  ): void {
    const task = this.selectedTask();
    if (!task || this.questionBusy()) return;
    this.questionBusy.set(true);
    this.actionError.set(null);
    this.api
      .answerTaskQuestion(task.id, questionId, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.questionBusy.set(false);
          this.questionText.set("");
          this.reload();
          this.drawer.retry();
        },
        error: (error: unknown) => {
          this.questionBusy.set(false);
          this.actionError.set(harnessErrorMessage(error));
          this.drawer.retry();
          this.reload();
        },
      });
  }

  /** Help text of the message to the agent: the held note when the agent is stopped and messages wait. */
  messageHelp(task: TaskView): string {
    const held = task.held ?? 0;
    if (task.stoppedBy === "person" && held > 0) {
      return this.translate.instant("harness.board.drawer.messageHeld", { n: held });
    }
    return this.translate.instant("harness.board.drawer.messageHelp");
  }

  /** Whether the Open conversation button shows: the task has a conversation, and a run needs the window. */
  conversationButtonVisible(task: TaskView): boolean {
    if (!task.sessionId) return false;
    return task.runId ? Boolean(this.conversationEntry()) : true;
  }

  /** Whether the drawer offers the link to the workflow of the task. */
  workflowButtonVisible(task: TaskView): boolean {
    return Boolean(task.workflowId) && isPluginActive("studio.workflows");
  }

  /** Opens the page of the workflow of the task. */
  openWorkflow(task: TaskView): void {
    if (!task.workflowId) return;
    void this.router.navigate(["/studio/workflows", task.workflowId]);
  }

  /** Badge colour of a workflow run or block status. */
  workflowStateColor(
    status: string
  ): "primary" | "warning" | "success" | "error" | "light" {
    if (status === "running") return "primary";
    if (status === "awaiting_human" || status === "paused") return "warning";
    if (status === "succeeded") return "success";
    if (status === "failed" || status === "blocked") return "error";
    return "light";
  }

  /** Text of a block of a workflow run: its kind, its status and its cost when any. */
  workflowBlockLabel(run: WorkflowRunView, block: WorkflowBlockResult): string {
    const kind = this.translate.instant(
      `harness.workflow.palette.${block.kind}.label`
    );
    const status = this.translate.instant(
      `harness.board.workflow.status.${block.status}`
    );
    const cost = run.costByBlock?.[block.nodeId];
    const costText = cost
      ? `${cost.totalCost} ${cost.currency || run.currency}`
      : undefined;
    return [kind, status, costText].filter(Boolean).join(" · ");
  }

  /** Label of an author of the thread: the person, the program, or the name of its agent. */
  authorLabel(author: string): string {
    if (author === "person") {
      return this.translate.instant("harness.board.author.person");
    }
    if (author === "program") {
      return this.translate.instant("harness.board.author.program");
    }
    const profile = this.agentProfiles().find((candidate) => candidate.id === author);
    return profile?.name ?? author;
  }

  /** Review conversation of a verdict row, when its facts name one. */
  reviewSession(row: TaskMessageView): string | undefined {
    if (row.kind !== "verdict") return undefined;
    const session = row.facts?.["sessionId"];
    return typeof session === "string" && session ? session : undefined;
  }

  /** Badge colour of a check result. */
  resultColor(result: string): "success" | "error" | "warning" | "light" {
    if (result === "pass" || result === "approve") return "success";
    if (result === "fail" || result === "timeout") return "error";
    if (result === "changes") return "warning";
    return "light";
  }

  /** Badge colour of a verdict. */
  verdictColor(verdict: string): "success" | "error" | "warning" | "light" {
    if (verdict === "approve") return "success";
    if (verdict === "changes") return "warning";
    if (verdict === "fail" || verdict === "timeout") return "error";
    return "light";
  }

  /** Whether a failed check draws its last lines. */
  failedCheck(check: { result: string; tail?: string }): boolean {
    return (
      (check.result === "fail" || check.result === "timeout") &&
      Boolean(check.tail)
    );
  }

  /** Text of one verdict badge. */
  verdictLabel(verdict: { verdict: string; round: number }): string {
    const key = `harness.board.verdict.${verdict.verdict}`;
    const translated = this.translate.instant(key);
    const label = translated && translated !== key ? translated : verdict.verdict;
    return verdict.round > 0 ? `${label} · ${verdict.round}` : label;
  }

  /** Summary line of a finished task: files, commits, lines added and removed. */
  summaryText(finished: TaskFinished): string {
    const added = finished.files.reduce(
      (sum, file) => sum + (file.added ?? 0),
      0
    );
    const removed = finished.files.reduce(
      (sum, file) => sum + (file.removed ?? 0),
      0
    );
    return this.translate.instant("harness.board.drawer.summary", {
      files: finished.files.length,
      commits: finished.commits,
      added,
      removed,
    });
  }

  /** Files of a finished task shown in the drawer. */
  summaryFiles(finished: TaskFinished): TaskFinished["files"] {
    return finished.files.slice(0, SUMMARY_FILES_SHOWN);
  }

  /** Whether more files of the summary exist than are listed. */
  summaryMore(finished: TaskFinished): boolean {
    return Boolean(finished.filesTruncated) || finished.files.length > SUMMARY_FILES_SHOWN;
  }

  /** Whether the change of a task is too large for its patch to be shown. */
  changeTooLarge(change: { stat?: string; patch?: string; files: string[] }): boolean {
    return Boolean(change.stat) && !change.patch && change.files.length > 0;
  }

  /** Cost rows rolled up for a single task. */
  private taskCost(task: TaskView): TaskCost | null {
    const rows = this.costRows().filter((row) => this.rowForTask(row, task));
    if (!rows.length) return null;
    return rows.reduce<TaskCost>(
      (acc, row) => ({
        input: acc.input + (row.inputTokens ?? 0),
        output: acc.output + (row.outputTokens ?? 0),
        total: acc.total + (row.totalCost ?? 0),
        currency: row.currency || acc.currency,
        priceKnown: acc.priceKnown && row.priceKnown !== false,
      }),
      { input: 0, output: 0, total: 0, currency: "USD", priceKnown: true }
    );
  }

  costForTask(task: TaskView): string {
    const cost = this.taskCost(task);
    if (!cost) return "";
    return this.formatMoney(cost.total, cost.currency);
  }

  /** Whether some call of a task had no known price. */
  taskPriceUnknown(task: TaskView): boolean {
    const cost = this.taskCost(task);
    return Boolean(cost) && !cost!.priceKnown;
  }

  /** About how much is left to spend in the branch of a task, as money in the currency of the projection. */
  leftCostText(left: CostProjection): string {
    return this.formatMoney(left.left ?? 0, left.currency ?? "USD");
  }

  /** Text of the limits of a task: dollars as money, then tokens; empty when none. */
  budgetCapText(task: TaskView): string {
    const parts: string[] = [];
    if (task.budgetUsd !== undefined && task.budgetUsd !== null) {
      parts.push(this.formatMoney(task.budgetUsd, "USD"));
    }
    if (task.budgetTokens !== undefined && task.budgetTokens !== null) {
      parts.push(String(task.budgetTokens));
    }
    return parts.join(" · ");
  }

  /** Percent of the spent share of a task against its caps, the larger one; null with no cap. */
  budgetBarValue(task: TaskView): number | null {
    const hasUsd = task.budgetUsd !== undefined && task.budgetUsd !== null;
    const hasTokens = task.budgetTokens !== undefined && task.budgetTokens !== null;
    if (!hasUsd && !hasTokens) return null;
    const cost = this.taskCost(task);
    const shares: number[] = [];
    if (hasUsd) {
      shares.push(task.budgetUsd! <= 0 ? 1 : (cost?.total ?? 0) / task.budgetUsd!);
    }
    if (hasTokens) {
      const spent = (cost?.input ?? 0) + (cost?.output ?? 0);
      shares.push(task.budgetTokens! <= 0 ? 1 : spent / task.budgetTokens!);
    }
    const share = Math.max(...shares);
    return Math.min(100, Math.max(0, Math.round(share * 100)));
  }

  /** Whether a task ended and its limits are read only. */
  taskEnded(task: TaskView): boolean {
    return task.status === "done" || task.status === "cancelled";
  }

  /** Whether the drawer shows the after-merge choice: a code task with a folder of its own, not ended. */
  afterMergeVisible(task: TaskView): boolean {
    return task.kind === "code" && Boolean(task.worktree) && !this.taskEnded(task);
  }

  /** Line of a finished task that says what was kept after the merge; empty when it kept nothing. */
  folderKeptText(task: TaskView): string {
    if (task.folderKept === "folder") {
      return this.translate.instant("harness.board.folder.kept", {
        path: task.worktree?.path ?? "",
      });
    }
    if (task.folderKept === "branch") {
      return this.translate.instant("harness.board.folder.branchKept", {
        branch: task.worktree?.branch ?? "",
      });
    }
    return "";
  }

  /** Saves the after-merge choice of a task that changed in the drawer; `""` goes back to the setting. */
  saveAfterMerge(task: TaskView, value: string): void {
    if (this.afterMergeBusy()) return;
    this.afterMergeValue.set(value);
    this.afterMergeBusy.set(true);
    this.actionError.set(null);
    this.api
      .updateTask(task.id, {
        afterMerge: value ? (value as NonNullable<UpdateTaskRequest["afterMerge"]>) : null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.afterMergeBusy.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.afterMergeBusy.set(false);
          this.afterMergeValue.set(task.afterMerge ?? "");
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Saves the limits of a task that changed through the task route. */
  saveBudget(task: TaskView): void {
    if (this.budgetBusy() || !this.budgetDirty()) return;
    const patch: UpdateTaskRequest = {};
    const usd = this.budgetNumber(this.budgetUsdText());
    const tokens = this.budgetNumber(this.budgetTokensText());
    if (usd !== (task.budgetUsd ?? null)) patch.budgetUsd = usd;
    if (tokens !== (task.budgetTokens ?? null)) patch.budgetTokens = tokens;
    this.budgetBusy.set(true);
    this.actionError.set(null);
    this.api
      .updateTask(task.id, patch)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.budgetBusy.set(false);
          this.budgetUsdText.set(this.budgetFieldText(updated.budgetUsd));
          this.budgetTokensText.set(this.budgetFieldText(updated.budgetTokens));
          this.reload();
        },
        error: (error: unknown) => {
          this.budgetBusy.set(false);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  private budgetFieldText(value: number | undefined | null): string {
    return value === undefined || value === null ? "" : String(value);
  }

  private budgetNumber(text: string): number | null {
    const trimmed = text.trim();
    if (!trimmed.length) return null;
    const value = Number(trimmed);
    return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
  }

  /** Formats an amount as money in its currency. */
  private formatMoney(total: number, currency: string): string {
    try {
      return new Intl.NumberFormat([], {
        style: "currency",
        currency,
      }).format(total);
    } catch {
      return `${total.toFixed(2)} ${currency}`;
    }
  }

  /** Whether a cost row belongs to a task of the board. */
  private rowForTask(row: HarnessCostRow, task: TaskView): boolean {
    return (
      row.taskId === task.id ||
      (Boolean(task.sessionId) && row.sessionId === task.sessionId) ||
      (Boolean(task.runId) && row.runId === task.runId)
    );
  }

  tokenSummary(task: TaskView): string {
    const cost = this.taskCost(task);
    if (!cost) return "—";
    return `${this.compactTokens(cost.input)} / ${this.compactTokens(cost.output)}`;
  }

  private compactTokens(value: number): string {
    if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
    return String(value);
  }

  /**
   * @description Display text of the open needs of a card.
   * @param {number} n - number of needs that are not done.
   * @return {string} the translated text with the count.
   */
  needsText(n: number): string {
    return this.translate.instant("harness.board.card.needs", { n });
  }

  /**
   * @description For whom or for what a task waits.
   * @param {TaskView} task - the task.
   * @return {string|null} the waiting key of `harness.board.waiting.*`, or `null`.
   */
  waitingKey(task: TaskView): string | null {
    if (task.approvalWaiting) return "approval";
    const waiting = task.waiting;
    if (!waiting) return null;
    if (
      waiting.on === "external" &&
      (waiting.who === "pull-request" || waiting.who === "program")
    ) {
      return "pullRequest";
    }
    if (waiting.who === "person") return "person";
    return waiting.on;
  }

  /**
   * @description Display text of for whom or for what a task waits.
   * @param {TaskView} task - the task.
   * @return {string} the translated waiting text, empty when the task does not wait.
   */
  waitingText(task: TaskView): string {
    const key = this.waitingKey(task);
    return key ? this.translate.instant(`harness.board.waiting.${key}`) : "";
  }

  /**
   * @description Tone of the pull request badge of a card
   * @param {TaskView} task - the card.
   * @return {PullRequestTone | null} the tone, or `null` when the task has no pull request.
   */
  cardPullRequestTone(task: TaskView): PullRequestTone | null {
    if (!task.pullRequest) return null;
    return pullRequestTone(task.pullRequest.number, task.pullRequestNow);
  }

  /**
   * @description Tone of the pull request badge of the drawer, from the view when it was read
   * @summary The view of the drawer answers after "Check now" also before the board reads
   * again; without it the brief of the task is used.
   * @param {TaskView} task - the open task.
   * @return {PullRequestTone | null} the tone, or `null` when the task has no pull request.
   */
  drawerPullRequestTone(task: TaskView): PullRequestTone | null {
    if (!task.pullRequest) return null;
    const view = this.drawer.pullRequest();
    const number = view?.number ?? task.pullRequest.number;
    const brief: TaskPullRequestBrief = view ?? task.pullRequestNow ?? { checks: "none", conflict: false };
    return pullRequestTone(number, brief);
  }

  /**
   * @description Text of a pull request tone in the current language
   * @param {PullRequestTone} tone - badge colour, key and parameters.
   * @return {string} the translated text.
   */
  pullRequestText(tone: PullRequestTone): string {
    return this.translate.instant(tone.key, tone.params);
  }

  /**
   * @description Safe link of the pull request of the open task
   * @param {TaskView} task - the open task.
   * @return {string | null} the address when it is https on the host of the pull request, else `null`.
   */
  pullRequestHref(task: TaskView): string | null {
    const view = this.drawer.pullRequest();
    const url = view?.url ?? task.pullRequest?.url;
    const host = view?.host ?? task.pullRequest?.host ?? "";
    return safePullRequestLink(url, host) ?? null;
  }

  /**
   * @description Safe link of a failed check
   * @param {string | undefined} url - the address of the check.
   * @return {string | null} the address when it is https, else `null`.
   */
  checkHref(url: string | undefined): string | null {
    return safeCheckLink(url) ?? null;
  }

  /**
   * @description When the pull request was read, or why it cannot be read
   * @param {TaskPullRequestView} view - the view of the drawer.
   * @return {string} the translated line.
   */
  pullRequestReadText(view: TaskPullRequestView): string {
    if (view.problem) {
      return this.translate.instant(`harness.board.pr.problem.${view.problem}`);
    }
    if (view.readAt !== undefined) {
      return this.translate.instant("harness.board.pr.readAt", {
        time: relativeTime(view.readAt, this.translate),
      });
    }
    return this.translate.instant("harness.board.pr.never");
  }

  /**
   * @description Who kept a row of the pull request for the person
   * @param {{ from?: string }} row - the kept row.
   * @return {string} the translated line.
   */
  keptFromText(row: { from?: string }): string {
    return row.from
      ? this.translate.instant("harness.board.pr.keptFrom", { name: row.from })
      : this.translate.instant("harness.board.pr.keptProgram");
  }

  /**
   * @description Count of kept rows older than the ones the drawer lists, when there are any
   * @param {TaskPullRequestView} view - the view of the drawer.
   * @return {number} how many older rows exist.
   */
  keptMoreCount(view: TaskPullRequestView): number {
    return Math.max(0, view.unsentTotal - view.unsent.length);
  }

  /**
   * @description Record the scope chosen in the board scope select.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onScopePick(value: unknown): void {
    const picked = this.valueOf(value);
    this.scope.set(
      picked === "project" ? "project" : picked === "conversation" ? "conversation" : "workspace"
    );
    this.load(false);
  }

  /**
   * @description Record the agent chosen in the bar filter, put it in the address and read the board.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onAgentFilterPick(value: unknown): void {
    this.applyBarFilter("agent", value, (picked) => this.agentFilter.set(picked));
  }

  /**
   * @description Record the source chosen in the bar filter, put it in the address and read the board.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onSourceFilterPick(value: unknown): void {
    this.applyBarFilter("source", value, (picked) => this.sourceFilter.set(picked));
  }

  /**
   * @description Record the label chosen in the bar filter, put it in the address and read the board.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onLabelFilterPick(value: unknown): void {
    this.applyBarFilter("label", value, (picked) => this.labelFilter.set(picked));
  }

  /**
   * @description Record the shown chosen in the bar, put it in the address and read the board.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onShownPick(value: unknown): void {
    const picked = this.valueOf(value) === "putAway" ? "putAway" : "onBoard";
    this.cancelTextTimer();
    this.shown.set(picked);
    this.navigateQuery({ shown: picked === "putAway" ? "putAway" : null });
    this.load(false);
  }

  /**
   * @description Record the text typed in the bar, and send it 250 ms after the last key.
   * @param {unknown} value - the library input event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onTextFilterInput(value: unknown): void {
    this.textFilter.set(this.valueOf(value));
    this.cancelTextTimer();
    this.navigateQuery({ q: this.textFilter().trim() || null });
    this.textTimer = setTimeout(() => {
      this.textTimer = null;
      this.load(false);
    }, TEXT_FILTER_DELAY);
  }

  /** Clears every filter of the bar, puts it in the address and reads the board. */
  clearFilters(): void {
    this.cancelTextTimer();
    this.agentFilter.set("");
    this.sourceFilter.set("");
    this.labelFilter.set("");
    this.textFilter.set("");
    this.navigateQuery({ agent: null, source: null, label: null, q: null });
    this.load(false);
  }

  private applyBarFilter(
    param: string,
    value: unknown,
    set: (picked: string) => void
  ): void {
    this.cancelTextTimer();
    const picked = this.valueOf(value);
    set(picked);
    this.navigateQuery({ [param]: picked || null });
    this.load(false);
  }

  private cancelTextTimer(): boolean {
    if (this.textTimer === null) return false;
    clearTimeout(this.textTimer);
    this.textTimer = null;
    return true;
  }

  private navigateQuery(queryParams: Record<string, string | null>): void {
    void Promise.resolve(
      this.router.navigate([], {
        queryParams,
        queryParamsHandling: "merge",
        replaceUrl: true,
      })
    ).catch(() => undefined);
  }

  /** Reads the filters and the selected task from the address; true when a filter changed. */
  private applyAddress(params: { get(key: string): string | null } | null): boolean {
    if (!params) return false;
    const agent = params.get("agent") ?? "";
    const source = params.get("source") ?? "";
    const label = params.get("label") ?? "";
    const q = params.get("q") ?? "";
    const shown = params.get("shown") === "putAway" ? "putAway" : "onBoard";
    const task = params.get("task");
    const qChanged = q !== this.textFilter().trim();
    const changed =
      agent !== this.agentFilter() ||
      source !== this.sourceFilter() ||
      label !== this.labelFilter() ||
      qChanged ||
      shown !== this.shown();
    if (changed) {
      this.agentFilter.set(agent);
      this.sourceFilter.set(source);
      this.labelFilter.set(label);
      if (qChanged) this.textFilter.set(q);
      this.shown.set(shown);
    }
    if (task) this.selectedId.set(task);
    return changed;
  }

  /** Scope parameters of the board reads and of the archive request. */
  private scopeParams(): Partial<Pick<BoardQuery, "projectId" | "workspaceId" | "sessionId">> {
    const scope = this.scope();
    if (scope === "project") {
      return this.knownProjectId() ? { projectId: this.knownProjectId() } : {};
    }
    if (scope === "conversation") {
      return this.sessionId() ? { sessionId: this.sessionId() } : {};
    }
    return this.workspaceId() ? { workspaceId: this.workspaceId() } : {};
  }

  /** Query of a board read with the scope, the filters and, when kept, the cards on screen. */
  private boardQuery(preserve: boolean): BoardQuery {
    const query: BoardQuery = { ...this.scopeParams() };
    const agent = this.agentFilter();
    if (agent) query.agentId = agent;
    const source = this.sourceFilter();
    if (source) query.source = source;
    const label = this.labelFilter();
    if (label) query.label = label;
    const text = this.textFilter().trim();
    if (text) query.text = text;
    if (this.shown() === "putAway") query.archived = true;
    if (preserve) {
      const counts = this.columns().map((column) => column.tasks.length);
      const largest = counts.length ? Math.max(...counts) : 0;
      if (largest > 0) query.limit = Math.min(MAX_PAGE_SIZE, largest);
    }
    return query;
  }

  reload(): void {
    this.load();
  }

  /**
   * @description Read the board for the current scope and filters without dropping the columns already shown.
   * @summary Keeps on screen as many cards of each column as it had; an update answers with the filters and
   * the largest count, up to 200, and columns that had more ask their next page. Answers and errors of an
   * older read that arrive late are dropped.
   * @param {boolean} [preserve] - keep the cards on screen; false reads a fresh page of each column.
   * @return {void}
   */
  load(preserve = true): void {
    if (!this.view()) this.loading.set(true);
    this.error.set(null);
    this.loadCosts();
    const request = ++this.request;
    const scope = this.scope();
    const previous = new Map<string, number>(
      preserve ? this.columns().map((column) => [column.id, column.tasks.length]) : []
    );
    const query = this.boardQuery(preserve);
    this.api
      .board(query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          if (request !== this.request) return;
          this.view.set(view);
          if (scope === "workspace" || scope === "conversation") {
            const first = view.columns
              .flatMap((column) => column.tasks)
              .find((task) => task.projectId);
            this.knownProjectId.set(first?.projectId ?? null);
          }
          this.loading.set(false);
          if (previous.size) void this.restoreShown(request, previous, query);
        },
        error: (error: unknown) => {
          if (request !== this.request) return;
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  private async restoreShown(
    request: number,
    previous: Map<string, number>,
    query: BoardQuery
  ): Promise<void> {
    const base: BoardQuery = { ...query };
    delete base.limit;
    for (const [columnId, target] of previous) {
      while (this.request === request) {
        const column = this.columns().find((candidate) => candidate.id === columnId);
        if (!column || column.tasks.length >= target || column.tasks.length >= column.total) {
          break;
        }
        const page = Math.floor(column.tasks.length / PAGE_SIZE) + 1;
        let result: BoardColumnTasks;
        try {
          result = await firstValueFrom(
            this.api.boardColumnTasks(columnId, { ...base, page, limit: PAGE_SIZE })
          );
        } catch {
          return;
        }
        if (this.request !== request) return;
        const before = this.columns().find((candidate) => candidate.id === columnId)?.tasks.length ?? 0;
        this.mergeColumn(columnId, result.tasks, result.total);
        const after = this.columns().find((candidate) => candidate.id === columnId)?.tasks.length ?? 0;
        if (after === before) break;
      }
    }
  }

  /** Total of a column before the cut of the page. */
  columnTotal(columnId: string): number {
    return this.columns().find((column) => column.id === columnId)?.total ?? 0;
  }

  /** Cards of a column on screen. */
  columnShown(columnId: string): number {
    return this.columns().find((column) => column.id === columnId)?.tasks.length ?? 0;
  }

  /** Whether a column has more cards than the ones on screen. */
  columnHasMore(columnId: string): boolean {
    const column = this.columns().find((candidate) => candidate.id === columnId);
    return Boolean(column) && column!.total > column!.tasks.length;
  }

  /**
   * @description Read the next page of a column and join its cards by id.
   * @param {string} columnId - the column id.
   * @return {void}
   */
  showMore(columnId: string): void {
    if (this.moreBusy()) return;
    const column = this.columns().find((candidate) => candidate.id === columnId);
    if (!column) return;
    const page = Math.floor(column.tasks.length / PAGE_SIZE) + 1;
    const base = this.boardQuery(false);
    this.moreBusy.set(columnId);
    this.api
      .boardColumnTasks(columnId, { ...base, page, limit: PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.moreBusy.set(null);
          this.mergeColumn(columnId, result.tasks, result.total);
        },
        error: (error: unknown) => {
          this.moreBusy.set(null);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  private mergeColumn(columnId: string, tasks: readonly TaskView[], total: number): void {
    this.view.update((view) => {
      if (!view) return view;
      return {
        ...view,
        columns: view.columns.map((column) => {
          if (column.id !== columnId) return column;
          const seen = new Set(column.tasks.map((task) => task.id));
          const joined = [
            ...column.tasks,
            ...tasks.filter((task) => !seen.has(task.id)),
          ];
          return { ...column, tasks: joined, total };
        }),
      };
    });
  }

  /** Reads a selected task that is not among the cards on screen, once for each id. */
  private fetchSelectedTask(id: string): void {
    if (this.requestedTaskIds.has(id)) return;
    this.requestedTaskIds.add(id);
    this.api
      .task(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (task) => {
          if (this.selectedId() === id) {
            this.fetchedTask.set(task);
            this.actionError.set(null);
          }
        },
        error: (error: unknown) => {
          const status = (error as { status?: number } | null)?.status;
          if (status === 404) {
            this.actionError.set(this.translate.instant("harness.board.taskGone"));
            if (this.selectedId() === id) this.selectedId.set(null);
            this.fetchedTask.set(null);
            this.navigateQuery({ task: null });
            return;
          }
          this.requestedTaskIds.delete(id);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  private loadCosts(): void {
    if (typeof this.api.aiCostRows !== "function") {
      this.costRows.set([]);
      return;
    }
    this.api
      .aiCostRows()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => this.costRows.set(rows ?? []),
        error: () => this.costRows.set([]),
      });
  }

  private loadRoutingCatalogs(projectId?: string): void {
    this.api
      .agents()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (agents) => this.agentProfiles.set(agents ?? []),
        error: () => this.agentProfiles.set([]),
      });
    this.api
      .workflows(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workflows) => this.workflows.set(workflows ?? []),
        error: () => this.workflows.set([]),
      });
  }

  /**
   * @description Display label for a task's current assignee.
   * @summary Resolves the routed agent or workflow name, falling back to the
   * legacy free-text assignee and then to the "unassigned" label.
   * @param {TaskView} task - the task to describe.
   * @return {string} the display label.
   * @method
   */
  routeLabel(task: TaskView): string {
    if (task.agentProfileId) {
      const agent = this.agentProfiles().find(
        (candidate) => candidate.id === task.agentProfileId
      );
      return agent?.name ?? task.agentProfileId;
    }
    if (task.workflowId) {
      const workflow = this.workflows().find(
        (candidate) => candidate.id === task.workflowId
      );
      return workflow?.name ?? task.workflowId;
    }
    return (
      task.assignee || this.translate.instant("harness.board.drawer.unassigned")
    );
  }

  /** Route kind shown as a chip in the drawer, or `null` when unassigned. */
  routeKind(task: TaskView): "agent" | "workflow" | "chat" | null {
    if (task.agentProfileId) return "agent";
    if (task.workflowId) return "workflow";
    if (task.sessionId) return "chat";
    return null;
  }

  /**
   * @description Record the agent chosen in the drawer agent select.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onAgentPick(value: unknown): void {
    this.routingAgentId.set(this.valueOf(value));
  }

  /**
   * @description Record the workflow chosen in the drawer workflow select.
   * @param {unknown} value - the library select event detail (`{ value }`) or bare value.
   * @return {void}
   */
  onWorkflowPick(value: unknown): void {
    this.routingWorkflowId.set(this.valueOf(value));
  }

  /** Route the task to the selected agent and start (or reuse) its run. */
  routeWithAgent(task: TaskView): void {
    const agentProfileId = this.routingAgentId();
    if (this.routeBusy() || !agentProfileId) return;
    this.submitRoute(task, { target: "agent", agentProfileId }, (result) => {
      this.routeStatus.set(
        this.translate.instant("harness.board.route.agentDone", {
          name: this.routeLabel(result.route),
          status: result.runStatus ?? result.status,
        })
      );
      this.reload();
    });
  }

  /** Route the task to the selected workflow and start (or reuse) its run. */
  routeWithWorkflow(task: TaskView): void {
    const workflowId = this.routingWorkflowId();
    if (this.routeBusy() || !workflowId) return;
    this.submitRoute(task, { target: "workflow", workflowId }, (result) => {
      this.routeStatus.set(
        this.translate.instant("harness.board.route.workflowDone", {
          name: this.routeLabel(result.route),
          status: result.runStatus ?? result.status,
        })
      );
      this.reload();
    });
  }

  /**
   * @description Open (or create) the conversation linked to a task.
   * @summary Routes the task to the `chat` target, then navigates to the created
   * or reused session so the page shows the task-context-seeded conversation.
   * @param {TaskView} task - the task to discuss.
   * @return {void}
   * @method
   */
  chatAboutTask(task: TaskView): void {
    if (this.routeBusy()) return;
    this.submitRoute(task, { target: "chat", title: `Task: ${task.title}` }, (result) => {
      if (!result.sessionId) {
        this.routeError.set(this.translate.instant("harness.board.route.noSession"));
        return;
      }
      if (!this.openInWorkspace(task, result.sessionId)) return;
      this.routeStatus.set(this.translate.instant("harness.board.route.chatDone"));
    });
  }

  /** Sends one route request; a `401` asks for the shared approval question and repeats it. */
  private submitRoute(
    task: TaskView,
    body: { target: "agent" | "workflow" | "chat" } & Record<string, unknown>,
    onSuccess: (result: TaskRouteView) => void
  ): void {
    this.routeBusy.set(true);
    this.routeStatus.set(null);
    this.routeError.set(null);
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token
        ? this.api.routeTask(task.id, body as never, approval)
        : this.api.routeTask(task.id, body as never);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.routeBusy.set(false);
        onSuccess(result);
      },
      error: (error: unknown) => {
        this.routeBusy.set(false);
        this.routeError.set(harnessErrorMessage(error));
        void this.approval.request(
          error,
          () => firstValueFrom(this.api.approvalAccess()),
          () => this.submitRoute(task, body, onSuccess)
        );
      },
    });
  }

  /**
   * @description Opens the conversation of a task
   * @summary With a run the conversation has a hidden workspace and no page, so
   * the drawer opens the read-only window; without one it goes to the Workspace.
   * @param {TaskView} task - the task.
   * @return {void}
   */
  openConversation(task: TaskView): void {
    if (!task.sessionId) return;
    if (task.runId) {
      this.openWindow(task.sessionId);
      return;
    }
    this.openSession(task);
  }

  /** Navigate to the conversation already linked to a task. */
  openSession(task: TaskView): void {
    if (!task.sessionId) return;
    this.openInWorkspace(task, task.sessionId);
  }

  /**
   * @description Opens the read-only conversation window of a review
   * @param {string} sessionId - conversation of the review.
   * @return {void}
   */
  openReview(sessionId: string): void {
    if (!sessionId) return;
    this.openWindow(sessionId);
  }

  /** Opens the read-only conversation window for a conversation. */
  private openWindow(sessionId: string): void {
    this.conversationSessionId.set(sessionId);
    this.conversationOpen.set(true);
  }

  /** Closes the read-only conversation window. */
  closeConversation(): void {
    this.conversationOpen.set(false);
    this.conversationSessionId.set(null);
  }

  /** Opens a conversation of a task in the Workspace page; false when the task names no workspace. */
  private openInWorkspace(task: TaskView, sessionId: string): boolean {
    const workspace = task.workspaceId ?? this.workspaceId();
    if (!workspace) {
      this.routeError.set(this.translate.instant("harness.board.route.noWorkspace"));
      return false;
    }
    void this.router.navigate(["/workspace", workspace], {
      queryParams: { sessionId },
    });
    return true;
  }

  /** Clear every routing link on a task without cancelling the run/session. */
  clearRoute(task: TaskView): void {
    if (this.routeBusy()) return;
    this.routeBusy.set(true);
    this.routeStatus.set(null);
    this.routeError.set(null);
    this.api
      .unrouteTask(task.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.routeBusy.set(false);
          this.routingAgentId.set("");
          this.routingWorkflowId.set("");
          this.routeStatus.set(
            this.translate.instant("harness.board.route.cleared")
          );
          this.reload();
        },
        error: (error: unknown) => {
          this.routeBusy.set(false);
          this.routeError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Open the checks window of a task and read its checks.
   * @param {TaskView} task - the task of the card.
   * @return {void}
   */
  openChecks(task: TaskView): void {
    this.checksTaskId.set(task.id);
    this.checksView.set(null);
    this.checksError.set(null);
    this.checksOpen.set(true);
    this.loadChecks();
  }

  /**
   * @description Read the checks of the folder of the task in the window.
   * @param {boolean} keepError - keep the alert of the last failure while reading again.
   * @return {void}
   */
  loadChecks(keepError = false): void {
    const taskId = this.checksTaskId();
    if (!taskId) return;
    this.checksLoading.set(true);
    if (!keepError) this.checksError.set(null);
    this.api
      .taskChecks(taskId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.checksView.set(view);
          this.checksLoading.set(false);
        },
        error: (error: unknown) => {
          this.checksLoading.set(false);
          this.checksError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Close the checks window. */
  closeChecks(): void {
    if (this.checksApproving()) return;
    this.checksOpen.set(false);
    this.checksTaskId.set(null);
    this.checksView.set(null);
    this.checksError.set(null);
  }

  /**
   * @description Opens the window with the whole log of one check of the open task
   * @summary A run no longer kept (`404`) shows the last lines of the thread row and says the whole log is gone;
   * another failure goes to the alert of the page.
   * @param {TaskEvidenceCheck} check - the check of the evidence; it must have its `run`.
   * @return {void}
   */
  openCheckLog(check: TaskEvidenceCheck): void {
    const run = check.run;
    const task = this.selectedTask();
    if (!run || !task) return;
    this.actionError.set(null);
    this.checkLogBusy.set(run);
    this.checkLogTaskId = task.id;
    const seq = ++this.checkLogRequest;
    this.drawer
      .checkLog(run)
      .then((answer) => {
        if (seq !== this.checkLogRequest || this.selectedId() !== task.id) return;
        this.checkLogBusy.set(null);
        this.checkLogHeading.set(this.translate.instant("harness.board.checks.log", { name: check.name }));
        this.checkLogPath.set(answer.cut ? this.translate.instant("harness.board.checks.logCut") : undefined);
        this.checkLogContent.set(answer.log ? answer.log : this.translate.instant("harness.board.checks.logEmpty"));
        this.checkLogOpen.set(true);
      })
      .catch((error: unknown) => {
        if (seq !== this.checkLogRequest || this.selectedId() !== task.id) return;
        this.checkLogBusy.set(null);
        if (statusOf(error) === 404) {
          this.checkLogHeading.set(this.translate.instant("harness.board.checks.log", { name: check.name }));
          this.checkLogPath.set(this.translate.instant("harness.board.checks.logGone"));
          this.checkLogContent.set(check.tail ?? "");
          this.checkLogOpen.set(true);
          return;
        }
        this.actionError.set(harnessErrorMessage(error));
      });
  }

  /** Closes the log window and drops an answer still on its way. */
  closeCheckLog(): void {
    this.checkLogRequest += 1;
    this.checkLogOpen.set(false);
    this.checkLogBusy.set(null);
    this.checkLogTaskId = null;
  }

  /**
   * @description Approve the checks file of the task and run the checks again.
   * @summary A `409` reads the file again and keeps the reason in the alert; a
   * credential configured asks through the shared approval question.
   * @return {void}
   */
  approveChecks(): void {
    const taskId = this.checksTaskId();
    const file = this.checksFile();
    if (!taskId || !file || file.error || this.checksApproving()) return;
    this.checksApproving.set(true);
    this.checksError.set(null);
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token
        ? this.api.approveTaskChecks(taskId, file.hash, approval)
        : this.api.approveTaskChecks(taskId, file.hash);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.checksApproving.set(false);
        this.checksOpen.set(false);
        this.checksTaskId.set(null);
        this.reload();
      },
      error: (error: unknown) => {
        this.checksApproving.set(false);
        this.checksError.set(harnessErrorMessage(error));
        const status = (error as { status?: number } | null)?.status;
        if (status === 409) this.loadChecks(true);
        void this.approval.request(
          error,
          () => firstValueFrom(this.api.approvalAccess()),
          () => this.approveChecks()
        );
      },
    });
  }

  newTask(): void {
    if (this.busy()) return;
    this.divideParent.set(null);
    this.creating.set(true);
  }

  /** Reads the board after the task was created; keeps the window open while adding subtasks. */
  onCreated(): void {
    if (!this.divideParent()) this.creating.set(false);
    this.reload();
  }

  /**
   * @description Trigger source intake for the board page's active project.
   * @summary Calls {@link HarnessUiApi.boardIntake} with the current
   * `projectId()` (or `undefined` when the page is not project-scoped), says how
   * many tickets were left out, then reloads the board on success. Guards
   * concurrent actions via `busy()` and surfaces failures through `actionError`.
   * @param {string} sourceId - identifier of the board source to import from.
   * @return {void}
   * @method
   */
  sync(sourceId: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.api
      .boardIntake(sourceId, this.projectId() ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.ownSync = true;
          const leftOut = result.refused?.length ?? result.skipped ?? 0;
          if (leftOut > 0) {
            this.actionError.set(
              this.translate.instant("harness.board.sources.refused", { n: leftOut })
            );
          }
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.ownSync = false;
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Reads the settings of the board sources of the project. */
  private loadSourceSettings(projectId: string | null | undefined): void {
    this.api
      .boardSourceSettings(projectId ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => this.sourceSettings.set(rows ?? []),
        error: () => undefined,
      });
  }

  /** Leads to the settings of the board sources. */
  connectSource(): void {
    void this.router.navigateByUrl("/settings/board-sources");
  }

  /** Runs the chosen row of the Sync menu. */
  protected onSyncMenu(item: IHarnessMenuItem): void {
    this.syncMenuOpen.set(false);
    if (item.id === "links") {
      this.openLinks();
      return;
    }
    if (item.id === "sync") {
      const first = this.connectedSources()[0];
      if (first) this.sync(first.sourceId);
      return;
    }
    if (item.id.startsWith("sync:")) this.sync(item.id.slice("sync:".length));
  }

  /** Opens the window of Bring by address. */
  openLinks(): void {
    this.linksText.set("");
    this.linksRefused.set([]);
    this.linksError.set("");
    this.linksBusy.set(false);
    this.linksOpen.set(true);
  }

  /** Closes the window of Bring by address. */
  closeLinks(): void {
    if (this.linksBusy()) return;
    this.linksOpen.set(false);
    this.linksText.set("");
    this.linksRefused.set([]);
    this.linksError.set("");
  }

  /**
   * @description Brings the addresses typed as cards
   * @summary One address in each line. When all enter the window closes; else it
   * stays and lists what was refused, and the addresses that entered leave the text.
   * @return {void}
   */
  bringLinks(): void {
    const addresses = this.linksText()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!addresses.length || this.linksBusy()) return;
    this.linksBusy.set(true);
    this.linksError.set("");
    this.linksRefused.set([]);
    const projectId = this.projectId();
    const workspaceId = this.workspaceId();
    const body = {
      links: addresses,
      ...(projectId ? { projectId } : {}),
      ...(!projectId && workspaceId ? { workspaceId } : {}),
    };
    this.api
      .boardLinks(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.linksBusy.set(false);
          const refused = result.refused ?? [];
          if (!refused.length) {
            this.linksOpen.set(false);
            this.linksText.set("");
            this.linksRefused.set([]);
          } else {
            this.linksRefused.set(refused);
            this.linksText.set(refused.map((row) => row.link).join("\n"));
          }
          this.reload();
        },
        error: (error: unknown) => {
          this.linksBusy.set(false);
          this.linksError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Move a task to a status; to In progress it starts its agent through the flow.
   * @param {TaskView} task - the task.
   * @param {TaskStatus} status - the target status.
   * @return {void}
   */
  transition(task: TaskView, status: TaskStatus): void {
    if (status === "in_progress") {
      this.requestStart(task);
      return;
    }
    this.writeTask(() => this.api.transitionTask(task.id, status));
  }

  /**
   * @description Run the drawer action chosen for a task.
   * @param {TaskView} task - the task.
   * @param {TaskAction | TransitionAction} action - the action to run.
   * @return {void}
   */
  runAction(task: TaskView, action: TaskAction | TransitionAction): void {
    if (action.kind === "approve") {
      this.writeTask(() => this.api.approveTask(task.id));
      return;
    }
    if (action.kind === "retry") {
      this.requestRetry(task);
      return;
    }
    if (action.kind === "stop") {
      this.writeTask(() => this.api.stopTask(task.id));
      return;
    }
    if (action.kind === "review") {
      this.requestWithApproval(task, (approval) =>
        approval ? this.api.reviewTask(task.id, approval) : this.api.reviewTask(task.id)
      );
      return;
    }
    if (action.kind === "changes") {
      this.openChanges();
      return;
    }
    if (action.kind === "cancel") {
      void this.askCancel(task);
      return;
    }
    if (action.kind === "removeFolder") {
      this.writeTask(() => this.api.removeTaskFolder(task.id));
      return;
    }
    if (action.status) this.transition(task, action.status);
  }

  /**
   * @description Run a row chosen in the actions menu
   * @param {IHarnessMenuItem} item - the chosen row.
   * @return {void}
   */
  onMenuSelect(item: IHarnessMenuItem): void {
    const task = this.selectedTask();
    if (!task) return;
    if (item.id === "route-chat") {
      this.chatAboutTask(task);
      return;
    }
    if (item.id === "route-clear") {
      this.clearRoute(task);
      return;
    }
    if (item.id.startsWith("action-")) {
      const name = item.id.slice("action-".length);
      const action = this.actions().menu.find((entry) => entry.name === name);
      if (action) this.runAction(task, action);
    }
  }

  /** Opens the "What has to change?" window. */
  openChanges(): void {
    this.changesText.set("");
    this.changesOpen.set(true);
  }

  /** Closes the "What has to change?" window. */
  closeChanges(): void {
    if (this.changesBusy()) return;
    this.changesOpen.set(false);
    this.changesText.set("");
  }

  /** Sends the text asked as changes of the open task. */
  sendChanges(): void {
    const task = this.selectedTask();
    const text = this.changesText().trim();
    if (!task || !text || this.changesBusy()) return;
    this.changesBusy.set(true);
    this.actionError.set(null);
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token
        ? this.api.requestTaskChanges(task.id, text, approval)
        : this.api.requestTaskChanges(task.id, text);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.changesBusy.set(false);
        this.changesOpen.set(false);
        this.changesText.set("");
        this.reload();
      },
      error: (error: unknown) => {
        this.changesBusy.set(false);
        this.actionError.set(harnessErrorMessage(error));
        this.reload();
        void this.approval.request(
          error,
          () => firstValueFrom(this.api.approvalAccess()),
          () => this.sendChanges()
        );
      },
    });
  }

  /** Sends the written message to the agent of the open task. */
  sendMessage(task: TaskView): void {
    const text = this.messageText().trim();
    if (!text || this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.api
      .messageTask(task.id, text)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.messageText.set("");
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.actionError.set(harnessErrorMessage(error));
          this.reload();
        },
      });
  }

  /**
   * @description Whether an agent holds the task; the pull request section only shows then
   * @param {TaskView} task - the task.
   * @return {boolean} true while a holder is set.
   */
  agentWorking(task: TaskView): boolean {
    return Boolean(task.holder);
  }

  /**
   * @description Sends one row kept for the person to who works on the task
   * @summary Goes by `requestWithApproval`: the credential is asked only when
   * the server answers `401`. The board reads again after the order.
   * @param {TaskView} task - the task.
   * @param {{ id: string }} row - the kept row.
   * @return {void}
   */
  sendKeptRow(task: TaskView, row: { id: string }): void {
    if (this.pullRequestBusy() || this.agentWorking(task)) return;
    this.requestWithApproval(task, (approval) =>
      approval
        ? this.api.sendTaskPullRequest(task.id, [row.id], approval)
        : this.api.sendTaskPullRequest(task.id, [row.id])
    );
  }

  /**
   * @description Reads the pull request of the task now and draws its answer
   * @param {TaskView} task - the task.
   * @return {void}
   */
  checkPullRequest(task: TaskView): void {
    if (this.pullRequestBusy() || this.agentWorking(task)) return;
    this.pullRequestBusy.set(true);
    this.actionError.set(null);
    this.api
      .checkTaskPullRequest(task.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.pullRequestBusy.set(false);
          this.drawer.setPullRequest(task.id, view);
          this.reload();
        },
        error: (error: unknown) => {
          this.pullRequestBusy.set(false);
          this.actionError.set(harnessErrorMessage(error));
          this.reload();
        },
      });
  }

  /**
   * @description Asks before finishing the task without waiting for its pull request
   * @param {TaskView} task - the task.
   * @return {Promise<void>}
   */
  async finishPullRequest(task: TaskView): Promise<void> {
    if (this.pullRequestBusy() || this.agentWorking(task)) return;
    if (!(await this.confirmPullRequestFinish(this.translate, this.injector))) return;
    this.pullRequestBusy.set(true);
    this.actionError.set(null);
    this.api
      .finishTaskPullRequest(task.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.pullRequestBusy.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.pullRequestBusy.set(false);
          this.actionError.set(harnessErrorMessage(error));
          this.reload();
        },
      });
  }

  /**
   * @description Ask before cancelling a task, then cancel it.
   * @param {TaskView} task - the task.
   * @return {Promise<void>}
   */
  async askCancel(task: TaskView): Promise<void> {
    if (this.busy()) return;
    if (!(await this.confirmBoard(this.translate, this.injector))) return;
    this.writeTask(() => this.api.cancelTask(task.id));
  }

  /** Starts a task through the flow, asking for approval when the server asks for it. */
  private requestStart(task: TaskView): void {
    this.requestWithApproval(task, (approval) =>
      approval ? this.api.startTask(task.id, approval) : this.api.startTask(task.id)
    );
  }

  /** Tries a task again through the flow, asking for approval when the server asks for it. */
  private requestRetry(task: TaskView): void {
    this.requestWithApproval(task, (approval) =>
      approval ? this.api.retryTask(task.id, approval) : this.api.retryTask(task.id)
    );
  }

  /** Sends one flow action and asks for the approval credential when the server refuses with 401. */
  private requestWithApproval(
    task: TaskView,
    run: (approval?: HarnessApprovalHeaders) => Observable<unknown>,
    done?: () => void
  ): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    const approval = this.approval.headers();
    const request =
      approval.pin || approval.token ? run(approval) : run();
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        done?.();
        this.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.actionError.set(harnessErrorMessage(error));
        this.reload();
        void this.approval.request(
          error,
          () => firstValueFrom(this.api.approvalAccess()),
          () => this.requestWithApproval(task, run, done)
        );
      },
    });
  }

  /** Sends one task write and reloads the board on the answer. */
  private writeTask(run: () => Observable<unknown>): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    run()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.actionError.set(harnessErrorMessage(error));
          this.reload();
        },
      });
  }

  /**
   * @description Send the move of a card to the column it was dropped in.
   * @summary The column is named, never the status. A column that holds
   * `cancelled` asks first with the Cancel task question; No reloads and
   * stops. The move asks for the approval credential when the server refuses
   * with `401`.
   * @param {TaskMoveEvent<TaskView>} event - the move emitted by the kanban.
   * @return {void}
   */
  onMoved(event: TaskMoveEvent<TaskView>): void {
    if (this.shown() === "putAway") {
      this.reload();
      return;
    }
    const column = this.columns().find(
      (candidate) => candidate.id === event.toColumn
    );
    if (!column) {
      this.reload();
      return;
    }
    if (column.status === "cancelled") {
      void this.confirmCancelledMove(event.task, column);
      return;
    }
    this.moveTaskToColumn(event.task, column);
  }

  /** Asks before moving a card to a column that cancels, then sends the column. */
  private async confirmCancelledMove(
    task: TaskView,
    column: BoardColumnView
  ): Promise<void> {
    if (!(await this.confirmBoard(this.translate, this.injector))) {
      this.reload();
      return;
    }
    this.moveTaskToColumn(task, column);
  }

  /** Sends the column of a card through the shared approval flow. */
  private moveTaskToColumn(task: TaskView, column: BoardColumnView): void {
    const message = String(
      this.translate.instant("harness.board.card.movedTo", {
        title: task.title,
        column: this.columnTitle(column.id, column.title),
      })
    );
    this.requestWithApproval(
      task,
      (approval) => this.api.moveTaskToColumn(task.id, column.id, approval),
      () => this.movedMessage.set(message)
    );
  }

  onMoveRejected(event: TaskMoveRejectedEvent<TaskView>): void {
    this.actionError.set(
      this.translate.instant("harness.board.moveRejected", {
        reason: event.reason,
      })
    );
    this.reload();
  }

  /** Opens the menu of a column under its button, or closes it when it is already open. */
  protected toggleColumnMenu(columnId: string, anchor: HTMLElement): void {
    const column = this.columns().find((candidate) => candidate.id === columnId);
    if (!column) return;
    if (this.columnMenu()?.column.id === column.id) {
      this.columnMenu.set(null);
      return;
    }
    this.columnMenuTarget.set(column);
    this.columnMenu.set({ column, anchor });
  }

  /** Closes the menu of a column; the menu gives the focus back to its button. */
  protected closeColumnMenu(): void {
    this.columnMenu.set(null);
  }

  /** Runs the chosen row of the menu of a column. */
  protected selectColumnMenu(item: IHarnessMenuItem): void {
    const column = this.columnMenuTarget();
    if (!column) return;
    this.columnMenu.set(null);
    switch (item.id) {
      case "rename":
        void this.router.navigate(["/settings/board"], {
          queryParams: {
            edit: column.id,
            ...(this.knownProjectId() ? { projectId: this.knownProjectId() } : {}),
          },
        });
        break;
      case "left":
        this.moveColumn(column, -1);
        break;
      case "right":
        this.moveColumn(column, 1);
        break;
      case "putAway":
        void this.askPutAway(column);
        break;
      case "hide":
        this.hideColumn(column);
        break;
      case "all":
        void this.router.navigate(["/settings/board"]);
        break;
    }
  }

  /** Asks before putting the finished cards of a column away, with the number of the column. */
  private async askPutAway(column: BoardColumnView): Promise<void> {
    if (this.busy()) return;
    let count = column.total;
    if (this.filtersActive()) {
      try {
        const answer = await firstValueFrom(
          this.api.boardColumnTasks(column.id, {
            ...this.scopeParams(),
            page: 1,
            limit: 1,
          })
        );
        count = answer.total;
      } catch (error: unknown) {
        this.actionError.set(harnessErrorMessage(error));
        return;
      }
    }
    const confirmed = await this.confirmBoard(this.translate, this.injector, {
      titleKey: "harness.board.columnMenu.putAway",
      messageKey: "harness.board.putAway.question",
      params: { n: count },
    });
    if (!confirmed) return;
    this.archive({ archived: true, columnId: column.id, ...this.scopeParams() });
  }

  /**
   * @description Bring a card put away back to the board.
   * @param {TaskView} task - the card.
   * @return {void}
   */
  bringBack(task: TaskView): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.api
      .boardArchive({ archived: false, taskIds: [task.id] })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.selectedId.set(null);
          this.fetchedTask.set(null);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  private archive(body: BoardArchiveRequest): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.api
      .boardArchive(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.actionError.set(harnessErrorMessage(error));
        },
      });
  }

  /** Hides a column in the project of the board, or in all projects when it has none. */
  private hideColumn(column: BoardColumnView): void {
    const projectId = this.knownProjectId();
    this.api
      .changeBoardColumn(column.id, {
        ...(projectId ? { projectId } : {}),
        hidden: true,
        expectedRevision: column.revision ?? 0,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.reload(),
        error: (error: unknown) => {
          this.actionError.set(harnessErrorMessage(error));
          this.reload();
        },
      });
  }

  /** Moves a column one place left or right by sending the whole new list of visible ids. */
  private moveColumn(column: BoardColumnView, direction: -1 | 1): void {
    const columns = this.columns();
    const index = columns.findIndex((candidate) => candidate.id === column.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= columns.length) return;
    const ids = columns.map((candidate) => candidate.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    const projectId = this.knownProjectId();
    this.api
      .orderBoardColumns({
        ...(projectId ? { projectId } : {}),
        ids,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.reload(),
        error: (error: unknown) => {
          this.actionError.set(harnessErrorMessage(error));
          this.reload();
        },
      });
  }
}
