import {
  AfterViewChecked,
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  computed,
  effect,
  input,
  model,
  OnDestroy,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { agentChatTranscriptMarkdown } from '../../services/agentTranscriptMarkdown';
import type { AgentChatMessageView, AgentChatTranscriptDownload } from '../../../shared/types';
import { HarnessInnerAriaDirective } from '@harness/ui';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { chatConversationTheme } from './theme';
import type { IChatConversationTheme } from './theme';

/** Difference in pixels above which a scrollTop change is a reader move. */
const READER_MOVE_EPSILON = 0.5;

/** Scrollable transcript container: renders the message list, empty state, configurable scroll-to-bottom affordance, and optional transcript download (markdown export). */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-conversation',
  templateUrl: './conversation.component.html',
  styleUrl: './conversation.component.scss',
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
    DcfHarnessChatIconComponent,
  ],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatConversationComponent
  implements IDecafComponent, AfterViewChecked, AfterViewInit, OnDestroy
{
  /** Optional theme override merged over {@link chatConversationTheme}. */
  readonly theme = input<Partial<IChatConversationTheme>>();
  /** Effective theme map: component default merged with the `theme` override. */
  readonly resolvedTheme = computed<IChatConversationTheme>(() =>
    mergeTheme<IChatConversationTheme>(chatConversationTheme, this.theme())
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  /** Messages rendered in the transcript. */
  readonly messages = input<AgentChatMessageView[]>([]);
  /** Session id of the rendered messages; a change resets follow and unread state. */
  readonly sessionId = input<string | null>(null);
  /** Whether a response is currently streaming (suppresses the empty state). */
  readonly running = input<boolean>(false);
  /** Whether the transcript follows new content automatically. */
  readonly autoscroll = input<boolean>(true);
  /** Default filename for the downloaded transcript. */
  readonly downloadFilename = input<string>('conversation.md');
  /** Optional markdown title for the generated transcript. */
  readonly downloadTitle = input<string | null>(null);
  /** Precomputed markdown override; generated from `messages` when omitted. */
  readonly downloadText = input<string | null>(null);
  /** Whether the download action is offered. */
  readonly downloadEnabled = input<boolean>(true);
  /** Optional empty-state message override. */
  readonly emptyMessage = input<string | null>(null);
  /** Whether the empty state is rendered. */
  readonly showEmptyMessage = input<boolean>(true);
  /** Optional translation key overriding the scroll-to-bottom accessible name. */
  readonly scrollLabel = input<string | null>(null);
  /** Distance in pixels from the bottom within which a downward reader move resumes following. */
  readonly scrollThreshold = input<number>(48);
  readonly className = input('');
  readonly uid = input('');
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  /** Emits the downloaded transcript payload. */
  readonly download = output<AgentChatTranscriptDownload>();

  /** Scroll container element. */
  readonly transcript = viewChild<ElementRef<HTMLElement>>('transcript');
  /** Transcript content wrapper observed for late layout growth (charts, images, fonts). */
  private readonly transcriptContent = viewChild<ElementRef<HTMLElement>>('content');
  /** Whether the user has scrolled away from the bottom. */
  readonly scrolledUp = signal(false);
  /** Whether an assistant message arrived or grew while the reader was scrolled up. */
  readonly unread = signal(false);
  /** Whether the transcript should render its empty state. */
  readonly isEmpty = computed(() => this.messages().length === 0 && !this.running());
  readonly elementClass = computed(() => `${this.resolvedTheme().root} ${this.className()}`.trim());
  /** Accessible name of the jump button, reflecting whether the assistant is answering or new content is unread. */
  protected readonly scrollAriaLabel = computed(() => {
    if (this.running()) return 'component.agent.conversation.answering_jump_to_latest';
    if (this.unread()) return 'component.agent.conversation.new_messages_jump_to_latest';
    return this.scrollLabel() || 'component.agent.conversation.scroll_to_bottom';
  });

  private scrollPending = false;
  private readerIntent = false;
  private intentFrame?: number;
  private previousIds = new Set<string>();
  private previousLast: AgentChatMessageView | null = null;
  private previousSessionId: string | null = null;
  private resizeObserver?: ResizeObserver;
  private lastScrollHeight = 0;
  private lastClientHeight = 0;
  /** Top this component last wrote or acknowledged; content growth never changes it. */
  private knownTop = 0;

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const dark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    effect(() => {
      const messages = this.messages();
      const running = this.running();
      const autoscroll = this.autoscroll();
      const sessionId = this.sessionId();
      untracked(() => this.syncMessages(messages, running, autoscroll, sessionId));
    });
  }

  /** Applies a pending autoscroll after Angular renders new content. */
  ngAfterViewChecked(): void {
    if (!this.scrollPending) return;
    this.scrollPending = false;
    this.pinToBottom();
  }

  /** Starts watching the transcript content and the transcript box for size changes that happen after render. */
  ngAfterViewInit(): void {
    const transcript = this.transcript()?.nativeElement;
    const content = this.transcriptContent()?.nativeElement;
    if (!transcript || !content || typeof ResizeObserver === 'undefined') return;
    this.lastScrollHeight = transcript.scrollHeight;
    this.lastClientHeight = transcript.clientHeight;
    this.knownTop = transcript.scrollTop;
    this.resizeObserver = new ResizeObserver(() => this.handleTranscriptResize());
    this.resizeObserver.observe(content);
    this.resizeObserver.observe(transcript);
  }

  /** Stops watching the transcript content. */
  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    if (this.intentFrame !== undefined && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.intentFrame);
    }
    this.intentFrame = undefined;
  }

  /**
   * Holds own writes for the rest of the frame while the reader's native input lands.
   * @summary Wheel, touch, pointer and key input on the transcript can scroll it asynchronously;
   * skipping own writes until the next animation frame keeps a one-pixel reader move from being
   * overwritten before it can be sampled. The input alone never changes follow state.
   * @return {void}
   */
  noteReaderIntent(): void {
    if (this.readerIntent) return;
    this.readerIntent = true;
    const flush = (): void => {
      this.intentFrame = undefined;
      this.readerIntent = false;
      if (this.scrollPending) {
        this.scrollPending = false;
        this.pinToBottom();
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      this.intentFrame = requestAnimationFrame(flush);
    } else {
      setTimeout(flush, 0);
    }
  }

  /**
   * Tracks whether the reader scrolled away from the bottom.
   * @summary Follow state changes only when the reader moved the scrollport: a position is compared
   * with the last known top, where content growth never moves the top and a shrink clamps it to the
   * floor. An upward move stops following; a downward move resumes only when the reader is back
   * within `scrollThreshold` of the end. Own writes and layout clamps never count as reader moves.
   * @param event - Scroll event of the transcript.
   * @return {void}
   */
  handleScroll(event: Event): void {
    const element = event.target as HTMLElement;
    if (!element) return;
    this.observePosition(element);
  }

  /** Scrolls the transcript to the newest message and resumes following. */
  scrollToBottom(): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    this.scrollPending = false;
    element.scrollTop = element.scrollHeight;
    this.knownTop = element.scrollTop;
    this.scrolledUp.set(false);
    this.unread.set(false);
  }

  /**
   * @description Resumes following the newest message after the user sends a message
   * @summary Called from every composer send path, never inferred from message ids: a followed
   * turn can add a user message of another sender.
   * @return {void}
   */
  followLatest(): void {
    this.scrollToBottom();
  }

  /**
   * @description Releases following before a caller owns the scroll position
   * @summary Used by the turn navigation rail: a rail jump scrolls the transcript itself and must
   * not be pinned back by streaming growth. Growth seen afterwards raises the unread mark as usual.
   * @return {void}
   */
  releaseFollowing(): void {
    this.scrollPending = false;
    this.scrolledUp.set(true);
  }

  /**
   * Updates follow and unread state from the new messages.
   * @summary A changed session id or a list with no surviving id (history load, session switch)
   * resets to the end without marking unread; durable ids replacing live ones keep the state.
   * Only the last message is compared, and only its visible assistant text, so layout changes or
   * streaming/pending flags do not mark unread. Assistant text that arrives or grows while the
   * reader is scrolled up raises the unread mark; follow resumes from the composer send action
   * ({@link followLatest}), reaching the end, or the jump button.
   * @param messages - Messages currently rendered.
   * @param running - Whether the assistant is answering.
   * @param autoscroll - Whether the transcript follows new content automatically.
   * @param sessionId - Session id of the messages.
   * @return {void}
   */
  private syncMessages(
    messages: AgentChatMessageView[],
    running: boolean,
    autoscroll: boolean,
    sessionId: string | null
  ): void {
    const previousLast = this.previousLast;
    const sessionChanged =
      this.previousSessionId !== null && sessionId !== null && sessionId !== this.previousSessionId;
    const noSurvivor = this.previousIds.size > 0 && !messages.some((message) => this.previousIds.has(message.id));
    const initial = this.previousIds.size === 0 && messages.length > 0 && this.previousLast === null;
    if (initial || sessionChanged || noSurvivor) {
      this.scrolledUp.set(false);
      this.unread.set(false);
      if (autoscroll) this.scrollPending = true;
    } else {
      const last = messages[messages.length - 1];
      const grown = last?.role === 'assistant' && this.assistantGrew(last, previousLast);
      if (grown) {
        if (this.scrolledUp()) this.unread.set(true);
        else if (autoscroll) this.scrollPending = true;
      } else if (!this.scrolledUp() && running && autoscroll) {
        this.scrollPending = true;
      }
    }
    this.previousIds = new Set(messages.map((message) => message.id));
    this.previousLast = messages[messages.length - 1] ?? null;
    this.previousSessionId = sessionId ?? this.previousSessionId;
  }

  /** Whether an assistant message now shows more text than the one before, or new text. */
  private assistantGrew(current: AgentChatMessageView, previous: AgentChatMessageView | null): boolean {
    const text = (current.content ?? '').trim();
    if (!text) return false;
    const before = previous && previous.role === 'assistant' ? (previous.content ?? '').trim() : '';
    return text !== before;
  }

  /**
   * Attributes the current scroll position to the reader or to our own write/clamp.
   * @summary Mirrors the DSH rule: the previous top is clamped to the current floor, so a
   * shrink's clamp matches it and a growth leaves the top untouched; only a reader moved the
   * position when it differs by more than a fraction of a pixel. An upward move always stops
   * following; a downward move resumes only within `scrollThreshold` of the end.
   * @param element - Scroll element of the transcript.
   * @return {boolean} whether the position changed and following now applies.
   */
  private observePosition(element: HTMLElement): boolean {
    const floor = Math.max(0, element.scrollHeight - element.clientHeight);
    const rawTop = element.scrollTop;
    const top = Math.min(Math.max(0, rawTop), floor);
    const known = Math.min(Math.max(0, this.knownTop), floor);
    if (Math.abs(top - known) <= READER_MOVE_EPSILON) return !this.scrolledUp();
    const movedUp = top < known - READER_MOVE_EPSILON;
    this.knownTop = rawTop;
    if (movedUp) {
      this.scrolledUp.set(true);
    } else if (floor - top <= this.scrollThreshold()) {
      this.scrolledUp.set(false);
      this.unread.set(false);
    }
    return !this.scrolledUp();
  }

  /**
   * Keeps a following transcript at the end after content or box growth.
   * @summary Samples the reader position before writing: a reader who moved during streaming stops
   * following even when the scroll event arrived after the growth. A scrolled-up reader is never
   * moved and never marked here.
   * @return {void}
   */
  private pinToBottom(): void {
    if (!this.autoscroll()) return;
    const transcript = this.transcript()?.nativeElement;
    if (!transcript) return;
    if (this.readerIntent) {
      this.scrollPending = true;
      return;
    }
    if (!this.observePosition(transcript) || this.scrolledUp()) return;
    this.scrollToBottom();
  }

  /**
   * Keeps a following transcript at the end on late layout changes.
   * @summary Content growth or shrinks (charts, images, fonts) and a shorter transcript box
   * (approval card, taller composer) scroll back to the end while following. A scrolled-up reader
   * is never moved and is never marked here.
   * @return {void}
   */
  private handleTranscriptResize(): void {
    const transcript = this.transcript()?.nativeElement;
    if (!transcript) return;
    const height = transcript.scrollHeight;
    const client = transcript.clientHeight;
    const changed = height !== this.lastScrollHeight || client !== this.lastClientHeight;
    this.lastScrollHeight = height;
    this.lastClientHeight = client;
    if (!changed) return;
    if (this.scrolledUp()) return;
    this.pinToBottom();
  }

  /** Emits and saves the transcript as markdown. */
  handleDownloadTranscript(): void {
    const filename = this.downloadFilename();
    const markdown =
      this.downloadText() ??
      agentChatTranscriptMarkdown(this.messages(), {
        title: this.downloadTitle() ?? undefined,
      });
    this.download.emit({ filename, markdown });
    this.saveToFile(filename, markdown);
  }

  private saveToFile(filename: string, markdown: string): void {
    if (typeof document === 'undefined') return;
    const urlApi = URL as typeof URL & {
      createObjectURL?: (blob: Blob) => string;
      revokeObjectURL?: (url: string) => void;
    };
    if (typeof urlApi.createObjectURL !== 'function') return;
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = urlApi.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    urlApi.revokeObjectURL?.(url);
  }
}
