/**
 * @module harness-core/ui/components/settings/rows
 * @description Infinite list of rows in the settings.
 * @summary The library list, type `infinite`, around rows the caller draws. The list only decides how many
 * rows are on screen: the caller draws them from its own live data, so a switch or a test result never makes
 * the list read again and the focus stays where it is. The page scrolls; a list inside a window gives a box in
 * `theme.scroller`. A list the server gives by page says how many rows there are in `total` and reads the next page
 * on `moreEvent`: the scroll that draws more rows is the one that asks for them.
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
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfButtonComponent,
  DcfListComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessSettingsRowsTheme } from "./theme";
import { harnessSettingsRowsTheme } from "./theme";

/**
 * Default rows of one page, on screen and of the server. The library loads the next page only on a scroll, so the
 * first one has to be taller than the window: 60 rows of the lowest kind (37px) pass the 2160px of a 4K screen.
 * A caller that fixes a smaller `pageSize` relies on the content above the list to keep the page scrollable.
 * ponytail: a taller window would need the list to load until it overflows.
 */
export const HARNESS_SETTINGS_ROWS_PAGE = 60;

/**
 * @description Rows of a settings list (`ngx-decaf-harness-settings-rows`)
 * @class DcfHarnessSettingsRowsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-rows",
  standalone: true,
  imports: [DcfAlertComponent, DcfButtonComponent, DcfListComponent, DcfSpinnerComponent, DcfTranslatePipe],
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
  /** The rows, drawn or not: every one there is, or the first ones of `total`. */
  readonly rows = input.required<readonly object[]>();
  /** How many rows are drawn at first and added on each scroll; defaults to `HARNESS_SETTINGS_ROWS_PAGE` (60). */
  readonly pageSize = input<number>(HARNESS_SETTINGS_ROWS_PAGE);
  /** How many rows the server has, for a list read by page. Without it `rows` are all of them. */
  readonly total = input<number>();
  /** Why the next page could not be read; drawn after the rows, with Retry. */
  readonly moreError = input<string | null>(null);
  /** The next rows are needed: the scroll reached them, or Retry was pressed. Ignore it while a page is being read. */
  readonly moreEvent = output<void>();
  /** What the library counts its pages on: the rows not read yet have a place in it and are never drawn. */
  protected readonly data = computed(() => {
    const rows = [...this.rows()] as Record<string, unknown>[];
    return [...rows, ...Array.from({ length: Math.max(0, (this.total() ?? 0) - rows.length) }, () => ({}))];
  });
  /** Whether the list is going back to its first page: until then what it counts is of the rows before. */
  private readonly restarting = signal(false);
  /** Whether the scroll passed the rows there are and the server has more. */
  protected readonly waiting = computed(
    () => !this.restarting() && this.rows().length < Math.min(this.count(), this.total() ?? 0)
  );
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
      // Each answer and each scroll asks again while rows are missing.
      this.rows();
      this.count();
      if (this.waiting() && !untracked(this.moreError)) this.moreEvent.emit();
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
    this.restarting.set(true);
    // The rows just changed: they reach the list with the next render.
    afterNextRender(
      () => {
        if (this.boxed()) this.scroller().nativeElement.scrollTop = 0;
        void this.list()
          .handleRefresh()
          .finally(() => this.restarting.set(false));
      },
      { injector: this.injector }
    );
  }

  /** Draws every row, such as to show one just added at the end. */
  showAll(): void {
    this.list().loadMoreData.set(false);
  }
}
