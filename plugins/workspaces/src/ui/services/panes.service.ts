/**
 * @module harness-workspaces/ui/services/panes.service
 * @description The panes of the Workspace page, their focus and the address.
 * @summary Owns one or two panes, which one has the focus, which one rests, and the one writer
 * of the address. A pane at rest is only its address; the objects of the others live in their own
 * environment injector, made from `HARNESS_CHAT_PARTS` and the conversation service. A conversation
 * asks its pane to go to a workspace and a session; it never writes the address itself.
 */
import {
  DestroyRef,
  EnvironmentInjector,
  Injector,
  Injectable,
  createEnvironmentInjector,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { HARNESS_CHAT_ENGINE, HARNESS_CHAT_PARTS } from '@decaf-ts/harness-chat/ui/shell';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessSidePanelStateService, mayLeaveRightPanelWorkspace } from '@decaf-ts/harness-side-panel/ui/shell';
import { HARNESS_PANE } from '../helpers/workspace-pane';
import type { DcfHarnessPane } from '../helpers/workspace-pane';
import { DcfHarnessConversationService } from './conversation.service';
import { WorkspaceService } from './workspace.service';

/** The reading of the address: first pane and the optional second pane. */
export interface DcfHarnessRouteSelection {
  readonly workspaceId: string | null;
  readonly sessionId: string | null;
  readonly split?: string | null;
  readonly splitWorkspace?: string | null;
}

/** One pane. Without objects it is only the address it had when it went to rest. */
interface PaneNode {
  /** Stays with the pane while it lives, whatever place it takes. */
  readonly id: number;
  workspaceId: string | null;
  sessionId: string | null;
  injector?: EnvironmentInjector;
  conversation?: DcfHarnessConversationService;
}

