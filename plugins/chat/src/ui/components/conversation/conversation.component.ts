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
import { HarnessInnerAriaDirective } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { chatConversationTheme } from './theme';
import type { IChatConversationTheme } from './theme';

/** Difference in pixels above which a scrollTop change is a reader move. */
const READER_MOVE_EPSILON = 0.5;

/** Length in milliseconds of the glide of the jump button. */
const GLIDE_MS = 300;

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
  /** Invisible box that keeps the scroll range from shrinking while the transcript follows. */
  private readonly transcriptHold = viewChild<ElementRef<HTMLElement>>('hold');
  /** Whether the user has scrolled away from the bottom. */
  readonly scrolledUp = signal(false);
  /** Whether an assistant message arrived or grew while the reader was scrolled up. */
  readonly unread = signal(false);
  /** Whether new content keeps the transcript at the end. */
  protected readonly following = computed(() => this.autoscroll() && !this.scrolledUp());
  /** Whether the transcript should render its empty state. */
  readonly isEmpty = computed(() => this.messages().length === 0 && !this.running());
  readonly elementClass = computed(() => `${this.resolvedTheme().root} ${this.className()}`.trim());
  /** Accessible name of the jump button, reflecting whether the assistant is answering or new content is unread. */
  protected readonly scrollAriaLabel = computed(() => {
    if (this.running()) return 'component.agent.conversation.answering_jump_to_latest';
    if (this.unread()) return 'component.agent.conversation.new_messages_jump_to_latest';
    return this.scrollLabel() || 'component.agent.conversation.scroll_to_bottom';
  });

  /** Scroll to apply after the render: `open` lands at the end whatever the old position, `follow` only while following. */
  private pendingScroll: 'open' | 'follow' | null = null;
  private previousIds = new Set<string>();
  private previousLast: AgentChatMessageView | null = null;
  private previousSessionId: string | null = null;
  private resizeObserver?: ResizeObserver;
  /** Top this component last wrote or acknowledged; a difference from it is a move of the reader. */
  private knownTop = 0;
  /** `scrollTop` that the scroll range is kept wide enough for; 0 while not following. */
  private heldTop = 0;
  /** Frame of the running glide; `null` when none. */
  private glide: number | null = null;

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

  /** Applies the pending scroll after Angular renders new content. */
  ngAfterViewChecked(): void {
    const pending = this.pendingScroll;
    this.pendingScroll = null;
    if (pending === 'open') this.scrollToBottom();
    else if (pending === 'follow') this.pinToBottom();
  }

  /** Starts watching the transcript content and the transcript box for size changes that happen after render. */
  ngAfterViewInit(): void {
    const transcript = this.transcript()?.nativeElement;
    const content = this.transcriptContent()?.nativeElement;
    if (!transcript || !content || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => this.handleTranscriptResize());
    this.resizeObserver.observe(content);
    this.resizeObserver.observe(transcript);
  }

  /** Stops watching the transcript content. */
  ngOnDestroy(): void {
    this.cancelGlide();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  /**
   * Tracks whether the reader scrolled away from the bottom.
   * @param event - Scroll event of the transcript.
   * @return {void}
   */
  handleScroll(event: Event): void {
    this.observePosition(event.target as HTMLElement);
  }

  /**
   * @description Treats the End key inside the transcript as the jump button
   * @summary While an answer streams, the content grows during the key's own scroll, so the
   * native landing may stay more than `scrollThreshold` short of the new end and stop following.
   * End scrolls to the newest message and resumes following instead, unless it is editing text or
   * carries a modifier.
   * @param event - Keydown event bubbling from the transcript.
   * @return {void}
   */
  handleKeydown(event: KeyboardEvent): void {
    this.stopGlide();
    if (event.key !== 'End' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
    if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')) return;
    event.preventDefault();
    this.scrollToBottom();
  }

  /**
   * @description Glides to the newest message: the jump button
   * @summary A way longer than one screen jumps near first, so the glide always lasts about 300ms;
   * the end is read on every frame, so a growing answer is followed. With reduced motion it is direct.
   * @return {void}
   */
  glideToBottom(): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== false) {
      this.scrollToBottom();
      return;
    }
    this.cancelGlide();
    this.holdRange(0);
    this.scrolledUp.set(false);
    this.unread.set(false);
    // The theme may scroll smoothly by CSS, which would animate every frame.
    element.style.scrollBehavior = 'auto';
    const from = Math.max(element.scrollTop, this.floorOf(element) - element.clientHeight);
    let start: number | undefined;
    const frame = (now: number): void => {
      start ??= now;
      const done = Math.min(1, (now - start) / GLIDE_MS);
      if (done === 1) {
        this.scrollToBottom();
        return;
      }
      element.scrollTop = from + (this.floorOf(element) - from) * (1 - (1 - done) ** 3);
      this.glide = requestAnimationFrame(frame);
    };
    element.scrollTop = from;
    this.glide = requestAnimationFrame(frame);
  }

  /**
   * The reader's wheel, pointer (mouse or touch) or key stops a glide where it is.
   * @return {void}
   */
  stopGlide(): void {
    const element = this.transcript()?.nativeElement;
    if (this.glide === null || !element) return;
    this.cancelGlide();
    this.knownTop = element.scrollTop;
    if (this.floorOf(element) - element.scrollTop <= this.scrollThreshold()) this.resumeFollowing(element);
    else this.stopFollowing();
  }

  private cancelGlide(): void {
    if (this.glide === null) return;
    cancelAnimationFrame(this.glide);
    this.glide = null;
    const element = this.transcript()?.nativeElement;
    if (element) element.style.scrollBehavior = '';
  }

  /** Scrolls the transcript to the newest message and resumes following. */
  scrollToBottom(): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    this.cancelGlide();
    // A range no wider than the held one may be the box and not the content: measure without it.
    if (this.floorOf(element) <= this.heldTop) this.holdRange(0);
    element.scrollTop = element.scrollHeight;
    this.knownTop = element.scrollTop;
    this.resumeFollowing(element);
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
   * @description Scrolls the transcript to a position chosen outside it, such as a mark of the navigation rail
   * @summary The landing decides: within `scrollThreshold` of the end the transcript follows, anywhere
   * else it stops before the scroll starts, so growing content cannot cancel the scroll. A small step
   * back that still follows is immediate, because an animated one would read as the reader moving up.
   * @param {number} top - Wanted `scrollTop`; limited to the scroll range.
   * @param {ScrollBehavior} behavior - Behavior of the scroll.
   * @return {void}
   */
  scrollToPosition(top: number, behavior: ScrollBehavior): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    this.cancelGlide();
    const floor = this.floorOf(element);
    const target = Math.min(Math.max(0, top), floor);
    const follows = floor - target <= this.scrollThreshold();
    if (follows) this.resumeFollowing(element);
    else this.stopFollowing();
    element.scrollTo({ top: target, behavior: follows && target < element.scrollTop ? 'instant' : behavior });
    this.knownTop = element.scrollTop;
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
      if (autoscroll) this.pendingScroll = 'open';
    } else {
      const last = messages[messages.length - 1];
      const grown = last?.role === 'assistant' && this.assistantGrew(last, previousLast);
      if (grown) {
        if (this.scrolledUp()) this.unread.set(true);
        else if (autoscroll) this.pendingScroll = 'follow';
      } else if (!this.scrolledUp() && running && autoscroll) {
        this.pendingScroll = 'follow';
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
   * Attributes the current scroll position to the reader or to the layout.
   * @summary The last known top, limited to the current floor, is where the transcript is when nobody
   * moved it: growth leaves the top alone and a lasting shrink limits it to the floor. Two layout
   * effects would break that comparison and are kept out while following: scroll anchoring is off, and
   * the held range stops a change that is undone before the next frame (a chart measuring itself, the
   * composer fitting its height) from pulling the top up in between. An upward move stops following, by
   * one pixel too; a downward one resumes within `scrollThreshold` of the end.
   * @param element - Scroll element of the transcript.
   * @return {void}
   */
  private observePosition(element: HTMLElement): void {
    // The frames of a glide are not moves of the reader.
    if (this.glide !== null) return;
    const floor = this.floorOf(element);
    const top = element.scrollTop;
    const moved = Math.min(top, floor) - Math.min(this.knownTop, floor);
    if (Math.abs(moved) <= READER_MOVE_EPSILON) return;
    this.knownTop = top;
    if (moved < 0) this.stopFollowing();
    else if (floor - top <= this.scrollThreshold()) this.resumeFollowing(element);
  }

  /** Largest `scrollTop` of the transcript. */
  private floorOf(element: HTMLElement): number {
    return Math.max(0, element.scrollHeight - element.clientHeight);
  }

  /** Follows the end from the current position and clears the unread mark. */
  private resumeFollowing(element: HTMLElement): void {
    this.scrolledUp.set(false);
    this.unread.set(false);
    if (this.following()) this.holdRange(this.floorOf(element));
  }

  /** Leaves the position to the reader. */
  private stopFollowing(): void {
    this.scrolledUp.set(true);
    this.holdRange(0);
  }

  /**
   * Keeps the scroll range wide enough for one `scrollTop`, whatever the content and the box do.
   * @param top - `scrollTop` to keep reachable; 0 releases the range.
   * @return {void}
   */
  private holdRange(top: number): void {
    const hold = this.transcriptHold()?.nativeElement;
    if (!hold || top === this.heldTop) return;
    this.heldTop = top;
    hold.style.height = top ? `calc(100% + ${top}px)` : '';
  }

  /**
   * Keeps a following transcript at the end after new content.
   * @summary Reads the position before writing: a reader who moved stops following even when the scroll
   * event did not arrive yet.
   * @return {void}
   */
  private pinToBottom(): void {
    const transcript = this.transcript()?.nativeElement;
    if (!transcript || this.glide !== null) return;
    if (this.following()) this.observePosition(transcript);
    if (this.following()) this.scrollToBottom();
  }

  /**
   * Handles a size change of the content or of the transcript box after layout.
   * @summary Growth or shrink (charts, images, fonts) and a shorter box (approval card, taller composer)
   * keep a following transcript at the end. Otherwise the position stays, and what scroll anchoring moved
   * is acknowledged: the scroll event of a reader comes before the layout of its frame, so a difference
   * found here is not a move of the reader.
   * @return {void}
   */
  private handleTranscriptResize(): void {
    if (this.following()) {
      this.pinToBottom();
      return;
    }
    this.holdRange(0);
    this.knownTop = this.transcript()?.nativeElement.scrollTop ?? 0;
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
