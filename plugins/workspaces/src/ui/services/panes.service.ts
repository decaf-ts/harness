/**
 * @module harness-workspaces/ui/services/panes.service
 * @description The panes of the Workspace page, their focus and the address.
 * @summary In this slice there is one pane and it is always there. The service makes the injector
 * of that pane on first use, where the chat of the pane and its conversation live, keeps the list
 * of panes and the one with the focus, and builds the address of the page in one place. A
 * conversation asks its pane to go to a workspace and a session; it never reads or writes the
 * address itself.
 */
import {
  DestroyRef,
  EnvironmentInjector,
  Injector,
  Injectable,
  createEnvironmentInjector,
  inject,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { HARNESS_CHAT_PARTS } from '@decaf-ts/harness-chat/ui/shell';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_PANE } from '../helpers/workspace-pane';
import type { DcfHarnessPane } from '../helpers/workspace-pane';
import { DcfHarnessConversationService } from './conversation.service';
import { WorkspaceService } from './workspace.service';

/** One pane and the injector that holds its conversation and its chat. */
interface PaneEntry {
  injector: EnvironmentInjector;
  conversation: DcfHarnessConversationService;
}

/** Workspace id of the activated route tree. */
export function workspaceIdOfRoute(router: Router): string | null {
  let workspaceId: string | null = null;
  const walk = (route: ActivatedRouteSnapshot): void => {
    const value = route.paramMap.get('workspaceId');
    if (value) workspaceId = value;
    for (const child of route.children) walk(child);
  };
  walk(router.routerState.snapshot.root);
  return workspaceId;
}

/**
 * @description Current route workspace parameter and `sessionId` query parameter
 * @param {Router} router - the application router.
 * @return {{ workspaceId: string | null; sessionId: string | null }} the selection read from the address.
 */
export function routeSelectionOf(router: Router): { workspaceId: string | null; sessionId: string | null } {
  const tree = router.parseUrl(router.url);
  const params = tree.queryParams ?? {};
  const value = params['sessionId'];
  const sessionId = typeof value === 'string' && value.length > 0 ? value : null;
  return { workspaceId: workspaceIdOfRoute(router), sessionId };
}

/**
 * @description Owner of the panes, the focused one and the address of the Workspace page
 * @summary One pane, always there, in this slice. Its injector holds the providers of a chat
 * (`HARNESS_CHAT_PARTS`), the conversation of the pane and the pane handle the conversation asks.
 * Built at the first use, inside `untracked`, because a first use may come from a `computed`.
 * @class DcfHarnessPanesService
 * @memberOf module:harness-workspaces/ui/services/panes.service
 */
@Injectable({ providedIn: 'root' })
export class DcfHarnessPanesService {
  private readonly parent = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private readonly parts = inject(HARNESS_CHAT_PARTS, { optional: true });
  private readonly router = inject(Router);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);

  /** The panes of the page, in order; the first one owns the composer's draft scope. */
  private readonly panes: PaneEntry[] = [];
  /** The pane with the focus. */
  private focusedPane: PaneEntry | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      for (const pane of this.panes.splice(0)) pane.injector.destroy();
      this.focusedPane = null;
    });
  }

  /**
   * @description The conversation of the pane with the focus
   * @summary Makes the pane and its injector at the first use, outside any reactive dependency.
   * @return {DcfHarnessConversationService} the focused pane's conversation.
   */
  focused(): DcfHarnessConversationService {
    return untracked(() => this.ensurePane()).conversation;
  }

  /**
   * @description The injector of the pane with the focus
   * @summary Holds the chat providers and the conversation of that pane.
   * @return {EnvironmentInjector} the pane's environment injector.
   */
  focusedInjector(): EnvironmentInjector {
    return untracked(() => this.ensurePane()).injector;
  }

  /**
   * @description Takes one pane to a workspace and a session, writing the address
   * @param {string | null} workspaceId - workspace of the address.
   * @param {string | null} sessionId - session of the address, or `null`.
   * @return {Promise<void>} resolves once the navigation settled.
   */
  async navigateToRoute(workspaceId: string | null, sessionId: string | null): Promise<void> {
    if (!workspaceId) return;
    const current = this.currentSelection();
    const here = current.workspaceId === workspaceId && current.sessionId === sessionId;
    // A navigation still running would leave this address when it ends: go over it.
    if (here && !this.router.currentNavigation()) return;
    const queryParams: Record<string, string> = {};
    if (sessionId) queryParams['sessionId'] = sessionId;
    await this.router.navigate(['/workspace', workspaceId], {
      queryParams,
      ...(here ? { onSameUrlNavigation: 'reload' as const } : {}),
    });
  }

  /** The address on screen, as the page service reads the route. */
  private currentSelection(): { workspaceId: string | null; sessionId: string | null } {
    const page = this.injector.get(WorkspaceService, null);
    return page ? page.routeSelection() : routeSelectionOf(this.router);
  }

  /** Keeps the composer's draft scope on the workspace of the first pane; one writer for all. */
  private syncDraftScope(workspaceId: string | null): void {
    this.composerInsert.draftScope.set(workspaceId ?? '');
  }

  /** Makes the single pane of this slice on first use and returns it. */
  private ensurePane(): PaneEntry {
    if (this.focusedPane) return this.focusedPane;
    const entry = {} as PaneEntry;
    const handle: DcfHarnessPane = {
      goTo: (workspaceId, sessionId) => this.navigateToRoute(workspaceId, sessionId),
      workspaceChanged: (workspaceId) => {
        if (this.panes[0] === entry) this.syncDraftScope(workspaceId);
      },
    };
    const injector = createEnvironmentInjector(
      [
        ...(this.parts ?? []),
        DcfHarnessConversationService,
        { provide: HARNESS_PANE, useValue: handle },
      ],
      this.parent
    );
    entry.injector = injector;
    entry.conversation = injector.get(DcfHarnessConversationService);
    this.panes.push(entry);
    this.focusedPane = entry;
    return entry;
  }
}
