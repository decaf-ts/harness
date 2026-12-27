/**
 * @module harness-agents/ui/components/run/conversation
 * @description The conversation of the selected place of a team run: its messages, tool calls and delegation marks.
 * @summary A presentational panel: the parent gives the transcript entries and the selected conversation, and this
 * component draws them inside a card, separated by lines, who spoke in small muted text and tool input in a code
 * box, scrolling to the newest entry.
 */
import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, viewChild } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { DcfCardComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type { AgenticSessionMeta } from "@decaf-ts/harness-core/ui/common";
import { agenticStatusKey, type AgenticTranscriptEntry } from "../../helpers/run";
import {
  harnessRunConversationTheme,
  harnessRunTheme,
  type IHarnessRunConversationTheme,
  type IHarnessRunTheme,
} from "./theme";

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

  /** Entries of the selected conversation. */
  readonly transcript = input<readonly AgenticTranscriptEntry[]>([]);
  /** Whether the conversation is being read. */
  readonly loading = input(false);
  /** Conversation row of the selected place. */
  readonly selectedSession = input<AgenticSessionMeta | undefined>(undefined);

  constructor() {
    effect(() => {
      if (this.transcript().length === 0) return;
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
}
