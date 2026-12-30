/**
 * @module harness-chat/ui/services/turn-trigger.controller
 * @description Presentation state of the turn-trigger notices: goal, schedule, task and consult internal messages.
 * @summary One instance belongs to one chat component and is built in its injection context.
 */
import { signal } from "@angular/core";
import type { AgentChatMessageView } from "@decaf-ts/harness-chat/shared";

/** Translation key of a turn-trigger notice title. */
export function triggerTitleKey(kind: string): string {
  if (kind === "goal") return "message.trigger.goal";
  if (kind === "schedule") return "message.trigger.schedule";
  if (kind === "task") return "message.trigger.task";
  if (kind === "consult") return "message.trigger.consult";
  return "message.trigger.request";
}

/** Glyph of a turn-trigger notice by its recorded producer. */
export function triggerIcon(kind: string): string {
  if (kind === "goal") return "target";
  if (kind === "schedule") return "clock";
  if (kind === "task" || kind === "consult") return "sitemap";
  return "info";
}

/** DOM id of the expandable body of one turn-trigger notice. */
export function triggerBodyId(message: AgentChatMessageView): string {
  return `turn-trigger-${message.id.replace(/[^A-Za-z0-9_-]+/g, "-")}`;
}

/**
 * @description Open state and labels of the turn-trigger notices of one chat
 * @class DcfHarnessChatTurnTriggerController
 */
export class DcfHarnessChatTurnTriggerController {
  private readonly expanded = signal<Record<string, boolean>>({});

  /** Translation key of a notice title by its producer kind. */
  titleKey(kind: string): string {
    return triggerTitleKey(kind);
  }

  /** Glyph of a notice by its producer kind. */
  icon(kind: string): string {
    return triggerIcon(kind);
  }

  /** Translated title of a notice by its producer kind. */
  navigationTitle(kind: string, translate: (key: string) => string): string {
    return translate(triggerTitleKey(kind));
  }

  /** DOM id of the expandable body of one notice. */
  bodyId(message: AgentChatMessageView): string {
    return triggerBodyId(message);
  }

  /** Whether one notice is expanded. */
  isOpen(id: string): boolean {
    return this.expanded()[id] === true;
  }

  /** Expands or collapses one notice. */
  toggle(id: string): void {
    this.expanded.update((current) => ({
      ...current,
      [id]: !current[id],
    }));
  }

  /** Human user rows; trigger rows are notices and not sent again. */
  humanUsers(messages: readonly AgentChatMessageView[]): AgentChatMessageView[] {
    return messages.filter((message) => message.role === "user" && !message.trigger);
  }

  /** Whether a failure row has a human opener that Retry can send again. */
  canRetry(messages: readonly AgentChatMessageView[], failure: AgentChatMessageView): boolean {
    return Boolean(
      failure.inputId &&
        messages.some(
          (message) =>
            message.role === "user" &&
            !message.trigger &&
            message.id === failure.inputId
        )
    );
  }
}
