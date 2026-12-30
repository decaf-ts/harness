/**
 * @module harness-core/ui/components/settings/rows
 * @description Infinite list of rows in the settings.
 * @summary The library list, type `infinite`, around rows the caller draws. The list only decides how many
 * rows are on screen: the caller draws them from its own live data, so a switch or a test result never makes
 * the list read again and the focus stays where it is. The page scrolls; a list inside a window gives a box in
 * `theme.scroller`. A list the server gives by page says how many rows there are in `total` and reads the next page
 * on `moreEvent`: the scroll that draws more rows is the one that asks for them. While more rows remain and the scroll
 * host does not overflow, the component asks for the next page by itself (and on window resize), stopping as soon as
 * the host overflows; a hidden host or one with zero height is left alone. The auto-fill is bounded: a refresh that
 * does not grow the count stops it until the rows, the viewport or a restart changes.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
 * Default rows of one page, on screen and of the server. The library loads the next page only on a scroll; when the
 * first page fits the scroll host (a window taller than about 2160px, or a shorter `pageSize`), the component adds
 * pages by itself until the host overflows.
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
  private readonly destroyRef = inject(DestroyRef);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>("scroller");
  private readonly list = viewChild.required(DcfListComponent);
  /** Changes on window resize so the overflow check runs again. */
  private readonly viewport = signal(0);
  /** The rows and count of the last automatic page load; a refresh that did not grow the count stops it. */
  private autoFill: { readonly rows: readonly object[]; readonly viewport: number; readonly count: number } | null = null;
  /** Scroll element of the page `ION-CONTENT`, once resolved. */
  private readonly pageScroll = signal<HTMLElement | null>(null);
  private scrollContent: HTMLElement | null = null;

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
  /**
   * How many rows are drawn at first and added on each scroll; defaults to `HARNESS_SETTINGS_ROWS_PAGE` (60). On a
   * visible host that fits the first page, the component adds pages itself until the host overflows.
   */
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

  /**
   * Resolves the scroll element of the page `ION-CONTENT` once: its `getScrollElement()` when it has one, else
   * its shadow `.inner-scroll` or itself. Returns `null` while the promise is pending; the `pageScroll` signal
   * runs the overflow check again when it settles.
   */
  private observePageScroll(content: HTMLElement, resolved: HTMLElement | null): HTMLElement | null {
    if (this.scrollContent !== content) {
      this.scrollContent = content;
      this.pageScroll.set(null);
      const get = (content as unknown as { getScrollElement?: () => Promise<HTMLElement> }).getScrollElement;
      if (typeof get === "function") {
        void Promise.resolve(get.call(content))
          .then((element) => this.pageScroll.set(element ?? content))
          .catch(() => this.pageScroll.set(content));
        return null;
      }
      this.pageScroll.set(content.shadowRoot?.querySelector<HTMLElement>(".inner-scroll") ?? content);
      return this.pageScroll();
    }
    return resolved;
  }

  constructor() {
    const onResize = (): void => this.viewport.update((value) => value + 1);
    window.addEventListener("resize", onResize);
    this.destroyRef.onDestroy(() => window.removeEventListener("resize", onResize));
    afterRenderEffect(() => {
      const rows = this.rows();
      const count = this.count();
      const viewport = this.viewport();
      const refreshing = this.list().refreshing();
      const restarting = this.restarting();
      let host: HTMLElement | null;
      if (this.boxed()) {
        host = this.scroller().nativeElement;
      } else {
        const content = this.host.nativeElement.closest<HTMLElement>("ion-content");
        host = content
          ? this.observePageScroll(content, this.pageScroll())
          : (document.scrollingElement as HTMLElement | null);
      }
      const height = host?.clientHeight ?? 0;
      const overflow = !!host && height > 0 && host.scrollHeight > height;
      this.overflowing.set(this.boxed() && overflow);
      if (overflow || height <= 0 || restarting || count <= 0 || count >= rows.length) {
        this.autoFill = null;
        return;
      }
      if (refreshing) return;
      // A refresh that did not grow the count would spin: stop until the rows, the viewport or a restart changes.
      const last = this.autoFill;
      if (last && last.rows === rows && last.viewport === viewport && count <= last.count) return;
      this.autoFill = { rows, viewport, count };
      untracked(() => void this.list().refresh(true));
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
