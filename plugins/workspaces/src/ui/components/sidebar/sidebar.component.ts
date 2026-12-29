/**
 * @module harness-workspaces/ui/components/sidebar
 * @description Host of the Workspace page left part: the side menu of the Workspace.
 * @summary Mounted as the `left` part in the middle of the menu, entry of `WorkspacePage`.
 * Draws `ngx-decaf-harness-workspaces-sessions-list` with the active workspace/session, the workspace
 * choices of its header selector and the page handlers of its outputs (`openSession`,
 * `newSession`, `selectWorkspace`, `orchestrationClick`, `forgetArchivedSession`, `forgetDeletedSession`), and while mounted registers the
 * three sessions-list actions (search, refresh, new session) in the actions row through
 * `registerMenuAction`: their handlers call the list's `handleToggleSearch()` and `refresh()`
 * and `newSession()` of the page service. On destroy it runs its disposers so the row returns to
 * the seeded Home action only; `ngOnInit` also calls `WorkspaceService.init()` once and
 * `sessionsRead()` reads the list again, as after an answer. The shell does not mount the page left part in the
 * collapsed rail, so the rail shows Home only. The host element is `contents`.
 */
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { Router } from "@angular/router";
import { isPluginActive, HARNESS_SHORTCUTS } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "../../services/workspace.service";
import type { HarnessSession, WorkspaceSummary } from "@decaf-ts/harness-core/ui/common";
import { registerMenuAction } from "../actions/actions.registry";
import { DcfHarnessWorkspacesListComponent } from "../list/list.component";
import { harnessWorkspacesSidebarTheme } from "./theme";
import type { IHarnessWorkspacesSidebarTheme } from "./theme";

/** Where the keys of the workspace actions belong to somebody else. */
const KEYS_BLOCKED = '.xterm, [data-terminal], iframe, [role="dialog"], [aria-modal="true"], [data-shortcut-modal]';

