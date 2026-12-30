/**
 * @module harness-board/ui/components/orchestration/views
 * @description Views of the orchestration page: the board first, then the views other plugins add to the slot `orchestration.view`.
 * @summary The views are drawn with `ngx-decaf-tab`; with one view the strip of tabs is not drawn
 * and the board fills the host. The chosen view is `?view=<panel id>` in the address, keeping the
 * other parameters; none or one that is not there is the board. A view of another plugin is loaded
 * the first time it is opened and receives the `workspaceId` and `sessionId` of the board as inputs.
 * The workspace and the task of the address are read at start and again at each navigation. Above
 * the views it asks for the credential of a wide lead and says when there is no team to work with
 * the lead.
 */
import { NgComponentOutlet, NgTemplateOutlet, SlicePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter } from "rxjs";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTabComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_PAGE_UPDATES,
  HARNESS_WORKSPACE_PAGE,
  HarnessUiApi,
  componentFailed,
  componentOf,
  harnessErrorMessage,
  requestComponent,
  retryComponent,
} from "@decaf-ts/harness-core/ui/common";
import type { OrchestrationRow } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  HARNESS_SETTINGS_ROWS_PAGE,
} from "@decaf-ts/harness-core/ui";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { orchestrationAddress } from "../../helpers/address";
import { DcfHarnessBoardOrchestrationService } from "../../services/orchestration.service";
import { HarnessBoardPage } from "../harness-board-page/harness-board-page.component";
import {
  orchestrationViews,
  type OrchestrationViewEntry,
} from "./views.registry";
import { harnessBoardViewsTheme, type IHarnessBoardViewsTheme } from "./theme";

const BOARD_VIEW = "board";
const HISTORY_VIEW = "history";

interface OrchestrationView {
  readonly id: string;
  readonly title: string;
  readonly entry?: OrchestrationViewEntry;
}

