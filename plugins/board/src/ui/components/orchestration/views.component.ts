/**
 * @module harness-board/ui/components/orchestration/views
 * @description Views of the orchestration page; the board is the only one in this slice.
 * @summary The views are drawn with `ngx-decaf-tab`; with one view the strip of tabs is not drawn
 * and the board fills the host. The workspace and the task of the address are read at start and
 * again at each navigation. Above the views it asks for the credential of a wide lead and says
 * when there is no team to work with the lead.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter } from "rxjs";
import { DcfButtonComponent, DcfTabComponent, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessApprovalQuestionComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
} from "@decaf-ts/harness-core/ui";
import { orchestrationAddress } from "../../helpers/address";
import { DcfHarnessBoardOrchestrationService } from "../../services/orchestration.service";
import { HarnessBoardPage } from "../harness-board-page/harness-board-page.component";
import { harnessBoardViewsTheme, type IHarnessBoardViewsTheme } from "./theme";

interface OrchestrationView {
  readonly id: "board";
  readonly title: string;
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
    DcfButtonComponent,
    DcfTabComponent,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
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
  /** The views offered today: the board. */
  protected readonly views = computed<readonly OrchestrationView[]>(() => [
    { id: "board", title: "harness.board.view.board" },
  ]);
  /** Tab entries of the views. */
  protected readonly items = computed(() => this.views().map(({ title }) => ({ title })));
  /** Index of the open view. */
  readonly activeIndex = model(0);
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
      const task = this.selectedTaskId();
      untracked(() => {
        if (task === this.lastAddressTask) return;
        this.lastAddressTask = task;
        const index = this.views().findIndex((view) => view.id === "board");
        if (index >= 0) this.activeIndex.set(index);
      });
    });
  }

  /** Leads to the teams of Settings > Agents. */
  protected openAgentsSettings(): void {
    void this.router.navigate(["/settings/agents"]);
  }
}
