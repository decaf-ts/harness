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
  private previousFirstId: string | null = null;
  private previousLast: AgentChatMessageView | null = null;
  private resizeObserver?: ResizeObserver;
  private lastScrollHeight = 0;
  private lastClientHeight = 0;
  private lastScrollTop = 0;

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
      untracked(() => this.syncMessages(messages, running, autoscroll));
    });
  }

  /** Applies a pending autoscroll after Angular renders new content. */
  ngAfterViewChecked(): void {
    if (!this.scrollPending) return;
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
    this.lastScrollTop = transcript.scrollTop;
    this.resizeObserver = new ResizeObserver(() => this.handleTranscriptResize());
    this.resizeObserver.observe(content);
    this.resizeObserver.observe(transcript);
  }

  /** Stops watching the transcript content. */
  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  /**
   * Tracks whether the reader scrolled away from the bottom.
   * @summary Only an upward scroll of `scrollTop` stops following, so content growth between two
   * frames never turns it off; reaching the bottom clears the unread mark.
   * @param event - Scroll event of the transcript.
   * @return {void}
   */
  handleScroll(event: Event): void {
    const element = event.target as HTMLElement;
    const top = element.scrollTop;
    const movedUp = top < this.lastScrollTop - 1;
    this.lastScrollTop = top;
    const distance = element.scrollHeight - top - element.clientHeight;
    if (distance <= this.scrollThreshold()) {
      this.scrolledUp.set(false);
      this.unread.set(false);
      return;
    }
    if (movedUp) this.scrolledUp.set(true);
  }

  /** Scrolls the transcript to the newest message. */
  scrollToBottom(): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    this.lastScrollTop = element.scrollTop;
    this.scrolledUp.set(false);
    this.unread.set(false);
  }

  /**
   * @description Resumes following the newest message after the user sends a message
   * @summary Called from the composer send action, never inferred from message ids: a followed
   * turn can add a user message of another sender.
   * @return {void}
   */
  followLatest(): void {
    this.scrolledUp.set(false);
    this.unread.set(false);
    if (this.autoscroll()) this.scrollPending = true;
    this.scrollToBottom();
  }

  /**
   * Updates follow and unread state from the new messages.
   * @summary A replaced list (session switch or history load) resets to the end without marking
   * unread. Only the last message is compared, and only its visible assistant text, so layout
   * changes or streaming/pending flags do not mark unread. Assistant text that arrives or grows
   * while the reader is scrolled up raises the unread mark; follow resumes from the composer send
   * action ({@link followLatest}), reaching the end, or the jump button.
   * @param messages - Messages currently rendered.
   * @param running - Whether the assistant is answering.
   * @param autoscroll - Whether the transcript follows new content automatically.
   * @return {void}
   */
  private syncMessages(messages: AgentChatMessageView[], running: boolean, autoscroll: boolean): void {
    const previousFirst = this.previousFirstId;
    const previousLast = this.previousLast;
    const previousLastId = previousLast?.id;
    const replaced =
      previousFirst !== null &&
      !(
        messages.some((message) => message.id === previousFirst) &&
        (previousLastId === undefined || messages.some((message) => message.id === previousLastId))
      );
    if (previousFirst === null || replaced) {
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
    this.previousFirstId = messages[0]?.id ?? null;
    this.previousLast = messages[messages.length - 1] ?? null;
  }

  /** Whether an assistant message now shows more text than the one before, or new text. */
  private assistantGrew(current: AgentChatMessageView, previous: AgentChatMessageView | null): boolean {
    const text = (current.content ?? '').trim();
    if (!text) return false;
    const before =
      previous && previous.id === current.id && previous.role === 'assistant'
        ? (previous.content ?? '').trim()
        : '';
    return text !== before;
  }

  /**
   * Keeps a following transcript at the end on late layout changes.
   * @summary Content growth (charts, images, fonts) and a shorter transcript box (approval card,
   * taller composer) scroll back to the end while following; a scrolled-up reader is never moved
   * and is never marked here. The unread mark comes from visible assistant text only.
   * @return {void}
   */
  private handleTranscriptResize(): void {
    const transcript = this.transcript()?.nativeElement;
    if (!transcript) return;
    const height = transcript.scrollHeight;
    const client = transcript.clientHeight;
    const grew = height > this.lastScrollHeight;
    const shrank = client < this.lastClientHeight;
    this.lastScrollHeight = height;
    this.lastClientHeight = client;
    if (this.scrolledUp()) return;
    if ((grew || shrank) && this.autoscroll()) {
      this.scrollToBottom();
    }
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
