/**
 * @module harness-chat/ui/helpers/message-text
 * @description Plain text of a transcript message.
 */
import type { AgentChatMessageView } from "@decaf-ts/harness-chat/shared";

/** Collapses whitespace for navigation titles and previews. */
export function normalizeNavigationText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Extracts plain text from one transcript message (content or text parts). */
export function messageTextOf(message: AgentChatMessageView): string {
  const content = (message.content ?? "").trim();
  if (content) return content;
  const parts = message.parts ?? [];
  return parts
    .filter((part) => part.kind === "text")
    .map((part) => (part as { text?: string }).text ?? "")
    .join(" ");
}
