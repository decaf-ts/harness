/** Optional model choice sent with a chat message. */
export interface ChatMessageModelSelection {
  provider?: string;
  model?: string;
  reasoningEffort?: string;
  fastMode?: boolean;
}

/** Lightweight staged-attachment metadata forwarded with a sent message. */
export interface ChatMessageAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
}

/** Request body accepted by `POST /sessions/:id/messages`. */
export interface ChatMessageBody extends ChatMessageModelSelection {
  content: string;
  attachments?: ChatMessageAttachment[];
}

/** Builds the enqueue request body, forwarding only the defined model selection fields. */
export function chatMessageBody(
  content: string,
  selection?: ChatMessageModelSelection,
  attachments?: readonly ChatMessageAttachment[],
): ChatMessageBody {
  return {
    content,
    ...(selection?.provider ? { provider: selection.provider } : {}),
    ...(selection?.model ? { model: selection.model } : {}),
    ...(selection?.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
    ...(selection?.fastMode ? { fastMode: true } : {}),
    ...(attachments && attachments.length > 0
      ? {
          attachments: attachments.map(({ id, name, mime, size }) => ({ id, name, mime, size })),
        }
      : {}),
  };
}
