/**
 * @module harness-core/ui/workspace/composer-insert
 * @description Root bridge that inserts text into the Workspace chat composer.
 * @summary Consumers outside the chat component (for example the files tab `Add to chat`
 * action) publish one insertion request through {@link DcfHarnessComposerInsertService}; the
 * Workspace chat watches the signal and calls `insertAtCursor` once per request. The service
 * also implements the `WORKSPACE_FILES_CHAT` shape (`addReference(path)`) so the application
 * can provide that token with `useExisting`, and carries the host's file opener
 * (`registerFileOpener` / `openFile`) so chip, mention and message-link clicks open the Files tab.
 */
import { Injectable, signal } from "@angular/core";
import { mentionToken } from "../mentions/utils";

/**
 * One text insertion request published to the Workspace chat composer.
 * @interface ComposerInsertRequest
 * @memberOf module:harness-core/ui/workspace/composer-insert
 */
export interface ComposerInsertRequest {
  /** Monotonic request id, so repeated identical texts still insert once each. */
  readonly id: number;
  /** Literal text to insert at the composer caret. */
  readonly text: string;
  /** Where the text was asked to go; absent for the caret of the moment it is applied. */
  readonly at?: ComposerInsertionPoint;
}

/**
 * Where a text that arrives later has to go: the caret of one conversation's draft at the moment
 * the point was taken.
 * @interface ComposerInsertionPoint
 * @memberOf module:harness-core/ui/workspace/composer-insert
 */
export interface ComposerInsertionPoint {
  /** Conversation of the draft; the key of its chips, so unstarted conversations differ by workspace. */
  readonly sessionId: string;
  /** Start of the selection. */
  readonly start: number;
  /** End of the selection; equal to `start` for a plain caret. */
  readonly end: number;
  /** Draft at that moment; the selection is only used while the draft is still this one. */
  readonly draft: string;
}

/**
 * Where a file opens in its Files tab: the 1-based first and last lines, when the link named them.
 * @interface ComposerFileTarget
 * @memberOf module:harness-core/ui/workspace/composer-insert
 */
export interface ComposerFileTarget {
  /** 1-based first line to show. */
  readonly line?: number;
  /** 1-based last line of the range; {@link line} when absent. */
  readonly lineEnd?: number;
}

/**
 * One reference chip of a conversation's composer: its list is shown over the composer and
 * {@link ComposerReference.text} goes with the next message.
 * @interface ComposerReference
 * @memberOf module:harness-core/ui/workspace/composer-insert
 */
export interface ComposerReference {
  /** Chip label, already translated. */
  readonly label: string;
  /** Full target carried by the chip title and accessible names when the label is short. */
  readonly fullLabel?: string;
  /** Block appended to the sent message. */
  readonly text: string;
  /** Rows listed by the chip. */
  readonly rows: readonly { readonly name: string; readonly code: string; readonly page: string }[];
  /** Whatever the writer wants to read back; the composer never looks at it. */
  readonly data?: unknown;
  /** Asks the writer to drop one row. */
  removeRow(index: number): void;
  /** Sprite icon of the chip; the composer's default when absent. */
  readonly icon?: string;
  /** Shows what the chip stands for, when the chip is clicked. */
  open?(): void;
  /** Tells the writer that the chip left the composer (removed or sent). */
  remove?(): void;
}

