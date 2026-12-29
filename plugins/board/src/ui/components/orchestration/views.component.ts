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
import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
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
  DcfButtonComponent,
  DcfSpinnerComponent,
  DcfTabComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_WORKSPACE_PAGE,
  componentFailed,
  componentOf,
  requestComponent,
  retryComponent,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
} from "@decaf-ts/harness-core/ui";
import { orchestrationAddress } from "../../helpers/address";
import { DcfHarnessBoardOrchestrationService } from "../../services/orchestration.service";
import { HarnessBoardPage } from "../harness-board-page/harness-board-page.component";
import {
  orchestrationViews,
  type OrchestrationViewEntry,
} from "./views.registry";
import { harnessBoardViewsTheme, type IHarnessBoardViewsTheme } from "./theme";

const BOARD_VIEW = "board";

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
    DcfButtonComponent,
    DcfSpinnerComponent,
    DcfTabComponent,
    DcfTranslatePipe,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    NgComponentOutlet,
    NgTemplateOutlet,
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

  /** Leads to the teams of Settings > Agents. */
  protected openAgentsSettings(): void {
    void this.router.navigate(["/settings/agents"]);
  }
}
