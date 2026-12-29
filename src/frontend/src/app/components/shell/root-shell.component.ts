/**
 * @module components/root-shell
 * @description Application root shell of the harness client.
 * @summary Wraps the library `ngx-decaf-shell`, which owns the side menu, its top, its open or collapsed state, the
 * small-screen header and the split pane. The harness adds only what the library does not have: the `top`, `bottom`,
 * `footer`, movable `right` and `absolute` regions inside the content, with their persisted layout, and the left part of
 * a page in the middle of the menu, or a top of it above the item list.
 */
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import type { Type, WritableSignal } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  afterNextRender,
  computed,
  contentChildren,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfLogoComponent,
  DcfShellComponent,
  DcfTooltipDirective,
  Dynamic,
  NgxMenuService,
  ShellHeader,
  ShellLogo,
  ShellMenu,
  ShellModel,
  mergeTheme,
} from '@decaf-ts/for-angular';
import { HARNESS_SHORTCUTS, HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessSidePanelStateService, rightPanelRequest } from '@decaf-ts/harness-side-panel/ui/shell';
import { NavigationCancel, NavigationCancellationCode, NavigationEnd, NavigationError, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ShellAbsoluteComponent } from './absolute/absolute.component';
import { ShellBottomComponent } from './bottom/bottom.component';
import { ShellFooterComponent } from './footer/footer.component';
import { ShellMainComponent } from './main/main.component';
import { DcfHarnessWorkspacesActionsComponent } from '@decaf-ts/harness-workspaces/ui/menu';
import { ShellRightComponent } from './right/right.component';
import { ShellSlotDirective } from './slot.directive';
import type { ShellSlot } from './slot.directive';
import type { ShellLayoutState } from './store/shell-layout.store';
import { normalizeShellLayout, shellLayoutStore } from './store/shell-layout.store';
import type { IRootShellTheme } from './theme';
import { rootShellTheme } from './theme';
import { ShellTopComponent } from './top/top.component';
import type { ShellDockPosition, ShellPoint, ShellRegionPosition } from './types';
import { SHELL_FOOTER_MIN_HEIGHT, SIDEBAR_COLLAPSE_PAGES, SHELL_RIGHT_MIN_WIDTH, SHELL_SIDEBAR_DEFAULT_WIDTH, SHELL_SIDEBAR_MAX_WIDTH, SHELL_SIDEBAR_MIN_WIDTH, SHELL_SIDEBAR_WIDTH_KEY } from './types';
import { ShellResizeHandleComponent } from '@decaf-ts/harness-core/ui/common';
import { clampNumber } from './types';

/** Sidebar logo size in pixels, the same on every page: icon side and full-logo height. */
const SHELL_LOGO_SIZE = 24;

/** Debounce, in milliseconds, of layout writes to the persisted store. */
const PERSIST_DEBOUNCE_MS = 250;

/** Reads the kept side-menu width, brought into the absolute limits; the default on failure. */
function readSidebarWidth(): number {
  try {
    const value = Number(localStorage.getItem(SHELL_SIDEBAR_WIDTH_KEY));
    if (!Number.isFinite(value) || value <= 0) return SHELL_SIDEBAR_DEFAULT_WIDTH;
    return clampNumber(Math.round(value), SHELL_SIDEBAR_MIN_WIDTH, SHELL_SIDEBAR_MAX_WIDTH);
  } catch {
    return SHELL_SIDEBAR_DEFAULT_WIDTH;
  }
}

/** Writes the side-menu width to this browser; no storage keeps it for the page only. */
function writeSidebarWidth(value: number): void {
  try {
    localStorage.setItem(SHELL_SIDEBAR_WIDTH_KEY, String(Math.round(value)));
  } catch {
    // No storage: the width holds for this page only.
  }
}

