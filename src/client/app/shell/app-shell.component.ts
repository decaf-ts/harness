import { Component, OnDestroy, OnInit, inject, signal } from "@angular/core";
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import { filter } from "rxjs/operators";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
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
    this.translate.use(this.language());
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => void this.refreshSessions());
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
