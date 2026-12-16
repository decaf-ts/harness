import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from "@angular/core";
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from "@angular/router";
import { CurrencyPipe } from "@angular/common";
import type { Subscription } from "rxjs";
import { filter } from "rxjs/operators";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import {
  HARNESS_DESTINATIONS,
  HarnessBreadcrumbComponent,
  HarnessCommandPaletteComponent,
  HarnessRailComponent,
  HarnessRecoverableGroupComponent,
  HarnessShellComponent,
  activeDestinationId,
  buildHarnessRailItems,
  groupSessionsByRecency,
  type HarnessBreadcrumbItem,
  type HarnessCommand,
  type HarnessDestination,
  type HarnessRailItem,
  type HarnessRailItemId,
} from "@decaf-ts/for-angular/harness-ui";
import { TranslateService } from "@ngx-translate/core";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type CostTotals,
  type HarnessSession,
} from "../services/harness-api.client";
import { DecafSlotComponent } from "../plugins/decaf-slot.component";
import { ContributionRegistry } from "../plugins/contribution-registry";
import { HarnessChatInspector } from "../pages/chat/chat-inspector.component";
import { HarnessRecoveryService } from "../services/harness-recovery.service";
import { pluginSatisfies } from "../plugins/plugin-route.guard";
import { DecafDesktopOverlayComponent } from "../plugins/decaf-desktop-overlay.component";
import { ThemeService } from "../plugins/theme.service";
import { asError } from "../utils/errors";

interface SidebarPluginStatus {
  id: string;
  label: string;
  state: "active" | "inactive" | "error";
  detail?: string;
}

const ROUTING_DESTINATION: HarnessDestination = {
  id: "routing",
  labelKey: "harness.nav.routing",
  route: "/routing",
  icon: "\u21c4",
};

/**
 * @description Application shell of the harness client
 * @summary Composes the Phase-2 `harness-ui` chrome — an icon rail, a chat-only
 * sessions context sidebar, the top bar, the main outlet and a contextual
 * inspector — around the routed surface. The rail only advertises destinations
 * whose capability plugin is enabled (core Sessions is always present; creator
 * never appears when disabled), sessions are grouped by recency and searchable,
 * and the top bar carries the breadcrumb, live cost, the persisted
 * colour-scheme switch and the command-palette trigger. The sessions sidebar
 * renders only on chat routes and starts closed in the narrow-viewport drawer;
 * Escape, the backdrop, and the close control dismiss it.
 * @class AppShellComponent
 * @category Client
 */