/**
 * @description Root layout shell of the harness client.
 * @summary Hosts `ngx-decaf-shell` and projects the regions of the page into its content (`[top]`, `[main]`/default,
 * `[bottom]`, `[footer]`, `[right]`, `[absolute]`). Region state is re-exposed as shell models (visibility, resizable,
 * size, minWidth, right sidebar position, floating position, expanded) bound two-way to the regions; the grid tracks are
 * computed from those models and sidebar widths are clamped so the center column keeps `max(mainMinWidth,
 * bottomMinWidth)`. The layout persists through {@link shellLayoutStore} under `harness.shell-layout.v1`.
 *
 * The menu state is the library's: `NgxMenuService` holds and remembers open or collapsed. How it opens is the
 * "Side menu" setting: by the button, over the page with the pointer, or always open. The left part of a page (`menuMain`) takes the place of the item list, below the actions row, and is
 * not drawn in the rail. A `menuTop` is drawn above the item list instead, in the rail too. The toggles of the footer and of the right sidebar are at the end of the `top` region.
 * The shell also opens the closed right region, or the narrow drawer, whenever an external `requestRightPanelEntry`
 * request arrives. The right sidebar menu moves it to another edge, expands it over the center column (also Ctrl+Shift+])
 * or detaches it to a floating window. Each region renders only when the caller projects content into its slot (the
 * projecting component imports `ShellSlotDirective`) and, when the active route hides both menu and header, only `main`.
 * @component RootShellComponent
 * @example
 * ```html
 * <!-- imports: [RootShellComponent, ShellSlotDirective] -->
 * <app-root-shell>
 *   <div top>...</div>
 *   <section main>...</section>
 *   <div bottom>...</div>
 *   <div footer>...</div>
 *   <div right>...</div>
 *   <div absolute>...</div>
 * </app-root-shell>
 * ```
 * @memberOf module:components/root-shell
 */
