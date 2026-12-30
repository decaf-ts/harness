/**
 * @module harness-chat/ui/services/chat-engine
 * @summary What the Workspace page needs of the running chat.
 * @description The Workspace page drives the conversation through {@link HARNESS_CHAT_ENGINE},
 * so `plugins/core/src/ui` does not know who holds it. The application binds the token to the chat
 * service.
 */
import { InjectionToken } from "@angular/core";
import type { Signal, WritableSignal } from "@angular/core";
import type {
  AgentChatAttachment,
  AgentChatConfiguration,
  AgentChatModelSelection,
  AgentChatRunDescriptor,
  AgentChatSendOutcome,
  AgentChatStagedAttachment,
} from "@decaf-ts/harness-chat/shared";
import type { UIMessage } from "ai";

/** The running chat, as the Workspace page drives it. */
export interface HarnessChatEngine {
  /** `true` while a turn is in flight. */
  readonly running: Signal<boolean>;
  /** Last surfaced error text, or `null`. */
  readonly error: WritableSignal<string | null>;
  /** Active session id: the configured one, or a generated one. */
  readonly sessionId: string;
  /** Merges the conversation settings. */
  configure(configuration: AgentChatConfiguration): void;
  /** Starts a turn with the text; the conversation, model and attachments are those of the call. */
  send(
    message: string,
    attachments?: AgentChatAttachment[],
    knowledgeSourceIds?: string[],
    modelSelection?: AgentChatModelSelection,
    outcome?: AgentChatSendOutcome,
  ): Promise<void>;
  /** `true` when the engine reports stored/refused through the send outcome. */
  readonly tracksSendOutcome?: boolean;
  /** Marks a conversation as deleted; sends still uploading for it are dropped. */
  forgetSession?(sessionId: string): void;
  /** `true` when the conversation was deleted and its pending sends are dropped. */
  isSessionGone?(sessionId: string): boolean;
  /** Uploads staged attachments that still hold browser bytes, returning their server references. */
  uploadAttachments?(
    attachments: AgentChatStagedAttachment[],
  ): Promise<AgentChatStagedAttachment[]>;
  /** Stops the turn in flight. */
  cancel(): Promise<void>;
  /** Shows a run from its recorded start and goes on with it live; no-op while a turn is in flight. */
  replay(descriptor: AgentChatRunDescriptor): Promise<void>;
  /** Leaves the turn in flight without stopping it; what is on screen stays. */
  detach(): void;
  /** Empties the conversation and leaves the turn in flight without stopping it. */
  reset(): void;
  /**
   * The conversation as the SDK holds it, to show a durable transcript. Writing `messages`
   * replaces what is on screen. `null` when there is none.
   */
  transcript(): { messages: UIMessage[] } | null;
}

/** Binds {@link HarnessChatEngine} for the Workspace page. */
export const HARNESS_CHAT_ENGINE = new InjectionToken<HarnessChatEngine>("HARNESS_CHAT_ENGINE");