@Component({
  selector: "ngx-harness-shell",
  templateUrl: "./app-shell.component.html",
  styleUrls: ["./app-shell.component.scss"],
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    CurrencyPipe,
    DecafTranslatePipe,
    DecafSlotComponent,
    DecafDesktopOverlayComponent,
    HarnessBreadcrumbComponent,
    HarnessCommandPaletteComponent,
    HarnessRailComponent,
    HarnessRecoverableGroupComponent,
    HarnessShellComponent,
    HarnessChatInspector,
  ],
  standalone: true,
})
export class AppShellComponent implements OnInit, OnDestroy {
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly themes = inject(ThemeService);
  private readonly contributions = inject(ContributionRegistry);
  private readonly log = Logging.for("HarnessAppShell");
  /**
   * @description Shared session auto-resume state
   * @summary Backs the sidebar **Recoverable** group. The plugin gate lives here
   * so a disabled `session-auto-resume` plugin contributes no group and no
   * placeholder.
   * @type {HarnessRecoveryService}
   */
  readonly recovery = inject(HarnessRecoveryService);
  private registrySubscription?: () => void;
  private narrowViewport?: MediaQueryList;
  private readonly onViewportChange = (event: MediaQueryListEvent): void => {
    this.collapsed.set(event.matches);
  };
  /** Handles global sidebar, inspector, and Escape shortcut keys. */
  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || target?.isContentEditable) {
      return;
    }
    if (event.key === "[") {
      this.sidebarOpen.update((open) => !open);
    } else if (event.key === "]") {
      this.showInspector.update((open) => !open);
    } else if (event.key === "Escape") {
      if (this.sidebarOpen()) this.sidebarOpen.set(false);
    }
  };

  readonly collapsed = signal(false);
  readonly sidebarOpen = signal(true);
  readonly showInspector = signal(true);
  readonly inspectorTab = signal("activity");
  readonly sessionQuery = signal("");
  readonly sessions = signal<HarnessSession[]>([]);
  readonly plugins = signal<SidebarPluginStatus[]>([]);
  readonly costTotals = signal<CostTotals | null>(null);
  readonly language = signal("en");
  readonly colorScheme = this.themes.colorScheme;
  readonly paletteOpen = signal(false);
  readonly currentUrl = signal(this.router.url);
  /**
   * @description Whether the sessions context sidebar belongs on this route
   * @summary The session list is only contextual on the chat destination. On
   * every other route it is hidden by default so it is no longer "always
   * there", while the rail keeps navigation available.
   * @type {Signal<boolean>}
   */
  readonly contextSidebarAvailable = computed(() => {
    const path = this.currentUrl().split("?")[0];
    return path === "/chat" || path.startsWith("/chat/");
  });

  /**
   * @description Whether the sessions context sidebar is currently rendered
   * @summary Combines the user/route toggle with the contextual availability so
   * the sidebar is shown only on chat and only when open.
   * @type {Signal<boolean>}
   */
  readonly showContextSidebar = computed(
    () => this.contextSidebarAvailable() && this.sidebarOpen(),
  );
  readonly commandKeyHint = signal("Ctrl K");
  private readonly localeRevision = signal(0);
  private localeSubscription?: Subscription;

  private activePlugin(needle: string): boolean {
    return pluginSatisfies(this.enabledPluginNames(), needle);
  }

  readonly hasMarketplace = computed(() => this.activePlugin("extensions-marketplace"));
  readonly hasCreator = computed(() => this.activePlugin("harness-creator"));
  readonly hasInbox = computed(() => this.activePlugin("harness-inbox"));
  readonly hasAudit = computed(() => this.activePlugin("harness-audit"));
  readonly hasTerminal = computed(() => this.activePlugin("harness-terminal"));
  readonly hasCost = computed(() => this.activePlugin("harness-cost"));
  readonly showCost = computed(() => this.hasCost() && this.costTotals() !== null);
  readonly hasBoard = computed(() => this.activePlugin("harness-board"));
  readonly hasStudio = computed(
    () =>
      this.activePlugin("harness-studio-agents") ||
      this.activePlugin("harness-studio-workflows"),
  );

  readonly enabledPluginNames = computed<readonly string[]>(() =>
    this.plugins()
      .filter((plugin) => plugin.state === "active")
      .map((plugin) => plugin.id),
  );

  readonly railDestinations = computed<readonly HarnessDestination[]>(() => {
    const base = HARNESS_DESTINATIONS.filter(
      (destination) => destination.id !== ROUTING_DESTINATION.id,
    );
    const afterUsage = base.findIndex(
      (destination) => destination.id === "usage",
    );
    const insertAt = afterUsage >= 0 ? afterUsage + 1 : base.length;
    return [
      ...base.slice(0, insertAt),
      ROUTING_DESTINATION,
      ...base.slice(insertAt),
    ];
  });

  readonly activeId = computed<HarnessRailItemId>(() =>
    activeDestinationId(this.currentUrl(), this.railDestinations()),
  );

  readonly railItems = computed<readonly HarnessRailItem[]>(() => {
    this.language();
    this.localeRevision();
    return buildHarnessRailItems({
      enabledPlugins: this.enabledPluginNames(),
      activeId: this.activeId(),
      label: (key) => this.translate.instant(key),
      destinations: this.railDestinations(),
    });
  });

  readonly filteredSessions = computed(() => {
    const query = this.sessionQuery().trim().toLowerCase();
    if (!query) return this.sessions();
    return this.sessions().filter((session) =>
      `${session.title ?? ""} ${session.model ?? ""}`
        .toLowerCase()
        .includes(query),
    );
  });

  readonly sessionGroups = computed(() =>
    groupSessionsByRecency(this.filteredSessions(), new Date()),
  );

  readonly breadcrumbs = computed<readonly HarnessBreadcrumbItem[]>(() => {
    this.language();
    this.localeRevision();
    const path = this.currentUrl().split("?")[0];
    const segments = path.split("/").filter((segment) => segment.length > 0);
    const destination = segments[0] ?? "chat";
    const root: HarnessBreadcrumbItem = {
      id: "sessions",
      label: this.translate.instant("harness.breadcrumb.sessions"),
      href: "/chat",
    };
    if (destination === "chat") {
      const sessionId = segments[1];
      const session = sessionId
        ? this.sessions().find((item) => item.sessionId === sessionId)
        : undefined;
      const label =
        session?.title ||
        this.translate.instant("harness.breadcrumb.newConversation");
      return [root, { id: "session", label, current: true }];
    }
    const known: Record<string, string> = {
      settings: "harness.breadcrumb.settings",
      plugins: "harness.breadcrumb.plugins",
      terminal: "harness.breadcrumb.terminal",
      extensions: "harness.breadcrumb.extensions",
      creator: "harness.breadcrumb.creator",
      inbox: "harness.breadcrumb.inbox",
      audit: "harness.breadcrumb.audit",
      workspaces: "harness.breadcrumb.workspaces",
      projects: "harness.breadcrumb.projects",
      board: "harness.breadcrumb.board",
      graph: "harness.breadcrumb.graph",
      studio: "harness.breadcrumb.studio",
      evals: "harness.breadcrumb.evals",
      usage: "harness.breadcrumb.usage",
      providers: "harness.breadcrumb.providers",
      runners: "harness.breadcrumb.runners",
      routing: "harness.breadcrumb.routing",
    };
    const key = known[destination];
    const label = key
      ? this.translate.instant(key)
      : destination.charAt(0).toUpperCase() + destination.slice(1);
    return [root, { id: destination, label, current: true }];
  });

  readonly commands = computed<readonly HarnessCommand[]>(() => {
    this.language();
    this.localeRevision();
    const action = this.translate.instant("harness.command.categories.action");
    const navigation = this.translate.instant(
      "harness.command.categories.navigation",
    );
    const nav = (
      id: string,
      key: string,
      keywords: readonly string[],
      enabled = true,
    ): HarnessCommand[] =>
      enabled
        ? [
            {
              id,
              label: this.translate.instant(key),
              category: navigation,
              keywords,
            },
          ]
        : [];
    return [
      {
        id: "action.new-session",
        label: this.translate.instant("harness.command.newSession"),
        category: action,
        keywords: ["new", "conversation", "session", "create"],
        shortcut: "N",
      },
      ...nav("nav.sessions", "harness.command.sessions", ["chat", "home"]),
      ...nav(
        "nav.workspaces",
        "harness.command.workspaces",
        ["files", "repo"],
        this.activePlugin("harness-workspaces"),
      ),
      ...nav(
        "nav.projects",
        "harness.command.projects",
        ["portfolio"],
        this.activePlugin("harness-projects"),
      ),
      ...nav(
        "nav.board",
        "harness.command.board",
        ["kanban", "tasks"],
        this.activePlugin("harness-board"),
      ),
      ...nav(
        "nav.graph",
        "harness.command.graph",
        ["dag", "subtasks"],
        this.activePlugin("harness-board"),
      ),
      ...nav(
        "nav.studio",
        "harness.command.studio",
        ["agents", "workflows"],
        this.hasStudio(),
      ),
      ...nav(
        "nav.usage",
        "harness.command.usage",
        ["cost", "spend", "budget"],
        this.activePlugin("harness-cost"),
      ),
      ...nav("nav.routing", "harness.command.routing", [
        "ai",
        "model",
        "provider",
        "fallback",
        "precedence",
      ]),
      nav("nav.settings", "harness.command.settings", ["preferences"])[0],
      nav("nav.plugins", "harness.command.plugins", ["addons"])[0],
      ...nav(
        "nav.terminal",
        "harness.command.terminal",
        ["approvals", "questions"],
        this.hasTerminal(),
      ),
      ...(this.hasMarketplace()
        ? nav("nav.extensions", "harness.command.extensions", ["marketplace"])
        : []),
      ...(this.hasCreator()
        ? nav("nav.creator", "harness.command.creator", ["console"])
        : []),
      ...(this.hasInbox()
        ? nav("nav.inbox", "harness.command.inbox", ["notifications"])
        : []),
      ...(this.hasAudit()
        ? nav("nav.audit", "harness.command.audit", ["trail", "log"])
        : []),
      {
        id: "action.toggle-theme",
        label: this.translate.instant("harness.command.toggleTheme"),
        category: action,
        keywords: ["dark", "light", "color", "scheme"],
      },
      {
        id: "action.toggle-language",
        label: this.translate.instant("harness.command.toggleLanguage"),
        category: action,
        keywords: ["locale", "english", "portuguese", "i18n"],
      },
    ];
  });

  ngOnInit(): void {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.narrowViewport = window.matchMedia("(max-width: 768px)");
      this.collapsed.set(this.narrowViewport.matches);
      // A narrow viewport shows the context sidebar as an overlay drawer, so it
      // starts closed instead of covering the conversation on first paint.
      if (this.narrowViewport.matches) this.sidebarOpen.set(false);
      this.narrowViewport.addEventListener("change", this.onViewportChange);
    }
    if (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)) {
      this.commandKeyHint.set("⌘K");
    }
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this.onKeydown);
    }
    this.currentUrl.set(this.router.url);
    this.localeSubscription = this.translate.onLangChange.subscribe(() => {
      this.localeRevision.update((value) => value + 1);
    });
    this.translate.use(this.language());
    this.registrySubscription = this.contributions.onChange(() => {
      void this.refreshPlugins();
    });
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        void this.refreshSessions();
        void this.refreshPlugins();
        void this.recovery.refresh();
      });
    void this.refreshSessions();
    void this.refreshPlugins();
    void this.recovery.ensureStarted();
  }

  ngOnDestroy(): void {
    this.narrowViewport?.removeEventListener("change", this.onViewportChange);
    this.localeSubscription?.unsubscribe();
    this.registrySubscription?.();
    this.recovery.dispose();
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this.onKeydown);
    }
  }

  onRailActivate(item: HarnessRailItem): void {
    const route = railRoute(item.id);
    if (route) {
      void this.router.navigateByUrl(route);
    }
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  /**
   * @description Closes the sessions context sidebar.
   * @summary Shared dismiss path for the Escape key, drawer backdrop, and close
   * control so every dismissal updates the same open state.
   * @returns {void}
   * @method
   */
  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  toggleInspector(): void {
    this.showInspector.update((open) => !open);
  }

  async newSession(): Promise<void> {
    try {
      const session = await this.api.createSession({ title: "New conversation" });
      await this.refreshSessions();
      await this.router.navigate(["/chat", session.sessionId]);
    } catch (error) {
      this.log.error("Failed to create a harness session", asError(error));
    }
  }

  openPlugins(): void {
    void this.router.navigate(["/plugins"]);
  }

  /**
   * @description Open an interrupted session from the **Recoverable** group
   * @summary The group is the always-present primary entry for D3, so opening a
   * row navigates to that conversation; any resume decision is still the user's
   * to make in the inline card.
   * @param {string} sessionId - the interrupted session id.
   * @returns {void}
   * @method
   */
  openRecoverable(sessionId: string): void {
    if (!sessionId) return;
    void this.router.navigate(["/chat", sessionId]);
  }

  toggleLanguage(): void {
    const next = this.language() === "en" ? "pt" : "en";
    this.language.set(next);
    this.translate.use(next);
  }

  setColorScheme(scheme: "system" | "light" | "dark"): void {
    this.themes.setColorScheme(scheme);
  }

  cycleColorScheme(): void {
    const order = ["system", "light", "dark"] as const;
    const current = this.colorScheme();
    const index = order.indexOf(current as (typeof order)[number]);
    this.themes.setColorScheme(order[(index + 1) % order.length]);
  }

  openPalette(): void {
    this.paletteOpen.set(true);
  }

  onBreadcrumbNavigate(item: HarnessBreadcrumbItem): void {
    if (!item.href) return;
    void this.router.navigateByUrl(item.href);
  }

  runCommand(command: HarnessCommand): void {
    switch (command.id) {
      case "action.new-session":
        void this.newSession();
        return;
      case "nav.sessions":
        void this.router.navigate(["/chat"]);
        return;
      case "nav.workspaces":
        void this.router.navigate(["/workspaces"]);
        return;
      case "nav.projects":
        void this.router.navigate(["/projects"]);
        return;
      case "nav.board":
        void this.router.navigate(["/board"]);
        return;
      case "nav.graph":
        void this.router.navigate(["/graph"]);
        return;
      case "nav.studio":
        void this.router.navigate(["/studio"]);
        return;
      case "nav.usage":
        void this.router.navigate(["/usage"]);
        return;
      case "nav.routing":
        void this.router.navigate(["/routing"]);
        return;
      case "nav.settings":
        void this.router.navigate(["/settings"]);
        return;
      case "nav.plugins":
        void this.router.navigate(["/plugins"]);
        return;
      case "nav.extensions":
        void this.router.navigate(["/extensions"]);
        return;
      case "nav.creator":
        void this.router.navigate(["/creator"]);
        return;
      case "nav.inbox":
        void this.router.navigate(["/inbox"]);
        return;
      case "nav.audit":
        void this.router.navigate(["/audit"]);
        return;
      case "nav.terminal":
        void this.router.navigate(["/terminal"]);
        return;
      case "action.toggle-theme":
        this.cycleColorScheme();
        return;
      case "action.toggle-language":
        this.toggleLanguage();
        return;
      default:
        return;
    }
  }

  private async refreshSessions(): Promise<void> {
    try {
      this.sessions.set(await this.api.listSessions());
    } catch (error) {
      this.log.error("Failed to load harness sessions", asError(error));
    }
  }

  private async refreshPlugins(): Promise<void> {
    try {
      const statuses = await this.api.plugins();
      this.plugins.set(
        statuses.map((status) => ({
          id: status.name,
          label: status.name,
          state: status.error ? "error" : status.enabled ? "active" : "inactive",
          detail: status.error ?? status.version,
        })),
      );
      await this.refreshCost();
    } catch (error) {
      this.log.error("Failed to load harness plugins", asError(error));
    }
  }

  private async refreshCost(): Promise<void> {
    if (!this.hasCost()) {
      this.costTotals.set(null);
      return;
    }
    try {
      const totals = await this.api.costTotals();
      this.costTotals.set(totals && totals.totalCost > 0 ? totals : null);
    } catch (error) {
      this.log.debug(`Cost totals unavailable: ${asError(error).message}`);
    }
  }
}

function railRoute(id: HarnessRailItemId): string | undefined {
  switch (id) {
    case "chat":
      return "/chat";
    case "workspaces":
      return "/workspaces";
    case "projects":
      return "/projects";
    case "board":
      return "/board";
    case "graph":
      return "/graph";
    case "studio":
      return "/studio";
    case "extensions":
      return "/extensions";
    case "evals":
      return "/evals";
    case "usage":
      return "/usage";
    case "routing":
      return "/routing";
    case "inbox":
      return "/inbox";
    case "audit":
      return "/audit";
    case "terminal":
      return "/terminal";
    default:
      return undefined;
  }
}
