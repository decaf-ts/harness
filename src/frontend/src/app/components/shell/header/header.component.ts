/**
 * @module components/root-shell/header
 * @description Shell header extending the library `DcfHeaderComponent`.
 * @summary Extends `@decaf-ts/for-angular`'s `DcfHeaderComponent` and inherits its logic: menu
 * toggle via `NgxMenuService`, back button, title, search with `searchBreakpoint`, and the
 * `className`/`uid`/`menuId`/`backButtonLink` inputs. Theme and language controls live in the
 * shell menu footer, not in the header. The template is our own (not a copy of the library
 * template): three zones `left`, `main` and `right` with `[left]`, `[main]` and `[right]` (and `[start]`, before all)
 * projection points, a configurable background (`transparent` or `theme`), plus the shell's
 * footer and right-sidebar toggles, each behind a `model()` so a page can turn them off.
 * Open/closed state stays owned by the root shell; the header only emits `footerToggleEvent`
 * and `rightToggleEvent`.
 * @class ShellHeaderComponent
 * @extends DcfHeaderComponent
 * @memberOf module:components/root-shell/header
 */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  DcfButtonComponent,
  DcfContainerComponent,
  DcfHeaderComponent,
  DcfIconComponent,
  DcfSearchbarComponent,
  NgxMenuService,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IShellHeaderTheme, ShellHeaderBackground } from './theme';
import { shellHeaderTheme } from './theme';

/**
 * @description Header of the harness root shell.
 * @summary Extends {@link DcfHeaderComponent} with the shell layout and toggles.
 * @class ShellHeaderComponent
 * @extends DcfHeaderComponent
 */
@Component({
  selector: 'app-shell-header',
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfContainerComponent,
    DcfIconComponent,
    DcfSearchbarComponent,
    TranslatePipe,
  ],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellHeaderComponent extends DcfHeaderComponent {
  /** Menu state used to bind the sidebar toggle label and expanded state. */
  private readonly menuState = inject(NgxMenuService);
  /** Consumer theme override input. */
  override readonly theme = input<Partial<IShellHeaderTheme>>();
  /** Effective theme map: the shell header theme merged with the consumer override. */
  protected override readonly resolvedTheme = computed(() =>
    mergeTheme<IShellHeaderTheme>(shellHeaderTheme, this.theme())
  );

  /**
   * Translation key of the sidebar menu toggle label: `agent.sidebar.expand` when the sidebar
   * is collapsed and `agent.sidebar.collapse` when it is expanded.
   */
  protected readonly menuToggleLabelKey = computed<string>(() =>
    this.menuExpanded() ? 'agent.sidebar.collapse' : 'agent.sidebar.expand'
  );

  /** Whether the sidebar is expanded, bound to the menu toggle `aria-expanded`. */
  protected readonly menuExpanded = computed<boolean>(() =>
    this.wideViewport()
      ? !this.menuState.collapsed()
      : this.drawerOpen()
  );

  /** Whether the viewport is at the desktop split-pane breakpoint (sidebar rail state applies). */
  private readonly wideViewport = signal<boolean>(this.matchesWideViewport());

  /** Whether the narrow-width overlay menu drawer is open. */
  private readonly drawerOpen = signal(false);

  constructor() {
    super();
    const destroyRef = inject(DestroyRef);
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(min-width: 1200px)');
    const handleMedia = (event: MediaQueryListEvent | MediaQueryList): void => {
      this.wideViewport.set(event.matches);
    };
    handleMedia(media);
    media.addEventListener?.('change', handleMedia);
    const handleOpen = (): void => this.drawerOpen.set(true);
    const handleClose = (): void => this.drawerOpen.set(false);
    document.addEventListener('ionDidOpen', handleOpen, true);
    document.addEventListener('ionDidClose', handleClose, true);
    destroyRef.onDestroy(() => {
      media.removeEventListener?.('change', handleMedia);
      document.removeEventListener('ionDidOpen', handleOpen, true);
      document.removeEventListener('ionDidClose', handleClose, true);
    });
  }

  /** Reads the desktop split-pane media query, defaulting to desktop without a browser window. */
  private matchesWideViewport(): boolean {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1200px)').matches
      : true;
  }

  /** Header background variant: `transparent` (no border) or `theme` (shell surface). */
  readonly background = input<ShellHeaderBackground>('transparent');

  /** Width of the header content, as an `ngx-decaf-container` size. */
  readonly contentSize = input<ReturnType<DcfContainerComponent['size']>>('expand');
  /** Whether the menu toggle is left out, because the sidebar it opens is not rendered. */
  readonly hideMenuButton = input(false);

  /** Whether the footer toggle renders. */
  readonly showFooterToggle = model<boolean>(true);
  /** Whether the right-sidebar toggle renders. */
  readonly showRightToggle = model<boolean>(true);

  /** Accessible label of the footer toggle. */
  readonly footerToggleLabel = input('Toggle footer');
  /** Accessible label of the right-sidebar toggle. */
  readonly rightToggleLabel = input('Inspector');
  /** Id of the footer, referenced by the footer toggle `aria-controls`. */
  readonly footerControls = input<string | undefined>(undefined);
  /** Id of the right sidebar, referenced by the right-sidebar toggle `aria-controls`. */
  readonly rightControls = input<string | undefined>(undefined);
  /** Whether the footer is open, bound to the footer toggle `aria-pressed`. */
  readonly footerPressed = input(false);
  /** Whether the right sidebar is open, bound to the toggle `aria-expanded`. */
  readonly rightExpanded = input(false);

  /** Emitted when the footer toggle is clicked. */
  readonly footerToggleEvent = output<void>();
  /** Emitted when the right-sidebar toggle is clicked. */
  readonly rightToggleEvent = output<void>();

  /**
   * @description Emits {@link ShellHeaderComponent.footerToggleEvent}.
   * @returns {void}
   */
  protected handleFooterToggle(): void {
    this.footerToggleEvent.emit();
  }

  /**
   * @description Emits {@link ShellHeaderComponent.rightToggleEvent}.
   * @returns {void}
   */
  protected handleRightToggle(): void {
    this.rightToggleEvent.emit();
  }
}
