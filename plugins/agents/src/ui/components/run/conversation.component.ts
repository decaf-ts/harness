/**
 * @module harness-agents/ui/components/run/conversation
 * @description The conversation of the selected place of a team run, or of the conversation a task opened: its messages, tool calls and delegation marks.
 * @summary A presentational panel: the parent gives the transcript entries and the selected conversation, and this
 * component draws them inside a card, separated by lines, who spoke in small muted text and tool input in a code
 * box, scrolling to the newest entry. With a `sessionId` it reads the events of that conversation by itself and follows
 * it through `HARNESS_PAGE_UPDATES`; without one it draws what it is given.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { DcfCardComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import {
  HARNESS_PAGE_UPDATES,
  type AgenticSessionEvent,
  type AgenticSessionMeta,
} from "@decaf-ts/harness-core/ui/common";
import { SESSION_UPDATES, observeSourceItem } from "@decaf-ts/harness/shared";
import { agenticStatusKey, entryFromSessionEvent, type AgenticTranscriptEntry } from "../../helpers/run";
import { AGENTS_TRANSPORT, type AgentsTransport } from "../../transport/agents.transport";
import {
  harnessRunConversationTheme,
  harnessRunTheme,
  type IHarnessRunConversationTheme,
  type IHarnessRunTheme,
} from "./theme";

/** Channel of one durable event in a piece of the `Session` update item. */
const SESSION_EVENT = "session/event";

/**
 * @description Conversation panel of a team run (`ngx-decaf-harness-agents-run-conversation`)
 * @class DcfHarnessAgentsRunConversationComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-run-conversation",
  standalone: true,
  imports: [DcfCardComponent, DcfTranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./conversation.component.html",
  styleUrl: "./conversation.component.scss",
})
export class DcfHarnessAgentsRunConversationComponent {
  /** Theme slots of the run screen, for the card and its inset. */
  readonly theme: IHarnessRunTheme = harnessRunTheme;
  /** Theme slots of the transcript. */
  readonly conversationTheme: IHarnessRunConversationTheme = harnessRunConversationTheme;
  /** The library card draws its body without an inset; the transcript has its own. */
  readonly cardTheme = { bodyWrap: (): string => "", bodyContent: "" };
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly transcriptEl = viewChild<ElementRef<HTMLElement>>("transcriptEl");
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
  private readonly transport = inject<AgentsTransport>(AGENTS_TRANSPORT, { optional: true });

  /** Entries of the selected conversation. */
  readonly transcript = input<readonly AgenticTranscriptEntry[]>([]);
  /** Whether the conversation is being read. */
  readonly loading = input(false);
  /** Conversation row of the selected place. */
  readonly selectedSession = input<AgenticSessionMeta | undefined>(undefined);
  /** Conversation to read and follow by itself; without it the inputs are drawn as given. */
  readonly sessionId = input<string | undefined>(undefined);

  private readonly readEntries = signal<readonly AgenticTranscriptEntry[]>([]);
  private readonly readLoading = signal(false);
  private readonly seen = new Set<number>();
  private epoch = 0;
  private reading = false;
  private waiting: unknown[] = [];
  private again = false;

  /** Entries drawn: what was read with `sessionId`, else the `transcript` input. */
  protected readonly entries = computed<readonly AgenticTranscriptEntry[]>(() =>
    this.sessionId() ? this.readEntries() : this.transcript()
  );
  /** Whether the conversation is loading: the reading of `sessionId`, else the `loading` input. */
  protected readonly busy = computed<boolean>(() => (this.sessionId() ? this.readLoading() : this.loading()));

  constructor() {
    effect((onCleanup) => {
      const id = this.sessionId();
      if (!id) return;
      const epoch = ++this.epoch;
      this.seen.clear();
      this.waiting = [];
      this.reading = false;
      this.again = false;
      this.readEntries.set([]);
      const stop = this.updates
        ? observeSourceItem(this.updates, SESSION_UPDATES, id, {
            onOpen: () => undefined,
            onRestart: () => this.onRestart(epoch, id),
            onPiece: (piece) => this.onPiece(epoch, piece),
          })
        : () => undefined;
      onCleanup(() => {
        stop();
        if (this.epoch === epoch) this.epoch += 1;
      });
      void this.readSession(epoch, id);
    });
    effect(() => {
      if (this.entries().length === 0) return;
      const element = this.transcriptEl()?.nativeElement;
      if (!element) return;
      queueMicrotask(() => {
        element.scrollTop = element.scrollHeight;
      });
    });
  }

  /** Title of the conversation: the name of the place that speaks in it. */
  protected title(): string {
    return (
      this.translate?.instant("agents.run.conversation.of", { name: this.selectedSession()?.label ?? "—" }) ?? ""
    );
  }

  /** Who spoke: the user, the place of the run for the agent, or the role. */
  protected speaker(entry: AgenticTranscriptEntry): string {
    if (entry.role === "assistant") {
      const label = this.selectedSession()?.label;
      if (label) return label;
    }
    const key = `agents.run.role.${entry.role ?? "assistant"}`;
    return this.translate?.instant(key) ?? key;
  }

  /** Translation key of a child status marker. */
  protected childStatusKey(status: string): string {
    return agenticStatusKey(status);
  }

  /** One piece of the conversation item; what arrives while reading waits. */
  private onPiece(epoch: number, piece: unknown): void {
    if (epoch !== this.epoch) return;
    if (this.reading) {
      this.waiting.push(piece);
      return;
    }
    this.applyPiece(epoch, piece);
  }

  /** The source of the conversation restarted: read the whole log again. */
  private onRestart(epoch: number, id: string): void {
    if (epoch !== this.epoch) return;
    if (this.reading) {
      this.again = true;
      return;
    }
    void this.readSession(epoch, id);
  }

  /** Adds one durable event of the conversation, once; the pieces of text are passed over. */
  private applyPiece(epoch: number, piece: unknown): void {
    if (epoch !== this.epoch) return;
    const frame = piece as { channel?: unknown; data?: unknown } | undefined;
    if (!frame || frame.channel !== SESSION_EVENT) return;
    const event = frame.data as AgenticSessionEvent | undefined;
    if (!event) return;
    this.addEvent(event);
  }

  /** Appends the entry of one event when its `seq` was not seen. */
  private addEvent(event: AgenticSessionEvent): void {
    if (this.seen.has(event.seq)) return;
    this.seen.add(event.seq);
    const entry = entryFromSessionEvent(event);
    if (!entry) return;
    if (this.readEntries().some((other) => other.id === entry.id)) return;
    this.readEntries.update((all) => [...all, entry]);
  }

  /** Reads every event of the conversation and then what arrived while it read. */
  private async readSession(epoch: number, id: string): Promise<void> {
    if (epoch !== this.epoch) return;
    this.reading = true;
    this.readLoading.set(true);
    try {
      const events = this.transport ? await this.transport.sessionEvents(id) : [];
      if (epoch !== this.epoch) return;
      const ordered = [...(events ?? [])].sort((left, right) => left.seq - right.seq);
      for (const event of ordered) this.addEvent(event);
    } catch {
      // A failed reading keeps what was already read; a new piece reads again.
    } finally {
      if (epoch === this.epoch) {
        this.reading = false;
        this.readLoading.set(false);
      }
    }
    if (epoch !== this.epoch) return;
    const pending = this.waiting;
    this.waiting = [];
    const again = this.again;
    this.again = false;
    for (const piece of pending) this.applyPiece(epoch, piece);
    if (again) await this.readSession(epoch, id);
  }
}