/**
 * @description Host of the Workspace side menu (`ngx-decaf-harness-workspaces-sidebar`).
 * @class DcfHarnessWorkspacesSidebarComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-sidebar",
  standalone: true,
  imports: [DcfHarnessWorkspacesListComponent],
  templateUrl: "./sidebar.component.html",
  host: { class: "contents", "(document:keydown)": "handleKeydown($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesSidebarComponent implements OnInit, OnDestroy {
  /** Tailwind class slots of the sidebar and its list. */
  readonly theme: IHarnessWorkspacesSidebarTheme = harnessWorkspacesSidebarTheme;
  /** Page service of the Workspace: active workspace/session and their actions. */
  protected readonly page = inject(WorkspaceService);
  private readonly router = inject(Router);
  /** Registry of the shortcuts; absent in a standalone render: the actions keep their buttons. */
  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
  private readonly sessions = viewChild(DcfHarnessWorkspacesListComponent);
  private disposers: (() => void)[] = [];

  /** The workspace of the list. The address says it before the page opens it: the list never reads all of them meanwhile. */
  protected workspaceId(): string {
    return this.page.activeWorkspaceId() ?? this.page.routeWorkspaceOrEmpty();
  }

  /** Workspace choices offered by the sessions list header selector. */
  protected readonly workspaceOptions = computed(() =>
    this.page.workspaces().map((workspace) => ({
      workspaceId: workspace.workspaceId,
      label: this.workspaceLabel(workspace),
      path: workspace.path,
    }))
  );

  /** Whether the board plugin is active, so the list offers its orchestration button. */
  protected readonly orchestrationOn = computed(() => isPluginActive("board"));

  constructor() {
    effect(() => {
      if (!this.page.sessionsRead()) return;
      untracked(() => {
        this.sessions()?.refresh();
      });
    });
  }

  /**
   * @description Registers the workspace header actions and starts the page service.
   * @returns {void}
   */
  ngOnInit(): void {
    this.disposers.push(
      registerMenuAction({
        id: "search",
        labelKey: "harness.sessionsList.search.sessions.aria",
        icon: "ti-search",
        order: 1,
        handler: () => this.toggleSearch(),
      }),
      registerMenuAction({
        id: "refresh",
        labelKey: "harness.sessionsList.actions.refresh.aria",
        icon: "ti-refresh",
        order: 2,
        handler: () => this.refresh(),
      }),
      registerMenuAction({
        id: "new-session",
        labelKey: "harness.workspace.sidebar.newSession",
        icon: "ti-message-circle-plus",
        order: 3,
        handler: () => this.newSession(),
      })
    );
    void this.page.init();
  }

  /**
   * @description Disposes the workspace header actions registered on init.
   * @returns {void}
   */
  ngOnDestroy(): void {
    for (const dispose of this.disposers.splice(0).reverse()) dispose();
  }

  /** Runs the search or new-conversation action bound in the shortcuts registry. */
  protected handleKeydown(event: KeyboardEvent): void {
    if (!this.shortcuts || event.defaultPrevented || event.isComposing) return;
    if ((event.target as Element | null)?.closest?.(KEYS_BLOCKED)) return;
    if (event.getModifierState?.("AltGraph")) return;
    if (this.shortcuts.matches("workspace.search", event)) {
      event.preventDefault();
      this.toggleSearch();
      return;
    }
    if (this.shortcuts.matches("workspace.newConversation", event)) {
      event.preventDefault();
      this.newSession();
    }
  }

  /**
   * @description Toggle the sessions list search box; collapsing clears the query.
   * @return {void}
   * @method
   */
  toggleSearch(): void {
    this.sessions()?.handleToggleSearch();
  }

  /**
   * @description Reload workspaces and sessions through the sessions list.
   * @return {void}
   * @method
   */
  refresh(): void {
    this.sessions()?.refresh();
  }

  /**
   * @description Start a new session in the active workspace.
   * @return {void}
   * @method
   */
  newSession(): void {
    void this.page.newSession();
  }

  /** The page takes the conversation as the list read it: its title and model show at once. */
  private keepRow(sessionId: string): void {
    const row = this.sessions()?.store.sessionOf(sessionId);
    if (row) this.page.keepSession(row as HarnessSession);
  }

  /** Opens the selected session into the chat and mirrors it in the route. */
  protected handleSessionSelected(event: {
    sessionId: string;
    workspaceId?: string;
  }): void {
    this.keepRow(event.sessionId);
    void this.page.openSession(
      event.sessionId,
      undefined,
      event.workspaceId ?? this.page.activeWorkspaceId()
    );
  }

  /** Opens a conversation in the second pane, with the focus. */
  protected handleSessionSplit(event: { sessionId: string; workspaceId?: string }): void {
    this.keepRow(event.sessionId);
    void this.page.openSplit(
      event.sessionId,
      undefined,
      event.workspaceId ?? this.page.activeWorkspaceId()
    );
  }

  /** Starts a new session in the active workspace. */
  protected handleNewSession(): void {
    void this.page.newSession();
  }

  /** Switches the active workspace through the page service. */
  protected handleWorkspaceSelected(event: { workspaceId?: string }): void {
    if (event.workspaceId) void this.page.selectWorkspace(event.workspaceId);
  }

  /** Drops the page state of a conversation that was just archived. */
  protected handleSessionArchived(event: { sessionId: string }): void {
    this.page.forgetArchivedSession(event.sessionId);
  }

  /** Drops the page state of a conversation that was just deleted for good. */
  protected handleSessionDeleted(event: { sessionId: string }): void {
    this.page.forgetDeletedSession(event.sessionId);
  }

  /** Opens the orchestration page of the workspace. */
  protected handleOrchestration(event: { workspaceId: string }): void {
    void this.router.navigate(["/orchestration", event.workspaceId]);
  }

  /** Display label of a workspace. */
  protected workspaceLabel(workspace: WorkspaceSummary): string {
    return workspace.title || workspace.path || workspace.workspaceId;
  }
}
