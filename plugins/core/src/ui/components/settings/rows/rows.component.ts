/**
 * @module harness-core/ui/components/settings/rows
 * @description Infinite list of rows in the settings.
 * @summary The library list, type `infinite`, around rows the caller draws. The list only decides how many
 * rows are on screen: the caller draws them from its own live data, so a switch or a test result never makes
 * the list read again and the focus stays where it is. The page scrolls; a list inside a window gives a box in
 * `theme.scroller`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfListComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessSettingsRowsTheme } from "./theme";
import { harnessSettingsRowsTheme } from "./theme";

/**
 * @description Rows of a settings list (`ngx-decaf-harness-settings-rows`)
 * @class DcfHarnessSettingsRowsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-rows",
  standalone: true,
  imports: [DcfListComponent],
  templateUrl: "./rows.component.html",
  styleUrl: "./rows.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsRowsComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly injector = inject(Injector);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>("scroller");
  private readonly list = viewChild.required(DcfListComponent);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsRowsTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsRowsTheme>(() =>
    mergeTheme<IHarnessSettingsRowsTheme>(harnessSettingsRowsTheme, this.theme())
  );
  /** Whether the caller gave a box of its own. Without one the page scrolls. */
  private readonly boxed = computed(() => !!this.resolvedTheme().scroller);
  /** `ion-content-scroll-host` makes the infinite scroll of the library listen to the box and not to the page. */
  protected readonly boxClass = computed(() => {
    const { root, scroller, contained } = this.resolvedTheme();
    if (!this.boxed()) return root;
    return `ion-content-scroll-host ${root} ${scroller}${this.overflowing() ? ` ${contained}` : ""}`;
  });
  /** Every row there is, drawn or not. */
  readonly rows = input.required<readonly object[]>();
  protected readonly data = computed(() => [...this.rows()] as Record<string, unknown>[]);
  /**
   * Rows of one page. The library loads the next page only on a scroll, so the first one has to be taller than the window:
   * 60 rows of the lowest kind (37px) pass the 2160px of a 4K screen.
   * ponytail: a taller window would need the list to load until it overflows.
   */
  protected readonly limit = 60;
  /** Whether there are more rows than its own box shows. A short list lets the wheel move the page. */
  protected readonly overflowing = signal(false);
  /** Caller-provided classes, on the library list. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-rows-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** How many rows to draw, from the first: all of them once nothing is left to load. */
  readonly count = computed(() =>
    this.list().loadMoreData() ? this.list().items().length : Number.POSITIVE_INFINITY
  );

  constructor() {
    afterRenderEffect(() => {
      this.rows();
      this.count();
      const { scrollHeight, clientHeight } = this.scroller().nativeElement;
      this.overflowing.set(this.boxed() && scrollHeight > clientHeight);
    });
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark)
      );
    });
  }

  /**
   * Goes back to the first page, and to the top of the box when the list has one, for rows that are not the ones it
   * was opened with.
   */
  restart(): void {
    // The rows just changed: they reach the list with the next render.
    afterNextRender(
      () => {
        if (this.boxed()) this.scroller().nativeElement.scrollTop = 0;
        void this.list().handleRefresh();
      },
      { injector: this.injector }
    );
  }

  /** Draws every row, such as to show one just added at the end. */
  showAll(): void {
    this.list().loadMoreData.set(false);
  }
}
