/** Optional model choice sent with a chat message. */
export interface ChatMessageModelSelection {
  provider?: string;
  model?: string;
  reasoningEffort?: string;
  fastMode?: boolean;
}

/** Reference to an attachment already uploaded through `POST /attachments`. */
export interface ChatMessageAttachment {
  id: string;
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
          attachments: attachments.map(({ id }) => ({ id })),
        }
      : {}),
  };
}
