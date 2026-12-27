/**
 * @module harness-workspaces/ui/services/drafts.service
 * @description State of what is kept by conversation or by workspace across panes.
 * @summary One root instance keeps the draft id of each workspace, the workspace of every
 * conversation begun in this page, the untouched and unstarted sets, the worktree choices, the
 * sends on their way, the picked models and Fast mode choices, and the unsent composer texts
 * with their writes, baselines and restores. Nothing here belongs to one pane: a conversation
 * asks it for its own ids and the values outlive the conversation object.
 */
import { DestroyRef, Injectable, inject } from '@angular/core';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import type { WorkspaceComposer, WorkspaceComposerDraft } from '@decaf-ts/harness-chat/ui/shell';
import type { IModelRoute } from '@decaf-ts/harness/shared';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { freshSessionId, localStorageOrNull, sessionStorageOrNull } from '../helpers/workspace-browser';
import { clearFastMode, hasFastModeChoice, loadFastModeChoice, moveFastMode, saveFastMode } from '../helpers/workspace-fast-state';
import {
  WORKSPACE_DRAFT_STORAGE_PREFIX,
  clearConversationDrafts,
  clearDraft,
  clearWorkspaceDrafts,
  clearDraftAttachmentsMark,
  joinDrafts,
  loadStoredDraft,
  markDraftAttachmentsUnloaded,
  markDraftPendingSent,
  pendingDraftSentAfter,
  moveDraft,
  pendingDraftMessage,
  saveDraft,
  settleDraftPendingSent,
  takeDraftAttachmentsUnloaded,
  workspaceDraftStorageKey,
} from '../helpers/workspace-draft-state';
import type { WorkspaceDraftStorage } from '../helpers/workspace-draft-state';

/** Pause in typing before the open draft is written to localStorage; hiding the page writes it at once. */
const DRAFT_WRITE_DELAY_MS = 300;

/** One unsent text waiting for the typing pause or the page to be hidden. */
interface PendingDraft {
  readonly workspaceId: string;
  readonly conversationId: string;
  readonly text: string;
  readonly updatedAt: number;
  readonly command?: string;
}

/** What the draft rules read of the conversation asking them. */
export interface DraftContext {
  readonly activeWorkspaceId: string | null;
  readonly activeSessionId: string | null;
  readonly draftSessionId: string | null;
  readonly chatSessionId: string | null;
  /** Workspace id of the current route, or an empty string outside a workspace route. */
  readonly routeWorkspace: () => string;
  /** Workspace of a conversation known to the page, or `undefined`. */
  readonly lookup: (conversation: string) => string | undefined;
}

/** Conversation and storage scope of a registered composer. */
export interface DraftComposerScope {
  readonly conversation: string;
  readonly workspaceId: string;
  readonly storedConversation: string;
}

/** One composer on screen, as the draft storage sees it when the page is hidden. */
interface OpenComposer {
  readonly composer: WorkspaceComposer;
  readonly scope: () => DraftComposerScope;
  readonly context: () => DraftContext;
}

/** A worktree move that a failed first message may have to undo. */
export interface DraftMove {
  readonly from: string;
  readonly to: string;
  readonly draft: boolean;
}

/** Storage baseline of one draft, including its command claim so a claim change is a change. */
function draftSignature(text: string, command?: string): string {
  return command ? `${command}\u0000${text}` : text;
}

/**
 * @description Root store of what is kept by conversation and by workspace
 * @summary Draft ids, kept composers, pending writes, baselines, restores, worktree choices,
 * sends, picked models and Fast mode choices survive the conversation pane that made them.
 * @class DcfHarnessDraftsService
 * @memberOf module:harness-workspaces/ui/services/drafts.service
 */
@Injectable({ providedIn: 'root' })
export class DcfHarnessDraftsService {
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly translate = inject(NgxTranslateService);

