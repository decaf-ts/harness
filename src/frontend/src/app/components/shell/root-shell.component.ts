/**
 * @module components/root-shell
 * @description Application root shell of the harness client.
 * @summary Copied from for-angular `src/lib/components/structure/shell/shell.component.ts`
 * (re-sync by hand when the library shell changes) and extended with the harness extras:
 * the `top`, `bottom`, `footer`, movable `right` and `absolute` regions, the persisted
 * layout store and the header toggles for the footer and right sidebar. The left sidebar is
 * the library `ngx-decaf-imenu`, the header the shell's `app-shell-header` (search and shell
 * toggles; theme and language controls live in the menu footer). The header is narrow-only by
 * default (`headerEnabled` lets a page or shell force it on wider viewports), and the
 * menu/header visibility follows `NgxMenuService`.
 */
import { CommonModule } from '@angular/common';
import type { Type } from '@angular/core';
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
import { OperationKeys, type PrimaryKeyType } from '@decaf-ts/db-decorators';
import {
  DcfButtonComponent,
  DcfIMenuComponent,
  DcfIconComponent,
  DcfLogoComponent,
  DcfModelDirective,
  DcfTooltipDirective,
  Dynamic,
  NgxMenuService,
  DECAF_MENU_CONFIG,
  mergeTheme,
} from '@decaf-ts/for-angular';
import { HarnessPreferencesService, DcfHarnessRightPanelStateService, rightPanelRequest } from '@harness/ui';
import type { IDecafMenuConfig, IDcfMenuItem } from '@decaf-ts/for-angular';
import { IonSplitPane } from '@ionic/angular';
import { NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ShellAbsoluteComponent } from './absolute/absolute.component';
import { ShellBottomComponent } from './bottom/bottom.component';
import { ShellFooterComponent } from './footer/footer.component';
import { ShellHeaderComponent } from './header/header.component';
import { ShellMainComponent } from './main/main.component';
import { ShellMenuActionsComponent } from '../shell-menu-actions/shell-menu-actions.component';
import { ShellRightComponent } from './right/right.component';
import { ShellModel } from './ShellModel';
import { ShellSlotDirective } from './slot.directive';
import type { ShellSlot } from './slot.directive';
import type { ShellLayoutState } from './store/shell-layout.store';
import { normalizeShellLayout, shellLayoutStore } from './store/shell-layout.store';
import { loadSidebarState, saveSidebarState } from './store/sidebar-state';
import type { ShellHeaderBackground } from './header/theme';
import type { IRootShellTheme } from './theme';
import { rootShellTheme, SHELL_CONTENT_ID, shellTheme as libraryShellTheme } from './theme';
import { ShellTopComponent } from './top/top.component';
import { MenuService } from '../../services/menu.service';
import type { ShellDockPosition, ShellPoint, ShellRegionPosition, RouteSidebar } from './types';
import { SHELL_FOOTER_MIN_HEIGHT, SHELL_RIGHT_MIN_WIDTH } from './types';

/** Debounce, in milliseconds, of layout writes to the persisted store. */
const PERSIST_DEBOUNCE_MS = 250;

