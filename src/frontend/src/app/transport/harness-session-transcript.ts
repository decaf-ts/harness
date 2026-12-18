import type { DcfAgentChatComponent } from "@decaf-ts/for-angular/agent";
import type { HarnessSessionEvent } from "../services/harness-api.client";

type ChatMessages = DcfAgentChatComponent["service"]["chat"]["messages"];

/**
 * @description Project a durable session log into chat transcript messages
 * @summary Keeps user and assistant messages in log order and attaches each tool
 * result to the call that requested it. `pending` is `true` while the last turn
 * has no `turn/end`.
 * @param {HarnessSessionEvent[]} events - durable events in ascending `seq`.
 * @return {{messages: ChatMessages, pending: boolean}} the transcript.
 * @function sessionTranscript
 * @category Client
 */
export function sessionTranscript(events: HarnessSessionEvent[]): {
  messages: ChatMessages;
  pending: boolean;
} {
  const messages: Array<Record<string, any>> = [];
  const tools = new Map<string, Record<string, any>>();
  let pending = false;

  for (const event of events) {
    const payload = event.payload ?? {};
    if (event.type === "turn/start") pending = true;
    if (event.type === "turn/end") pending = false;
    if (event.type === "tool/result") {
      const part = tools.get(payload["call"]?.id);
      if (!part) continue;
      const { content, isError } = payload["result"] ?? {};
      part["state"] = isError ? "output-error" : "output-available";
      part[isError ? "errorText" : "output"] = content;
    }
    if (event.type !== "user/message" && event.type !== "assistant/message") {
      continue;
    }

    const role = event.type === "user/message" ? "user" : "assistant";
    const content = (role === "user" ? payload : payload["message"])?.content;
    const blocks: Array<Record<string, any>> = Array.isArray(content)
      ? content
      : [{ type: "text", text: content }];
    const parts: Array<Record<string, any>> = [];
    for (const block of blocks) {
      if (
        (block["type"] === "text" || block["type"] === "reasoning") &&
        block["text"]
      ) {
        parts.push({
          type: block["type"],
          text: String(block["text"]),
          state: "done",
        });
      } else if (block["type"] === "tool-call") {
        const part: Record<string, any> = {
          type: `tool-${block["name"]}`,
          toolCallId: block["id"],
          toolName: block["name"],
          state: "input-available",
          input: block["arguments"],
        };
        tools.set(block["id"], part);
        parts.push(part);
      }
    }
    if (parts.length) {
      messages.push({
        id: event.id,
        role,
        parts,
        metadata: { createdAt: new Date(event.ts).toISOString() },
      });
    }
  }

  return { messages: messages as unknown as ChatMessages, pending };
}

/**
 * @description Show a reopened session's durable history in an agent chat
 * @summary Writes the transcript into the chat and keeps re-reading it while a
 * turn started before the page opened is still unfinished. Stops as soon as the
 * chat is no longer current or the user changed the transcript.
 * @param {AgentChatComponent} chat - freshly created agent chat.
 * @param {function(): Promise<HarnessSessionEvent[]>} history - durable log read.
 * @param {function(): boolean} current - whether `chat` is still on screen.
 * @param {number} [intervalMs] - delay between reads of an unfinished turn.
 * @return {Promise<void>}
 * @function restoreSessionHistory
 * @category Client
 */
export async function restoreSessionHistory(
  chat: DcfAgentChatComponent,
  history: () => Promise<HarnessSessionEvent[]>,
  current: () => boolean,
  intervalMs = 2000
): Promise<void> {
  // for-angular exposes no public way to load a transcript, and its `replay`
  // drops every envelope emitted before the transport's `replay` resolves.
  const sdk = chat.service["chat"];
  let shown = sdk.messages;
  if (shown.length) return;
  // ponytail: polls for 5 minutes at most, because a failed turn never writes
  // `turn/end`. Follow `/events/stream` instead if live tokens are needed here.
  for (let reads = 0; reads < 150; reads++) {
    const { messages, pending } = sessionTranscript(await history());
    if (!current() || chat.running() || sdk.messages !== shown) return;
    sdk.messages = messages;
    shown = sdk.messages;
    if (!pending) return;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
