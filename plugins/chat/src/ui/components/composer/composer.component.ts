import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfLabelComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  NgxMediaService,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { chatComposerMentionTheme, chatComposerTheme } from './theme';
import type {
  ChatComposerBackground,
  IChatComposerMentionTheme,
  IChatComposerTheme,
} from './theme';
import { activeAtQuery, mentionToken } from '@decaf-ts/harness-core/ui/common';
import { draftSegments, knownAgentMap, knownPathMap, scanDraftMentions } from '../../helpers/draft-mentions';
import type { DraftMention, DraftSegment, KnownDraftPath } from '../../helpers/draft-mentions';
import { HARNESS_CHAT_AGENTS } from '../../tokens/agent-mentions.tokens';

/** Prompt composer for an agent chat, including keyboard submission and stop actions. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-composer',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfLabelComponent, DcfTextAreaComponent, DcfTranslatePipe, DcfHarnessChatIconComponent],
  templateUrl: './composer.component.html',
  styleUrl: './composer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatComposerComponent implements IDecafComponent {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly textArea = viewChild(DcfTextAreaComponent);
  private readonly mentionLayer = viewChild<ElementRef<HTMLElement>>('mentionLayer');
  private readonly agentSource = inject(HARNESS_CHAT_AGENTS, { optional: true });
  protected readonly mentionTheme: IChatComposerMentionTheme = chatComposerMentionTheme;
  protected readonly hoveredMention = signal<string | null>(null);
  protected readonly composing = signal(false);

  readonly value = input('');
  readonly running = input(false);
  readonly disabled = input(false);
  readonly disabledWhileRunning = input(true);
  /**
   * Opt-in: keeps the input enabled and queues drafts while a run is active.
   * Enter with a non-empty draft emits `send` and clears the field instead of
   * cancelling the turn; an empty draft does nothing and Stop stays the button.
   */
  readonly queueWhileRunning = input(false);
  readonly clearOnSend = input(true);
  readonly refocusOnSend = input(true);
  readonly placeholder = input<string | null>('component.agent.composer.promptPlaceholder');
  /** Whether a file is staged so Send stays enabled on an empty draft. */
  readonly hasAttachments = input(false);
  /** Opt-in: takes the visually hidden label out of the flex flow (no extra row gap). Default keeps the pre-change layout. */
  readonly labelOutOfFlow = input(false);
  /** Translation key of the Send accessible name. */
  readonly sendLabel = input<string>('component.agent.composer.send');
  /** Translation key of the Stop accessible name. */
  readonly stopLabel = input<string>('component.agent.composer.stop');
  readonly minRows = input(1);
  readonly maxRows = input(6);
  readonly ariaLabel = input('');
  readonly className = input('');
  readonly uid = input(`dcf-chat-composer-${generateRandomValue()}`);
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  readonly send = output<string>();
  /** Emits the draft of Ctrl/Cmd+Enter while a run is active, for the behaviour Enter does not have. */
  readonly sendAlternate = output<string>();
  readonly stop = output<void>();
  readonly valueChange = output<string>();
  readonly slashQuery = output<string | null>();
  /** Whether the host has an `@` picker wired to this composer (paths, agents, or both). */
  readonly atFileEnabled = input(false);
  /** Emits the active `@` query (without the leading `@`) or `null`. */
  readonly atQuery = output<string | null>();
  /** Emits `1`/`-1` when the host should move the `@path` picker selection. */
  readonly atNavigate = output<number>();
  /** Emits when the host should accept the active `@path` candidate. */
  readonly atPick = output<void>();
  /** Emits when the host should dismiss the `@path` picker. */
  readonly atDismiss = output<void>();
  /** Whether the host opened a slash-command menu over this composer; keys route to it. */
  readonly slashMenuOpen = input(false);
  /** DOM id of the open slash-command listbox (`aria-controls` while open). */
  readonly slashMenuId = input<string | null>(null);
  /** DOM id of the highlighted slash-command option (`aria-activedescendant`); `null` while the open menu has no candidate, so Enter submits and Tab moves focus. */
  readonly slashActiveDescendant = input<string | null>(null);
  /** DOM id of the open `@` picker listbox, written to the textarea `aria-controls`. */
  readonly atMenuId = input<string | null>(null);
  /** DOM id of the active `@` picker option, written to the textarea `aria-activedescendant`. */
  readonly atActiveDescendant = input<string | null>(null);
  /** Emits `1`/`-1` when the host should move the slash-command highlight. */
  readonly slashNavigate = output<number>();
  /** Emits when the host should accept the highlighted slash-command row. */
  readonly slashPick = output<void>();
  /** Emits when the host should close the slash-command menu. */
  readonly slashDismiss = output<void>();

  /** Known workspace paths; only `@path` tokens that resolve to one get colour and click treating. */
  readonly knownPaths = input<readonly KnownDraftPath[]>([]);
  /** Emits the relative path when a highlighted mention is activated by a single click. */
  readonly mentionOpen = output<string>();
  readonly theme = input<Partial<IChatComposerTheme>>();
  protected readonly resolvedTheme = computed<IChatComposerTheme>(() =>
    mergeTheme<IChatComposerTheme>(chatComposerTheme, this.theme())
  );
  /** Surface fill of the card; `none` keeps it transparent. */
  readonly background = input<ChatComposerBackground>('none');
  readonly elementClass = computed(
    () =>
      `${this.resolvedTheme().root} ${this.resolvedTheme().background[this.background()] ?? ''} ${this.className()}`.trim()
  );
  readonly draft = linkedSignal(() => this.value());
  private readonly knownMap = computed(() => knownPathMap(this.knownPaths()));
  private readonly knownAgents = computed(() => knownAgentMap(this.agentSource?.agents() ?? []));
  /** All known `@path` and `@agent:` occurrences in the draft, including duplicates. */
  readonly mentions = computed<DraftMention[]>(() =>
    scanDraftMentions(this.draft(), this.knownMap(), this.knownAgents())
  );
  /** Layer segments: plain text runs and highlighted mention tokens. */
  protected readonly layerSegments = computed<DraftSegment[]>(() =>
    draftSegments(this.draft(), this.mentions())
  );
  /** Whether the draft has at least one known mention that needs the highlight layer. */
  protected readonly hasMentions = computed(() => this.mentions().length > 0);
  /** A trailing newline closes an empty line in the layer, which needs a zero-width anchor. */
  protected readonly trailingNewline = computed(() => this.draft().endsWith('\n'));
  /** Textarea class: transparent text over the layer, or native text while an IME composes or no mention is highlighted. */
  protected readonly inputClass = computed(() =>
    this.composing() || !this.hasMentions()
      ? this.resolvedTheme().input
      : `${this.resolvedTheme().input} ${this.mentionTheme.inputTransparent}`
  );
  /** Active `@path` token span, when the composer is showing a query. */
  private atToken: { start: number; end: number } | null = null;
  readonly textareaId = computed(() => `${this.uid()}-textarea`);
  readonly inputDisabled = computed(
    () => this.disabled() || (!this.queueWhileRunning() && this.running() && this.disabledWhileRunning())
  );
  readonly canSend = computed(
    () =>
      !this.disabled() &&
      (this.queueWhileRunning() || !this.running()) &&
      (this.draft().trim().length > 0 || this.hasAttachments())
  );
  /** Whether the stop was asked and is not confirmed yet: the button says so and takes no other click. */
  readonly stopping = input(false);
  readonly canStop = computed(() => this.running() && !this.disabled());
  readonly hintKey = computed(() =>
    this.running() ? 'component.agent.composer.running_hint' : 'component.agent.composer.hint'
  );

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.elementRef, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    effect(() => {
      this.slashMenuOpen();
      this.slashMenuId();
      this.slashActiveDescendant();
      this.atMenuId();
      this.atActiveDescendant();
      untracked(() => this.syncSlashMenuAttributes());
    });
    // The first run keeps the mount state (a prefilled draft emits nothing); a later change of the gate re-reads it.
    let gateSeen = false;
    effect(() => {
      const enabled = this.atFileEnabled();
      untracked(() => {
        if (!enabled) {
          if (this.atToken) this.clearAtQuery();
          gateSeen = true;
          return;
        }
        if (!gateSeen) {
          gateSeen = true;
          return;
        }
        this.updateAtQuery(
          this.draft(),
          this.textareaElement()?.selectionStart ?? this.draft().length
        );
      });
    });
    effect(() => {
      if (!this.hasMentions()) return;
      this.mentionLayer();
      this.draft();
      untracked(() => queueMicrotask(() => this.syncMentionLayer()));
    });
    afterNextRender(() => {
      this.syncSlashMenuAttributes();
      this.bindMentionLayer();
    });
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.onInputValue(value);
  }

  onInputValue(value: string | null | undefined): void {
    value ??= '';
    this.draft.set(value);
    this.valueChange.emit(value);
    this.emitSlashQuery(value);
    this.updateAtQuery(value, this.textareaElement()?.selectionStart ?? value.length);
    this.scheduleAutoGrow();
  }

  onKeydown(event: KeyboardEvent): void {
    if (this.slashMenuOpen() && !event.isComposing) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.slashNavigate.emit(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.slashNavigate.emit(-1);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.slashDismiss.emit();
        return;
      }
      const hasCandidate = this.slashActiveDescendant() !== null;
      if (hasCandidate && event.key === 'Tab') {
        event.preventDefault();
        if (event.shiftKey) this.slashDismiss.emit();
        else this.slashPick.emit();
        return;
      }
      if (hasCandidate && event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        this.slashPick.emit();
        return;
      }
    }
    if (this.atFileEnabled() && this.atToken && !event.isComposing) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.atNavigate.emit(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.atNavigate.emit(-1);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.clearAtQuery();
        this.atDismiss.emit();
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        this.atPick.emit();
        return;
      }
    }
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) this.submitAlternate();
    else this.submit();
  }

  /**
   * Ctrl/Cmd+Enter while a run is active: sends the draft the other way of the host (queue or
   * interrupt). Outside a run it sends like Enter.
   */
  private submitAlternate(): void {
    if (!this.running() || !this.queueWhileRunning()) return this.submit();
    if (this.disabled() || this.draft().trim().length === 0) return;
    this.emitDraft(true);
  }

  /** Stop button handler: always requests cancellation, never queues a draft. */
  requestStop(): void {
    if (this.disabled()) return;
    if (this.canStop() && !this.stopping()) this.stop.emit();
  }

  submit(): void {
    if (this.disabled()) return;
    if (this.running()) {
      if (this.queueWhileRunning()) {
        if (this.draft().trim().length === 0) return;
        this.emitDraft();
        return;
      }
      this.requestStop();
      return;
    }
    if (!this.canSend()) return;
    this.emitDraft();
  }

  private emitDraft(alternate = false): void {
    (alternate ? this.sendAlternate : this.send).emit(this.draft().trim());
    if (!this.clearOnSend()) return;
    this.draft.set('');
    this.valueChange.emit('');
    this.emitSlashQuery('');
    this.clearAtQuery();
    this.scheduleAutoGrow();
    if (this.refocusOnSend()) this.scheduleFocus();
  }

  onFormSubmit(event: Event): void {
    event.preventDefault();
    this.submit();
  }

  acceptSlashCommand(command: string): void {
    if (this.disabled()) return;
    const next = `/${command.replace(/^\//, '')} `;
    this.draft.set(next);
    this.valueChange.emit(next);
    this.emitSlashQuery(next);
    this.scheduleAutoGrow();
    this.scheduleFocus();
  }

  /**
   * Replace the active `@` token with a workspace reference (`@relative`, plus `/` for a directory and a space).
   * The replacement runs through `document.execCommand('insertText')` over the token range so the browser
   * owns one undo history. No-op when disabled.
   */
  acceptAtFileReference(relative: string, kind: 'file' | 'dir'): void {
    if (this.disabled()) return;
    const token = `${mentionToken(relative, kind)} `;
    const span = this.atToken ?? { start: this.draft().length, end: this.draft().length };
    this.replaceRange(span.start, span.end, token);
    this.scheduleFocus();
  }

  /**
   * Replace the active `@` token with an agent call name (`@agent:<call name>`) and a space.
   * The replacement uses the browser's insertText command over the token range so undo history
   * stays single. No-op when disabled.
   */
  acceptAtAgentReference(callName: string): void {
    if (this.disabled()) return;
    const token = `@agent:${callName} `;
    const span = this.atToken ?? { start: this.draft().length, end: this.draft().length };
    this.replaceRange(span.start, span.end, token);
    this.scheduleFocus();
  }

  /** Replace the draft and keep the slash and `@` query state in sync; the caret is taken as `text.length`. */
  setDraft(text: string): void {
    if (this.disabled()) return;
    this.writeDraft(text, text.length);
  }

  /** Put the draft back in a text area that was emptied from outside: the unchanged draft would not reach it. */
  redraw(): void {
    this.textArea()?.value.set(this.draft());
  }

  /** Remove one referenced `@path` token (`[start, end)`) from the draft through the browser insertText command. */
  removeAtFileToken(start: number, end: number): void {
    if (this.disabled()) return;
    this.replaceRange(start, end, '');
  }

  /** The current selection of the input and the draft it belongs to. */
  insertionPoint(): { start: number; end: number; draft: string } {
    const textarea = this.textareaElement();
    const start = textarea?.selectionStart ?? this.draft().length;
    return { start, end: textarea?.selectionEnd ?? start, draft: this.draft() };
  }

  /**
   * Insert text at the current selection and restore the caret after it. No-op when disabled.
   * With `at`, taken earlier by {@link insertionPoint}, the text replaces that selection instead,
   * as long as the draft is still the one it was taken from. Uses the browser insertText command
   * when the textarea exists so native undo and redo cover the edit.
   */
  insertAtCursor(text: string, at?: { start: number; end: number; draft: string }): void {
    if (this.disabled()) return;
    const { start, end } = at && at.draft === this.draft() ? at : this.insertionPoint();
    this.replaceRange(start, end, text);
    this.scheduleFocus();
  }

  /** Clear the active `@` token span and emit `null` so the host hides the picker. */
  clearAtQuery(): void {
    this.atToken = null;
    this.atQuery.emit(null);
  }

  focus(): void {
    this.textareaElement()?.focus();
  }

  autoGrow(): void {
    const textarea = this.elementRef.nativeElement.querySelector<HTMLTextAreaElement>('ngx-decaf-text-area textarea');
    if (!textarea) return;
    const maxHeight = this.maxRows() * 22;
    textarea.style.height = 'auto';
    const scrollHeight = textarea.scrollHeight;
    if (!scrollHeight) return;
    textarea.style.height = `${Math.min(scrollHeight, maxHeight)}px`;
    textarea.style.overflowY = scrollHeight > maxHeight ? 'auto' : 'hidden';
    this.syncMentionLayer();
  }

  private textareaElement(): HTMLTextAreaElement | null {
    return this.elementRef.nativeElement.querySelector<HTMLTextAreaElement>('ngx-decaf-text-area textarea');
  }

  /**
   * @description Mirror the slash-menu combobox attributes onto the native textarea
   * @summary Focus stays in the textarea while the menu is open, so the textarea
   * carries `aria-controls`, `aria-expanded` and `aria-activedescendant`; none
   * of them stays when the menu closes.
   * @return {void}
   */
  private syncSlashMenuAttributes(): void {
    const textarea = this.textareaElement();
    if (!textarea) return;
    const open = this.slashMenuOpen();
    const atActive = this.atActiveDescendant();
    const controls = open ? this.slashMenuId() : atActive ? this.atMenuId() : null;
    const active = open ? this.slashActiveDescendant() : atActive;
    const expanded = open || atActive !== null;
    if (controls) textarea.setAttribute('aria-controls', controls);
    else textarea.removeAttribute('aria-controls');
    if (expanded) textarea.setAttribute('aria-expanded', 'true');
    else textarea.removeAttribute('aria-expanded');
    if (active) textarea.setAttribute('aria-activedescendant', active);
    else textarea.removeAttribute('aria-activedescendant');
  }

  private updateAtQuery(text: string, caret: number): void {
    if (!this.atFileEnabled()) {
      if (this.atToken) this.clearAtQuery();
      return;
    }
    const query = activeAtQuery(text, caret);
    this.atToken = query ? { start: query.start, end: query.end } : null;
    this.atQuery.emit(query ? query.query : null);
  }

  private emitSlashQuery(text: string): void {
    this.slashQuery.emit(text.startsWith('/') && !/\s/.test(text) ? text.slice(1) : null);
  }

  /**
   * Replace `[start, end)` with `text` through the browser's insertText command so the native undo
   * history stays single; falls back to a controlled draft write when the command is unavailable.
   */
  private replaceRange(start: number, end: number, text: string): void {
    const caret = start + text.length;
    const textarea = this.textareaElement();
    if (textarea && typeof document.execCommand === 'function') {
      textarea.focus();
      textarea.setSelectionRange(start, end);
      let inserted: boolean;
      try {
        inserted = document.execCommand('insertText', false, text);
      } catch {
        inserted = false;
      }
      if (inserted) {
        this.scheduleAutoGrow();
        queueMicrotask(() => this.syncMentionLayer());
        return;
      }
    }
    const next = this.draft().slice(0, start) + text + this.draft().slice(end);
    this.writeDraft(next, caret);
  }

  /** Write the draft, keep query state aligned and place the caret. */
  private writeDraft(text: string, caret: number = text.length): void {
    this.draft.set(text);
    this.valueChange.emit(text);
    this.emitSlashQuery(text);
    this.updateAtQuery(text, caret);
    this.scheduleAutoGrow();
    queueMicrotask(() => {
      const textarea = this.textareaElement();
      if (!textarea) return;
      textarea.setSelectionRange(caret, caret);
      this.syncMentionLayer();
    });
  }

  /** Follow the textarea's scroll position so the grid layer stays aligned with its text. */
  private syncMentionLayer(): void {
    const textarea = this.textareaElement();
    if (!textarea) return;
    const layer = this.mentionLayer()?.nativeElement;
    if (layer && layer.scrollTop !== textarea.scrollTop) layer.scrollTop = textarea.scrollTop;
  }

  /** Attach scroll, resize and composition listeners of the textarea for the mention layer. */
  private bindMentionLayer(): void {
    const textarea = this.textareaElement();
    if (!textarea) return;
    const onScroll = (): void => this.syncMentionLayer();
    const onCompositionStart = (): void => this.composing.set(true);
    const onCompositionEnd = (): void => {
      this.composing.set(false);
      this.syncMentionLayer();
    };
    textarea.addEventListener('scroll', onScroll, { passive: true });
    textarea.addEventListener('compositionstart', onCompositionStart);
    textarea.addEventListener('compositionend', onCompositionEnd);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => this.syncMentionLayer());
      observer.observe(textarea);
    }
    this.destroyRef.onDestroy(() => {
      textarea.removeEventListener('scroll', onScroll);
      textarea.removeEventListener('compositionstart', onCompositionStart);
      textarea.removeEventListener('compositionend', onCompositionEnd);
      observer?.disconnect();
    });
    this.syncMentionLayer();
  }

  /** Highlighted mention under a client point, for click activation and hover tint. */
  private mentionAtPoint(clientX: number, clientY: number): string | null {
    const layer = this.mentionLayer()?.nativeElement;
    if (!layer) return null;
    for (const token of layer.querySelectorAll<HTMLElement>('[data-mention-path]')) {
      for (const rect of Array.from(token.getClientRects())) {
        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
          return token.dataset['mentionPath'] ?? null;
        }
      }
    }
    return null;
  }

  /** Open a highlighted mention on a single click, keeping native caret placement and selection. */
  protected onComposerClick(event: MouseEvent): void {
    if (event.button !== 0 || event.detail > 1 || this.composing()) return;
    const textarea = this.textareaElement();
    if (!textarea || textarea.selectionStart !== textarea.selectionEnd) return;
    const path = this.mentionAtPoint(event.clientX, event.clientY);
    if (path && this.knownMap().get(path) === 'file') this.mentionOpen.emit(path);
  }

  /** Tint the mention under the pointer without changing text metrics. */
  protected onComposerMouseMove(event: MouseEvent): void {
    if (this.composing()) return;
    const path = this.mentionAtPoint(event.clientX, event.clientY);
    if (path !== this.hoveredMention()) this.hoveredMention.set(path);
  }

  /** Clear the hover tint when the pointer leaves the textarea area. */
  protected onComposerMouseLeave(): void {
    if (this.hoveredMention() !== null) this.hoveredMention.set(null);
  }

  private scheduleFocus(): void {
    queueMicrotask(() => this.focus());
  }

  private scheduleAutoGrow(): void {
    queueMicrotask(() => this.autoGrow());
  }
}
