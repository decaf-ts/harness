import { Component, OnDestroy, OnInit, computed, inject, signal } from "@angular/core";
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import type { Subscription } from "rxjs";
import { filter } from "rxjs/operators";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import {
  HarnessBreadcrumbComponent,
  HarnessCommandPaletteComponent,
  type HarnessBreadcrumbItem,
  type HarnessCommand,
} from "@decaf-ts/for-angular/harness-ui";
import {
  DswSidebarComponent,
  type DswSidebarPluginStatus,
} from "@decaf-ts/for-angular/agent";
import { TranslateService } from "@ngx-translate/core";
import { Logging } from "@decaf-ts/logging";
import { HarnessApiClient, type HarnessSession } from "../services/harness-api.client";
import { DecafSlotComponent } from "../plugins/decaf-slot.component";
import { DecafDesktopOverlayComponent } from "../plugins/decaf-desktop-overlay.component";
import { ThemeService } from "../plugins/theme.service";
import { asError } from "../utils/errors";

/**
 * @description Application shell of the harness client
 * @summary Wraps the routed main surface in the for-angular sidebar. The sidebar
 * lists durable sessions, surfaces plugin status, and exposes settings, plugins,
 * and language actions; the shell refreshes sessions after every completed
 * navigation.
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
    DecafTranslatePipe,
    DswSidebarComponent,
    DecafSlotComponent,
    DecafDesktopOverlayComponent,
    HarnessBreadcrumbComponent,
    HarnessCommandPaletteComponent,
  ],
  standalone: true,
})
export class AppShellComponent implements OnInit, OnDestroy {
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly themes = inject(ThemeService);
  private readonly log = Logging.for("HarnessAppShell");
  private narrowViewport?: MediaQueryList;
  private readonly onViewportChange = (event: MediaQueryListEvent): void => {
    this.collapsed.set(event.matches);
  };

  /**
   * @description Whether the sidebar is collapsed
   * @type {Signal<boolean>}
   */
  readonly collapsed = signal(false);

  /**
   * @description Durable sessions listed in the sidebar
   * @type {Signal<Array<HarnessSession>>}
   */
  readonly sessions = signal<HarnessSession[]>([]);

  /**
   * @description Plugin status entries shown by the sidebar
   * @type {Signal<Array<DswSidebarPluginStatus>>}
   */
  readonly plugins = signal<DswSidebarPluginStatus[]>([]);

  private activePlugin(needle: string): boolean {
    return this.plugins().some(
      (plugin) => plugin.id.includes(needle) && plugin.state === "active",
    );
  }

  /** Whether the extensions marketplace plugin is enabled. */
  readonly hasMarketplace = computed(() => this.activePlugin("extensions-marketplace"));

  /** Whether the creator plugin (and its console) is enabled. */
  readonly hasCreator = computed(() => this.activePlugin("harness-creator"));

  /** Whether the inbox plugin is enabled. */
  readonly hasInbox = computed(() => this.activePlugin("harness-inbox"));

  /** Whether the audit plugin is enabled. */
  readonly hasAudit = computed(() => this.activePlugin("harness-audit"));

  /**
   * @description Active interface language
   * @summary `"en"` or `"pt"`; applied through `TranslateService`.
   * @type {Signal<string>}
   */
  readonly language = signal("en");

  /**
   * @description Active core color scheme
   * @summary Mirrors {@link ThemeService.colorScheme}; the shell button cycles
   * `system → light → dark` at runtime.
   * @type {Signal<string>}
   */
  readonly colorScheme = this.themes.colorScheme;

  readonly paletteOpen = signal(false);

  readonly currentUrl = signal(this.router.url);

  readonly commandKeyHint = signal("Ctrl K");

  private readonly localeRevision = signal(0);

  private localeSubscription?: Subscription;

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
    return [
      {
        id: "action.new-session",
        label: this.translate.instant("harness.command.newSession"),
        category: action,
        keywords: ["new", "conversation", "session", "create"],
        shortcut: "N",
      },
      {
        id: "nav.sessions",
        label: this.translate.instant("harness.command.sessions"),
        category: navigation,
        keywords: ["chat", "home", "conversation"],
        shortcut: "G S",
      },
      {
        id: "nav.settings",
        label: this.translate.instant("harness.command.settings"),
        category: navigation,
        keywords: ["preferences", "config"],
        shortcut: "G ,",
      },
      {
        id: "nav.plugins",
        label: this.translate.instant("harness.command.plugins"),
        category: navigation,
        keywords: ["extensions", "addons"],
        shortcut: "G P",
      },
      {
        id: "nav.terminal",
        label: this.translate.instant("harness.command.terminal"),
        category: navigation,
        keywords: ["approvals", "questions"],
        shortcut: "G T",
      },
      ...(this.hasMarketplace()
        ? [{
            id: "nav.extensions",
            label: this.translate.instant("harness.command.extensions"),
            category: navigation,
            keywords: ["marketplace", "plugins", "install"],
          }]
        : []),
      ...(this.hasCreator()
        ? [{
            id: "nav.creator",
            label: this.translate.instant("harness.command.creator"),
            category: navigation,
            keywords: ["creator", "console", "plugin"],
          }]
        : []),
      ...(this.hasInbox()
        ? [{
            id: "nav.inbox",
            label: this.translate.instant("harness.command.inbox"),
            category: navigation,
            keywords: ["notifications", "attention"],
          }]
        : []),
      ...(this.hasAudit()
        ? [{
            id: "nav.audit",
            label: this.translate.instant("harness.command.audit"),
            category: navigation,
            keywords: ["audit", "trail", "log"],
          }]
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

  /**
   * @description Angular lifecycle hook that wires the shell to the router
   * @summary Applies the current language, refreshes sessions after every
   * `NavigationEnd`, and performs the initial session and plugin refresh.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.narrowViewport = window.matchMedia("(max-width: 720px)");
      this.collapsed.set(this.narrowViewport.matches);
      this.narrowViewport.addEventListener("change", this.onViewportChange);
    }
    if (typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)) {
      this.commandKeyHint.set("⌘K");
    }
    this.currentUrl.set(this.router.url);
    this.localeSubscription = this.translate.onLangChange.subscribe(() => {
      this.localeRevision.update((value) => value + 1);
    });
    this.translate.use(this.language());
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        void this.refreshSessions();
      });
    void this.refreshSessions();
    void this.refreshPlugins();
  }

  /**
   * @description Angular lifecycle hook that releases shell listeners
   * @summary Removes the viewport media-query listener registered in
   * {@link ngOnInit}.
   * @returns {void}
   * @method
   */
  ngOnDestroy(): void {
    this.narrowViewport?.removeEventListener("change", this.onViewportChange);
    this.localeSubscription?.unsubscribe();
  }

  /**
   * @description Create a new conversation from the sidebar
   * @summary Creates a durable session, refreshes the session list, and
   * navigates to the new session's chat route. Failures are logged and do not
   * navigate.
   * @returns {Promise<void>} resolves when creation and navigation settle.
   * @method
   */
  async newSession(): Promise<void> {
    try {
      const session = await this.api.createSession({ title: "New conversation" });
      await this.refreshSessions();
      await this.router.navigate(["/chat", session.sessionId]);
    } catch (error) {
      this.log.error("Failed to create a harness session", asError(error));
    }
  }

  /**
   * @description Open the plugins route from the sidebar
   * @returns {void}
   * @method
   */
  openPlugins(): void {
    void this.router.navigate(["/plugins"]);
  }

  /**
   * @description Toggle the interface language between English and Portuguese
   * @summary Updates {@link language} and applies the new locale through
   * `TranslateService`.
   * @returns {void}
   * @method
   */
  toggleLanguage(): void {
    const next = this.language() === "en" ? "pt" : "en";
    this.language.set(next);
    this.translate.use(next);
  }

  /**
   * @description Cycle the core color scheme `system → light → dark`
   * @summary Applies the next scheme immediately through {@link ThemeService}.
   * @returns {void}
   * @method
   */
  cycleColorScheme(): void {
    const order = ["system", "light", "dark"];
    const current = this.colorScheme();
    const index = order.indexOf(current);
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
    } catch (error) {
      this.log.error("Failed to load harness plugins", asError(error));
    }
  }
}