/**
 * @description Root layout shell of the harness client.
 * @summary Application shell copied from for-angular
 * `src/lib/components/structure/shell/` (component, template, styles, theme and ShellModel)
 * and adapted to the harness: `ion-split-pane` → `ngx-decaf-imenu`
 * (route-driven, logo in `menuHeader`, optional menu footer), `ngx-decaf-header`
 * (search, theme, language, mobileOnly) and the content grid with the router outlet.
 * `NgxMenuService.visible()` controls the menu, `NgxMenuService.headerVisible()` the header;
 * configuration arrives as a {@link ShellModel} — from the `model` input (instance or registered
 * name), from the repository when a `modelId` is present, or from class defaults — and maps 1:1
 * onto the hosted components' inputs.
 *
 * On top of the copy, the harness adds the `top`, `bottom`, `footer`, movable `right`
 * and `absolute` regions, projected from the caller (`[top]`, `[main]`/default, `[bottom]`,
 * `[footer]`, `[right]`, `[absolute]`). Region state is re-exposed as shell models
 * (visibility, resizable, size, minWidth, right sidebar position, floating position, expanded)
 * bound two-way to the regions; the grid tracks are computed from those models and sidebar
 * widths are clamped so the center column keeps `max(mainMinWidth, bottomMinWidth)`. The layout
 * persists through the frontend runtime store ({@link shellLayoutStore}) under
 * `harness.shell-layout.v1`.
 *
 * The header carries the footer toggle and the right sidebar toggle (the drawer at 768px and
 * below) in its `slot="end"` projection; without the header both sit at the end of the `top` region. The shell also opens the closed right region — or the
 * narrow drawer — whenever an external `requestRightPanelEntry` request arrives. When a page left part replaces the route menu
 * (`menuHeader`), the expanded header renders the logo row (icon-only 24 px logo unless the
 * logo config sets `iconSize`, collapse/pin button at the row end) above its own-line actions
 * row (`app-shell-menu-actions`, icons or list mode) and the page-left header; the 48px rail
 * holds a 36px logo/toggle slot (pin overlaid, revealed on hover/focus) with the actions 4px
 * below. The shell also neutralises the library imenu hover/focus auto-expand and auto-collapse
 * for its rendered menu instance so the menu changes state only when the toggle is activated.
 * With a page left part the menu is either the rail or expanded and pinned, never floating over
 * the content.
 * The right sidebar menu moves it to another edge,
 * expands it over the center column (also Ctrl+Shift+]) or detaches it to a floating window.
 * Each region renders only when the caller projects content into its slot (the projecting
 * component imports `ShellSlotDirective`) and, when the active route hides both menu and
 * header (`NgxMenuService.visible()` and `headerVisible()` false), only the `main` region
 * renders.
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
    CommonModule,
    DcfButtonComponent,
    DcfIMenuComponent,
    DcfIconComponent,
    DcfLogoComponent,
    DcfTooltipDirective,
    IonSplitPane,
    ShellAbsoluteComponent,
    ShellBottomComponent,
    ShellFooterComponent,
    ShellHeaderComponent,
    ShellMainComponent,
    ShellMenuActionsComponent,
    ShellRightComponent,
    ShellTopComponent,
    TranslatePipe,
  ],
  templateUrl: './root-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RootShellComponent extends DcfModelDirective<ShellModel> {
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

  /**
   * @description Writable backing record of {@link RootShellComponent.shellModel}.
   * @summary Seeded with the {@link ShellModel} class defaults and replaced by
   * {@link RootShellComponent.resolveShell}.
   * @type {WritableSignal<ShellModel>}
   */
  private readonly shellRecord = signal<ShellModel>(new ShellModel());

  /**
   * @description Resolved configuration in force.
   * @summary The `model` input instance when present; otherwise the record loaded from the
   * repository (via `modelId`) or the {@link ShellModel} defaults. Reading it in the template
   * keeps every hosted input reactive to model changes.
   * @type {Signal<ShellModel>}
   */
  readonly shellModel = this.shellRecord.asReadonly();

  /**
   * @description Content column classes in force.
   * @summary The theme's `shell` slot plus the caller's `className`, joined once so the
   * template needs a single `[ngClass]` binding; `shellFull` is added when the menu is hidden
   * so the content takes the full width instead of reserving the collapsed rail margin.
   * @type {Signal<string>}
   */
  override get elementClass() {
    const menuShown = this.menuService.visible() && !this.sidebarHidden();
    const shellMargin =
      menuShown && !this.menuService.fixed()
        ? 'min-[1200px]:ml-12'
        : libraryShellTheme.shellFull;
    return [libraryShellTheme.shell, shellMargin, rootShellTheme.root, this.className()]
      .filter(Boolean)
      .join(' ');
  }

  /** Shared workspace and branding preferences. */
  protected readonly preferences = inject(HarnessPreferencesService);

  /**
   * @description Whether the collapsed sidebar is fully hidden.
   * @summary True on a `setting` page ({@link RouteSidebar}) in `hidden` collapsed-sidebar
   * mode while the sidebar is collapsed and not pinned; the sidebar is not rendered and the content
   * takes the full width.
   * @type {Signal<boolean>}
   */
  protected readonly sidebarHidden = computed(
    () =>
      this.routeSidebar() === 'setting' &&
      this.preferences.workspace().sidebarCollapse === 'hidden' &&
      this.menuService.collapsed() &&
      !this.menuService.fixed(),
  );

  /** Custom logo asset URL at the current version, or `null` for the default assets. */
  protected readonly logoAssetUrl = computed(() => this.preferences.logoUrl());
  /** Logo icon source for the route menu and workspace header. */
  protected readonly logoIconSrc = computed(
    () => this.logoAssetUrl() ?? this.shellModel().logo.iconSrc,
  );
  /** Light-theme logo source for the route menu. */
  protected readonly logoLightSrc = computed(
    () => this.logoAssetUrl() ?? this.shellModel().logo.logoSrc,
  );
  /** Dark-theme logo source for the route menu. */
  protected readonly logoDarkSrc = computed(
    () => this.logoAssetUrl() ?? this.shellModel().logo.logoSrcDark,
  );

  /**
   * @description Brand text for a logo title or alternative text
   * @summary Uses the configured harness name when non-empty, otherwise the
   * supplied fallback.
   * @param {string} [fallback] - value used when no harness name is set.
   * @return {string} the branding text.
   */
  protected logoText(fallback?: string): string {
    const name = this.preferences.branding().harnessName.trim();
    return name.length ? name : (fallback ?? "");
  }

  /**
   * @description Expand the sidebar from the hidden collapsed mode
   * @return {void}
   */
  protected handleExpandSidebar(): void {
    // Pin first: a freshly mounted desktop menu re-collapses unless it is fixed.
    this.menuService.fixed.set(true);
    this.menuService.collapsed.set(false);
    this.storeSidebar();
  }

  /**
   * @description Stores a state change made by the library menu.
   * @summary Skipped with a page left part: the library button is not rendered there, so its
   * changes come from the breakpoint and are not a user choice.
   * @returns {void}
   */
  protected saveSidebar(): void {
    if (!this.menuHeader()) this.storeSidebar();
  }

  /** Stores the sidebar state the user just chose, so it survives a reload. */
  private storeSidebar(): void {
    // A state forced by the page is never the user's choice.
    if (this.routeSidebar() === 'fixed') return;
    // Below the split pane the library forces the rail open; that is not a user choice.
    if (typeof matchMedia === 'function' && !matchMedia(this.shellModel().menu.when).matches) return;
    saveSidebarState({
      collapsed: this.menuService.collapsed(),
      fixed: this.menuService.fixed(),
    });
  }

  /**
   * @description Stable content id shared by the split pane, the imenu and the outlet wrapper.
   * @type {string}
   */
  readonly contentId: string = SHELL_CONTENT_ID;

  /**
   * @description Shared sidebar presentation state and per-route menu visibility.
   * @summary The shell never keeps its own copy: `collapsed`/`fixed` are two-way bound from
   * here and `visible()` decides whether the imenu renders at all.
   * @type {NgxMenuService}
   */
  protected readonly menuService = inject(NgxMenuService);

  /**
   * @description App shell menu bridge; `layoutInstant()` suppresses the rail width transition
   * for the entry frame (see {@link MenuService.suppressLayoutTransition}).
   * @type {MenuService}
   */
  protected readonly appMenu = inject(MenuService);

  /**
   * @description Router used to delay the first menu render until the initial navigation settles,
   * so a lazy page can publish its left part (menu expanded and pinned) before the sidebar paints.
   * @type {Router}
   */
  private readonly shellRouter = inject(Router);

  /** Sidebar behaviour of the page on screen. */
  private readonly routeSidebar = signal(this.readRouteSidebar());

  /** Whether the page keeps the sidebar expanded; below the split pane the drawer rules instead. */
  protected readonly sidebarFixed = computed(() => this.routeSidebar() === 'fixed' && !this.compact());

  /** The deepest `data.sidebar` of the active route. */
  private readRouteSidebar(): RouteSidebar | undefined {
    let value: RouteSidebar | undefined;
    for (let route = this.shellRouter.routerState?.snapshot.root; route; route = route.firstChild!) {
      value = (route.data?.['sidebar'] as RouteSidebar | undefined) ?? value;
    }
    return value;
  }

  /**
   * @description Whether the first navigation has settled; the sidebar stays unrendered until then
   * so it never paints the default collapsed rail before a page applies its entry state.
   * @type {Signal<boolean>}
   */
  protected readonly menuReady = signal(this.shellRouter.navigated);

  /**
   * @description Rendered library menu instance whose hover/focus auto-expand and auto-collapse are neutralised.
   * @summary The shell replaces `handlePanelMouseEnter`/`handlePanelFocusIn` and
   * `handlePanelMouseLeave`/`handlePanelFocusOut` on this instance (library gap: no input for
   * either) so the collapsed rail stays collapsed on hover/focus, with the toggle revealed in
   * place as in upstream dsh, and an open unpinned menu stays open when the pointer or focus leaves.
   * @type {Signal<DcfIMenuComponent | undefined>}
   */
  private readonly imenu = viewChild(DcfIMenuComponent);

  /**
   * @description Whether the sidebar renders in its 48px collapsed rail state.
   * @summary Drives the Workspace menu header: the 36px logo/toggle slot with Home 4px below
   * in the rail, the logo row above the own-line actions row and page-left header when expanded.
   * @type {Signal<boolean>}
   */
  protected readonly menuHeaderRail = computed(
    () => this.menuService.collapsed() && !this.menuService.fixed(),
  );

  /**
   * @description Switches the menu of a page left part between its two states: the collapsed rail
   * and the expanded, pinned menu.
   * @returns {void}
   */
  protected toggleMenuCollapse(): void {
    const expand = this.menuHeaderRail();
    this.menuService.fixed.set(expand);
    this.menuService.collapsed.set(!expand);
    this.storeSidebar();
  }

  protected readonly menuConfig = inject<IDecafMenuConfig | null>(DECAF_MENU_CONFIG, { optional: true });

  /**
   * @description Destroyed flag guarding model writes in async continuations.
   * @summary Set during Angular destruction so a repository read that completes later cannot
   * write {@link RootShellComponent.shellModel}.
   * @type {boolean}
   */
  private destroyed = false;

  private readonly layoutStore = shellLayoutStore.create();
  private readonly initial: ShellLayoutState = normalizeShellLayout(this.layoutStore.getSnapshot());

  /** Right sidebar state. */
  readonly rightVisibility = model(this.initial.right.visibility);
  readonly rightResizable = model(true);
  readonly rightWidth = model(Math.max(SHELL_RIGHT_MIN_WIDTH, this.initial.right.width));
  readonly rightHeight = model(this.initial.right.height);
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

  /** Menu items pushed by a component; `undefined` falls back to the route-driven menu. */
  readonly menuItems = input<IDcfMenuItem[] | undefined>(undefined);
  /** Optional component projected into the menu header in place of the brand logo. */
  readonly menuHeader = input<Type<unknown> | null>(null);

  /** Menu items handed to the library menu; a custom menu header hides the route-driven menu. */
  protected readonly effectiveMenuItems = computed<IDcfMenuItem[] | undefined>(() => {
    const items = this.menuItems();
    if (items !== undefined) return items;
    return this.menuHeader() ? [] : undefined;
  });

  /** Whether a page or shell explicitly enables the header on wider viewports. */
  readonly headerEnabled = model<boolean>(false);
  /** Header background variant forwarded to `app-shell-header`. */
  readonly headerBackground = input<ShellHeaderBackground>('transparent');
  /** Viewport width, in pixels, at and below which the shell is narrow. */
  readonly mobileBreakpoint = input<number>(768);

  /** Whether the viewport is at the drawer breakpoint or below. */
  protected readonly narrow = signal(false);
  /** Whether the narrow right-sidebar drawer is open. */
  protected readonly mobileInspectorOpen = signal(false);
  private readonly panels = inject(DcfHarnessRightPanelStateService, { optional: true });
  /** Token of the last external right-panel request this shell already opened for. */
  private lastPanelRequest = 0;
  private readonly shellSize = signal({
    width: typeof innerWidth === 'number' ? innerWidth : 1280,
    height: typeof innerHeight === 'number' ? innerHeight : 800,
  });
  private readonly shellRoot = viewChild<ElementRef<HTMLElement>>('shellRoot');

  /** Direct content children carrying a region slot attribute. */
  private readonly slotDirectives = contentChildren(ShellSlotDirective, { descendants: false });

  /** Names of the slots actually projected by the caller. */
  private readonly projectedSlots = computed<ReadonlySet<ShellSlot>>(
    () => new Set(this.slotDirectives().map((directive) => directive.slot)),
  );

  /** Whether the active route hides both the menu and the header (login layout). */
  protected readonly minimal = computed(() => !this.menuService.visible() && !this.menuService.headerVisible());
  /** Whether the viewport is below the split-pane breakpoint, where the sidebar is a drawer. */
  protected readonly compact = signal(false);

  /** Whether the header renders: below the split-pane breakpoint, or wider when explicitly enabled. */
  protected readonly headerOn = computed(
    () =>
      !this.minimal() &&
      this.menuService.headerVisible() &&
      (this.narrow() || this.compact() || this.headerEnabled()),
  );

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

  /** Id of the right sidebar, referenced by the header toggle `aria-controls`. */
  protected readonly rightId = computed(() => `${this.uid()}-right`);
  /** Id of the footer, referenced by the footer toggle `aria-controls`. */
  protected readonly footerId = computed(() => `${this.uid()}-footer`);
  /** `aria-expanded` of the header toggle. */
  protected readonly toggleExpanded = computed(() => this.rightOpen());

  /** Snapshot of the persisted layout, derived from the models. */
  private readonly layoutSnapshot = computed<ShellLayoutState>(() => ({
    right: {
      visibility: this.rightVisibility(),
      width: this.rightWidth(),
      height: this.rightHeight(),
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
    super();
    const destroyRef = inject(DestroyRef);
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    this.shellRouter.events
      .pipe(
        filter((event) => event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError),
        takeUntilDestroyed(destroyRef)
      )
      .subscribe(() => {
        this.routeSidebar.set(this.readRouteSidebar());
        this.menuReady.set(true);
      });
    effect(() => {
      const source = this.model() as ShellModel | string | undefined;
      const id = this.modelId();
      untracked(() => void this.resolveShell(source, id));
    });

    // An external right-panel request (requestRightPanelEntry) opens the right region on a
    // wide viewport and the drawer at the narrow breakpoint, once per new request token. A
    // request issued before this shell mounted is not treated as new.
    this.lastPanelRequest = rightPanelRequest()?.token ?? 0;
    effect(() => {
      const request = rightPanelRequest();
      if (!request || request.token === this.lastPanelRequest) return;
      this.lastPanelRequest = request.token;
      untracked(() => {
        if (this.narrow()) {
          this.mobileInspectorOpen.set(true);
          this.rememberDrawer();
        } else this.rightVisibility.set(true);
      });
    });

    // Library gap: DcfIMenuComponent auto-expands an unpinned collapsed rail on mouseenter
    // (200 ms) and on focusin, while upstream dsh keeps the rail collapsed and reveals the
    // toggle in place (evidence: upstream-toggle.md; verified in a browser prototype). It also
    // collapses an open unpinned menu on mouseleave and focusout, so reaching for the right
    // sidebar toggle closed it. The library is read-only and has no input for either, so
    // neutralise the four handlers on the rendered instance; only the button click changes the
    // state. The effect re-applies when the rendered imenu instance changes (footer/no-footer
    // branches).
    effect(() => {
      const imenu = this.imenu();
      if (!imenu) return;
      const handlers = imenu as unknown as {
        handlePanelMouseEnter: () => void;
        handlePanelFocusIn: () => void;
        handlePanelMouseLeave: () => void;
        handlePanelFocusOut: () => void;
      };
      handlers.handlePanelMouseEnter = () => undefined;
      handlers.handlePanelFocusIn = () => undefined;
      handlers.handlePanelMouseLeave = () => undefined;
      handlers.handlePanelFocusOut = () => undefined;
    });

    const stored = loadSidebarState();
    if (stored) {
      this.menuService.fixed.set(stored.fixed);
      this.menuService.collapsed.set(stored.collapsed);
    }

    // The header carries the only menu toggle once the split pane turns the sidebar into a drawer.
    effect((onCleanup) => {
      const when = this.shellModel().menu.when;
      if (typeof matchMedia !== 'function') return;
      const query = matchMedia(when);
      const sync = () => this.compact.set(!query.matches);
      sync();
      query.addEventListener('change', sync);
      onCleanup(() => query.removeEventListener('change', sync));
    });

    // With a page left part the menu is the rail or pinned, never open over the content. The
    // library collapses an unpinned menu when the window grows back from the drawer, so the state
    // of before the drawer is applied again. Runs before the drawer reset below, which discards
    // the state a page applies on entry.
    let rail = false;
    let drawer = false;
    effect(() => {
      const collapsed = this.menuService.collapsed();
      const fixed = this.menuService.fixed();
      const compact = this.compact();
      if (!this.menuHeader()) {
        rail = drawer = false;
        return;
      }
      if (compact) {
        drawer = true;
        if (collapsed || fixed) rail = !fixed;
        return;
      }
      if (!drawer) rail = collapsed && !fixed;
      else {
        drawer = false;
        // The library changed its own copy: the binding does not see a value that went and came back.
        const imenu = untracked(this.imenu);
        imenu?.fixed.set(!rail);
        imenu?.collapsed.set(rail);
        this.menuService.collapsed.set(rail);
      }
      if (!rail) this.menuService.fixed.set(true);
    });

    // A fixed page holds the sidebar expanded, over whatever is applied after entry. Leaving it
    // gives back the stored choice, or the state found on entry when nothing was ever stored.
    let before: { collapsed: boolean; fixed: boolean } | null = null;
    effect(() => {
      const collapsed = this.menuService.collapsed();
      const fixed = this.menuService.fixed();
      const hold = this.sidebarFixed();
      const onFixedPage = this.routeSidebar() === 'fixed';
      untracked(() => {
        if (hold) {
          before ??= loadSidebarState() ?? { collapsed, fixed };
          this.menuService.fixed.set(true);
          this.menuService.collapsed.set(false);
        } else if (!onFixedPage && before) {
          const back = loadSidebarState() ?? before;
          before = null;
          this.menuService.fixed.set(back.fixed);
          this.menuService.collapsed.set(back.collapsed);
        }
      });
    });

    // The drawer has no rail or pinned mode. The library resets both flags only when the breakpoint
    // is crossed, so state applied later (stored choice, page entry) is reset here.
    effect(() => {
      if (!this.compact() || (!this.menuService.collapsed() && !this.menuService.fixed())) return;
      this.menuService.collapsed.set(false);
      this.menuService.fixed.set(false);
    });

    effect((onCleanup) => {
      const breakpoint = this.mobileBreakpoint();
      if (typeof matchMedia !== 'function') return;
      const query = matchMedia(`(max-width: ${breakpoint}px)`);
      const sync = () => this.narrow.set(query.matches);
      sync();
      query.addEventListener('change', sync);
      onCleanup(() => query.removeEventListener('change', sync));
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
   * @description Resolves the {@link RootShellComponent.shellModel} record from the model sources.
   * @summary A model instance wins immediately; a registered name is published to `modelName`
   * so the repository chain can resolve, and a non-empty `modelId` delegates to the inherited
   * `load` (pinned to {@link OperationKeys.READ}, the only way its operation gate lets a plain
   * read through). The record the base wrote on the `model` signal replaces the local record;
   * when no source resolves — no repository registered for the model included — the record
   * keeps the {@link ShellModel} class defaults. Guarded against writes after teardown.
   * @param {ShellModel | string | undefined} source - Model instance or registered name from the `model` input.
   * @param {PrimaryKeyType} id - Primary key of the record to read when a repository is available.
   * @return {Promise<void>} Resolves once the record signal reflects the resolved source.
   */
  private async resolveShell(source: ShellModel | string | undefined, id: PrimaryKeyType): Promise<void> {
    if (typeof source === 'string') {
      this.modelName.set(source);
    } else if (source) {
      if (!this.destroyed) {
        this.shellRecord.set(source);
      }
      return;
    }
    if (id && `${id}`.trim().length) {
      this.activeOperation.set(OperationKeys.READ);
      await this.refresh(id);
      const record = this.model() as ShellModel | undefined;
      if (record && !this.destroyed) {
        this.shellRecord.set(record);
      }
    }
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
   * @description Toggles the expanded layout on Ctrl+Shift+], unless focus is in an editable field.
   * @param {KeyboardEvent} event - Document keydown.
   * @returns {void}
   */
  @HostListener('document:keydown', ['$event'])
  protected handleKeydown(event: KeyboardEvent): void {
    if (!event.ctrlKey || !event.shiftKey) return;
    if (event.code !== 'BracketRight' && event.key !== ']' && event.key !== '}') return;
    const target = event.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (!this.rightDocked()) return;
    event.preventDefault();
    this.rightExpanded.update((expanded) => !expanded);
  }
}