/**
 * @description Views of the orchestration page (`ngx-decaf-harness-board-views`)
 * @class DcfHarnessBoardViewsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-board-views",
  standalone: true,
  imports: [
    HarnessBoardPage,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfSpinnerComponent,
    DcfTabComponent,
    DcfTranslatePipe,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    NgComponentOutlet,
    NgTemplateOutlet,
    SlicePipe,
  ],
  templateUrl: "./views.component.html",
  styleUrl: "./views.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessBoardViewsComponent implements IDecafComponent {
  /** Theme slots of the views. */
  readonly theme: IHarnessBoardViewsTheme = harnessBoardViewsTheme;
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  /** The state of the orchestration page, which holds the creator and isolation registrations while open. */
  protected readonly orchestration = inject(DcfHarnessBoardOrchestrationService);

  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-board-views-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Parts of the address of the page, read at start and at each navigation. */
  protected readonly address = signal(orchestrationAddress(this.router.url));
  /** The views offered: the board first, then the ones of the other plugins by their order. */
  protected readonly views = computed<readonly OrchestrationView[]>(() => [
    { id: BOARD_VIEW, title: "harness.board.view.board" },
    ...orchestrationViews().map((entry) => ({ id: entry.id, title: entry.title, entry })),
    { id: HISTORY_VIEW, title: "harness.board.history.view" },
  ]);
  /** Tab entries of the views. */
  protected readonly items = computed(() => this.views().map(({ title }) => ({ title })));
  /** Index of the open view. */
  readonly activeIndex = model(0);
  /** Id of the view the address names, the board when it names none or an unknown one. */
  protected readonly activeViewId = computed<string>(() => {
    const id = this.address().view;
    return id && this.views().some((view) => view.id === id) ? id : BOARD_VIEW;
  });
  /** Views opened since they arrived: one that leaves is forgotten. */
  protected readonly visited = linkedSignal<readonly OrchestrationView[], ReadonlySet<string>>({
    source: this.views,
    computation: (views, previous) =>
      new Set(views.flatMap(({ id }) => (previous?.value.has(id) ? [id] : []))),
  });
  /** Inputs every view of the slot receives: the same values the board gets. */
  protected readonly viewInputs = computed(() => ({
    workspaceId: this.workspaceId(),
    sessionId: this.sessionId(),
  }));
  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;
  private lastAddressTask: string | null | undefined = undefined;
  /** Workspace of the address, handed to the board. */
  readonly workspaceId = computed(() => this.address().workspaceId);
  /** Task of the address, whose drawer the board opens. */
  readonly selectedTaskId = computed(() => this.address().task);
  /** The past orchestrations of the workspace, read when the tab History is open. */
  protected readonly historyRows = signal<readonly OrchestrationRow[]>([]);
  /** How many orchestrations the workspace has. */
  protected readonly historyTotal = signal(0);
  /** Whether the first page of the history is being read. */
  protected readonly historyLoading = signal(false);
  /** Why the history could not be read, as text for the alert. */
  protected readonly historyError = signal<string | null>(null);
  /** Why the next page of the history could not be read. */
  protected readonly historyMoreError = signal<string | null>(null);
  /** Whether the next page of the history is being read. */
  protected readonly historyMoreLoading = signal(false);
  private historyPage = 1;
  private historyWorkspace: string | null | undefined = undefined;
  private historyRequest = 0;
  /** Conversation of the address when it is an orchestration; the board is filtered by it. */
  protected readonly sessionId = computed<string | null>(() => {
    const id = this.address().sessionId;
    if (!id) return null;
    const session = this.page?.sessions().find((entry) => entry.sessionId === id);
    return session?.orchestration ? id : null;
  });

  constructor() {
    this.orchestration.enter();
    this.destroyRef.onDestroy(() => this.orchestration.leave());
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event) =>
        this.address.set(
          orchestrationAddress((event as NavigationEnd).urlAfterRedirects)
        )
      );
    effect(() => {
      const id = this.activeViewId();
      const views = this.views();
      const index = views.findIndex((view) => view.id === id);
      untracked(() => {
        this.activeIndex.set(index < 0 ? 0 : index);
        const entry = views[index]?.entry;
        if (!entry) return;
        this.visited.update((ids) => new Set(ids).add(entry.id));
        requestComponent(entry);
      });
    });
    effect(() => {
      if (this.activeViewId() !== HISTORY_VIEW) return;
      const workspaceId = this.workspaceId();
      untracked(() => {
        if (workspaceId !== this.historyWorkspace) {
          this.historyWorkspace = workspaceId;
          this.historyRows.set([]);
          this.historyTotal.set(0);
        }
        this.loadHistory();
      });
    });
    const updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
    const stopUpdates =
      updates?.observe(BOARD_UPDATES, "all", () => {
        if (this.activeViewId() === HISTORY_VIEW) this.loadHistory();
      }) ?? null;
    this.destroyRef.onDestroy(() => stopUpdates?.());
    effect(() => {
      const task = this.selectedTaskId();
      untracked(() => {
        if (task === this.lastAddressTask) return;
        this.lastAddressTask = task;
        const index = this.views().findIndex((view) => view.id === BOARD_VIEW);
        if (index >= 0) this.activeIndex.set(index);
        if (task && this.activeViewId() !== BOARD_VIEW) {
          void this.router.navigate([], {
            queryParams: { view: null },
            queryParamsHandling: "merge",
          });
        }
      });
    });
  }

  /** Records the tab chosen and puts it in the address; the board has no `view` parameter. */
  protected handleViewChange(index: number): void {
    const view = this.views()[index];
    if (!view || view.id === this.activeViewId()) return;
    void this.router.navigate([], {
      queryParams: { view: view.id === BOARD_VIEW ? null : view.id },
      queryParamsHandling: "merge",
    });
  }

  /** Reads the first page of the past orchestrations of the workspace; an old answer is dropped. */
  protected loadHistory(): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const request = ++this.historyRequest;
    if (!this.historyRows().length) this.historyLoading.set(true);
    this.historyMoreLoading.set(false);
    this.historyError.set(null);
    this.historyMoreError.set(null);
    this.api
      .orchestrations(workspaceId, 1, HARNESS_SETTINGS_ROWS_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          if (request !== this.historyRequest) return;
          this.historyPage = 1;
          this.historyRows.set(page.rows);
          this.historyTotal.set(page.total);
          this.historyLoading.set(false);
        },
        error: (failure: unknown) => {
          if (request !== this.historyRequest) return;
          this.historyError.set(harnessErrorMessage(failure));
          this.historyLoading.set(false);
        },
      });
  }

  /** Reads the next page of the history; nothing is asked again by itself after a failure. */
  protected moreHistory(): void {
    if (this.historyMoreLoading() || this.historyRows().length >= this.historyTotal()) return;
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    const page = this.historyPage + 1;
    const request = ++this.historyRequest;
    this.historyMoreLoading.set(true);
    this.historyMoreError.set(null);
    this.api
      .orchestrations(workspaceId, page, HARNESS_SETTINGS_ROWS_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (answer) => {
          if (request !== this.historyRequest) return;
          this.historyPage = page;
          this.historyRows.update((rows) => [...rows, ...answer.rows]);
          this.historyTotal.set(answer.rows.length < HARNESS_SETTINGS_ROWS_PAGE ? this.historyRows().length : answer.total);
          this.historyMoreLoading.set(false);
        },
        error: (failure: unknown) => {
          if (request !== this.historyRequest) return;
          this.historyMoreError.set(harnessErrorMessage(failure));
          this.historyMoreLoading.set(false);
        },
      });
  }

  /** Opens one orchestration of the history on the board of its conversation. */
  protected openHistory(row: OrchestrationRow): void {
    const workspaceId = this.workspaceId();
    if (!workspaceId) return;
    void this.router.navigate(["/orchestration", workspaceId], { queryParams: { sessionId: row.sessionId } });
  }

  /** Team and start date under the title of one orchestration. */
  protected historyUnder(row: OrchestrationRow): string {
    const date = this.formatDate(row.createdAt);
    return row.teamName ? this.translate.instant("harness.board.history.under", { team: row.teamName, date }) : date;
  }

  /** How many tasks of one orchestration are done. */
  protected historyDone(row: OrchestrationRow): string {
    return this.translate.instant("harness.board.history.done", { done: row.done, total: row.total });
  }

  /** State text of one orchestration, archived first. */
  protected historyState(row: OrchestrationRow): string {
    if (row.archived) return "harness.board.history.archived";
    return row.state === "done" ? "harness.board.history.finished" : `harness.board.history.${row.state}`;
  }

  /** Colour of the state badge of one orchestration. */
  protected historyColor(row: OrchestrationRow): "primary" | "warning" | "success" | "light" {
    if (row.archived) return "light";
    return row.state === "open" ? "primary" : row.state === "waits" ? "warning" : "success";
  }

  /** Cost of one orchestration, saying when a price is not known. */
  protected historyCost(cost: NonNullable<OrchestrationRow["cost"]>): string {
    const unknown = this.translate.instant("harness.ai.usage.priceUnknown");
    if (!cost.priceKnown) return cost.cost > 0 ? `${this.formatMoney(cost.cost, cost.currency ?? "USD")} · ${unknown}` : unknown;
    return this.formatMoney(cost.cost, cost.currency ?? "USD");
  }

  private formatMoney(amount: number, currency: string): string {
    try {
      return new Intl.NumberFormat(this.translate.currentLang || undefined, { style: "currency", currency }).format(amount);
    } catch {
      return `${amount.toFixed(2)} ${currency}`;
    }
  }

  private formatDate(at: number): string {
    return new Intl.DateTimeFormat(this.translate.currentLang || undefined, { dateStyle: "medium" }).format(new Date(at));
  }

  /** Leads to the teams of Settings > Agents. */
  protected openAgentsSettings(): void {
    void this.router.navigate(["/settings/agents"]);
  }
}
