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

/** Time after user scroll input during which automatic pinning stays paused. */
const USER_GESTURE_SETTLE_MS = 150;
/** Time after a layout size change before a scrollTop drop counts as a user scroll. */
const LAYOUT_GRACE_MS = 100;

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
  /** Distance in pixels from the bottom before the user is considered scrolled up. */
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
  private gesturePinPending = false;
  private userGesture = false;
  private gestureTimer?: ReturnType<typeof setTimeout>;
  private pointerDown = false;
  private touchY: number | null = null;
  private previousIds = new Set<string>();
  private previousLast: AgentChatMessageView | null = null;
  private previousSessionId: string | null = null;
  private resizeObserver?: ResizeObserver;
  private lastScrollHeight = 0;
  private lastClientHeight = 0;
  private pinnedTop = 0;
  private pinnedHeight = 0;
  private lastObservedTop = 0;
  private lastLayoutChangeAt = Number.NEGATIVE_INFINITY;
  private lastBoxChangeAt = Number.NEGATIVE_INFINITY;

  private readonly onPointerRelease = (): void => {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    this.beginUserGesture();
  };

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
    if (this.userGesture) {
      this.gesturePinPending = true;
      return;
    }
    this.scrollPending = false;
    this.scrollToBottom();
  }

  /** Starts watching the transcript content and the transcript box for size changes that happen after render. */
  ngAfterViewInit(): void {
    const transcript = this.transcript()?.nativeElement;
    const content = this.transcriptContent()?.nativeElement;
    if (!transcript || !content || typeof ResizeObserver === 'undefined') return;
    this.lastScrollHeight = transcript.scrollHeight;
    this.lastClientHeight = transcript.clientHeight;
    this.pinnedTop = transcript.scrollTop;
    this.lastObservedTop = transcript.scrollTop;
    this.pinnedHeight = transcript.scrollHeight;
    this.resizeObserver = new ResizeObserver(() => this.handleTranscriptResize());
    this.resizeObserver.observe(content);
    this.resizeObserver.observe(transcript);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerup', this.onPointerRelease);
      window.addEventListener('pointercancel', this.onPointerRelease);
    }
  }

  /** Stops watching the transcript content and user gesture listeners. */
  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    if (this.gestureTimer) clearTimeout(this.gestureTimer);
    this.gestureTimer = undefined;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerup', this.onPointerRelease);
      window.removeEventListener('pointercancel', this.onPointerRelease);
    }
  }

  /**
   * Tracks whether the reader scrolled away from the bottom.
   * @summary Reaching the bottom resumes following and clears the unread mark. An upward move falls
   * back to a drop of scrollTop from the last pinned position when the content height is unchanged
   * and no layout change just happened; user input events handle the usual paths.
   * @param event - Scroll event of the transcript.
   * @return {void}
   */
  handleScroll(event: Event): void {
    const element = event.target as HTMLElement;
    const top = element.scrollTop;
    const movedDown = top > this.lastObservedTop + 0.5;
    this.lastObservedTop = top;
    const distance = element.scrollHeight - top - element.clientHeight;
    const now = typeof performance === 'undefined' ? 0 : performance.now();
    if (distance <= this.scrollThreshold()) {
      const boxMoved = now - this.lastBoxChangeAt <= LAYOUT_GRACE_MS;
      // Reaching the bottom resumes following, but a small upward input scroll, or the box
      // shifting because the jump button appeared, stays stopped.
      if (!this.scrolledUp() || (!boxMoved && (movedDown || distance <= 0))) {
        this.scrolledUp.set(false);
        this.unread.set(false);
      }
      this.pinnedTop = top;
      this.pinnedHeight = element.scrollHeight;
      return;
    }
    if (this.scrolledUp()) return;
    if (
      element.scrollHeight === this.pinnedHeight &&
      this.pinnedTop - top > this.scrollThreshold() &&
      now - this.lastLayoutChangeAt > LAYOUT_GRACE_MS
    ) {
      this.stopFollowing();
    }
  }

  /**
   * Stops following on an upward wheel scroll.
   * @param event - Wheel event of the transcript.
   * @return {void}
   */
  handleWheel(event: WheelEvent): void {
    this.beginUserGesture();
    if (event.deltaY < 0) this.stopFollowing();
  }

  /**
   * Stops following on an upward keyboard scroll (PageUp, ArrowUp, Home, Shift+Space).
   * @param event - Keydown event of the transcript.
   * @return {void}
   */
  handleKeydown(event: KeyboardEvent): void {
    const scrollUp =
      event.key === 'PageUp' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      (event.key === ' ' && event.shiftKey);
    const scrollDown =
      event.key === 'PageDown' || event.key === 'ArrowDown' || event.key === 'End' || event.key === ' ';
    if (!scrollUp && !scrollDown) return;
    this.beginUserGesture();
    if (scrollUp) this.stopFollowing();
  }

  /**
   * Records the starting touch position of a gesture.
   * @param event - Touchstart event of the transcript.
   * @return {void}
   */
  handleTouchStart(event: TouchEvent): void {
    this.beginUserGesture();
    this.touchY = event.touches[0]?.clientY ?? null;
  }

  /**
   * Stops following when a touch drag scrolls toward the top.
   * @param event - Touchmove event of the transcript.
   * @return {void}
   */
  handleTouchMove(event: TouchEvent): void {
    const y = event.touches[0]?.clientY;
    if (y === undefined) return;
    this.beginUserGesture();
    if (this.touchY !== null && y > this.touchY) this.stopFollowing();
    this.touchY = y;
  }

  /**
   * Marks a pointer press (including scrollbar dragging) as a user scroll gesture.
   * @param _event - Pointerdown event of the transcript.
   * @return {void}
   */
  handlePointerDown(_event: PointerEvent): void {
    this.pointerDown = true;
    this.beginUserGesture();
  }

  /** Scrolls the transcript to the newest message. */
  scrollToBottom(): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    this.pinnedTop = element.scrollTop;
    this.lastObservedTop = element.scrollTop;
    this.pinnedHeight = element.scrollHeight;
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
    if (this.gestureTimer) clearTimeout(this.gestureTimer);
    this.gestureTimer = undefined;
    this.userGesture = false;
    this.pointerDown = false;
    this.pendingFlagsClear();
    this.scrolledUp.set(false);
    this.unread.set(false);
    if (this.autoscroll()) this.scrollPending = true;
    this.scrollToBottom();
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
   * Keeps a following transcript at the end on late layout changes.
   * @summary Content growth or shrinks (charts, images, fonts) and a shorter transcript box
   * (approval card, taller composer) scroll back to the end while following, unless a user scroll
   * gesture is under way. A scrolled-up reader is never moved and is never marked here.
   * @return {void}
   */
  private handleTranscriptResize(): void {
    const transcript = this.transcript()?.nativeElement;
    if (!transcript) return;
    const height = transcript.scrollHeight;
    const client = transcript.clientHeight;
    const heightChanged = height !== this.lastScrollHeight;
    const changed = heightChanged || client !== this.lastClientHeight;
    this.lastScrollHeight = height;
    this.lastClientHeight = client;
    if (!changed) return;
    const now = typeof performance === 'undefined' ? 0 : performance.now();
    this.lastBoxChangeAt = now;
    if (heightChanged) this.lastLayoutChangeAt = now;
    if (this.scrolledUp() || !this.autoscroll()) return;
    if (this.userGesture) {
      this.gesturePinPending = true;
      return;
    }
    this.scrollToBottom();
  }

  /** Starts or extends the pause on automatic pinning while the user scrolls. */
  private beginUserGesture(): void {
    this.userGesture = true;
    if (this.gestureTimer) clearTimeout(this.gestureTimer);
    if (this.pointerDown) return;
    this.gestureTimer = setTimeout(() => this.endUserGesture(), USER_GESTURE_SETTLE_MS);
  }

  /** Ends the user scroll gesture and applies any pin held back meanwhile. */
  private endUserGesture(): void {
    if (this.pointerDown) return;
    this.userGesture = false;
    this.gestureTimer = undefined;
    if (!this.scrolledUp() && this.autoscroll() && (this.scrollPending || this.gesturePinPending)) {
      this.scrollPending = false;
      this.gesturePinPending = false;
      this.scrollToBottom();
    }
  }

  /** Stops following while a user scrolls up. */
  private stopFollowing(): void {
    this.pendingFlagsClear();
    this.scrolledUp.set(true);
  }

  /** Clears pending automatic scroll requests. */
  private pendingFlagsClear(): void {
    this.scrollPending = false;
    this.gesturePinPending = false;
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
