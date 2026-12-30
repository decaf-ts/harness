/**
 * @module harness-chat/ui/helpers/chat-display
 * @description Pure display projections of command rows, turn errors and approval warnings.
 */
import type { TerminalInteractionSnapshot } from "@decaf-ts/for-angular/terminal";
import type { AgentChatCommandPart, AgentChatMessageView, AgentChatVisibilityMode } from "@decaf-ts/harness-chat/shared";

/** Resolves a translation key with optional parameters. */
type Translate = (key: string, params?: Record<string, unknown>) => string;

/**
 * @description Read the slash-command row part of a command transcript message
 * @param {AgentChatMessageView} message - Transcript row.
 * @return {AgentChatCommandPart | null} the command part when present.
 */
export function commandPartOf(message: AgentChatMessageView): AgentChatCommandPart | null {
  return (
    (message.parts ?? []).find(
      (part): part is AgentChatCommandPart => part.kind === "command"
    ) ?? null
  );
}

/**
 * @description Result text shown on a command transcript row
 * @summary A linked `feedback/record` event shows its description, a linked
 * `session/compacted` event shows its covered count and saved tokens, and
 * every other row shows the result `text`.
 * @param {AgentChatCommandPart} part - projected command row part.
 * @param {Translate} translate - Translation resolver.
 * @return {string} the display text.
 */
export function commandResultText(part: AgentChatCommandPart, translate: Translate): string {
  const linked = part.linked;
  if (linked?.type === "feedback/record") {
    const description = linked.payload?.["description"];
    if (typeof description === "string" && description.trim().length > 0) {
      return description;
    }
    const category = linked.payload?.["category"];
    return typeof category === "string" && category.length > 0
      ? translate(`harness.commands.feedback.category.${category}`)
      : "";
  }
  if (linked?.type === "session/compacted") {
    const covered = Number(linked.payload?.["coveredMessageCount"] ?? 0);
    const before = Number(linked.payload?.["tokensBefore"] ?? 0);
    const after = Number(linked.payload?.["tokensAfter"] ?? 0);
    return translate("harness.commands.row.compacted", {
      count: covered,
      tokens: Math.max(0, before - after),
    });
  }
  return part.text ?? "";
}

/**
 * @description Translate a known error message key, or return the raw text unchanged
 * @summary Turn-level failures carry plain provider text; interrupted-turn rows carry a
 * translation key, which is resolved here for the error block. A failure without a reason says so.
 * @param {string} content - Raw error message or known key.
 * @param {Translate} translate - Translation resolver.
 * @returns {string} Display text.
 */
export function errorText(content: string, translate: Translate): string {
  const text =
    !content.trim() || content === "agent.chat.status.failed" ? "harness.workspace.turn.error_unknown" : content;
  return text.startsWith("harness.") ? translate(text) : text;
}

/**
 * @description Tool name carried by a pending approval interaction
 * @param {TerminalInteractionSnapshot} interaction - Pending approval.
 * @returns {string | null} Tool name, or `null` when absent.
 */
export function approvalToolName(interaction: TerminalInteractionSnapshot): string | null {
  const payload = interaction.payload ?? {};
  const toolName = payload["toolName"];
  return typeof toolName === "string" && toolName.trim().length > 0 ? toolName : null;
}

/**
 * @description Warning of a call that asks for a wider sandbox mode
 * @summary The text of the server is chosen here; the justification is the model's own.
 * @param {TerminalInteractionSnapshot} interaction - Pending approval.
 * @returns {{ key: string; justification: string } | null} Warning, or `null` for any other approval.
 */
export function approvalEscalation(
  interaction: TerminalInteractionSnapshot
): { key: string; justification: string } | null {
  const tool = approvalToolName(interaction);
  if (tool !== "shell" && tool !== "job_create") return null;
  const args = (interaction.payload?.["arguments"] ?? {}) as Record<string, unknown>;
  const mode = args["sandbox_permissions"];
  if (typeof mode !== "string") return null;
  const kind = mode === "danger-full-access" ? "unconfined" : "wider";
  return {
    key: `harness.workspace.approval.escalation_${kind}`,
    justification: String(args["justification"] ?? ""),
  };
}

/**
 * @description Whether a transcript entry has visible content to render
 * @summary Assistant messages that carry only hidden reasoning (or no content at all)
 * are omitted until visible text or tool parts arrive.
 * @param {AgentChatMessageView} message - Transcript entry.
 * @returns {boolean} `true` when the entry should render.
 */
export function shouldRenderMessage(message: AgentChatMessageView): boolean {
  if (message.role !== "assistant") return true;
  const parts = message.parts ?? [];
  if (parts.length === 0) return (message.content ?? "").trim().length > 0;
  return parts.some((part) =>
    part.kind === "text"
      ? part.text.trim().length > 0
      : part.kind !== "reasoning"
  );
}

/**
 * @description Whether an assistant message is actively streaming in the current run
 * @summary Gates the SDK message `streaming` flag on the chat `running` state so a
 * cancelled or stopped turn clears the inline streaming caret immediately.
 * @param {AgentChatMessageView} message - Transcript entry.
 * @param {boolean} running - Whether a response is running.
 * @returns {boolean} `true` while the message streams in a running chat.
 */
export function isStreamingMessage(message: AgentChatMessageView, running: boolean): boolean {
  return message.role === "assistant" && (message.streaming ?? false) && running;
}

/**
 * @description Visibility mode of the action buttons for one transcript message
 * @summary User rows reveal on hover/focus; assistant rows stay visible at rest
 * on every completed turn and are hidden while that message streams.
 * @param {AgentChatMessageView} message - Transcript entry.
 * @param {boolean} running - Whether a response is running.
 * @returns {AgentChatVisibilityMode} `hover`, `always`, or `never`.
 */
export function messageActionsMode(
  message: AgentChatMessageView,
  running: boolean
): AgentChatVisibilityMode {
  if (message.role === "user") return "hover";
  return isStreamingMessage(message, running) ? "never" : "always";
}
