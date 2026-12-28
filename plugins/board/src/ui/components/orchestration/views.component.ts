/**
 * @module harness-board/ui/components/orchestration/views
 * @description Views of the orchestration page; the board is the only one in this slice.
 * @summary The views are drawn with `ngx-decaf-tab`; with one view the strip of tabs is not drawn
 * and the board fills the host. The workspace and the task of the address are read at start and
 * again at each navigation.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter } from "rxjs";
import { DcfTabComponent, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { orchestrationAddress } from "../../helpers/address";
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
  imports: [HarnessBoardPage, DcfTabComponent, NgTemplateOutlet],
  templateUrl: "./views.component.html",
  styleUrl: "./views.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessBoardViewsComponent implements IDecafComponent {
  /** Theme slots of the views. */
  readonly theme: IHarnessBoardViewsTheme = harnessBoardViewsTheme;
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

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
  /** Workspace of the address, handed to the board. */
  readonly workspaceId = computed(() => this.address().workspaceId);
  /** Task of the address, whose drawer the board opens. */
  readonly selectedTaskId = computed(() => this.address().task);

  constructor() {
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
  }
}
