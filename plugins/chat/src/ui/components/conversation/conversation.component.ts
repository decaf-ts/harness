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

/** Snapshot of one rendered message used to tell an appended/grown message from a replaced history. */
interface MessageSignature {
  /** Message id. */
  id: string;
  /** Message role. */
  role: AgentChatMessageView['role'];
  /** Content, parts and streaming flags serialized for change detection. */
  value: string;
}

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
  private previousSignatures: MessageSignature[] = [];
  private resizeObserver?: ResizeObserver;
  private lastScrollHeight = 0;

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

  /** Starts watching the transcript content for size changes that happen after render. */
  ngAfterViewInit(): void {
    const transcript = this.transcript()?.nativeElement;
    const content = this.transcriptContent()?.nativeElement;
    if (!transcript || !content || typeof ResizeObserver === 'undefined') return;
    this.lastScrollHeight = transcript.scrollHeight;
    this.resizeObserver = new ResizeObserver(() => this.handleContentResize());
    this.resizeObserver.observe(content);
  }

  /** Stops watching the transcript content. */
  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  /** Tracks whether the container is scrolled away from the bottom; reaching it clears the unread mark. */
  handleScroll(event: Event): void {
    const element = event.target as HTMLElement;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    const up = distance > this.scrollThreshold();
    this.scrolledUp.set(up);
    if (!up) this.unread.set(false);
  }

  /** Scrolls the transcript to the newest message. */
  scrollToBottom(): void {
    const element = this.transcript()?.nativeElement;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    this.scrolledUp.set(false);
    this.unread.set(false);
  }

  /**
   * Updates follow and unread state from the new messages.
   * @summary A replaced list (session switch or history load) resets to the end without marking
   * unread; a new user message resumes following; assistant content that arrives or grows while
   * the reader is scrolled up raises the unread mark instead of pulling the transcript.
   * @param messages - Messages currently rendered.
   * @param running - Whether the assistant is answering.
   * @param autoscroll - Whether the transcript follows new content automatically.
   * @return {void}
   */
  private syncMessages(messages: AgentChatMessageView[], running: boolean, autoscroll: boolean): void {
    const previous = this.previousSignatures;
    const previousIds = new Set(previous.map((entry) => entry.id));
    const next = messages.map((message) => this.signatureOf(message));
    const replaced = previous.length > 0 && !messages.some((message) => previousIds.has(message.id));
    if (previous.length === 0 || replaced) {
      this.scrolledUp.set(false);
      this.unread.set(false);
      if (autoscroll) this.scrollPending = true;
      this.previousSignatures = next;
      return;
    }
    const previousById = new Map(previous.map((entry) => [entry.id, entry]));
    const userSent = messages.some((message) => message.role === 'user' && !previousById.has(message.id));
    const assistantChanged = messages.some((message) => {
      if (message.role !== 'assistant') return false;
      const before = previousById.get(message.id);
      return !before || before.value !== this.signatureOf(message).value;
    });
    this.previousSignatures = next;
    if (userSent) {
      this.scrolledUp.set(false);
      this.unread.set(false);
      if (autoscroll) this.scrollPending = true;
      return;
    }
    if (assistantChanged) {
      if (this.scrolledUp()) this.unread.set(true);
      else if (autoscroll) this.scrollPending = true;
      return;
    }
    if (!this.scrolledUp() && running) {
      if (autoscroll) this.scrollPending = true;
    }
  }

  /** Keeps the transcript at the end on content growth, or marks unread when the reader is scrolled up. */
  private handleContentResize(): void {
    const transcript = this.transcript()?.nativeElement;
    if (!transcript) return;
    const height = transcript.scrollHeight;
    if (height <= this.lastScrollHeight) {
      this.lastScrollHeight = height;
      return;
    }
    this.lastScrollHeight = height;
    if (this.scrolledUp()) {
      this.unread.set(true);
    } else if (this.autoscroll()) {
      this.scrollToBottom();
    }
  }

  /** Serializes one message for change detection, including its streaming parts. */
  private signatureOf(message: AgentChatMessageView): MessageSignature {
    return {
      id: message.id,
      role: message.role,
      value: `${message.content}|${JSON.stringify(message.parts ?? [])}|${message.streaming ? 1 : 0}|${message.pending ? 1 : 0}`,
    };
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
