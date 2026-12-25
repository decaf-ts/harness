/**
 * @module harness-ui/workspaces/chat-engine
 * @summary What the Workspace page needs of the running chat.
 * @description {@link WorkspaceService} drives the conversation through {@link HARNESS_CHAT_ENGINE},
 * so `src/ui/harness` does not know who holds it. The application binds the token to the chat
 * service.
 */
import { InjectionToken } from "@angular/core";
import type { Signal, WritableSignal } from "@angular/core";
import type {
  AgentChatAttachment,
  AgentChatConfiguration,
  AgentChatModelSelection,
  AgentChatRunDescriptor,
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
  /** Starts a turn with the text. */
  send(
    message: string,
    attachments?: AgentChatAttachment[],
    knowledgeSourceIds?: string[],
    modelSelection?: AgentChatModelSelection,
  ): Promise<void>;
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

/** Binds {@link HarnessChatEngine} for {@link WorkspaceService}. */
export const HARNESS_CHAT_ENGINE = new InjectionToken<HarnessChatEngine>("HARNESS_CHAT_ENGINE");
