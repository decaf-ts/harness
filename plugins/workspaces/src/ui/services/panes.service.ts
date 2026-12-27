/**
 * @module harness-workspaces/ui/services/panes.service
 * @description The panes of the Workspace page, their focus and the address.
 * @summary Owns one or two panes, which one has the focus, which pane is drawn, and the one writer
 * of the address. A pane keeps its address without an injector while it rests; its objects are
 * made lazily in its own environment injector, from `HARNESS_CHAT_PARTS` and the conversation
 * service. A conversation asks its pane to go to a workspace and a session; it never writes the
 * address itself.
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
import type { WritableSignal } from '@angular/core';
import { Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { HARNESS_CHAT_PARTS } from '@decaf-ts/harness-chat/ui/shell';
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

/** One pane and the injector that holds its conversation and its chat while it is alive. */
interface PaneNode {
  workspaceId: string | null;
  sessionId: string | null;
  injector?: EnvironmentInjector;
  conversation?: DcfHarnessConversationService;
  loaded?: boolean;
  drawn?: boolean;
}

/** Read-only information about one pane for the screen and the specs. */
export interface DcfHarnessPaneInfo {
  readonly index: number;
  readonly workspaceId: string | null;
  readonly sessionId: string | null;
  readonly focused: boolean;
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
 * @return {DcfHarnessRouteSelection} the selection read from the address.
 */
export function routeSelectionOf(router: Router): DcfHarnessRouteSelection {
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
 * @summary Two panes at most. The focused pane always has its conversation objects; another
 * pane has them only while a component says it draws it. Loading the address or coming back to it
 * rebuilds the panes without writing the address; opening, focusing, closing or choosing a
 * conversation writes it in one place.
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
  private readonly nodes: PaneNode[] = [];
  /** Index of the pane with the focus. */
  private focusAt = 0;
  /** True while an address is being applied: the address is not written back. */
  private applying = false;
  /** True while the screen component of the panes is mounted. */
  private screen = false;
  /** Address expected from our own navigation, to keep the focus when the router echoes it. */
  private expected: string | null = null;

  /** Changes whenever the panes, their focus or their drawn state changes. */
  readonly revision: WritableSignal<number> = signal(0);
  /** Focused pane index as a signal, for the screen. */
  private readonly focusSignal: WritableSignal<number> = signal(0);

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      for (const node of this.nodes.splice(0)) this.destroyNode(node);
      this.focusAt = 0;
      this.focusSignal.set(0);
    });
  }

  /** The conversation of the pane with the focus. */
  focused(): DcfHarnessConversationService {
    return untracked(() => this.ensureFocused()).conversation!;
  }

  /** The injector of the pane with the focus. */
  focusedInjector(): EnvironmentInjector {
    return untracked(() => this.ensureFocused()).injector!;
  }

  /** Number of panes: one or two. */
  count(): number {
    this.revision();
    return this.nodes.length || 1;
  }

  /** Index of the focused pane. */
  focusedIndex(): number {
    this.focusSignal();
    return this.focusAt;
  }

  /** Read-only state of every pane, in order. */
  paneInfos(): readonly DcfHarnessPaneInfo[] {
    this.revision();
    this.focusSignal();
    if (!this.nodes.length) this.ensureFirst();
    return this.nodes.map((node, index) => ({
      index,
      workspaceId: node.workspaceId,
      sessionId: node.sessionId,
      focused: index === this.focusAt,
      hasObjects: !!node.injector,
    }));
  }

  /** Conversation object of one pane, made on demand when the pane may hold objects. */
  conversationAt(index: number): DcfHarnessConversationService {
    const node = this.nodeAt(index);
    return this.ensureObjects(node, index).conversation!;
  }

  /** Injector of one pane, made on demand when the pane may hold objects. */
  injectorAt(index: number): EnvironmentInjector {
    const node = this.nodeAt(index);
    return this.ensureObjects(node, index).injector!;
  }

  /** Whether this conversation is the focused pane's conversation. */
  isFocused(conversation: DcfHarnessConversationService): boolean {
    this.focusSignal();
    const node = this.nodes[this.focusAt];
    return !!node?.conversation && node.conversation === conversation;
  }

  /** All live conversations, for notices that belong to every pane. */
  liveConversations(): readonly DcfHarnessConversationService[] {
    return this.nodes.map((node) => node.conversation).filter((entry): entry is DcfHarnessConversationService => !!entry);
  }

  /**
   * @description Tells the service which pane is drawn on screen
   * @summary A pane without the focus loses its injector, and with it everything it follows,
   * when no component draws it. The focused pane always keeps its objects.
   * @param {number} index - pane index.
   * @param {boolean} drawn - whether a component draws it.
   * @return {void}
   */
  markDrawn(index: number, drawn: boolean): void {
    const node = this.nodes[index];
    if (!node || node.drawn === drawn) return;
    node.drawn = drawn;
    if (!drawn && index !== this.focusAt) this.releaseNode(node);
    this.touch();
  }

  /**
   * @description Tells the service whether the panes component is mounted
   * @param {boolean} mounted - whether the Workspace panes screen is on screen.
   * @return {void}
   */
  setScreen(mounted: boolean): void {
    const changed = this.screen !== mounted;
    this.screen = mounted;
    if (!mounted) {
      for (let index = 0; index < this.nodes.length; index += 1) {
        const node = this.nodes[index]!;
        node.drawn = false;
        if (index !== this.focusAt) this.releaseNode(node);
      }
    }
    if (changed) this.touch();
  }

  /** Whether the panes screen is mounted. */
  hasScreen(): boolean {
    return this.screen;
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

  /**
   * @description Opens a conversation in the second pane, with the focus
   * @summary A conversation already in a pane only receives the focus. When two panes exist the
   * new one takes the place of the one without the focus. The address carries `split` and, when
   * the second is of another workspace or unstarted, `splitWorkspace`.
   * @param {string} sessionId - conversation to show in the second pane.
   * @param {string} [title] - title shown in the tab when known.
   * @param {string | null} [workspaceId] - workspace of the conversation when known.
   * @return {Promise<void>} resolves once the pane is ready and the address written.
   */
  async openSplit(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    if (!sessionId) return;
    const existing = this.indexOfSession(sessionId);
    if (existing >= 0) {
      await this.focusPane(existing);
      return;
    }
    const page = this.page();
    const workspace = workspaceId ?? page?.workspaceOf(sessionId) ?? this.focused().activeWorkspaceId();
    if (!workspace) return;
    this.applying = true;
    try {
      let second: PaneNode;
      if (this.nodes.length >= 2) {
        const replaceAt = this.focusAt === 0 ? 1 : 0;
        const old = this.nodes[replaceAt]!;
        old.conversation?.suspend();
        this.destroyNode(old);
        second = this.newNode(workspace, sessionId);
        this.nodes[replaceAt] = second;
        this.focusAt = replaceAt;
      } else {
        second = this.newNode(workspace, sessionId);
        this.nodes.push(second);
        this.focusAt = 1;
      }
      this.copyPanelOnFocus(0, this.focusAt);
      this.focusSignal.set(this.focusAt);
      this.ensureObjects(second, this.focusAt);
      second.drawn = true;
      await second.conversation!.applyRoute(workspace, sessionId);
      if (title) void title;
      this.syncDraftScope(this.nodes[0]?.workspaceId ?? null);
    } finally {
      this.applying = false;
    }
    this.touch();
    await this.writeAddress();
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
    if (existing >= 0 && existing !== this.focusAt) {
      await this.focusPane(existing);
      return;
    }
    const conversation = this.focused();
    await conversation.openSession(sessionId, title, workspaceId);
    this.captureNode(this.nodes[this.focusAt]);
  }

  /** Starts a fresh session in the focused pane. */
  async newSession(): Promise<void> {
    await this.focused().newSession();
    this.captureNode(this.nodes[this.focusAt]);
  }

  /** Switches the workspace of the focused pane. */
  async selectWorkspace(workspaceId: string, moveDraft = false): Promise<void> {
    await this.focused().selectWorkspace(workspaceId, moveDraft);
    this.captureNode(this.nodes[this.focusAt]);
  }

  /**
   * @description Gives one pane the focus, without writing the address
   * @param {number} index - pane to focus.
   * @return {Promise<void>} resolves once the pane's objects are ready.
   */
  async focusPane(index: number): Promise<void> {
    if (!this.nodes[index] || index === this.focusAt) return;
    const from = this.focusAt;
    this.copyPanelOnFocus(from, index);
    this.focusAt = index;
    this.focusSignal.set(index);
    const node = this.nodes[index]!;
    node.drawn = true;
    this.ensureObjects(node, index);
    if (node.conversation && node.workspaceId && (!node.loaded || node.conversation.activeWorkspaceId() !== node.workspaceId)) {
      node.loaded = true;
      await node.conversation.applyRoute(node.workspaceId, node.sessionId);
    }
    this.touch();
  }

  /**
   * @description Closes the pane with the focus, or the one named
   * @summary The other pane keeps its injector and its running conversation, takes the focus and
   * the whole width. Nothing of the closed one is cancelled, archived or erased: its unsent text
   * and queue stay stored for the next open. An unsaved right panel asks before the close.
   * @param {number} [index] - pane to close; the focused one when absent.
   * @return {Promise<boolean>} `true` when one pane was closed.
   */
  async closePane(index: number = this.focusAt): Promise<boolean> {
    if (this.nodes.length < 2 || index < 0 || index >= this.nodes.length) return false;
    const closing = this.nodes[index]!;
    const survivor = this.nodes[index === 0 ? 1 : 0]!;
    const closingWs = closing.conversation?.activeWorkspaceId() ?? closing.workspaceId;
    const survivorWs = survivor.conversation?.activeWorkspaceId() ?? survivor.workspaceId;
    if (closingWs && survivorWs && closingWs !== survivorWs) {
      if (!(await mayLeaveRightPanelWorkspace())) return false;
    }
    this.applying = true;
    try {
      closing.conversation?.suspend();
      this.destroyNode(closing);
      this.nodes.splice(index, 1);
      this.focusAt = 0;
      this.focusSignal.set(0);
      survivor.drawn = true;
      this.ensureObjects(survivor, 0);
      if (survivor.conversation && survivor.workspaceId && !survivor.loaded) {
        survivor.loaded = true;
        await survivor.conversation.applyRoute(survivor.workspaceId, survivor.sessionId);
      }
      this.captureNode(survivor);
      this.syncDraftScope(survivor.workspaceId);
    } finally {
      this.applying = false;
    }
    this.touch();
    await this.writeAddress();
    return true;
  }

  /**
   * @description Applies the address read from the router
   * @summary Rebuilds the panes that the address names, keeping live conversations whose pane and
   * session still match. The first pane has the focus after an address read from outside. A
   * `split` equal to the first session is corrected to one pane; a `split` of a removed workspace
   * closes only that pane and leaves the first one.
   * @param {DcfHarnessRouteSelection} selection - address read by the page service.
   * @return {Promise<void>} resolves once the conversations show the address.
   */
  async applyAddress(selection: DcfHarnessRouteSelection): Promise<void> {
    const workspaceId = selection.workspaceId;
    if (!workspaceId) return;
    this.applying = true;
    try {
      const external = this.expected === null || !this.addressMatches(selection);
      const first = this.nodes[0] ?? this.newNode(workspaceId, selection.sessionId ?? null);
      if (!this.nodes[0]) this.nodes.push(first);

      let split = selection.split ?? null;
      let splitWorkspace = selection.splitWorkspace ?? null;
      let corrected = false;
      if (split && split === selection.sessionId) {
        split = null;
        splitWorkspace = null;
        corrected = true;
      }
      if (split && splitWorkspace && this.workspaceGone(splitWorkspace)) {
        split = null;
        splitWorkspace = null;
        corrected = true;
      }
      if (split && splitWorkspace && this.workspaceMissing(splitWorkspace)) {
        split = null;
        splitWorkspace = null;
        corrected = true;
      }
      // The second pane is never the same conversation as the first.
      if (split && split === first.sessionId && first.sessionId) {
        split = null;
        splitWorkspace = null;
        corrected = true;
      }

      const previousFocus = this.focusAt;
      first.workspaceId = workspaceId;
      first.sessionId = selection.sessionId ?? null;

      if (split) {
        let second = this.nodes[1];
        const secondWorkspace = splitWorkspace ?? second?.workspaceId ?? workspaceId;
        if (second && second.sessionId === split && second.workspaceId === secondWorkspace) {
          // Same pane and session: keep its injector alive.
        } else {
          if (second) {
            second.conversation?.suspend();
            this.destroyNode(second);
          }
          second = this.newNode(secondWorkspace, split);
          this.nodes[1] = second;
        }
        this.focusAt = external ? 0 : Math.min(previousFocus, 1);
        this.focusSignal.set(this.focusAt);
        if (this.focusAt === 1) {
          second.drawn = true;
          if (second.workspaceId) await this.ensureObjects(second, 1).conversation!.applyRoute(second.workspaceId, second.sessionId);
          second.loaded = true;
        } else if (second.drawn) {
          // Drawn by the screen: give it its state too.
          if (second.workspaceId) await this.ensureObjects(second, 1).conversation!.applyRoute(second.workspaceId, second.sessionId);
          second.loaded = true;
        }
        // First pane objects.
        first.drawn = true;
        if (this.focusAt === 0 || first.drawn) {
          this.ensureObjects(first, 0);
          if (this.focusAt === 0) {
            await first.conversation!.applyRoute(workspaceId, first.sessionId);
            first.loaded = true;
          } else if (!first.loaded) {
            await first.conversation!.applyRoute(workspaceId, first.sessionId);
            first.loaded = true;
          }
        }
      } else {
        if (this.nodes[1]) {
          const second = this.nodes[1]!;
          second.conversation?.suspend();
          this.destroyNode(second);
          this.nodes.splice(1);
        }
        this.focusAt = 0;
        this.focusSignal.set(0);
        first.drawn = true;
        this.ensureObjects(first, 0);
        await first.conversation!.applyRoute(workspaceId, first.sessionId);
        first.loaded = true;
      }
      this.syncDraftScope(this.nodes[0]?.workspaceId ?? null);
    } finally {
      this.applying = false;
    }
    this.touch();
    if (this.expected !== null) {
      const matched = this.addressMatches(selection);
      this.expected = null;
      if (matched) return;
    }
    // A corrected address (`split` equals `sessionId`, removed split workspace) is written once.
    const selectionAfter = this.selectionOfPanes();
    if (
      selectionAfter.split !== (selection.split ?? null) ||
      selectionAfter.splitWorkspace !== (selection.splitWorkspace ?? null) ||
      selectionAfter.sessionId !== (selection.sessionId ?? null)
    ) {
      await this.writeAddress();
    }
  }

  /** Keeps the composer's draft scope on the workspace of the first pane; one writer for all. */
  private syncDraftScope(workspaceId: string | null): void {
    this.composerInsert.draftScope.set(workspaceId ?? '');
  }

  private touch(): void {
    this.revision.update((value: number) => value + 1);
  }

  private page(): WorkspaceService | null {
    return this.injector.get(WorkspaceService, null);
  }

  private workspaceGone(workspaceId: string): boolean {
    return !!this.page()?.workspaceRemoved(workspaceId);
  }

  private workspaceMissing(workspaceId: string): boolean {
    const page = this.page();
    if (!page) return false;
    const list = page.workspaces();
    return list.length > 0 && !list.some((workspace) => workspace.workspaceId === workspaceId);
  }

  private nodeAt(index: number): PaneNode {
    if (!this.nodes.length) this.ensureFirst();
    while (this.nodes.length <= index && this.nodes.length < 2) {
      if (index === 1) {
        const first = this.nodes[0]!;
        this.nodes.push(this.newNode(first.workspaceId, null));
      } else break;
    }
    const node = this.nodes[Math.min(index, this.nodes.length - 1)];
    if (!node) return this.ensureFirst();
    return node;
  }

  private ensureFirst(): PaneNode {
    if (!this.nodes.length) {
      const node = this.newNode(null, null);
      this.nodes.push(node);
      this.ensureObjects(node, 0);
    }
    return this.nodes[0]!;
  }

  private ensureFocused(): PaneNode {
    if (!this.nodes.length) return this.ensureFirst();
    const node = this.nodes[Math.min(this.focusAt, this.nodes.length - 1)]!;
    return this.ensureObjects(node, Math.min(this.focusAt, this.nodes.length - 1));
  }

  /** Makes the conversation objects of one pane when they are allowed to exist. */
  private ensureObjects(node: PaneNode, index: number): PaneNode {
    if (node.injector && node.conversation) return node;
    const handle: DcfHarnessPane = {
      goTo: async (workspaceId, sessionId) => {
        if (this.nodes.indexOf(node) < 0) return;
        node.workspaceId = workspaceId;
        node.sessionId = sessionId;
        this.captureNode(node);
        if (this.applying) return;
        await this.writeAddress();
      },
      workspaceChanged: (workspaceId) => {
        if (this.nodes.indexOf(node) < 0) return;
        if (workspaceId) node.workspaceId = workspaceId;
        if (this.nodes[0] === node) this.syncDraftScope(workspaceId);
        if (!this.applying && this.nodes.indexOf(node) === this.focusAt) {
          // The address follows a workspace chosen in this pane.
          void this.writeAddress();
        }
      },
      mayHoldDraft: () => this.nodes[0] === node,
      sessionGone: (sessionId) => this.onSessionGone(node, sessionId),
      workspaceGone: (workspaceId) => this.onWorkspaceGone(node, workspaceId),
    };
    const injector = createEnvironmentInjector(
      [
        ...(this.parts ?? []),
        DcfHarnessConversationService,
        { provide: HARNESS_PANE, useValue: handle },
      ],
      this.parent
    );
    node.injector = injector;
    node.conversation = injector.get(DcfHarnessConversationService);
    this.captureNode(node);
    return node;
  }

  private newNode(workspaceId: string | null, sessionId: string | null): PaneNode {
    return { workspaceId, sessionId, drawn: false, loaded: false };
  }

  private captureNode(node: PaneNode | undefined): void {
    if (!node?.conversation) return;
    const workspaceId = node.conversation.activeWorkspaceId();
    if (workspaceId) node.workspaceId = workspaceId;
    const sessionId = node.conversation.activeSessionId();
    if (sessionId) node.sessionId = sessionId;
  }

  private destroyNode(node: PaneNode): void {
    const injector = node.injector;
    node.injector = undefined;
    node.conversation = undefined;
    node.loaded = false;
    injector?.destroy();
  }

  private releaseNode(node: PaneNode): void {
    if (!node.injector) return;
    node.conversation?.suspend();
    this.captureNode(node);
    this.destroyNode(node);
    this.touch();
  }

  private indexOfSession(sessionId: string): number {
    for (let index = 0; index < this.nodes.length; index += 1) {
      const node = this.nodes[index]!;
      const active = node.conversation?.activeSessionId() ?? node.sessionId;
      const draft = node.conversation?.draftSessionId() ?? null;
      if (active === sessionId || draft === sessionId) return index;
    }
    return -1;
  }

  /** A conversation of a pane was archived or deleted; close its pane while two exist. */
  private onSessionGone(node: PaneNode, sessionId: string): boolean {
    if (this.nodes.length < 2) return false;
    const index = this.nodes.indexOf(node);
    if (index < 0) return false;
    if (node.sessionId !== sessionId && node.conversation?.activeSessionId() !== sessionId) return false;
    const survivor = this.nodes[index === 0 ? 1 : 0]!;
    this.destroyNode(node);
    this.nodes.splice(index, 1);
    this.focusAt = 0;
    this.focusSignal.set(0);
    survivor.drawn = true;
    this.ensureObjects(survivor, 0);
    this.captureNode(survivor);
    void this.writeAddress();
    this.touch();
    return true;
  }

  /** A workspace was removed; close its panes and report whether at least one pane remains. */
  private onWorkspaceGone(node: PaneNode, workspaceId: string): boolean {
    if (this.nodes.length < 2) return false;
    const matching = this.nodes.filter(
      (entry) =>
        entry.workspaceId === workspaceId || entry.conversation?.activeWorkspaceId() === workspaceId
    );
    for (const entry of [...matching]) {
      entry.conversation?.suspend();
      this.destroyNode(entry);
      const index = this.nodes.indexOf(entry);
      if (index >= 0) this.nodes.splice(index, 1);
    }
    if (!this.nodes.length) return false;
    this.focusAt = 0;
    this.focusSignal.set(0);
    const survivor = this.nodes[0]!;
    survivor.drawn = true;
    this.ensureObjects(survivor, 0);
    this.captureNode(survivor);
    void this.writeAddress();
    this.touch();
    return true;
  }

  /** Copies open/width/expanded of the panel from one pane to another before focus changes. */
  private copyPanelOnFocus(fromIndex: number, toIndex: number): void {
    if (this.nodes.length !== 2 || fromIndex === toIndex) return;
    const panel = this.injector.get(DcfHarnessSidePanelStateService, null);
    if (!panel) return;
    const from = this.nodes[fromIndex];
    const to = this.nodes[toIndex];
    if (!from || !to) return;
    const fromKey = this.panelKey(from);
    const toKey = this.panelKey(to);
    if (!fromKey || !toKey || fromKey === toKey) return;
    const state = panel.state(fromKey);
    if (!state) return;
    panel.patch(toKey, {
      ...(state.open !== undefined ? { open: state.open } : {}),
      ...(state.width !== undefined ? { width: state.width } : {}),
      ...(state.expanded !== undefined ? { expanded: state.expanded } : {}),
    });
  }

  private panelKey(node: PaneNode): string {
    const session = node.conversation?.activeSessionId() ?? node.conversation?.draftSessionId() ?? node.sessionId;
    if (session) return session;
    if (node.workspaceId) return `draft:${node.workspaceId}`;
    return '';
  }

  /** The address on screen, as the page service reads the route. */
  private currentSelection(): DcfHarnessRouteSelection {
    const page = this.page();
    return page ? page.routeSelection() : routeSelectionOf(this.router);
  }

  private addressMatches(selection: DcfHarnessRouteSelection): boolean {
    const expected = this.selectionOfPanes();
    return (
      (selection.workspaceId ?? null) === expected.workspaceId &&
      (selection.sessionId ?? null) === expected.sessionId &&
      (selection.split ?? null) === expected.split &&
      (selection.splitWorkspace ?? null) === expected.splitWorkspace
    );
  }

  /** Address of the current panes, computed in one place. */
  private selectionOfPanes(): DcfHarnessRouteSelection {
    const first = this.nodes[0];
    if (!first) return { workspaceId: null, sessionId: null };
    const firstWorkspace = first.conversation?.activeWorkspaceId() ?? first.workspaceId ?? null;
    const firstSession = first.conversation?.activeSessionId() ?? first.sessionId ?? null;
    const second = this.nodes[1];
    if (!second) return { workspaceId: firstWorkspace, sessionId: firstSession, split: null, splitWorkspace: null };
    const secondWorkspace = second.conversation?.activeWorkspaceId() ?? second.workspaceId ?? null;
    const secondSession = second.conversation?.activeSessionId() ?? second.sessionId ?? null;
    const unstarted = !!secondSession && !!this.page()?.isUnstartedConversation(secondSession);
    const needsWorkspace = !!secondWorkspace && (secondWorkspace !== firstWorkspace || unstarted);
    return {
      workspaceId: firstWorkspace,
      sessionId: firstSession,
      split: secondSession,
      splitWorkspace: needsWorkspace ? secondWorkspace : null,
    };
  }

  private encodedAddress(selection: DcfHarnessRouteSelection): string {
    const params = new URLSearchParams();
    if (selection.sessionId) params.set('sessionId', selection.sessionId);
    if (selection.split) params.set('split', selection.split);
    if (selection.splitWorkspace) params.set('splitWorkspace', selection.splitWorkspace);
    const query = params.toString();
    return `${selection.workspaceId ?? ''}?${query}`;
  }

  private async writeAddress(): Promise<void> {
    if (this.applying) return;
    const selection = this.selectionOfPanes();
    if (!selection.workspaceId) return;
    this.expected = this.encodedAddress(selection);
    const queryParams: Record<string, string> = {};
    if (selection.sessionId) queryParams['sessionId'] = selection.sessionId;
    if (selection.split) queryParams['split'] = selection.split;
    if (selection.splitWorkspace) queryParams['splitWorkspace'] = selection.splitWorkspace;
    const current = this.currentSelection();
    const here =
      current.workspaceId === selection.workspaceId &&
      (current.sessionId ?? null) === (selection.sessionId ?? null) &&
      ((current as DcfHarnessRouteSelection).split ?? null) === (selection.split ?? null) &&
      ((current as DcfHarnessRouteSelection).splitWorkspace ?? null) === (selection.splitWorkspace ?? null);
    if (here && !this.router.currentNavigation()) return;
    await this.router.navigate(['/workspace', selection.workspaceId], {
      queryParams,
      ...(here ? { onSameUrlNavigation: 'reload' as const } : {}),
    });
  }
}

