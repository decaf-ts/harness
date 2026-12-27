/**
 * @module harness-chat/ui/helpers/send-recovery
 * @description Send path recovery of the chat composer: keeps a draft that was not accepted.
 * @summary Reads the target conversation, draft and files once when the person sends; a reference
 * chip goes only when the send succeeds, and the composer is cleared only while it still holds
 * what was sent. A message whose conversation was deleted meanwhile comes back to the composer
 * without covering newer text.
 */
import type { AgentChatStagedAttachment } from "../../shared/types";
import type { WorkspaceComposerDraft } from "../services/workspace-composer";
import { AgentChatConversationGoneError } from "../services/AgentChatService";
import { errorMessageOf } from "./error-message";

/** What the chat component lends to the send path. */
export interface ChatSendRecoveryContext {
  /** Whether the composer takes nothing now. */
  busy(): boolean;
  /** Staged attachments of the composer. */
  attachments(): readonly AgentChatStagedAttachment[];
  /** Open conversation id. */
  sessionId(): string;
  /** Reads what is written in the composer. */
  readDraft(): WorkspaceComposerDraft;
  /** Shows a merged draft in the composer. */
  showDraft(draft: WorkspaceComposerDraft): void;
  /** Sends one message with its attachments. */
  send(message: string, attachments: readonly AgentChatStagedAttachment[], interrupt: boolean): Promise<void>;
  /** Follows the latest answer of the conversation. */
  followLatest(): void;
  /** Current command claim of the composer. */
  claim(): { token?: string } | null | undefined;
  /** Clears the composer after a successful send. */
  clearComposer(): void;
  /** Reference chips of a conversation. */
  references(key: string): readonly { writer: string; reference: { text: string; remove?: () => void } }[];
  /** Reads one reference chip. */
  readReference(key: string, writer: string): { remove?: () => void } | undefined;
  /** Writes or removes one reference chip. */
  writeReference(key: string, writer: string, value: null): void;
  /** Tells the person why the send failed. */
  showError(text: string): void;
  /** Gives a draft back to its conversation. */
  keepDraft(conversation: string, draft: WorkspaceComposerDraft): void;
}

/** Whether the composer still holds exactly the draft that was sent. */
export function sameComposerDraft(now: WorkspaceComposerDraft, sent: WorkspaceComposerDraft): boolean {
  return (
    now.text === sent.text &&
    now.command === sent.command &&
    now.attachments.length === sent.attachments.length &&
    now.attachments.every((entry, index) => entry.id === sent.attachments[index]?.id)
  );
}

/** Gives a draft back to the composer, after what is written there, never covering it. */
export function mergeComposerDraft(
  now: WorkspaceComposerDraft,
  draft: WorkspaceComposerDraft
): WorkspaceComposerDraft | null {
  const hasText = !draft.text || now.text.includes(draft.text);
  const text = hasText ? now.text : now.text ? `${now.text}\n\n${draft.text}` : draft.text;
  const attachments = [...now.attachments];
  for (const entry of draft.attachments) {
    if (
      attachments.some(
        (known) =>
          known.id === entry.id ||
          (!!known.file && known.file === entry.file) ||
          (!!known.attachmentId && known.attachmentId === entry.attachmentId)
      )
    ) {
      continue;
    }
    attachments.push(entry);
  }
  if (text === now.text && attachments.length === now.attachments.length) return null;
  return {
    text,
    attachments,
    ...(now.command ? { command: now.command } : draft.command && !now.text ? { command: draft.command } : {}),
  };
}

/**
 * Sends a message with the recovery rules of the chat composer.
 * @param {ChatSendRecoveryContext} context - the composer and host operations of the chat.
 * @param {string} text - command text or message to send.
 * @param {boolean} [interrupt] - whether a running turn is interrupted.
 * @return {Promise<void>} resolves once the send succeeded or was refused.
 */
export async function sendChatMessageWithRecovery(
  context: ChatSendRecoveryContext,
  text: string,
  interrupt = false
): Promise<void> {
  if (context.busy()) return;
  const staged = [...context.attachments()];
  const key = context.sessionId();
  const draft = context.readDraft();
  const claim = context.claim();
  const sent = context.references(key);
  const blocks = [text, ...sent.map((chip) => chip.reference.text)];
  const message = blocks.filter(Boolean).join("\n\n");
  try {
    await context.send(message, staged, interrupt);
    if (context.sessionId() === key) {
      context.followLatest();
      const now = context.readDraft();
      if (sameComposerDraft(now, draft)) context.clearComposer();
    }
    for (const { writer, reference } of sent) {
      if (context.readReference(key, writer) !== reference) continue;
      reference.remove?.();
      context.writeReference(key, writer, null);
    }
  } catch (error) {
    context.showError(errorMessageOf(error));
    const returned: WorkspaceComposerDraft = {
      text: message,
      attachments: staged,
      ...(claim ? { command: claim.token } : {}),
    };
    if (error instanceof AgentChatConversationGoneError) {
      const merged = mergeComposerDraft(context.readDraft(), returned);
      if (merged) context.showDraft(merged);
    } else if (context.sessionId() !== key) {
      context.keepDraft(key, returned);
    }
  }
}