/** Read-only information about one pane for the screen and the specs. */
export interface DcfHarnessPaneInfo {
  /** Id of the pane, the same while it lives. */
  readonly id: number;
  /** Place of the pane, `0` for the first. */
  readonly index: number;
  readonly workspaceId: string | null;
  readonly sessionId: string | null;
  readonly focused: boolean;
  /** Whether the pane has its conversation and its chat; one at rest has none. */
  readonly hasObjects: boolean;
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
 * @description Current route parameters of the Workspace address
 * @param {Router} router - the application router.
 * @return {Required<DcfHarnessRouteSelection>} the selection read from the address.
 */
export function routeSelectionOf(router: Router): Required<DcfHarnessRouteSelection> {
  const tree = router.parseUrl(router.url);
  const params = tree.queryParams ?? {};
  const text = (name: string): string | null => {
    const value = params[name];
    return typeof value === 'string' && value.length > 0 ? value : null;
  };
  return {
    workspaceId: workspaceIdOfRoute(router),
    sessionId: text('sessionId'),
    split: text('split'),
    splitWorkspace: text('splitWorkspace'),
  };
}

/**
 * @description Owner of the panes, the focused one and the address of the Workspace page
 * @summary Two panes at most. The pane with the focus always has its objects; the other has them
 * only while the page is on screen and has room for two, and rests otherwise: what is not sent is
 * kept, and nothing is followed, asked or timed. Reading the address places the panes and writes
 * nothing; what a person opens or closes writes it in one place.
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
  private paneSequence = 0;

  /** The panes in order, always one at least. The list is a new one after every change of a pane. */
  private readonly nodes = signal<readonly PaneNode[]>([this.newNode(null, null)]);
  /** Place of the pane with the focus. */
  private readonly focus = signal(0);
  /** Whether the page has room for two panes; the screen tells it. */
  private room = true;
  /** Whether another page of the application is open. */
  private away = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const node of this.nodes()) this.destroyObjects(node);
    });
  }

  /**
   * @description The conversation of the pane with the focus
   * @summary Reading it in a reactive context tracks the focus and the list of panes, so a
   * `computed` follows the pane that has the focus.
   * @return {DcfHarnessConversationService} the conversation of that pane.
   */
  focused(): DcfHarnessConversationService {
    const node = this.focusedNode();
    return untracked(() => this.withObjects(node)).conversation!;
  }

  /** The injector of the pane with the focus. */
  focusedInjector(): EnvironmentInjector {
    return untracked(() => this.withObjects(this.focusedNode())).injector!;
  }

  /** Number of panes: one or two. */
  count(): number {
    return this.nodes().length;
  }

  /** Place of the pane with the focus. */
  focusedIndex(): number {
    return this.focus();
  }

  /** Read-only state of every pane, in order. */
  paneInfos(): readonly DcfHarnessPaneInfo[] {
    this.focused();
    return this.nodes().map((node, index) => ({
      id: node.id,
      index,
      ...this.addressOf(node),
      focused: index === this.focus(),
      hasObjects: !!node.conversation,
    }));
  }

  /**
   * @description Workspace of the first pane, the one of the path
   * @summary The service has it before the router moves, so a page of another workspace that the
   * router keeps behind, or is about to, knows that it is not the one on screen.
   * @return {string | null} the workspace, or `null` when none is open.
   */
  firstWorkspaceId(): string | null {
    if (this.focus() === 0) this.focused();
    return this.addressOf(this.nodes()[0]!).workspaceId;
  }

  /** Conversation of a pane that does not rest; see {@link DcfHarnessPaneInfo.hasObjects}. */
  conversationAt(index: number): DcfHarnessConversationService {
    this.focused();
    return this.nodes()[index]!.conversation!;
  }

  /** Injector of a pane that does not rest; see {@link DcfHarnessPaneInfo.hasObjects}. */
  injectorAt(index: number): EnvironmentInjector {
    this.focused();
    return this.nodes()[index]!.injector!;
  }

  /** Whether this conversation is the focused pane's conversation. */
  isFocused(conversation: DcfHarnessConversationService): boolean {
    return this.nodes()[this.focus()]?.conversation === conversation;
  }

  /** All live conversations, for notices that belong to every pane. */
  liveConversations(): readonly DcfHarnessConversationService[] {
    this.focused();
    return this.nodes().flatMap((node) => node.conversation ?? []);
  }

  /**
   * @description Tells whether the page has room for two panes
   * @summary Without it only the pane with the focus is drawn, and the other rests.
   * @param {boolean} room - whether both fit.
   * @return {void}
   */
  setRoom(room: boolean): void {
    if (this.room === room) return;
    this.room = room;
    void this.settle();
  }

  /** Another page of the application is open: only the pane with the focus goes on. */
  leavePage(): void {
    if (this.away) return;
    this.away = true;
    void this.settle();
  }

  /** Whether the Workspace page is the one on screen. */
  onPage(): boolean {
    return !this.away;
  }

  /**
   * @description Opens a conversation in the second pane, with the focus
   * @summary A conversation already open in the only pane moves to the second pane with the focus,
   * keeping its unsent text, and the first pane shows a new conversation of the same workspace. When
   * two panes exist it only receives the focus. Otherwise the new pane takes the place of the one
   * without the focus, which asks about unsaved files when it is the first and the workspace of the
   * page changes. The keyboard goes along when it is in a composer.
   * @param {string} sessionId - conversation to show in the second pane.
   * @param {string} [title] - title shown in the tab when known.
   * @param {string | null} [workspaceId] - workspace of the conversation when known.
   * @return {Promise<void>} resolves once the pane is ready and the address written.
   */
  async openSplit(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    if (!sessionId) return;
    const existing = this.indexOfSession(sessionId);
    if (existing >= 0) {
      if (this.nodes().length > 1) {
        this.composerInsert.requestFocus();
        return this.focusPane(existing);
      }
      await this.splitOpen(existing, sessionId, title, workspaceId);
      return;
    }
    const workspace = workspaceId ?? this.page().workspaceOf(sessionId) ?? this.focused().activeWorkspaceId();
    if (!workspace) return;
    const takesFirst = (): boolean => this.nodes().length > 1 && this.focus() === 1;
    if (takesFirst() && workspace !== this.firstWorkspaceId() && !(await mayLeaveRightPanelWorkspace())) return;
    const at = takesFirst() ? 0 : 1;
    const from = this.focusedNode();
    const replaced = this.nodes()[at];
    const node = this.newNode(workspace, sessionId);
    if (replaced) this.rest(replaced);
    if (at === 0 && workspace !== this.addressOf(replaced!).workspaceId) from.conversation?.suspend();
    this.nodes.set(at === 0 ? [node, from] : [from, node]);
    this.copyPanel(from, node);
    this.focus.set(at);
    const ready = this.settle();
    this.composerInsert.requestFocus();
    if (title) this.page().addTab({ sessionId, title });
    await this.writeAddress();
    await ready;
  }

  /**
   * @description Shows a new conversation of the focused workspace beside the current one, with the focus
   * @summary The focused pane stays with its conversation; the other pane (or a new second pane)
   * takes a fresh conversation of the same workspace and the focus. When the page shows two panes
   * the pane without the focus is replaced. An unsaved right panel asks before its workspace leaves.
   * @return {Promise<void>} resolves once the new conversation is on screen and the address written.
   */
  async openSideConversation(): Promise<void> {
    const workspace = this.focused().activeWorkspaceId() ?? this.firstWorkspaceId();
    if (!workspace) return;
    const at = this.nodes().length > 1 ? 1 - this.focus() : 1;
    const replaced = this.nodes()[at];
    if (at === 0 && workspace !== this.firstWorkspaceId() && !(await mayLeaveRightPanelWorkspace())) return;
    const from = this.focusedNode();
    const fresh = this.newNode(workspace, null);
    if (replaced) {
      if (at === 0 && replaced && workspace !== this.addressOf(replaced).workspaceId) from.conversation?.suspend();
      this.rest(replaced);
    }
    this.nodes.set(at === 0 ? [fresh, from] : [from, fresh]);
    this.copyPanel(from, fresh);
    this.focus.set(at);
    const ready = this.settle();
    this.composerInsert.requestFocus();
    await ready;
    await fresh.conversation!.newSession();
    if (this.nodes().length > 1) await this.writeAddress();
  }

  /** Moves the only open conversation to the second pane and starts a new one in the first, same workspace. */
  private async splitOpen(
    index: number,
    sessionId: string,
    title?: string,
    workspaceId?: string | null
  ): Promise<void> {
    const existing = this.nodes()[index];
    if (!existing) return;
    const workspace =
      workspaceId ?? this.page().workspaceOf(sessionId) ?? this.addressOf(existing).workspaceId ?? this.focused().activeWorkspaceId();
    if (!workspace) return;
    const fresh = this.newNode(workspace, null);
    this.nodes.set([fresh, existing]);
    this.copyPanel(existing, fresh);
    this.focus.set(1);
    const ready = this.settle();
    this.composerInsert.requestFocus();
    if (title) this.page().addTab({ sessionId, title });
    await this.writeAddress();
    await ready;
  }

  /**
   * @description Opens a session in the focused pane, focusing another pane when it already shows it
   * @param {string} sessionId - conversation to open.
   * @param {string} [title] - title shown in the tab.
   * @param {string | null} [workspaceId] - workspace of the conversation.
   * @return {Promise<void>} resolves once the conversation is open.
   */
  async openSession(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    const existing = this.indexOfSession(sessionId);
    if (existing >= 0 && existing !== this.focus()) return this.focusPane(existing);
    await this.focused().openSession(sessionId, title, workspaceId);
  }

  /**
   * @description Gives one pane the focus, without writing the address
   * @param {number} index - pane to focus.
   * @return {Promise<void>} resolves once the pane's conversation is read.
   */
  async focusPane(index: number): Promise<void> {
    const node = this.nodes()[index];
    if (!node || index === this.focus()) return;
    this.copyPanel(this.focusedNode(), node);
    this.focus.set(index);
    await this.settle();
  }

  /**
   * @description Closes the pane with the focus, or the one named
   * @summary The other pane keeps its injector and its running conversation, takes the focus, the
   * keyboard and the whole width. Nothing of the closed one is cancelled, archived or erased: its
   * unsent text and queue stay stored for the next open. An unsaved right panel asks before the close.
   * @param {number} [index] - pane to close; the focused one when absent.
   * @return {Promise<boolean>} `true` when one pane was closed.
   */
  async closePane(index: number = this.focus()): Promise<boolean> {
    const node = this.nodes()[index];
    if (!node || this.nodes().length < 2) return false;
    const [first, second] = this.nodes().map((entry) => this.addressOf(entry).workspaceId);
    if (first && second && first !== second && !(await mayLeaveRightPanelWorkspace())) return false;
    // While the question was open the pane may have gone.
    if (this.nodes().length < 2 || !this.nodes().includes(node)) return false;
    this.remove(node);
    this.composerInsert.requestFocus();
    await this.writeAddress();
    return true;
  }

  /**
   * @description The one way for a conversation that was archived or deleted
   * @summary With two panes the one that shows it closes, also at rest, and what was not sent in it
   * goes to the new conversation of its workspace, as with one pane. Otherwise the pane with the
   * focus drops what the conversation left.
   * @param {string} sessionId - the conversation that is gone.
   * @param {boolean} deleted - whether it is gone for good.
   * @return {void}
   */
  forgetSession(sessionId: string, deleted: boolean): void {
    if (!sessionId) return;
    if (deleted) {
      // A file still on its way to it sends nothing, also from a chat that left it.
      for (const { injector } of this.nodes()) injector?.get(HARNESS_CHAT_ENGINE).forgetSession?.(sessionId);
    }
    const node = this.nodes()[this.indexOfSession(sessionId)];
    const closes = !!node && this.nodes().length > 1;
    if (closes) {
      const { workspaceId } = this.addressOf(node);
      const focused = node === this.focusedNode();
      this.remove(node);
      if (workspaceId) this.focused().inheritUnsent(sessionId, workspaceId);
      if (focused) this.composerInsert.requestFocus();
    }
    if (deleted) this.focused().forgetDeletedSession(sessionId);
    else this.focused().forgetArchivedSession(sessionId);
    if (closes && !this.away) void this.writeAddress();
  }

  /**
   * @description A workspace was removed
   * @summary The pane of that workspace closes and the other stays; when no other is left the page
   * goes Home as with one pane.
   * @param {string} workspaceId - the workspace that is gone.
   * @return {void}
   */
  forgetWorkspace(workspaceId: string): void {
    const nodes = this.nodes();
    const gone = nodes.filter((node) => this.addressOf(node).workspaceId === workspaceId);
    const stays = gone.length === 1 && nodes.length === 2;
    if (gone.length === 2) this.remove(nodes[1 - this.focus()]!);
    if (stays) {
      const { sessionId } = this.addressOf(gone[0]!);
      this.remove(gone[0]!);
      if (sessionId) this.focused().forgetSessionScreen(sessionId, false);
    }
    this.focused().handleWorkspaceRemoved(workspaceId, stays);
    if (stays && !this.away) void this.writeAddress();
  }

  /**
   * @description Applies the address read from the router
   * @summary A pane that already shows a conversation of the address stays with it. An address that
   * is not the one of the panes gives the focus to the first. A `split` that is the first
   * conversation, or of a workspace that does not exist, leaves one pane, and the address is
   * written once without it.
   * @param {DcfHarnessRouteSelection} selection - address read by the page service.
   * @return {Promise<void>} resolves once the conversations show the address.
   */
  async applyAddress(selection: DcfHarnessRouteSelection): Promise<void> {
    const { workspaceId, sessionId } = selection;
    if (!workspaceId) return;
    this.away = false;
    const split = this.secondOf(selection);
    const before = this.nodes();
    // Another path is another page, where every chat is drawn again.
    if (this.firstWorkspaceId() !== workspaceId) for (const node of before) node.conversation?.suspend();
    const same =
      this.shows(before[0], workspaceId, sessionId) &&
      (split ? this.shows(before[1], split.workspaceId, split.sessionId) : !before[1]);
    const holderOf = (session: string | null) =>
      session ? before.find((node) => this.addressOf(node).sessionId === session) : undefined;
    const kept = split && holderOf(split.sessionId);
    const free = before.filter((node) => node !== kept);
    const first = holderOf(sessionId) ?? free[0] ?? this.newNode(workspaceId, sessionId);
    const second = split && (kept ?? free.find((node) => node !== first) ?? this.newNode(split.workspaceId, split.sessionId));
    for (const node of before) if (node !== first && node !== second) this.rest(node);
    this.nodes.set(second ? [first, second] : [first]);
    if (!same) this.focus.set(0);
    const ready = [
      this.show(first, workspaceId, sessionId),
      ...(second ? [this.show(second, split!.workspaceId, split!.sessionId)] : []),
      this.settle(),
    ];
    if (selection.split && !second) await this.writeAddress();
    await Promise.all(ready);
  }

  /** The second pane of an address, or `null` when it names none that can be shown. */
  private secondOf(selection: DcfHarnessRouteSelection): { workspaceId: string; sessionId: string } | null {
    const { split, splitWorkspace } = selection;
    if (!split || split === selection.sessionId) return null;
    const workspaces = this.page().workspaces();
    if (
      splitWorkspace &&
      (this.page().workspaceRemoved(splitWorkspace) ||
        (workspaces.length > 0 && !workspaces.some((entry) => entry.workspaceId === splitWorkspace)))
    ) {
      return null;
    }
    return { workspaceId: splitWorkspace ?? selection.workspaceId!, sessionId: split };
  }

  /** Whether a pane is at this workspace and session. */
  private shows(node: PaneNode | undefined, workspaceId: string, sessionId: string | null): boolean {
    if (!node) return false;
    const address = this.addressOf(node);
    return address.workspaceId === workspaceId && address.sessionId === sessionId;
  }

  /** Takes a pane to what the address names; one at rest goes there when it wakes. */
  private async show(node: PaneNode, workspaceId: string, sessionId: string | null): Promise<void> {
    if (node.conversation) return node.conversation.applyRoute(workspaceId, sessionId);
    node.workspaceId = workspaceId;
    node.sessionId = sessionId;
  }

  /**
   * Gives each pane what it has to have: objects when it has the focus or is drawn, and rest otherwise.
   * @returns {Promise<void>} resolves once each pane that woke read its conversation.
   */
  private async settle(): Promise<void> {
    const focused = this.focusedNode();
    // Measured again when a second pane opens.
    if (this.nodes().length === 1) this.room = true;
    const ready: Promise<void>[] = [];
    for (const node of this.nodes()) {
      if (node !== focused && (this.away || !this.room)) this.rest(node);
      else if (!node.conversation) {
        const { workspaceId, sessionId } = node;
        this.withObjects(node);
        if (workspaceId) ready.push(node.conversation!.applyRoute(workspaceId, sessionId));
      }
    }
    this.nodes.update((nodes) => [...nodes]);
    this.syncDraftScope(this.firstWorkspaceId());
    await Promise.all(ready);
  }

  /** Takes a pane out; the other stays with its instance, first and with the focus. */
  private remove(node: PaneNode): void {
    const stays = this.nodes().find((entry) => entry !== node)!;
    // The page of the first pane goes with it: the chat that stays is drawn again on its own.
    if (this.nodes()[0] === node && this.addressOf(node).workspaceId !== this.addressOf(stays).workspaceId) {
      stays.conversation?.suspend();
    }
    this.rest(node);
    this.nodes.set([stays]);
    this.focus.set(0);
    void this.settle();
  }

  /** Puts a pane at rest: what is not sent is kept, and its objects end. */
  private rest(node: PaneNode): void {
    if (!node.conversation) return;
    node.conversation.suspend();
    Object.assign(node, this.addressOf(node));
    this.destroyObjects(node);
  }

  private destroyObjects(node: PaneNode): void {
    const { injector } = node;
    node.injector = undefined;
    node.conversation = undefined;
    if (injector && !injector.destroyed) injector.destroy();
  }

  /** Keeps the composer's draft scope on the workspace of the first pane; one writer for all. */
  private syncDraftScope(workspaceId: string | null): void {
    this.composerInsert.draftScope.set(workspaceId ?? '');
  }

  private page(): WorkspaceService {
    return this.injector.get(WorkspaceService);
  }

  private focusedNode(): PaneNode {
    return this.nodes()[this.focus()]!;
  }

  private newNode(workspaceId: string | null, sessionId: string | null): PaneNode {
    return { id: ++this.paneSequence, workspaceId, sessionId };
  }

  /** Where a pane is: what its conversation shows, or what it showed before it rested. */
  private addressOf(node: PaneNode): { workspaceId: string | null; sessionId: string | null } {
    const { conversation } = node;
    if (!conversation) return { workspaceId: node.workspaceId, sessionId: node.sessionId };
    return { workspaceId: conversation.activeWorkspaceId(), sessionId: conversation.activeSessionId() };
  }

  /** Makes the objects of one pane when it has none. */
  private withObjects(node: PaneNode): PaneNode {
    if (node.conversation) return node;
    const lives = (): boolean => this.nodes().includes(node);
    const handle: DcfHarnessPane = {
      goTo: async () => {
        if (lives() && (node.conversation || !this.away)) await this.writeAddress();
      },
      workspaceChanged: (workspaceId) => {
        if (!lives()) return;
        const moved = node.workspaceId !== workspaceId;
        node.workspaceId = workspaceId;
        if (this.nodes()[0] !== node) return;
        // The page is built again on the new path, and the chat of the other pane with it.
        if (moved) this.nodes()[1]?.conversation?.suspend();
        this.syncDraftScope(workspaceId);
      },
      mayHoldDraft: () => this.nodes()[0] === node,
    };
    node.injector = createEnvironmentInjector(
      [...(this.parts ?? []), DcfHarnessConversationService, { provide: HARNESS_PANE, useValue: handle }],
      this.parent
    );
    node.conversation = node.injector.get(DcfHarnessConversationService);
    return node;
  }

  /** Place of the pane that shows a conversation, sent or not, or `-1`. */
  private indexOfSession(sessionId: string): number {
    return this.nodes().findIndex(
      (node) => this.addressOf(node).sessionId === sessionId || node.conversation?.draftSessionId() === sessionId
    );
  }

  /** Keeps the panel open or closed, and as wide, as it was in the pane that had the focus. */
  private copyPanel(from: PaneNode, to: PaneNode): void {
    const panel = this.injector.get(DcfHarnessSidePanelStateService, null);
    const [fromKey, toKey] = [this.panelKey(from), this.panelKey(to)];
    if (!panel || !fromKey || !toKey || fromKey === toKey) return;
    const state = panel.state(fromKey);
    if (!state) return;
    panel.patch(toKey, {
      ...(state.open !== undefined ? { open: state.open } : {}),
      ...(state.width !== undefined ? { width: state.width } : {}),
      ...(state.expanded !== undefined ? { expanded: state.expanded } : {}),
    });
  }

  private panelKey(node: PaneNode): string {
    const { workspaceId, sessionId } = this.addressOf(node);
    return sessionId ?? node.conversation?.draftSessionId() ?? (workspaceId ? `draft:${workspaceId}` : '');
  }

  /** Address of the current panes, computed in one place. */
  private selectionOfPanes(): Required<DcfHarnessRouteSelection> {
    const [first, second] = this.nodes().map((node) => this.addressOf(node));
    const unstarted = !!second?.sessionId && this.page().isUnstartedConversation(second.sessionId);
    return {
      ...first!,
      split: second?.sessionId ?? null,
      splitWorkspace: second && (unstarted || second.workspaceId !== first!.workspaceId) ? second.workspaceId : null,
    };
  }

  /**
   * Writes the address of the panes, the only place that does.
   * @returns {Promise<void>} resolves once the navigation settled, and rejects when it failed.
   */
  private async writeAddress(): Promise<void> {
    const { workspaceId, ...rest } = this.selectionOfPanes();
    if (!workspaceId) return;
    const current = this.page().routeSelection();
    const url = String(this.router.currentNavigation()?.finalUrl ?? this.router.url);
    const page = /^\/orchestration(?:[/?#]|$)/.test(url) ? '/orchestration' : '/workspace';
    const view = page === '/orchestration' ? new URL(url, 'http://harness.local').searchParams.get('view') : null;
    const names = ['sessionId', 'split', 'splitWorkspace'] as const;
    const here = current.workspaceId === workspaceId && names.every((name) => (current[name] ?? null) === rest[name]);
    // A navigation still running would leave this address when it ends: go over it.
    if (here && !this.router.currentNavigation()) return;
    const queryParams: Record<string, string> = {};
    for (const name of names) if (rest[name]) queryParams[name] = rest[name]!;
    if (view) queryParams['view'] = view;
    await this.router.navigate([page, workspaceId], {
      queryParams,
      ...(here ? { onSameUrlNavigation: 'reload' as const } : {}),
    });
  }
}