  /** Id of the empty conversation of each workspace, until its first message. */
  private readonly drafts = new Map<string, string>();
  /** Workspace of each conversation begun in this page: its tab may be opened from another one. */
  private readonly homes = new Map<string, string>();
  /** Worktree choices taken by hand, by new conversation id. */
  private readonly isolationChoices = new Map<string, boolean>();
  /** Conversations without a message, so that coming back to one still offers its worktree choice. */
  private readonly unstarted = new Set<string>();
  /** Conversations without a message whose mode the person did not choose. */
  private readonly untouched = new Set<string>();
  /** Sends on their way before the chat counts itself as running, by conversation. */
  private readonly sends = new Map<string, object>();
  /** What the user picked in each conversation; a pick stands over what is read later. */
  private readonly picks = new Map<string, IModelRoute & { effort: string | null }>();
  /** Fast mode choice of each conversation, in memory; a model that lacks fast support still gates it off. */
  private readonly fastPicks = new Map<string, boolean>();
  /** What was written and not sent in the conversations that were left. */
  private readonly composerDrafts = new Map<string, WorkspaceComposerDraft>();
  /** Unsent texts waiting for the typing pause, by storage key. */
  private readonly pendingDraftWrites = new Map<string, PendingDraft>();
  private draftWriteTimer: ReturnType<typeof setTimeout> | null = null;
  /** Storage keys already handed to the composer in this page, so a stored text is not shown twice. */
  private readonly restoredDrafts = new Set<string>();
  /** Draft and command last read from or written to storage for each scope, so an untouched composer writes nothing. */
  private readonly draftBaselines = new Map<string, string>();
  /** Storage keys of the messages sent in this page whose answer has not come: a leaving message is no draft. */
  private readonly leaving = new Set<string>();
  private stopDraftHooks: (() => void) | null = null;
  /** Composers on screen whose browser-owned attachments an unload discards. */
  private readonly openComposers = new Set<OpenComposer>();
  /** Most recent context seen, for kept composers of conversations not on screen. */
  private lastContext: DraftContext | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.installDraftHooks();
    destroyRef.onDestroy(() => {
      this.stopDraftHooks?.();
      this.stopDraftHooks = null;
      if (this.draftWriteTimer) {
        clearTimeout(this.draftWriteTimer);
        this.draftWriteTimer = null;
      }
    });
  }

  /** Returns the browser localStorage for drafts when available. */
  private draftStorage(): WorkspaceDraftStorage | null {
    return localStorageOrNull();
  }

  /**
   * @description Registers a composer on screen with how to address its conversation
   * @param {WorkspaceComposer} composer - reads what is not sent yet.
   * @param {Function} scope - conversation and storage scope of that composer.
   * @param {Function} context - the conversation's draft context.
   * @return {() => void} disposer that removes it while it is still the registered one.
   */
  registerComposer(
    composer: WorkspaceComposer,
    scope: () => DraftComposerScope,
    context: () => DraftContext
  ): () => void {
    const entry: OpenComposer = { composer, scope, context };
    this.openComposers.add(entry);
    this.lastContext = context();
    return () => {
      this.openComposers.delete(entry);
    };
  }

  /** Flushes the pending drafts when the page is hidden and records the attachments an unload loses. */
  private installDraftHooks(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onVisibility = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        this.flushDraftWrites();
      }
    };
    const onPageHide = (): void => {
      this.flushDraftWrites();
      this.markLostAttachments();
    };
    const onPageShow = (event: Event): void => {
      if ((event as PageTransitionEvent).persisted) this.clearLostAttachmentMarks();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    this.stopDraftHooks = () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }

  /** Id of the empty conversation of a workspace, or `undefined` before one exists. */
  draftOf(workspaceId: string): string | undefined {
    return this.drafts.get(workspaceId);
  }

  /**
   * @description Gives a workspace's unstarted conversation an id, or returns the one it has
   * @summary A new id is marked untouched and gets its workspace in `homes`.
   * @param {string} workspaceId - workspace of the unstarted conversation.
   * @return {string} the conversation id.
   */
  startDraft(workspaceId: string): string {
    const existing = this.drafts.get(workspaceId);
    const sessionId = existing ?? freshSessionId();
    if (!existing) {
      this.drafts.set(workspaceId, sessionId);
      this.untouched.add(sessionId);
    }
    this.homes.set(sessionId, workspaceId);
    return sessionId;
  }

  /** The conversation that had this draft id is saved now. */
  endDraft(sessionId: string): void {
    for (const [workspaceId, draft] of this.drafts) if (draft === sessionId) this.drafts.delete(workspaceId);
  }

  /** Moves the draft id of a workspace to its fresh worktree workspace. */
  retargetDraft(fromWorkspaceId: string, toWorkspaceId: string, conversationId: string): void {
    this.drafts.delete(fromWorkspaceId);
    this.drafts.set(toWorkspaceId, conversationId);
  }

  /** Gives the conversation of a worktree move back to the workspace it came from. */
  rollbackMove(conversationId: string, move: DraftMove): void {
    this.homes.set(conversationId, move.from);
    if (!move.draft) return;
    this.drafts.delete(move.to);
    this.drafts.set(move.from, conversationId);
  }

  /** Remembers the workspace of a new conversation after its worktree moved it. */
  moveHome(conversationId: string, fromWorkspaceId: string, toWorkspaceId: string, draft: boolean): void {
    this.homes.set(conversationId, toWorkspaceId);
    if (draft) this.retargetDraft(fromWorkspaceId, toWorkspaceId, conversationId);
  }

  /** Workspace of a conversation begun in this page, or `undefined`. */
  homeOf(sessionId: string): string | undefined {
    return this.homes.get(sessionId);
  }

  /** Remembers the workspace of a conversation begun in this page. */
  setHome(sessionId: string, workspaceId: string): void {
    this.homes.set(sessionId, workspaceId);
  }

  /** Marks a conversation as having no message yet. */
  markUnstarted(conversationId: string): void {
    this.unstarted.add(conversationId);
  }

  /** Whether a conversation has no message yet. */
  hasUnstarted(conversationId: string): boolean {
    return this.unstarted.has(conversationId);
  }

  /** Drops the no-message mark of one conversation. */
  clearUnstarted(conversationId: string): void {
    this.unstarted.delete(conversationId);
  }

  /** Marks a conversation's approval mode as not chosen by the person. */
  markUntouched(conversationId: string): void {
    this.untouched.add(conversationId);
  }

  /** Whether the person did not choose the mode of this conversation. */
  isUntouched(conversationId: string): boolean {
    return this.untouched.has(conversationId);
  }

  /** Forgets the untouched mark; returns `true` when the conversation had it. */
  takeUntouched(conversationId: string): boolean {
    return this.untouched.delete(conversationId);
  }

  /** Whether the conversation has a worktree choice made by hand. */
  isolationChoice(conversationId: string): boolean | undefined {
    return this.isolationChoices.get(conversationId);
  }

  /** Remembers the worktree choice made by hand for a new conversation. */
  rememberIsolationChoice(conversationId: string, enabled: boolean): void {
    this.isolationChoices.set(conversationId, enabled);
  }

  /** Drops the worktree choice of one conversation. */
  forgetIsolationChoice(conversationId: string): void {
    this.isolationChoices.delete(conversationId);
  }

  /** Whether a send of this conversation is on its way. */
  isSending(key: string): boolean {
    return this.sends.has(key);
  }

  /** Marks a send as on its way and returns its token. */
  beginSend(key: string): object {
    const token = {};
    this.sends.set(key, token);
    return token;
  }

  /** Ends a send when the token is still the one of that key. */
  endSend(key: string, token: object): void {
    if (this.sends.get(key) === token) this.sends.delete(key);
  }

  /** Gives up the send of a conversation whose first message was abandoned. */
  abandonSend(key: string): void {
    this.sends.delete(key);
  }

  /** The model picked by hand in a conversation, or `undefined`. */
  pickOf(conversation: string): (IModelRoute & { effort: string | null }) | undefined {
    return this.picks.get(conversation);
  }

  /** Remembers the model picked by hand in a conversation. */
  rememberPick(conversation: string, pick: IModelRoute & { effort: string | null }): void {
    this.picks.set(conversation, pick);
  }

  /**
   * @description Reads the Fast choice of one conversation from sessionStorage
   * @summary Falls back to memory when storage is unavailable, and keeps the memory in step with it.
   * @param {string} conversation - conversation id.
   * @return {boolean} whether Fast mode was chosen.
   */
  storedFastChoice(conversation: string): boolean {
    const storage = sessionStorageOrNull();
    if (storage) {
      const choice = loadFastModeChoice(storage, conversation);
      if (choice === undefined) this.fastPicks.delete(conversation);
      else this.fastPicks.set(conversation, choice);
      return choice === true;
    }
    return this.fastPicks.get(conversation) === true;
  }

  /** Whether one conversation has an explicit stored Fast or Standard choice. */
  hasStoredFastChoice(conversation: string): boolean {
    const storage = sessionStorageOrNull();
    if (storage) return hasFastModeChoice(storage, conversation);
    return this.fastPicks.has(conversation);
  }

  /** Saves the Fast choice of one conversation to memory and sessionStorage. */
  rememberFastChoice(conversation: string, enabled: boolean): void {
    if (!conversation) return;
    this.fastPicks.set(conversation, enabled);
    saveFastMode(sessionStorageOrNull(), conversation, enabled);
  }

  /** Drops the stored Fast choice of a conversation that left. */
  forgetFastChoice(conversation: string): void {
    if (!conversation) return;
    this.fastPicks.delete(conversation);
    clearFastMode(sessionStorageOrNull(), conversation);
  }

  /** Moves the Fast choice of a draft to the conversation that adopted it. */
  moveFastChoice(from: string, to: string): void {
    if (!from || !to || from === to) return;
    const storage = sessionStorageOrNull();
    const hadChoice = storage ? hasFastModeChoice(storage, from) : this.fastPicks.has(from);
    const chosen = this.storedFastChoice(from);
    moveFastMode(storage, from, to);
    this.fastPicks.delete(from);
    if (hadChoice) this.fastPicks.set(to, chosen);
    else this.fastPicks.delete(to);
  }

  /**
   * @description Storage id of a conversation
   * @summary The session id once the conversation has one, or `""` for the workspace's unstarted draft,
   * whose in-memory id is generated again on every page load.
   * @param {string} conversation - conversation id.
   * @param {string} workspaceId - workspace of the conversation.
   * @param {DraftContext} context - state of the conversation asking.
   * @return {string} the storage id.
   */
  storedConversationId(conversation: string, workspaceId: string, context: DraftContext): string {
    if (!conversation) return '';
    if (this.drafts.get(workspaceId) === conversation) return '';
    if (!context.activeSessionId) {
      const open = context.draftSessionId;
      if (conversation === open || conversation === context.chatSessionId) return '';
    }
    return conversation;
  }

  /**
   * @description Workspace of a conversation, including the unstarted draft
   * @param {string} conversation - conversation id.
   * @param {DraftContext} context - state of the conversation asking.
   * @return {string} the workspace id.
   */
  workspaceOfConversation(conversation: string, context: DraftContext): string {
    for (const [workspaceId, draft] of this.drafts) {
      if (draft === conversation) return workspaceId;
    }
    return context.lookup(conversation) ?? context.activeWorkspaceId ?? context.routeWorkspace();
  }

  /** Whether a kept draft exists for a conversation. */
  hasComposerDraft(conversation: string): boolean {
    return this.composerDrafts.has(conversation);
  }

  /** The kept draft of a conversation, or `undefined`. */
  composerDraftOf(conversation: string): WorkspaceComposerDraft | undefined {
    return this.composerDrafts.get(conversation);
  }

  /** Keeps a draft for a conversation that is not on screen. */
  setComposerDraft(conversation: string, draft: WorkspaceComposerDraft): void {
    this.composerDrafts.set(conversation, draft);
  }

  /** Drops the kept draft of one conversation. */
  deleteComposerDraft(conversation: string): void {
    this.composerDrafts.delete(conversation);
  }

  /** Drops the entry that is this exact draft object. */
  deleteComposerDraftEntry(entry: WorkspaceComposerDraft): void {
    for (const [key, value] of this.composerDrafts) if (value === entry) this.composerDrafts.delete(key);
  }

  /**
   * @description Hands over, once, what was written in a conversation before it was left
   * @summary Also restores the text saved in browser storage for this conversation by an earlier page load;
   * a stored text is handed over once per page, and never while it is a message on its way. When the unload that
   * preceded it discarded draft attachments, the composer shows the kit's error notice saying they must be added again.
   * @param {string} key - conversation key of the composer.
   * @param {string} workspaceId - workspace of the conversation.
   * @param {string} storedConversation - storage id of the conversation.
   * @return {WorkspaceComposerDraft | null} the draft, or `null` when nothing waits.
   */
  takeComposerDraft(key: string, workspaceId: string, storedConversation: string): WorkspaceComposerDraft | null {
    const storageKey = workspaceDraftStorageKey(workspaceId, storedConversation);
    let draft = this.composerDrafts.get(key) ?? null;
    this.composerDrafts.delete(key);
    if (draft) {
      this.restoredDrafts.add(storageKey);
      this.draftBaselines.set(storageKey, draftSignature(draft.text, draft.command));
    } else if (!this.restoredDrafts.has(storageKey) && !this.leaving.has(storageKey)) {
      this.restoredDrafts.add(storageKey);
      const stored = loadStoredDraft(this.draftStorage(), workspaceId, storedConversation);
      if (stored.text) {
        draft = {
          text: stored.text,
          attachments: [],
          ...(stored.command ? { command: stored.command } : {}),
        };
        this.draftBaselines.set(storageKey, draftSignature(stored.text, stored.command));
      }
    }
    if (takeDraftAttachmentsUnloaded(this.draftStorage(), workspaceId, storedConversation)) {
      void getNgxToast().error(this.translate.instant('harness.workspace.composer.attachmentsUnavailable'));
    }
    return draft;
  }

  /**
   * @description Keeps what is written and not sent with the conversation the composer shows
   * @summary Called by the chat as the composer changes, never when a stored text is merely shown.
   * The write waits for a short pause in typing; hiding the page writes it at once. An empty text
   * clears what was stored. A text from one conversation can never be stored in another because the
   * key is the conversation and its workspace.
   * @param {string} workspaceId - workspace of the conversation.
   * @param {string} conversationId - storage id of the conversation.
   * @param {string} text - the text typed.
   * @param {string} [command] - the command claim of the text.
   * @return {void}
   */
  recordDraftText(workspaceId: string, conversationId: string, text: string, command?: string): void {
    const key = workspaceDraftStorageKey(workspaceId, conversationId);
    if (!text) {
      this.pendingDraftWrites.delete(key);
      this.draftBaselines.delete(key);
      if (!pendingDraftMessage(this.draftStorage(), workspaceId, conversationId)) {
        clearDraft(this.draftStorage(), workspaceId, conversationId);
      }
      return;
    }
    this.draftBaselines.set(key, draftSignature(text, command));
    this.pendingDraftWrites.set(key, {
      workspaceId,
      conversationId,
      text,
      updatedAt: Date.now(),
      ...(command ? { command } : {}),
    });
    if (this.draftWriteTimer) clearTimeout(this.draftWriteTimer);
    this.draftWriteTimer = setTimeout(() => {
      this.draftWriteTimer = null;
      this.flushDraftWrites();
    }, DRAFT_WRITE_DELAY_MS);
  }

  /** Persists what is waiting for the typing pause; called by the timer and when the page is hidden. */
  flushDraftWrites(): void {
    if (this.draftWriteTimer) {
      clearTimeout(this.draftWriteTimer);
      this.draftWriteTimer = null;
    }
    if (!this.pendingDraftWrites.size) return;
    const pending = [...this.pendingDraftWrites.values()];
    this.pendingDraftWrites.clear();
    const storage = this.draftStorage();
    for (const { workspaceId, conversationId, text, updatedAt, command } of pending) {
      saveDraft(storage, workspaceId, conversationId, text, updatedAt, command);
    }
  }

  /**
   * Marks the stored draft as awaiting the server's answer for a sent message.
   * @param {string} workspaceId - workspace of the conversation.
   * @param {string} conversationId - storage id of the conversation.
   * @param {string} message - message text sent.
   * @param {number} [after] - last durable sequence known before the send.
   * @return {void}
   */
  markPendingSend(workspaceId: string, conversationId: string, message: string, after = -1): void {
    this.flushDraftWrites();
    markDraftPendingSent(this.draftStorage(), workspaceId, conversationId, message, after);
    this.leaving.add(workspaceDraftStorageKey(workspaceId, conversationId));
  }

  /** The message an earlier page load left waiting for the server's answer, or `null`; one of this page gets its own answer. */
  pendingSend(workspaceId: string, conversationId: string): string | null {
    if (this.leaving.has(workspaceDraftStorageKey(workspaceId, conversationId))) return null;
    return pendingDraftMessage(this.draftStorage(), workspaceId, conversationId);
  }

  /** Last durable sequence kept with the pending send, or `-1` when none. */
  pendingSendAfter(workspaceId: string, conversationId: string): number {
    return pendingDraftSentAfter(this.draftStorage(), workspaceId, conversationId);
  }

  /**
   * @description Applies the server's answer to a marked send
   * @summary Accepted: the stored draft goes away when it still holds the sent text; a newer text
   * stays. Refused or never stored: the draft stays for the next page load.
   * @param {string} workspaceId - workspace of the conversation.
   * @param {string} conversationId - storage id of the conversation.
   * @param {boolean} accepted - whether the server stored the message.
   * @return {void}
   */
  settlePendingSend(workspaceId: string, conversationId: string, accepted: boolean): void {
    this.flushDraftWrites();
    const key = workspaceDraftStorageKey(workspaceId, conversationId);
    this.leaving.delete(key);
    const removed = settleDraftPendingSent(this.draftStorage(), workspaceId, conversationId, accepted);
    if (removed) {
      this.pendingDraftWrites.delete(key);
      this.restoredDrafts.delete(key);
      this.draftBaselines.delete(key);
    }
  }

  /** Removes the pending and stored draft of one known scope. */
  forgetStoredDraft(workspaceId: string, conversationId: string): void {
    const key = workspaceDraftStorageKey(workspaceId, conversationId);
    this.pendingDraftWrites.delete(key);
    this.restoredDrafts.delete(key);
    this.draftBaselines.delete(key);
    clearDraft(this.draftStorage(), workspaceId, conversationId);
  }

  /** Removes every stored trace of a conversation that was deleted or archived. */
  forgetConversationDraft(conversation: string): void {
    if (!conversation) return;
    for (const [key, pending] of this.pendingDraftWrites) {
      if (pending.conversationId === conversation) this.pendingDraftWrites.delete(key);
    }
    for (const key of [...this.restoredDrafts]) {
      if (key.endsWith(`:${conversation}`)) this.restoredDrafts.delete(key);
    }
    for (const key of [...this.draftBaselines.keys()]) {
      if (key.endsWith(`:${conversation}`)) this.draftBaselines.delete(key);
    }
    clearConversationDrafts(this.draftStorage(), conversation);
  }

  /**
   * @description Removes every in-memory and stored draft of a deleted workspace
   * @param {string} workspaceId - workspace that was removed.
   * @param {DraftContext} context - conversation state of the page asking.
   * @return {void}
   */
  forgetWorkspaceDrafts(workspaceId: string, context: DraftContext): void {
    if (!workspaceId) return;
    this.lastContext = context;
    const prefix = `${WORKSPACE_DRAFT_STORAGE_PREFIX}${workspaceId}:`;
    for (const [key, pending] of this.pendingDraftWrites) {
      if (pending.workspaceId === workspaceId) this.pendingDraftWrites.delete(key);
    }
    for (const conversation of [...this.composerDrafts.keys()]) {
      if (this.workspaceOfConversation(conversation, context) === workspaceId) {
        this.composerDrafts.delete(conversation);
      }
    }
    for (const key of [...this.restoredDrafts]) {
      if (key.startsWith(prefix)) this.restoredDrafts.delete(key);
    }
    for (const key of [...this.draftBaselines.keys()]) {
      if (key.startsWith(prefix)) this.draftBaselines.delete(key);
    }
    const draft = this.drafts.get(workspaceId);
    if (draft) {
      this.drafts.delete(workspaceId);
      this.untouched.delete(draft);
      this.homes.delete(draft);
    }
    clearWorkspaceDrafts(this.draftStorage(), workspaceId);
  }

  /** Persists a text given back to a conversation, open or not. */
  persistConversationDraft(
    conversation: string,
    text: string,
    command: string | undefined,
    context: DraftContext
  ): void {
    this.lastContext = context;
    const workspaceId = this.workspaceOfConversation(conversation, context);
    this.recordDraftText(
      workspaceId,
      this.storedConversationId(conversation, workspaceId, context),
      text,
      command
    );
  }

  /** Moves a stored draft with its conversation, as a worktree move or the adoption of the first message does. */
  migrateDraftScope(
    fromWorkspaceId: string,
    fromConversationId: string,
    toWorkspaceId: string,
    toConversationId: string
  ): void {
    if (fromWorkspaceId === toWorkspaceId && fromConversationId === toConversationId) return;
    this.flushDraftWrites();
    moveDraft(this.draftStorage(), fromWorkspaceId, fromConversationId, toWorkspaceId, toConversationId);
    const fromKey = workspaceDraftStorageKey(fromWorkspaceId, fromConversationId);
    const toKey = workspaceDraftStorageKey(toWorkspaceId, toConversationId);
    this.restoredDrafts.delete(fromKey);
    this.restoredDrafts.delete(toKey);
    const baseline = this.draftBaselines.get(fromKey);
    this.draftBaselines.delete(fromKey);
    if (baseline !== undefined) this.draftBaselines.set(toKey, baseline);
  }

  /** The stored text of a conversation and its command claim, without attachments. */
  storedDraft(workspaceId: string, storedConversation: string): WorkspaceComposerDraft {
    return {
      ...loadStoredDraft(this.draftStorage(), workspaceId, storedConversation),
      attachments: [],
    };
  }

  /** Conversations whose drafts hold browser-owned attachments, which an unload discards. */
  private heldAttachmentScopes(): { workspaceId: string; conversationId: string }[] {
    const scopes = new Map<string, { workspaceId: string; conversationId: string }>();
    const add = (workspaceId: string, conversation: string, context: DraftContext): void => {
      const conversationId = this.storedConversationId(conversation, workspaceId, context);
      scopes.set(workspaceDraftStorageKey(workspaceId, conversationId), { workspaceId, conversationId });
    };
    for (const entry of this.openComposers) {
      const open = entry.composer.read();
      if (!open?.attachments.length) continue;
      const scope = entry.scope();
      add(scope.workspaceId, scope.conversation, entry.context());
    }
    const context = this.openComposers.values().next().value?.context() ?? this.lastContext;
    if (!context) return [...scopes.values()];
    for (const [conversation, draft] of this.composerDrafts) {
      if (!draft.attachments.length) continue;
      add(this.workspaceOfConversation(conversation, context), conversation, context);
    }
    return [...scopes.values()];
  }

  /** Marks the conversations whose draft attachments this unload loses. */
  private markLostAttachments(): void {
    const storage = this.draftStorage();
    for (const { workspaceId, conversationId } of this.heldAttachmentScopes()) {
      markDraftAttachmentsUnloaded(storage, workspaceId, conversationId);
    }
  }

  /** Drops marks made stale by a back-forward cache restore, which keeps the attachments. */
  private clearLostAttachmentMarks(): void {
    const storage = this.draftStorage();
    for (const { workspaceId, conversationId } of this.heldAttachmentScopes()) {
      clearDraftAttachmentsMark(storage, workspaceId, conversationId);
    }
  }

  /**
   * @description Keeps what was typed in a composer before its conversation is left
   * @summary Empty text drops the kept draft and clears whatever was stored; otherwise the text,
   * attachments and command are kept and saved in storage when they differ from the baseline.
   * @param {string} conversation - key of the composer's unsent draft.
   * @param {string} workspaceId - workspace of the conversation.
   * @param {string} storedConversation - storage id of the conversation.
   * @param {WorkspaceComposerDraft} current - what the composer read.
   * @return {WorkspaceComposerDraft | null} the kept draft, or `null` when the composer was empty.
   */
  keepComposerDraft(
    conversation: string,
    workspaceId: string,
    storedConversation: string,
    current: WorkspaceComposerDraft
  ): WorkspaceComposerDraft | null {
    const storageKey = workspaceDraftStorageKey(workspaceId, storedConversation);
    const { text, attachments, command } = current;
    if (!text && !attachments.length) {
      this.composerDrafts.delete(conversation);
      const pending = this.pendingDraftWrites.get(storageKey);
      const baseline = this.draftBaselines.get(storageKey);
      if (pending || (baseline !== undefined && baseline !== '')) {
        this.pendingDraftWrites.delete(storageKey);
        clearDraft(this.draftStorage(), workspaceId, storedConversation);
        this.draftBaselines.delete(storageKey);
      }
      return null;
    }
    const draft = this.keptDraft({ text, attachments, ...(command ? { command } : {}) });
    this.composerDrafts.set(conversation, draft);
    const pending = this.pendingDraftWrites.get(storageKey);
    const signature = draftSignature(text, command);
    if (pending) {
      if (pending.text !== text || pending.command !== command) {
        this.pendingDraftWrites.set(storageKey, {
          workspaceId: pending.workspaceId,
          conversationId: pending.conversationId,
          text,
          updatedAt: pending.updatedAt,
          ...(command ? { command } : {}),
        });
        this.draftBaselines.set(storageKey, signature);
      }
    } else if (this.draftBaselines.get(storageKey) !== signature) {
      saveDraft(this.draftStorage(), workspaceId, storedConversation, text, Date.now(), command);
      this.draftBaselines.set(storageKey, signature);
    }
    return draft;
  }

  /** Each composer numbers its files from one, so a kept file takes an id no other composer gives. */
  keptDraft({ text, attachments, command }: WorkspaceComposerDraft): WorkspaceComposerDraft {
    return {
      text,
      attachments: attachments.map((file) => ({ ...file, id: `kept:${freshSessionId()}` })),
      ...(command ? { command } : {}),
    };
  }

  /** Takes the chips off a conversation; their writers forget them. */
  takeChips(conversation: string): ReturnType<DcfHarnessComposerInsertService['readReferences']> {
    const chips = this.composerInsert.readReferences(conversation);
    for (const { writer, reference } of chips) {
      reference.remove?.();
      this.composerInsert.writeReference(conversation, null, writer);
    }
    return chips;
  }

  /**
   * @description Moves what was not sent from the conversation left to the one that takes its place
   * @summary Chips go to the target; the kept draft joins what already waits there after it, in its
   * composer when it is on screen, and is written to storage once.
   * @param {string} target - conversation that takes the draft.
   * @param {string} workspaceId - workspace of the target.
   * @param {string} storedConversation - storage id of the target.
   * @param {WorkspaceComposerDraft | null} draft - the draft left behind, if any.
   * @param {ReturnType<DcfHarnessComposerInsertService['readReferences']>} chips - chips taken from the left conversation.
   * @return {void}
   */
  moveComposerDraft(
    target: string,
    workspaceId: string,
    storedConversation: string,
    draft: WorkspaceComposerDraft | null,
    chips: ReturnType<DcfHarnessComposerInsertService['readReferences']>
  ): void {
    for (const { writer, reference } of chips) this.composerInsert.writeReference(target, reference, writer);
    if (!draft) return;
    this.deleteComposerDraftEntry(draft);
    const shown = [...this.openComposers].find(({ composer }) => composer.conversation() === target)?.composer;
    const held = shown?.read() ?? this.composerDrafts.get(target) ?? this.storedDraft(workspaceId, storedConversation);
    const moved = joinDrafts(held, draft);
    if (!moved.text && !moved.attachments.length) return;
    if (shown) shown.show(moved);
    else this.composerDrafts.set(target, moved);
    this.recordDraftText(workspaceId, storedConversation, moved.text, moved.command);
    this.flushDraftWrites();
  }
}
