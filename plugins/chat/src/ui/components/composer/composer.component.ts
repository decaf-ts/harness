import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  untracked,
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
import { chatComposerTheme } from './theme';
import type { ChatComposerBackground, IChatComposerTheme } from './theme';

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
  /** Whether the host has an `@path` picker wired to this composer. */
  readonly atFileEnabled = input(false);
  /** Emits the active `@path` query (without the leading `@`) or `null`. */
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
  /** Emits `1`/`-1` when the host should move the slash-command highlight. */
  readonly slashNavigate = output<number>();
  /** Emits when the host should accept the highlighted slash-command row. */
  readonly slashPick = output<void>();
  /** Emits when the host should close the slash-command menu. */
  readonly slashDismiss = output<void>();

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
      untracked(() => this.syncSlashMenuAttributes());
    });
    afterNextRender(() => this.syncSlashMenuAttributes());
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
    if (this.canStop()) this.stop.emit();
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
   * No-op when disabled.
   */
  acceptAtFileReference(relative: string, kind: 'file' | 'dir'): void {
    if (this.disabled()) return;
    const token = `@${relative}${kind === 'dir' ? '/' : ''} `;
    const span = this.atToken ?? { start: this.draft().length, end: this.draft().length };
    this.setDraft(this.draft().slice(0, span.start) + token + this.draft().slice(span.end));
    this.scheduleFocus();
  }

  /** Replace the draft and keep the slash and `@` query state in sync; the caret is taken as `text.length`. */
  setDraft(text: string): void {
    if (this.disabled()) return;
    this.draft.set(text);
    this.valueChange.emit(text);
    this.emitSlashQuery(text);
    this.updateAtQuery(text, text.length);
    this.scheduleAutoGrow();
  }

  /** Remove one referenced `@path` token (`[start, end)`) from the draft. */
  removeAtFileToken(start: number, end: number): void {
    if (this.disabled()) return;
    this.setDraft(this.draft().slice(0, start) + this.draft().slice(end));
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
   * as long as the draft is still the one it was taken from.
   */
  insertAtCursor(text: string, at?: { start: number; end: number; draft: string }): void {
    if (this.disabled()) return;
    const { start, end } = at && at.draft === this.draft() ? at : this.insertionPoint();
    const next = this.draft().slice(0, start) + text + this.draft().slice(end);
    this.draft.set(next);
    this.valueChange.emit(next);
    this.emitSlashQuery(next);
    const caret = start + text.length;
    this.updateAtQuery(next, caret);
    setTimeout(() => {
      const element = this.textareaElement();
      if (!element) return;
      element.focus();
      element.setSelectionRange(caret, caret);
    });
    this.scheduleAutoGrow();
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
    const controls = open ? this.slashMenuId() : null;
    const active = open ? this.slashActiveDescendant() : null;
    if (controls) textarea.setAttribute('aria-controls', controls);
    else textarea.removeAttribute('aria-controls');
    if (open) textarea.setAttribute('aria-expanded', 'true');
    else textarea.removeAttribute('aria-expanded');
    if (active) textarea.setAttribute('aria-activedescendant', active);
    else textarea.removeAttribute('aria-activedescendant');
  }

  private updateAtQuery(text: string, caret: number): void {
    if (!this.atFileEnabled()) {
      if (this.atToken) this.clearAtQuery();
      return;
    }
    const query = activeAtPathQuery(text, caret);
    this.atToken = query ? { start: query.start, end: query.end } : null;
    this.atQuery.emit(query ? query.query : null);
  }

  private emitSlashQuery(text: string): void {
    this.slashQuery.emit(text.startsWith('/') && !/\s/.test(text) ? text.slice(1) : null);
  }

  private scheduleFocus(): void {
    queueMicrotask(() => this.focus());
  }

  private scheduleAutoGrow(): void {
    queueMicrotask(() => this.autoGrow());
  }
}

/** Resolve the active `@path` query for a draft and caret, or `null` outside a mention. */
function activeAtPathQuery(text: string, caret: number): { query: string; start: number; end: number } | null {
  if (caret <= 0) return null;
  const before = text.slice(0, caret);
  const start = before.lastIndexOf('@');
  if (start < 0) return null;
  const token = before.slice(start + 1);
  if (token.length > 0 && /[\s@]/u.test(token)) return null;
  if (token.includes('\u2060')) return null;
  const suffix = /^\S*/u.exec(text.slice(caret))?.[0] ?? '';
  if (suffix.includes('@') || suffix.includes('\u2060')) return null;
  return { query: token + suffix, start, end: caret + suffix.length };
}