/**
 * @description Root signal store of composer insertions.
 * @summary `insert(text)` publishes a new request; the chat component applies each request
 * once. A text that arrives later (dictation) takes a point with `captureInsertion()` first and
 * passes it to `insert(text, at)`. `addReference(path)` wraps a workspace-relative path as `@path ` for the files tab
 * `Add to chat` action.
 * @class DcfHarnessComposerInsertService
 * @memberOf module:harness-core/ui/workspace/composer-insert
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessComposerInsertService {
  private sequence = 0;

  /** Last insertion request, or `null` before the first one. */
  readonly request = signal<ComposerInsertRequest | null>(null);
  /** Sequence of composer focus requests, consumed by the chat on screen. */
  readonly focusRequest = signal(0);
  private focusSequence = 0;

  private caretReader: (() => ComposerInsertionPoint | null) | null = null;
  private submitter: ((text: string) => Promise<void>) | null = null;
  private fileOpener: ((path: string, target?: ComposerFileTarget) => void) | null = null;

  /**
   * Registers how the host opens one workspace-relative file in its Files tab.
   * @param {Function} open - Opens or activates the Files tab of one path, at the lines when given.
   * @returns {() => void} Disposer that removes the opener while it is still the registered one.
   */
  registerFileOpener(open: (path: string, target?: ComposerFileTarget) => void): () => void {
    this.fileOpener = open;
    return () => {
      if (this.fileOpener === open) this.fileOpener = null;
    };
  }

  /**
   * Opens one workspace-relative file in the host's Files tab; no-op without a registered opener.
   * The opener receives only the path when no target is given.
   * @param {string} path - Workspace-relative path using `/` separators.
   * @param {ComposerFileTarget} [target] - Lines to show, when the caller knows them.
   * @returns {void}
   */
  openFile(path: string, target?: ComposerFileTarget): void {
    if (target === undefined) this.fileOpener?.(path);
    else this.fileOpener?.(path, target);
  }

  /**
   * Asks the chat on screen to put focus back on the composer, after a move that rebuilt the page.
   * @returns {void}
   */
  requestFocus(): void {
    this.focusSequence += 1;
    this.focusRequest.set(this.focusSequence);
  }

  /**
   * Gives the service the caret of the composer on screen.
   * @param {Function} read - Reads the open conversation's id (`""` before its first message), the
   * selection and the draft, or `null` while there is no composer.
   * @returns {() => void} Disposer that removes the reader while it is still the registered one.
   */
  registerCaret(read: () => ComposerInsertionPoint | null): () => void {
    this.caretReader = read;
    return () => {
      if (this.caretReader === read) this.caretReader = null;
    };
  }

  /**
   * Where the caret is now.
   * @returns {ComposerInsertionPoint | null} The point, or `null` without a composer on screen.
   */
  captureInsertion(): ComposerInsertionPoint | null {
    const point = this.caretReader?.() ?? null;
    return point && { ...point, sessionId: this.keyOf(point.sessionId) };
  }

  /**
   * Gives the service the chat on screen that sends a message for another part of the page.
   * @param {Function} submit - Sends the text as a message to the open conversation.
   * @returns {() => void} Disposer that removes the submitter while it is still the registered one.
   */
  registerSubmit(submit: (text: string) => Promise<void>): () => void {
    this.submitter = submit;
    return () => {
      if (this.submitter === submit) this.submitter = null;
    };
  }

  /**
   * Whether a chat on screen can take a submitted message.
   * @returns {boolean} true while a chat on screen is registered.
   */
  canSubmit(): boolean {
    return !!this.submitter;
  }

  /**
   * Sends text as a message through the chat on screen, queued while it runs, leaving the composer
   * draft alone.
   * @param {string} text - Text of the message.
   * @returns {boolean} `false`, sending nothing, when no chat is on screen.
   */
  submit(text: string): boolean {
    if (!this.submitter) return false;
    void this.submitter(text).catch(() => undefined);
    return true;
  }

  /**
   * Publishes text to insert in the composer.
   * @param {string} text - Literal text, including any mention prefix and trailing space.
   * @param {ComposerInsertionPoint} [at] - Point taken earlier; the text goes there, or to the
   * present caret when the draft changed since. Without it, the present caret.
   * @returns {boolean} `false`, with nothing published, when `at` is of a conversation that is not
   * the open one: the caller keeps the text.
   */
  insert(text: string, at?: ComposerInsertionPoint): boolean {
    if (at && this.captureInsertion()?.sessionId !== at.sessionId) return false;
    this.sequence += 1;
    this.request.set({ id: this.sequence, text, at });
    return true;
  }

  /**
   * Inserts one workspace-relative path reference into the chat draft.
   * @param {string} path - Workspace-relative path without `@` or trailing space.
   * @returns {void}
   */
  addReference(path: string): void {
    const kind = path.endsWith("/") ? "dir" : "file";
    this.insert(`${mentionToken(path, kind)} `);
  }

  private readonly references = signal<
    ReadonlyMap<string, ReadonlyMap<string, ComposerReference>>
  >(new Map());

  /**
   * Workspace of the conversation that has no session yet. Its chips are kept apart per
   * workspace, so they are never listed in or sent to the unstarted conversation of another.
   */
  readonly draftScope = signal("");

  /** Id the unstarted conversation of each workspace will be saved under. */
  private readonly draftIds = signal<ReadonlyMap<string, string>>(new Map());

  /**
   * Gives the unstarted conversation of a workspace its id. From then on `""` and that id are one
   * conversation: a chip written under either is read under both, before the first message and after.
   * @param {string} workspaceId - Workspace of the conversation.
   * @param {string} sessionId - Id its first message will use.
   * @returns {void}
   */
  nameDraft(workspaceId: string, sessionId: string): void {
    this.draftIds.update((current) => new Map(current).set(workspaceId, sessionId));
  }

  private keyOf(sessionId: string): string {
    return sessionId || this.draftIds().get(this.draftScope()) || `new:${this.draftScope()}`;
  }

  /**
   * Moves the chips of the unstarted conversation to the session just created for it.
   * @param {string} sessionId - New session.
   * @returns {void}
   */
  adopt(sessionId: string): void {
    for (const { writer, reference } of this.readReferences("")) {
      this.writeReference("", null, writer);
      this.writeReference(sessionId, reference, writer);
    }
  }

  /**
   * One writer's chip of a conversation. Reactive inside a computed.
   * @param {string} sessionId - Conversation, `""` before its first message.
   * @param {string} [writer] - Key of the chip; `""` is the browser's pick list.
   * @returns {ComposerReference | undefined} The chip, if the composer holds one.
   */
  readReference(sessionId: string, writer = ""): ComposerReference | undefined {
    return this.references().get(this.keyOf(sessionId))?.get(writer);
  }

  /**
   * Every chip of a conversation, in the order they were added. Reactive inside a computed.
   * @param {string} sessionId - Conversation, `""` before its first message.
   * @returns {{ writer: string; reference: ComposerReference }[]} The chips.
   */
  readReferences(sessionId: string): { writer: string; reference: ComposerReference }[] {
    return Array.from(this.references().get(this.keyOf(sessionId)) ?? [], ([writer, reference]) => ({
      writer,
      reference,
    }));
  }

  /**
   * Adds, replaces or removes one chip of a conversation; a replaced chip keeps its place.
   * @param {string} sessionId - Conversation, `""` before its first message.
   * @param {ComposerReference | null} reference - New chip, or `null` to remove it.
   * @param {string} [writer] - Key of the chip.
   * @returns {void}
   */
  writeReference(sessionId: string, reference: ComposerReference | null, writer = ""): void {
    const key = this.keyOf(sessionId);
    this.references.update((current) => {
      const next = new Map(current);
      const chips = new Map(next.get(key));
      if (reference) chips.set(writer, reference);
      else chips.delete(writer);
      if (chips.size) next.set(key, chips);
      else next.delete(key);
      return next;
    });
  }
}