@Dynamic()
@Component({
  selector: 'app-root-shell',
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfIconComponent,
    DcfLogoComponent,
    DcfShellComponent,
    DcfTooltipDirective,
    NgComponentOutlet,
    NgTemplateOutlet,
    ShellAbsoluteComponent,
    ShellBottomComponent,
    ShellFooterComponent,
    ShellMainComponent,
    DcfHarnessWorkspacesActionsComponent,
    ShellResizeHandleComponent,
    ShellRightComponent,
    ShellTopComponent,
    TranslatePipe,
  ],
  templateUrl: './root-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RootShellComponent {
  /** Consumer theme override input. */
  readonly theme = input<Partial<IRootShellTheme>>();
  /** Effective root-shell theme merged with the consumer override. */
  protected readonly resolvedTheme = computed(() =>
    mergeTheme<IRootShellTheme>(rootShellTheme, this.theme())
  );
  /** Theme slots of the root shell. */
  protected get shellTheme(): IRootShellTheme {
    return this.resolvedTheme();
  }

  /** Shared workspace and branding preferences. */
  protected readonly preferences = inject(HarnessPreferencesService);

  /** Mode of the side menu, the same on every page. */
  private readonly sideMenu = computed(() => this.preferences.general().sideMenu);

  /** Whether the "Collapsed sidebar" setting applies to the page on screen. */
  private readonly collapsesHere = computed(() => SIDEBAR_COLLAPSE_PAGES.includes(this.url().split(/[/?#;]/)[1] ?? ''));

  /**
   * @description Whether the collapsed sidebar is fully hidden.
   * @summary True on a page of {@link SIDEBAR_COLLAPSE_PAGES} in `hidden` collapsed-sidebar
   * mode while the sidebar is collapsed and not pinned; the sidebar is not rendered and the content
   * takes the full width.
   * @type {Signal<boolean>}
   */
  protected readonly sidebarHidden = computed(
    () =>
      this.collapsesHere() &&
      this.desktop() &&
      this.sideMenu() !== 'open' &&
      this.preferences.workspace().sidebarCollapse === 'hidden' &&
      this.menuService.collapsed() &&
      !this.menuService.fixed(),
  );

  /**
   * @description Configuration of the library shell: mode of the menu (glass only where it opens over the page), header on
   * small screens only, brand of the preferences.
   * @type {Signal<ShellModel>}
   */
  protected readonly shellModel = computed(() => {
    const logo = this.preferences.logoUrl() ?? undefined;
    const hover = this.sideMenu() === 'hover';
    return new ShellModel({
      menu: new ShellMenu({ hoverable: hover, glassEffect: hover, fixedOnly: this.sideMenu() === 'open', borders: 'bottom' }),
      header: new ShellHeader({ mobileOnly: true, showThemeButton: false, showLangButton: false }),
      logo: new ShellLogo({
        title: this.preferences.branding().harnessName.trim(),
        iconSrc: logo,
        logoSrc: logo,
        logoSrcDark: logo,
        logoWidth: 'auto',
        logoHeight: SHELL_LOGO_SIZE,
        iconSize: SHELL_LOGO_SIZE,
      }),
    });
  });

  /**
   * @description Expand the sidebar from the hidden collapsed mode
   * @return {void}
   */
  protected handleExpandSidebar(): void {
    // Stored first: a menu that mounts takes the last choice of the user.
    this.menuService.persistMenuState(false, true);
    this.menuService.applyChosenMenuState();
  }

  /** Menu state of the library: open or collapsed, and whether the menu and the header render on the route. */
  protected readonly menuService = inject(NgxMenuService);

  private readonly shellRouter = inject(Router);

  /** Address of the page on screen. */
  private readonly url = signal(this.shellRouter.url);

  /**
   * @description Class string given to the library shell for the Settings menu group titles.
   * @summary The library shell hosts `ngx-decaf-imenu` without forwarding a menu `theme` input, so the
   * `settingsMenuTitles` descendant variants travel on the shell host, and only on the settings route: the
   * other menus keep their headings as the library draws them.
   * @type {Signal<string>}
   */
  protected readonly menuTitlesClass = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    const settings = path === '/settings' || path.startsWith('/settings/');
    return settings ? this.resolvedTheme().settingsMenuTitles : '';
  });

  /** Whether the menu is the collapsed rail. */
  protected readonly menuRail = computed(() => this.menuService.collapsed() && !this.menuService.fixed());

  private readonly layoutStore = shellLayoutStore.create();
  private readonly initial: ShellLayoutState = normalizeShellLayout(this.layoutStore.getSnapshot());

  /** Right sidebar state. */
  readonly rightVisibility = model(this.initial.right.visibility);
  readonly rightResizable = model(true);
  readonly rightWidth = model(Math.max(SHELL_RIGHT_MIN_WIDTH, this.initial.right.width));
  readonly rightHeight = model(this.initial.right.height);
  readonly rightFloatingWidth = model(Math.max(SHELL_RIGHT_MIN_WIDTH, this.initial.right.floatingWidth));
  readonly rightFloatingHeight = model(this.initial.right.floatingHeight);
  readonly rightPosition = model<ShellRegionPosition>(this.initial.right.position);
  readonly rightLastDocked = model<ShellDockPosition>(this.initial.right.lastDocked);
  readonly rightFloatingPosition = model<ShellPoint>(this.initial.right.floatingPosition);
  readonly rightExpanded = model(this.initial.right.expanded);
  /** Center column state. */
  readonly topVisibility = model(this.initial.top.visibility);
  readonly mainVisibility = model(this.initial.main.visibility);
  readonly mainMinWidth = model(this.initial.main.minWidth);
  readonly bottomVisibility = model(this.initial.bottom.visibility);
  readonly bottomMinWidth = model(this.initial.bottom.minWidth);
  /** Footer state. */
  readonly footerVisibility = model(this.initial.footer.visibility);
  readonly footerResizable = model(true);
  readonly footerHeight = model(this.initial.footer.height);
  /** Overlay layer state. */
  readonly absoluteVisibility = model(this.initial.absolute.visibility);

  /** Whether the right sidebar region is offered. */
  readonly showInspector = input(true);
  /** Whether the footer region is offered. */
  readonly showDock = input(true);
  /** Accessible label of the expand control while collapsed. */
  readonly expandLabel = input('Expand');
  /** Accessible label of the expand control while expanded. */
  readonly collapseLabel = input('Collapse');
  /** Accessible label of the footer region and of its toggle. */
  readonly footerToggleLabel = input('Toggle footer');
  /** Accessible label of the inspector region. */
  readonly inspectorLabel = input('Inspector');

  /** Whether the page lets the side menu be resized from its right edge (the Workspace only). */
  readonly resizableMenu = input(false);
  /** Width in pixels of the resized side menu, as kept in this browser. */
  readonly sidebarWidth = signal(readSidebarWidth());
  /** Whether the side-menu handle is being dragged (no width transition then). */
  protected readonly sidebarDragging = signal(false);
  /** Least width in pixels of the side menu, for the handle. */
  protected readonly minSidebarWidth = SHELL_SIDEBAR_MIN_WIDTH;

  /**
   * Width bound of the side menu that still leaves the center column its minimum.
   * @summary Computed from the whole window (the content beside the menu plus the menu width in
   * force), so the bound does not change when the menu itself changes width.
   */
  protected readonly maxSidebarWidth = computed(() => {
    const menu = this.sidebarHandleShown()
      ? clampNumber(this.sidebarWidth(), SHELL_SIDEBAR_MIN_WIDTH, SHELL_SIDEBAR_MAX_WIDTH)
      : 0;
    return Math.max(
      SHELL_SIDEBAR_MIN_WIDTH,
      Math.min(SHELL_SIDEBAR_MAX_WIDTH, this.shellSize().width + menu - this.centerMin())
    );
  });
  /** Width of the side menu in pixels, within its bounds. */
  protected readonly sidebarWidthPx = computed(() =>
    clampNumber(this.sidebarWidth(), SHELL_SIDEBAR_MIN_WIDTH, this.maxSidebarWidth())
  );
  /** The library's expanded-width variable, set only for a page that asks to resize the menu. */
  protected readonly sidebarWidthVar = computed(() =>
    this.resizableMenu() ? `${this.sidebarWidthPx()}px` : null
  );
  /** Whether the menu handle shows: the menu is open and fixed on a desktop viewport. */
  protected readonly sidebarHandleShown = computed(
    () =>
      this.resizableMenu() &&
      this.desktop() &&
      this.menuService.visible() &&
      !this.minimal() &&
      !this.menuService.collapsed() &&
      this.menuService.fixed()
  );

  /** Width in pixels the shell gives the right region right now; `0` while it is closed. */
  private readonly rightPanelWidth = computed(() => {
    if (!this.rightOpen()) return 0;
    if (this.narrow()) {
      const viewport = typeof innerWidth === "number" ? innerWidth : 1280;
      return Math.min(320, Math.floor(viewport * 0.92));
    }
    const position = this.rightPosition();
    if (position === "floating") return this.rightFloatingWidth();
    if (this.rightExpanded()) return this.shellSize().width;
    if (position === "left" || position === "right") return Math.min(this.rightWidth(), this.maxRightWidth());
    return this.shellSize().width;
  });

  /** Left part of the page, drawn in the menu in place of the item list; `null` keeps the items. */
  readonly menuMain = input<Type<unknown> | null>(null);

  /** Part of the page drawn in the menu above the item list, which stays; it takes a `collapsed` input. */
  readonly menuTop = input<Type<unknown> | null>(null);

  /** Viewport width, in pixels, at and below which the shell is narrow. */
  readonly mobileBreakpoint = input<number>(768);

  /** Whether the viewport is at the drawer breakpoint or below. */
  protected readonly narrow = signal(false);
  /** Whether the menu is beside the content; below that width it is a drawer, with no collapsed state to hide. */
  private readonly desktop = signal(false);
  /** Whether the narrow right-sidebar drawer is open. */
  protected readonly mobileInspectorOpen = signal(false);
  private readonly panels = inject(DcfHarnessSidePanelStateService, { optional: true });
  /** Token of the last external right-panel request this shell already opened for. */
  private lastPanelRequest = 0;
  private readonly shellSize = signal({
    width: typeof innerWidth === 'number' ? innerWidth : 1280,
    height: typeof innerHeight === 'number' ? innerHeight : 800,
  });
  /** Registry of the shortcuts; absent in a standalone render: the default key holds. */
  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
  private readonly shellRoot = viewChild<ElementRef<HTMLElement>>('shellRoot');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Direct content children carrying a region slot attribute. */
  private readonly slotDirectives = contentChildren(ShellSlotDirective, { descendants: false });

  /** Names of the slots actually projected by the caller. */
  private readonly projectedSlots = computed<ReadonlySet<ShellSlot>>(
    () => new Set(this.slotDirectives().map((directive) => directive.slot)),
  );

  /** Whether the active route hides both the menu and the header (login layout). */
  protected readonly minimal = computed(() => !this.menuService.visible() && !this.menuService.headerVisible());
  /** Whether a top bar is on screen to hold the expand-sidebar button as its first item. */
  protected readonly expandInTopBar = computed(
    () => this.hasSlot('top') && !this.minimal() && this.topVisibility() && !this.expanded(),
  );

  /**
   * @description Reports whether content was projected into a region slot.
   * @param {ShellSlot} slot - Region slot attribute to check.
   * @returns {boolean} True when the caller projected content for that slot.
   */
  protected hasSlot(slot: ShellSlot): boolean {
    return this.projectedSlots().has(slot);
  }

  /**
   * @description Takes a new side-menu width from the handle, within its bounds.
   * @param {number} value - Width in pixels asked by the handle.
   * @returns {void}
   */
  protected handleSidebarWidth(value: number): void {
    if (Number.isFinite(value)) this.sidebarWidth.set(clampNumber(Math.round(value), SHELL_SIDEBAR_MIN_WIDTH, this.maxSidebarWidth()));
  }

  /** Keeps the side-menu width when a drag or key gesture ends. */
  protected handleSidebarCommit(value: number): void {
    this.handleSidebarWidth(value);
    this.sidebarDragging.set(false);
    writeSidebarWidth(this.sidebarWidthPx());
  }

  /** A double click on the handle gives the menu its default width back. */
  protected handleSidebarReset(): void {
    this.sidebarWidth.set(SHELL_SIDEBAR_DEFAULT_WIDTH);
    writeSidebarWidth(SHELL_SIDEBAR_DEFAULT_WIDTH);
  }

  /** Whether the right sidebar is open (docked, floating or drawer). */
  protected readonly rightOpen = computed(
    () =>
      this.showInspector() &&
      this.hasSlot('right') &&
      !this.minimal() &&
      (this.narrow() ? this.mobileInspectorOpen() : this.rightVisibility()),
  );
  /** Whether the right sidebar is docked in the grid (not floating, not the drawer). */
  private readonly rightDocked = computed(
    () => this.rightOpen() && !this.narrow() && this.rightPosition() !== 'floating',
  );
  /** Whether the expanded layout is active (center column hidden). */
  protected readonly expanded = computed(() => this.rightDocked() && this.rightExpanded());
  /** Whether the footer toggle is offered. */
  protected readonly footerToggleOn = computed(
    () => this.showDock() && this.hasSlot('footer') && !this.minimal() && !this.narrow(),
  );
  /** Whether the right-sidebar toggle is offered. */
  protected readonly showRightToggle = computed(
    () => this.showInspector() && this.hasSlot('right') && !this.minimal(),
  );
  /** Whether the footer takes its track. */
  protected readonly footerOn = computed(
    () =>
      this.showDock() &&
      this.hasSlot('footer') &&
      !this.minimal() &&
      this.footerVisibility() &&
      !this.narrow() &&
      !this.expanded(),
  );
  /** Minimum width of the center column. */
  private readonly centerMin = computed(() =>
    this.expanded() || this.narrow() ? 0 : Math.max(this.mainMinWidth(), this.bottomMinWidth()),
  );
  /** Rendered width of a left/right docked right sidebar. */
  private readonly dockColumn = computed(() => {
    const position = this.rightPosition();
    return this.rightDocked() && !this.expanded() && (position === 'left' || position === 'right')
      ? this.rightWidth()
      : 0;
  });

  /** Width bound of the right sidebar that keeps the center column minimum. */
  protected readonly maxRightWidth = computed(() =>
    Math.max(SHELL_RIGHT_MIN_WIDTH, this.shellSize().width - this.centerMin()),
  );
  /** Height bound of the right sidebar docked top or bottom. */
  protected readonly maxRightHeight = computed(() => Math.max(120, this.shellSize().height - 200));
  /** Height bound of the footer. */
  protected readonly maxFooterHeight = computed(() =>
    Math.max(SHELL_FOOTER_MIN_HEIGHT, Math.floor(this.shellSize().height / 2)),
  );
  /** Lower height bound of the footer. */
  protected readonly minFooterHeight = SHELL_FOOTER_MIN_HEIGHT;

  /** Grid track custom properties bound on the shell root. */
  protected readonly gridVars = computed<Record<string, string>>(() => {
    const px = (value: number) => `${Math.max(0, Math.round(value))}px`;
    const position = this.rightPosition();
    const docked = this.rightDocked() && !this.expanded();
    const column = Math.min(this.dockColumn(), this.maxRightWidth());
    const row = Math.min(this.rightHeight(), this.maxRightHeight());
    return {
      '--rs-dock-left': px(position === 'left' ? column : 0),
      '--rs-dock-right': px(position === 'right' ? column : 0),
      '--rs-dock-top': px(docked && position === 'top' ? row : 0),
      '--rs-dock-bottom': px(docked && position === 'bottom' ? row : 0),
      '--rs-center-min': px(this.centerMin()),
      '--rs-footer': px(this.footerOn() ? Math.min(this.footerHeight(), this.maxFooterHeight()) : 0),
    };
  });

  /** Id of the right sidebar, referenced by its toggle `aria-controls`. */
  protected readonly rightId = 'root-shell-right';
  /** Id of the footer, referenced by the footer toggle `aria-controls`. */
  protected readonly footerId = 'root-shell-footer';
  /** `aria-expanded` of the header toggle. */
  protected readonly toggleExpanded = computed(() => this.rightOpen());

  /** Snapshot of the persisted layout, derived from the models. */
  private readonly layoutSnapshot = computed<ShellLayoutState>(() => ({
    right: {
      visibility: this.rightVisibility(),
      width: this.rightWidth(),
      height: this.rightHeight(),
      floatingWidth: this.rightFloatingWidth(),
      floatingHeight: this.rightFloatingHeight(),
      position: this.rightPosition(),
      lastDocked: this.rightLastDocked(),
      floatingPosition: this.rightFloatingPosition(),
      expanded: this.rightExpanded(),
    },
    top: { visibility: this.topVisibility() },
    main: { visibility: this.mainVisibility(), minWidth: this.mainMinWidth() },
    bottom: { visibility: this.bottomVisibility(), minWidth: this.bottomMinWidth() },
    footer: { visibility: this.footerVisibility(), height: this.footerHeight() },
    absolute: { visibility: this.absoluteVisibility() },
  }));

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (this.shortcuts) {
      const dispose = this.shortcuts.register({
        id: 'app.expandPanel',
        title: 'shortcuts.actions.expandPanel',
        group: 'shortcuts.groups.general',
        defaults: {
          'web:macos': { code: 'BracketRight', modifiers: ['control', 'shift'] as const },
          'desktop:macos': { code: 'BracketRight', modifiers: ['control', 'shift'] as const },
          'web:windows': { code: 'BracketRight', modifiers: ['primary', 'shift'] as const },
          'desktop:windows': { code: 'BracketRight', modifiers: ['primary', 'shift'] as const },
          'web:linux': { code: 'BracketRight', modifiers: ['primary', 'shift'] as const },
          'desktop:linux': { code: 'BracketRight', modifiers: ['primary', 'shift'] as const },
        },
      });
      destroyRef.onDestroy(dispose);
    }
    // Library gap: the desktop paneModeEffect opens ion-menu and Ionic focuses its host on
    // load, stealing the first keyboard focus from the page. Keep the initial focus on the
    // page until the user interacts; once they do, the menu owns focus as usual.
    let interacted = false;
    const beforeInteraction = () => (interacted = true);
    const keepInitialFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (interacted || !target || target.tagName !== 'ION-MENU') return;
      const root = this.host.nativeElement;
      if (root.ownerDocument.activeElement === target) target.blur();
    };
    const root = this.host.nativeElement;
    root.addEventListener('focusin', keepInitialFocus, true);
    root.addEventListener('pointerdown', beforeInteraction, true);
    root.addEventListener('keydown', beforeInteraction, true);
    destroyRef.onDestroy(() => {
      root.removeEventListener('focusin', keepInitialFocus, true);
      root.removeEventListener('pointerdown', beforeInteraction, true);
      root.removeEventListener('keydown', beforeInteraction, true);
    });
    // A page may publish its left part only after its chunk loads: the menu waits for the first navigation, so the items
    // of the routes do not show before it. The library makes it visible again at the end of that navigation.
    let waiting = !this.shellRouter.navigated;
    if (waiting) this.menuService.visible.set(false);
    this.shellRouter.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.url.set(this.shellRouter.url);
        waiting = false;
        return;
      }
      // Stopped for good, not followed by another navigation: there is no page to wait for.
      const stopped =
        event instanceof NavigationError ||
        (event instanceof NavigationCancel &&
          event.code !== NavigationCancellationCode.Redirect &&
          event.code !== NavigationCancellationCode.SupersededByNewNavigation);
      if (!waiting || !stopped) return;
      waiting = false;
      this.menuService.visible.set(true);
    });

    // Library gap: no option hides a collapsed menu. `visible` is shared and the library resets it on each navigation, so
    // it is read here too; what this effect hid is shown again only while the page is still one that hides it.
    let hid = false;
    effect(() => {
      const hide = this.sidebarHidden();
      const visible = this.menuService.visible();
      const collapses = this.collapsesHere();
      if (hide && visible) this.menuService.visible.set(false);
      else if (!hide && hid && !visible && collapses) this.menuService.visible.set(true);
      hid = hide;
    });

    // The hover mode starts collapsed, whatever the stored choice, which the other modes take back.
    let previous = '';
    effect(() => {
      const mode = this.sideMenu();
      const desktop = this.desktop();
      if (mode === 'hover' && previous !== 'hover' && desktop) {
        this.menuService.fixed.set(false);
        this.menuService.collapsed.set(true);
      }
      previous = mode;
    });

    // An external right-panel request (requestRightPanelEntry) opens the right region on a
    // wide viewport and the drawer at the narrow breakpoint, once per new request token. A
    // request issued before this shell mounted is not treated as new. A docked panel smaller
    // than the request's `instance.minWidth` grows to it, limited by the center minimum, and
    // is never shrunk; a floating panel keeps its size.
    this.lastPanelRequest = rightPanelRequest()?.token ?? 0;
    effect(() => {
      const request = rightPanelRequest();
      if (!request || request.token === this.lastPanelRequest) return;
      this.lastPanelRequest = request.token;
      untracked(() => {
        if (this.narrow()) {
          this.mobileInspectorOpen.set(true);
          this.rememberDrawer();
        } else {
          this.rightVisibility.set(true);
          const minWidth = request.instance?.minWidth;
          if (
            this.rightPosition() !== 'floating' &&
            typeof minWidth === 'number' &&
            minWidth > this.rightWidth()
          ) {
            this.rightWidth.set(Math.max(this.rightWidth(), Math.min(minWidth, this.maxRightWidth())));
          }
        }
      });
    });

    const follow = (media: () => string, matches: WritableSignal<boolean>): void => {
      effect((onCleanup) => {
        const query = media();
        if (typeof matchMedia !== 'function') return;
        const list = matchMedia(query);
        const sync = () => matches.set(list.matches);
        sync();
        list.addEventListener('change', sync);
        onCleanup(() => list.removeEventListener('change', sync));
      });
    };
    follow(() => `(max-width: ${this.mobileBreakpoint()}px)`, this.narrow);
    follow(() => this.shellModel().menu.when, this.desktop);

    // The side panel reads the width the shell gave its region, never a mid-transition measurement.
    effect(() => {
      const width = this.rightPanelWidth();
      const panels = this.panels;
      if (panels?.panelWidth) untracked(() => panels.panelWidth.set(width));
    });

    afterNextRender(() => {
      const root = this.shellRoot()?.nativeElement;
      if (!root || typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) this.shellSize.set({ width, height });
      });
      observer.observe(root);
      destroyRef.onDestroy(() => observer.disconnect());
    });

    // Open, width and expanded belong to the session on screen; the edge stays global.
    const panels = this.panels;
    if (panels) {
      let shown = '';
      // What the shell showed last: only a difference from it is a change of the user.
      let seen = { open: false, width: 0, expanded: false };
      effect(() => {
        const key = panels.key();
        // Without a workspace there is no panel of a session: the configured region stays.
        const open = key === 'draft:' ? (panels.state(key)?.open ?? this.initial.right.visibility) : panels.isOpen(key);
        const stored = panels.state(key);
        const current = {
          open: this.rightVisibility(),
          width: this.rightWidth(),
          expanded: this.rightExpanded(),
        };
        untracked(() => {
          const wanted = {
            open,
            width: stored?.width ?? Math.max(SHELL_RIGHT_MIN_WIDTH, this.initial.right.width),
            expanded: stored?.expanded ?? this.initial.right.expanded,
          };
          if (key === shown) {
            const changed = Object.fromEntries(
              Object.entries(current).filter(([name, value]) => seen[name as keyof typeof seen] !== value)
            );
            if (Object.keys(changed).length) {
              seen = current;
              panels.patch(key, changed);
              return;
            }
            if (wanted.open === current.open && wanted.width === current.width && wanted.expanded === current.expanded) {
              return;
            }
          }
          shown = key;
          seen = wanted;
          // The last tab closed, or the session on screen has its panel closed.
          if (!wanted.open) this.mobileInspectorOpen.set(false);
          this.rightVisibility.set(wanted.open);
          this.rightWidth.set(wanted.width);
          this.rightExpanded.set(wanted.expanded);
        });
      });
    }

    let written = JSON.stringify(this.initial);
    let pending: ShellLayoutState | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      if (!pending) return;
      const serialized = JSON.stringify(pending);
      if (serialized !== written) {
        written = serialized;
        this.layoutStore.actions.replace(pending);
      }
      pending = null;
    };
    effect(() => {
      pending = this.layoutSnapshot();
      clearTimeout(timer);
      timer = setTimeout(flush, PERSIST_DEBOUNCE_MS);
    });
    destroyRef.onDestroy(() => {
      clearTimeout(timer);
      flush();
    });
  }

  /**
   * @description Opens or closes the narrow right-sidebar drawer.
   * @returns {void}
   */
  protected toggleMobileInspector(): void {
    this.mobileInspectorOpen.update((open) => !open);
    this.rememberDrawer();
  }

  /**
   * @description Closes the narrow right-sidebar drawer.
   * @returns {void}
   */
  protected closeMobileInspector(): void {
    this.mobileInspectorOpen.set(false);
    this.rememberDrawer();
  }

  /** The person opened or shut the drawer: the panel of the session remembers it. */
  private rememberDrawer(): void {
    this.panels?.patch(this.panels.key(), { open: this.mobileInspectorOpen() });
  }

  /**
   * @description Shows or hides the footer from its toggle.
   * @returns {void}
   */
  protected handleToggleFooter(): void {
    this.footerVisibility.update((visible) => !visible);
  }

  /**
   * @description Hides the footer from the close button inside it.
   * @summary Does what the toggle does and moves the focus to the toggle of the top bar, where there is one.
   * @returns {void}
   */
  protected handleCloseFooter(): void {
    this.handleToggleFooter();
    this.host.nativeElement.querySelector<HTMLElement>('[data-testid="root-shell-top-footer-toggle"] button')?.focus();
  }

  /**
   * @description Opens or closes the right sidebar from the header toggle.
   * @summary At 768px and below it toggles the drawer; above it toggles `rightVisibility`.
   * @returns {void}
   */
  protected handleToggleRight(): void {
    if (this.narrow()) {
      this.toggleMobileInspector();
      return;
    }
    this.rightVisibility.update((visible) => !visible);
  }

  /**
   * @description Toggles the expanded layout on the `app.expandPanel` shortcut (Ctrl+Shift+] by
   * default), unless focus is in an editable field.
   * @param {KeyboardEvent} event - Document keydown.
   * @returns {void}
   */
  @HostListener('document:keydown', ['$event'])
  protected handleKeydown(event: KeyboardEvent): void {
    const matched = this.shortcuts
      ? this.shortcuts.matches('app.expandPanel', event)
      : event.ctrlKey &&
        event.shiftKey &&
        (event.code === 'BracketRight' || event.key === ']' || event.key === '}');
    if (!matched) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (!this.rightDocked()) return;
    event.preventDefault();
    this.rightExpanded.update((expanded) => !expanded);
  }
}
