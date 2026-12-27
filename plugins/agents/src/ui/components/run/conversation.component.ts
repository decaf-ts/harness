/**
 * @module harness-agents/ui/components/run/conversation
 * @description The conversation of the selected place of a team run: its messages, tool calls and delegation marks.
 * @summary A presentational panel: the parent gives the transcript entries and the selected conversation, and this
 * component draws them by role, scrolling to the newest entry.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  viewChild,
} from "@angular/core";
import { DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type { AgenticSessionMeta } from "@decaf-ts/harness-core/ui/common";
import { agenticStatusKey, type AgenticTranscriptEntry } from "../../helpers/run";
import { harnessRunTheme, type IHarnessRunTheme } from "./theme";

/**
 * @description Conversation panel of a team run (`ngx-decaf-harness-agents-run-conversation`)
 * @class DcfHarnessAgentsRunConversationComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-run-conversation",
  standalone: true,
  imports: [DcfTranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./conversation.component.html",
  styleUrl: "./conversation.component.scss",
})
export class DcfHarnessAgentsRunConversationComponent {
  /** Theme slots of the run screen. */
  readonly theme: IHarnessRunTheme = harnessRunTheme;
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

  /** Translation key of a speaker role. */
  roleKey(entry: AgenticTranscriptEntry): string {
    return `agents.run.role.${entry.role ?? "assistant"}`;
  }

  /** Translation key of a child status marker. */
  childStatusKey(status: string): string {
    return agenticStatusKey(status);
  }
}
