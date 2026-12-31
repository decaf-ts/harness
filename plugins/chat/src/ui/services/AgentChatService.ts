/**
 * @module harness-chat/ui/services/AgentChatService
 * @summary Component-provided service driving the agent chat conversation on
 * the @ai-sdk Angular `Chat` state machine (slice U3 of SAA-836, SAA-1844).
 * @description The @ai-sdk `Chat` owns messages, streaming status, tool parts
 * and approvals from the transport seam onward; this service:
 *
 * - projects `Chat.messages` (`UIMessage` envelopes) into the
 *   {@link AgentChatMessageView} read model the existing `chat-*` components
 *   render, preserving the public signal surface;
 * - re-exposes `Chat.status` as `running`, `Chat.error` as `error`, and keeps
 *   the decaf-owned telemetry / structured-object / backend-availability state
 *   fed through the transport's side channel;
 * - derives host actions (`send`, `replay`, `cancel`, `editMessage`,
 *   `removeMessage`, `setVote`, `reset`) from the SDK API.
 *
 * The SDK state machine owns the placeholder / double-terminal bookkeeping the
 * old envelope fold used to do; decaf domain state (telemetry, structured
 * objects, artifacts, demo side-channels, availability tri-state) stays decaf.
 *
 * `userId` resolution: an explicitly configured `userId` wins; otherwise the
 * service falls back to `getOnWindow('loggedUser')` and sends `null` when no
 * user is logged in.
 */
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { Chat } from '@ai-sdk/angular';
import { getOnWindow } from '@decaf-ts/for-angular';
import { GraphBackendUnavailableError } from '@decaf-ts/for-angular/diagrams';
import { HarnessError } from '@decaf-ts/harness/shared';
import { AGENT_CHAT_SESSION_PREFIX, AGENT_CHAT_TRANSPORT } from '../tokens/agent-chat.tokens';
import { AgentChatLegacyChatTransportAdapter } from './AgentChatLegacyChatTransportAdapter';
import type { AgentChatTransportBody } from './GraphRunAgentChatTransport';
import type {
  AgentChatAttachment,
  AgentChatStagedAttachment,
  AgentChatCommandData,
  AgentChatConfiguration,
  AgentChatMessagePart,
  AgentChatMessageView,
  AgentChatModelSelection,
  AgentChatRole,
  AgentChatRoundtripTelemetry,
  AgentChatRunDescriptor,
  AgentChatSdkTransport,
  AgentChatSendOutcome,
  AgentChatSideChannelHandlers,
  AgentChatStructuredObjectView,
  AgentChatTransport,
  AgentChatUIMessage,
  AgentChatUIMessageMetadata,
  AgentChatVote,
} from '../../shared/types';

/** Module-level counter backing generated session ids and fallbacks. */
let agentChatMessageSequence = 0;

/** Lifecycle statuses after which the run is no longer active. */
const TERMINAL_ROUNDTRIP_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);

/**
 * @description Error (409) raised when the conversation of a send is deleted while its upload is on its way
 * @summary Nothing is sent and the caller gives the text back to the composer.
 * @class AgentChatConversationGoneError
 * @category Errors
 */
export class AgentChatConversationGoneError extends HarnessError {
  constructor() {
    super('The conversation was deleted while the message was on its way', 'AgentChatConversationGoneError', 409);
  }
}

/**
 * Conversation state service provided per `ngx-decaf-harness-chat` instance
 * (see the component's `providers`). Configure it with
 * {@link configure} during `ngOnInit`, then drive it with {@link send},
 * {@link replay}, {@link cancel}, and {@link reset}.
 *
 * @example
 * ```ts
 * const chat = inject(AgentChatService);
 * chat.configure({ workflowId: "wf-agent-demo" });
 * await chat.send("Summarize Q3 revenue", [], ["kb-handbook"]);
 * effect(() => console.log(chat.messages(), chat.roundtrips()));
 * ```
 */
@Injectable()
export class AgentChatService {
  /** Component-provided configuration merged over defaults on every {@link configure} call. */
  private configuration: {
    workflow?: unknown;
    workflowId?: string | null;
    sessionId?: string | null;
    userId?: string | null;
  } = {};

  /** Lazily generated session id when none is configured. */
  private generatedSessionId?: string;

  /** Injected transport (default {@link GraphRunAgentChatTransport}; override point for custom peers). */
  private readonly injectedTransport = inject<AgentChatTransport>(AGENT_CHAT_TRANSPORT);

  /** SDK transport seam: the injected transport when it is already a `ChatTransport`, otherwise a bridge. */
  private readonly transport: AgentChatSdkTransport = isSdkTransport(this.injectedTransport)
    ? this.injectedTransport
    : new AgentChatLegacyChatTransportAdapter(this.injectedTransport);

  /** Decaf side-channel of the present chat, fed by the transport alongside the chunk stream. */
  private sideChannel!: AgentChatSideChannelHandlers;

  /** The present chat; {@link detach} replaces it, so a run left behind never writes on screen. */
  private readonly chatState = signal(this.createChat());

  /** @ai-sdk Angular chat state machine — the message/streaming/tool-approval owner. */
  private get chat(): Chat<AgentChatUIMessage> {
    return this.chatState();
  }

  /** Transcript messages projected from the SDK `UIMessage` list. */
  readonly messages = computed<AgentChatMessageView[]>(() => agentChatMessagesFromUI(this.chat.messages));
  /** Per-run telemetry rows rendered by the telemetry strip (decaf-owned). */
  readonly roundtrips = signal<AgentChatRoundtripTelemetry[]>([]);
  /** Latest structured object extracted from a run, or `null` (decaf-owned). */
  readonly structuredObject = signal<AgentChatStructuredObjectView | null>(null);
  /** `true` while a send/replay is in flight (SDK status submitted/streaming). */
  readonly running = computed(() => {
    const status = this.chat.status;
    return status === 'submitted' || status === 'streaming';
  });
  /** `true` from the click on Stop until the backend confirms that the run ended. */
  readonly stopping = signal(false);
  /** Run id of the in-flight roundtrip, or `null`. */
  readonly activeRunId = signal<string | null>(null);
  /** Last surfaced error text, or `null`. */
  readonly error = signal<string | null>(null);
  /** Tri-state backend availability: `null` unknown, `false` after a {@link GraphBackendUnavailableError}. */
  readonly backendAvailable = signal<boolean | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.transport.detach?.());
    effect(() => {
      const message = this.chat.error?.message;
      if (message) this.error.set(message);
    });
  }

  /**
   * Merges component-provided configuration (workflow document/id, session id,
   * user id override) over the current configuration; called on `ngOnInit`.
   *
   * @param {AgentChatConfiguration} configuration - Component configuration; an inline `workflow` document is also accepted.
   * @returns Nothing.
   */
  configure(configuration: AgentChatConfiguration & { workflow?: unknown }): void {
    this.configuration = { ...this.configuration, ...configuration };
  }

  /**
   * @description The SDK conversation, to show a durable transcript
   * @summary Writing `messages` replaces what is on screen.
   * @return {Chat<AgentChatUIMessage>}
   */
  transcript(): Chat<AgentChatUIMessage> {
    return this.chat;
  }

  /** Conversations deleted while a send was still on its way. */
  private readonly forgottenSessions = new Set<string>();
  /** `true`: send reports stored/refused through its outcome argument. */
  readonly tracksSendOutcome = true;

  /** Marks a conversation as deleted; sends still uploading for it are dropped. */
  forgetSession(sessionId: string): void {
    if (sessionId) this.forgottenSessions.add(sessionId);
  }

  /** `true` when the conversation was deleted. */
  isSessionGone(sessionId: string): boolean {
    return this.forgottenSessions.has(sessionId);
  }

  /** Creates a chat and its side channel; both go quiet once another chat takes its place. */
  private createChat(messages: AgentChatUIMessage[] = []): Chat<AgentChatUIMessage> {
    const chat: Chat<AgentChatUIMessage> = new Chat<AgentChatUIMessage>({
      id: this.sessionId,
      messages,
      transport: this.transport,
      onError: (error) => whenPresent(() => this.error.set(errorTextOf(error))),
    });
    const whenPresent = (apply: () => void): void => {
      if (this.chat === chat) apply();
    };
    this.sideChannel = {
      onTelemetry: (telemetry) => whenPresent(() => this.mergeTelemetry(telemetry)),
      onStructuredObject: (view) => whenPresent(() => this.structuredObject.set(view)),
      onError: (error) => whenPresent(() => this.surfaceStreamError(error)),
      onUserMessageStored: (messageId, durableId) => whenPresent(() => this.setDurableId(messageId, durableId)),
      onBackendAvailable: (available) => whenPresent(() => this.backendAvailable.set(available)),
    };
    return chat;
  }

  /** Active session id: the configured one, or a generated `agent-chat-<epoch>-<seq>`. */
  get sessionId(): string {
    const configured = this.configuration.sessionId;
    if (configured && configured.length > 0) return configured;
    if (!this.generatedSessionId) {
      this.generatedSessionId = `${AGENT_CHAT_SESSION_PREFIX}-${Date.now()}-${++agentChatMessageSequence}`;
    }
    return this.generatedSessionId;
  }

  /**
   * Sends a user message through the SDK chat. No-op when the message is blank
   * or a roundtrip is already running. Attachments whose bytes are still in the
   * browser are uploaded first, when the transport supports it; a failed upload
   * rejects without submitting anything, so the caller keeps the draft and its
   * attachments. Transport-level failures surface on `error` and flag backend
   * unavailability; the SDK state machine handles the streaming transcript.
   *
   * @param {string} message - Prompt text (trimmed before sending).
   * @param {AgentChatAttachment[]} [attachments] - Attachments staged for the message.
   * @param {string[]} [knowledgeSourceIds] - Knowledge-base ids selected for the message.
   * @param {AgentChatModelSelection} [modelSelection] - Optional model and reasoning choice for the run.
   * @returns Resolves when the send request has been handed to the SDK chat; rejects when an attachment upload fails.
   */
  /**
   * Upload every staged attachment that still holds browser bytes through the
   * configured transport. Attachments already carrying an `attachmentId` are
   * returned unchanged. Used before queueing a message so its queue entry keeps
   * the server reference and survives a reload.
   */
  async uploadAttachments(
    attachments: AgentChatStagedAttachment[]
  ): Promise<AgentChatStagedAttachment[]> {
    if (!attachments.some((attachment) => !attachment.attachmentId)) {
      return attachments;
    }
    if (!this.injectedTransport.uploadAttachments) return attachments;
    return this.injectedTransport.uploadAttachments(attachments);
  }

  async send(
    message: string,
    attachments: AgentChatAttachment[] = [],
    knowledgeSourceIds: string[] = [],
    modelSelection?: AgentChatModelSelection,
    outcome?: AgentChatSendOutcome
  ): Promise<void> {
    const text = message.trim();
    if ((!text && attachments.length === 0) || this.running()) return;
    // Read the conversation, chat, choice and attachments once, when the person sends.
    const sessionId = this.sessionId;
    const chat = this.chat;
    const sideChannel = this.sideChannel;
    const knowledge = [...knowledgeSourceIds];
    const selection = modelSelection ? { ...modelSelection } : undefined;
    const requested = attachments.map((attachment) => ({ ...attachment }));
    const createdAt = new Date().toISOString();
    if (this.forgottenSessions.has(sessionId)) throw new AgentChatConversationGoneError();
    let staged: AgentChatAttachment[] = requested;
    if (
      requested.some((attachment) => !attachment.attachmentId) &&
      this.injectedTransport.uploadAttachments
    ) {
      try {
        staged = await this.injectedTransport.uploadAttachments(requested);
        requested.forEach((attachment, index) => {
          const uploaded = staged[index];
          if (uploaded?.attachmentId) {
            attachment.attachmentId = uploaded.attachmentId;
            const original = attachments[index];
            if (original) original.attachmentId = uploaded.attachmentId;
          }
        });
      } catch (err) {
        if (chat === this.chat) this.error.set(errorTextOf(err));
        outcome?.onRefused?.(err);
        throw err;
      }
      if (this.forgottenSessions.has(sessionId)) {
        const gone = new AgentChatConversationGoneError();
        outcome?.onRefused?.(gone);
        throw gone;
      }
      if (chat.status === 'submitted' || chat.status === 'streaming') return;
    }
    const metadata: AgentChatUIMessageMetadata = {
      attachments: staged,
      knowledgeSourceIds: knowledge,
      sessionId,
      createdAt,
    };
    if (chat === this.chat) {
      this.error.set(null);
      chat.clearError();
    }
    let settled = false;
    let refusedBefore = false;
    const stored = (): void => {
      if (settled) return;
      settled = true;
      outcome?.onStored?.();
    };
    const refused = (err?: unknown): void => {
      if (settled) return;
      settled = true;
      refusedBefore = true;
      outcome?.onRefused?.(err);
    };
    const sendSideChannel: AgentChatSideChannelHandlers = {
      ...sideChannel,
      onUserMessageStored: (messageId, durableId) => {
        sideChannel.onUserMessageStored?.(messageId, durableId);
        stored();
      },
      onError: (error) => {
        if (!refusedBefore) sideChannel.onError?.(error);
        refused(error);
      },
    };
    void chat
      .sendMessage(
        { text, metadata },
        {
          body: this.requestBody(staged, knowledge, undefined, selection, sessionId),
          metadata: { sideChannel: sendSideChannel },
        }
      )
      .then(
        () => stored(),
        (err) => {
          if (chat === this.chat && !refusedBefore) this.surfaceStreamError(err);
          refused(err);
        }
      );
  }

  /**
   * Replays a previously created run through `Chat.resumeStream` (the
   * transport's `reconnectToStream` + `resumeStreamIsReplay` path). No-op while
   * another roundtrip is running.
   *
   * @param {AgentChatRunDescriptor} descriptor - Run id and event URL to replay.
   * @returns Resolves when the resume request has been handed to the SDK chat.
   */
  async replay(descriptor: AgentChatRunDescriptor): Promise<void> {
    if (this.running()) return;
    this.error.set(null);
    this.chat.clearError();
    void this.chat
      .resumeStream({
        body: this.requestBody([], [], descriptor),
        metadata: { sideChannel: this.sideChannel },
      })
      .catch((err) => this.surfaceStreamError(err));
  }

  /**
   * Stops the active run. It is shown as running, with {@link stopping}, until the backend confirms; when it does
   * not, the reason is on {@link error} and the run goes on. A transport that cannot ask only aborts its stream.
   * A second call meanwhile does nothing.
   *
   * @returns Resolves once the run ended, was left, or could not be stopped.
   */
  async cancel(): Promise<void> {
    if (this.stopping()) return;
    const chat = this.chat;
    if (this.running() && this.transport.stop) {
      this.stopping.set(true);
      this.error.set(null);
      try {
        // What the end of the run wrote reaches the chat in the next turn.
        if (await this.transport.stop()) await new Promise((resolve) => setTimeout(resolve));
      } catch {
        if (this.chat === chat) {
          this.stopping.set(false);
          this.error.set('harness.workspace.chat.error.stop_unconfirmed');
        }
        return;
      }
      if (this.chat !== chat) return;
      this.stopping.set(false);
    }
    if (this.running()) this.markCancelled();
    try {
      await this.chat.stop();
    } catch (err) {
      this.error.set(errorTextOf(err));
    }
  }

  /**
   * Replaces an already-sent user message: trailing messages after the edited
   * one (including the original entry) are dropped and the replacement text is
   * re-sent, preserving the original attachments and knowledge selections.
   * No-op for non-user or unknown messages, blank text, or while running.
   *
   * @param {string} messageId - Id of the user message being edited.
   * @param {string} newText - Replacement prompt text.
   * @returns Resolves when the replacement send request has been handed to the SDK chat.
   */
  async editMessage(messageId: string, newText: string): Promise<void> {
    if (this.running()) return;
    const messages = this.chat.messages;
    const index = messages.findIndex((message) => message.id === messageId);
    if (index < 0) return;
    const target = messages[index];
    if (target.role !== 'user') return;
    const text = newText.trim();
    if (!text) return;
    const metadata = target.metadata ?? {};
    this.chat.messages = messages.slice(0, index);
    await this.send(text, metadata.attachments ?? [], metadata.knowledgeSourceIds ?? []);
  }

  /** Removes one message from the local transcript (no backend call).
   *
   * @param {string} messageId - Id of the message to drop.
   * @returns Nothing.
   */
  removeMessage(messageId: string): void {
    const messages = this.chat.messages;
    if (!messages.some((message) => message.id === messageId)) return;
    this.chat.messages = messages.filter((message) => message.id !== messageId);
  }

  /** Records (or clears with `null`) the user's vote on a message.
   *
   * @param {string} messageId - Id of the message receiving the vote.
   * @param {AgentChatVote | null} vote - Vote to record, or `null` to clear it.
   * @returns Nothing.
   */
  setVote(messageId: string, vote: AgentChatVote | null): void {
    let changed = false;
    const messages = this.chat.messages.map((message) => {
      if (message.id !== messageId) return message;
      changed = true;
      return {
        ...message,
        metadata: {
          ...(message.metadata ?? {}),
          vote,
          editedAt: new Date().toISOString(),
        },
      };
    });
    if (!changed) return;
    this.chat.messages = messages;
  }

  /**
   * Leaves the run in flight without cancelling it in the backend; the transcript stays as it is.
   *
   * @returns Nothing.
   */
  detach(): void {
    this.stopping.set(false);
    this.transport.detach?.();
    this.chatState.set(this.createChat(this.chat.messages));
  }

  /** Clears all conversation state and the decaf-owned signals. A run in flight goes on in the backend.
   *
   * @returns Nothing.
   */
  reset(): void {
    this.detach();
    this.chat.messages = [];
    this.roundtrips.set([]);
    this.structuredObject.set(null);
    this.activeRunId.set(null);
    this.error.set(null);
  }

  /**
   * Marks the message that opened the run in flight as stopped by the user. The end of that turn may never
   * be read here, and the log then looks like a turn that failed.
   */
  private markCancelled(): void {
    const messages = this.chat.messages;
    const last = messages.filter((message) => !message.parts.some((part) => part.type === 'data-command')).at(-1);
    const inputId = last?.role === 'user' ? last.id : last?.metadata?.inputId;
    if (!inputId) return;
    this.chat.messages = messages.map((message) =>
      message.role === 'user' && (message.id === inputId || message.metadata?.durableId === inputId)
        ? { ...message, metadata: { ...(message.metadata ?? {}), cancelled: true } }
        : message
    );
  }

  /** Records the id the backend stored a message under; the message keeps its own id. */
  private setDurableId(messageId: string, durableId: string): void {
    const messages = this.chat.messages;
    if (!messages.some((message) => message.id === messageId)) return;
    this.chat.messages = messages.map((message) =>
      message.id === messageId ? { ...message, metadata: { ...(message.metadata ?? {}), durableId } } : message
    );
  }

  /** Merges a telemetry snapshot into the roundtrips signal and tracks the active run. */
  private mergeTelemetry(telemetry: AgentChatRoundtripTelemetry): void {
    const rows = this.roundtrips();
    const index = rows.findIndex((row) => row.runId === telemetry.runId);
    this.roundtrips.set(
      index >= 0 ? rows.map((row, position) => (position === index ? telemetry : row)) : [...rows, telemetry]
    );
    this.activeRunId.set(TERMINAL_ROUNDTRIP_STATUSES.has(telemetry.status) ? null : telemetry.runId);
  }

  /** Records a stream-level error on the `error` signal and availability tri-state. */
  private surfaceStreamError(err: unknown): void {
    this.error.set(errorTextOf(err));
    if (err instanceof GraphBackendUnavailableError) this.backendAvailable.set(false);
  }

  /** Decaf request body sent alongside the SDK chat request. */
  private requestBody(
    attachments: AgentChatAttachment[],
    knowledgeSourceIds: string[],
    descriptor?: AgentChatRunDescriptor,
    modelSelection?: AgentChatModelSelection,
    sessionId: string = this.sessionId
  ): AgentChatTransportBody {
    return {
      workflow: this.configuration.workflow,
      workflowId: this.configuration.workflowId ?? undefined,
      sessionId,
      userId: this.userId(),
      attachments,
      knowledgeSourceIds,
      ...(modelSelection ? { modelSelection } : {}),
      ...(descriptor ? { descriptor } : {}),
    };
  }

  /**
   * Resolves the user id sent with chat requests: the explicitly configured
   * `userId` wins (including `null` to force anonymous); otherwise the
   * `loggedUser` window value is used, falling back to `null`.
   */
  private userId(): string | null {
    const configured = this.configuration.userId;
    if (configured !== undefined) return configured;
    const logged = getOnWindow('loggedUser');
    return typeof logged === 'string' && logged.length > 0 ? logged : null;
  }
}

/** Detects a transport that already implements the @ai-sdk `ChatTransport` seam. */
function isSdkTransport(transport: AgentChatTransport | AgentChatSdkTransport): transport is AgentChatSdkTransport {
  return typeof (transport as AgentChatSdkTransport).sendMessages === 'function';
}

/** Extracts a displayable message from an unknown thrown value. */
function errorTextOf(err: unknown): string {
  if (err instanceof GraphBackendUnavailableError) return err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * @description Project SDK `UIMessage`s into the decaf transcript read model
 * @summary Maps the SDK messages the chat renders into {@link AgentChatMessageView}
 * rows: text and reasoning a failed model left behind when another answered are left out, error data parts become `error` rows, whose `parts` hold what the reply said before it failed, durable `data-command` parts
 * become `command` rows with a `command` part, and every other message is a
 * `user`, `system` or `assistant` row. Exported for hosts that keep their own
 * message store (the workspace transcript merge).
 * @param {AgentChatUIMessage[]} messages - SDK chat messages in display order.
 * @return {AgentChatMessageView[]} the projected transcript rows.
 * @function agentChatMessagesFromUI
 * @category Agent
 */
export function agentChatMessagesFromUI(messages: AgentChatUIMessage[]): AgentChatMessageView[] {
  return messages.map((source) => {
    const message = { ...source, parts: source.parts.filter((part) => !isDiscarded(part)) };
    const metadata = message.metadata ?? {};
    const errorPart = message.parts.find(
      (part): part is { type: 'data-error'; data: { message: string; name?: string } } => part.type === 'data-error'
    );
    const commandPart = message.parts.find(
      (part): part is { type: 'data-command'; data: AgentChatCommandData } => part.type === 'data-command'
    );
    const role: AgentChatRole =
      message.role === 'user'
        ? 'user'
        : message.role === 'system'
          ? 'system'
          : commandPart
            ? 'command'
            : errorPart
              ? 'error'
              : 'assistant';
    const text = message.parts
      .filter((part): part is { type: 'text'; text: string; state?: 'streaming' | 'done' } => part.type === 'text')
      .map((part) => part.text)
      .join('');
    const parts = role === 'assistant' || role === 'command' || role === 'error' ? projectParts(message.parts) : undefined;
    const streaming = message.parts.some(
      (part) => (part.type === 'text' || part.type === 'reasoning') && isBeingWritten(part)
    );
    return {
      id: message.id,
      ...(metadata.durableId ? { durableId: metadata.durableId } : {}),
      ...(metadata.inputId !== undefined ? { inputId: metadata.inputId } : {}),
      ...(metadata.cancelled ? { cancelled: true } : {}),
      ...(metadata.interrupted ? { interrupted: true } : {}),
      ...(metadata.trigger ? { trigger: metadata.trigger } : {}),
      ...(metadata.author ? { author: metadata.author } : {}),
      role,
      content: role === 'error' ? (errorPart?.data.message ?? '') : text,
      attachments: metadata.attachments ?? [],
      knowledgeSourceIds: metadata.knowledgeSourceIds ?? [],
      createdAt: metadata.createdAt ?? '',
      ...(metadata.runId ? { runId: metadata.runId } : {}),
      ...(parts && parts.length ? { parts } : {}),
      ...(streaming ? { streaming } : {}),
      ...(metadata.actions?.length ? { actions: metadata.actions } : {}),
      ...(metadata.vote !== undefined ? { vote: metadata.vote } : {}),
      ...(metadata.editedAt ? { editedAt: metadata.editedAt } : {}),
    };
  });
}

/** Whether a part is what a failed model wrote before another one answered from the start. */
function isDiscarded(part: { type: string }): boolean {
  const { providerMetadata } = part as { providerMetadata?: Record<string, Record<string, unknown>> };
  return providerMetadata?.['decaf']?.['discarded'] === true;
}

/** Whether a part is still growing; a replayed text that came whole never is. */
function isBeingWritten(part: { state?: unknown; providerMetadata?: Record<string, Record<string, unknown>> }): boolean {
  return part.state === 'streaming' && part.providerMetadata?.['decaf']?.['whole'] !== true;
}

/** Projects SDK message parts into decaf nested parts. */
function projectParts(parts: AgentChatUIMessage['parts']): AgentChatMessagePart[] {
  const projected: AgentChatMessagePart[] = [];
  parts.forEach((part, index) => {
    const record = part as unknown as Record<string, unknown>;
    switch (record['type']) {
      case 'text':
        projected.push({
          id: `text:${index}`,
          kind: 'text',
          text: typeof record['text'] === 'string' ? (record['text'] as string) : '',
          ...(isBeingWritten(record) ? { streaming: true } : {}),
        });
        break;
      case 'reasoning':
        projected.push({
          id:
            typeof record['id'] === 'string' && record['id'].length > 0
              ? (record['id'] as string)
              : `reasoning:${index}`,
          kind: 'reasoning',
          content: typeof record['text'] === 'string' ? (record['text'] as string) : '',
          ...(record['state'] === 'streaming' ? { streaming: true } : {}),
        });
        break;
      case 'custom':
        if (record['kind'] === 'decaf.code') {
          const provider = record['providerMetadata'] as { decaf?: Record<string, unknown> } | undefined;
          const decaf = provider?.decaf ?? {};
          projected.push({
            id: `code:${index}`,
            kind: 'code',
            code: typeof decaf['code'] === 'string' ? (decaf['code'] as string) : '',
            ...(typeof decaf['language'] === 'string' ? { language: decaf['language'] as string } : {}),
            ...(typeof decaf['filename'] === 'string' ? { filename: decaf['filename'] as string } : {}),
            ...(typeof decaf['title'] === 'string' ? { title: decaf['title'] as string } : {}),
          });
        }
        break;
      case 'data-command': {
        const data =
          record['data'] && typeof record['data'] === 'object'
            ? (record['data'] as Record<string, unknown>)
            : {};
        const name = typeof data['name'] === 'string' ? data['name'] : '';
        const status =
          data['status'] === 'running' || data['status'] === 'error'
            ? data['status']
            : 'success';
        projected.push({
          id:
            typeof data['commandId'] === 'string' && data['commandId'].length > 0
              ? `command:${data['commandId']}`
              : `command:${index}`,
          kind: 'command',
          name,
          status,
          ...(typeof data['rawInput'] === 'string'
            ? { rawInput: data['rawInput'] }
            : {}),
          ...(typeof data['text'] === 'string' ? { text: data['text'] } : {}),
          ...(data['linked'] &&
          typeof data['linked'] === 'object' &&
          typeof (data['linked'] as Record<string, unknown>)['type'] === 'string'
            ? {
                linked: {
                  type: (data['linked'] as Record<string, any>)['type'],
                  payload:
                    ((data['linked'] as Record<string, any>)['payload'] as Record<string, any>) ?? {},
                },
              }
            : {}),
        });
        break;
      }
      case 'file': {
        const url = typeof record['url'] === 'string' ? (record['url'] as string) : '';
        if (!url) break;
        projected.push({
          id: `file:${index}`,
          kind: 'attachment',
          attachment: {
            id: `file:${index}`,
            name: url.split('/').pop() ?? 'attachment',
            mime:
              typeof record['mediaType'] === 'string' ? (record['mediaType'] as string) : 'application/octet-stream',
            size: 0,
            url,
          },
        });
        break;
      }
      default:
        if (typeof record['type'] === 'string' && (record['type'] as string).startsWith('tool-')) {
          projected.push(projectToolPart(record, index));
        }
        break;
    }
  });
  return projected;
}

/** Projects an SDK tool part into a decaf tool part. */
function projectToolPart(record: Record<string, unknown>, index: number): AgentChatMessagePart {
  const state = typeof record['state'] === 'string' ? (record['state'] as string) : '';
  const status =
    state === 'output-available'
      ? 'succeeded'
      : state === 'output-error' || state === 'output-denied'
        ? 'failed'
        : state === 'input-streaming' || state === 'input-available'
          ? state === 'input-available'
            ? 'running'
            : 'queued'
          : 'running';
  const toolCallId = typeof record['toolCallId'] === 'string' ? (record['toolCallId'] as string) : `tool:${index}`;
  const typeName = (record['type'] as string).slice('tool-'.length);
  const toolName =
    typeof record['toolName'] === 'string' && (record['toolName'] as string).length > 0
      ? (record['toolName'] as string)
      : typeName;
  return {
    id: toolCallId,
    kind: 'tool',
    name: toolName,
    status,
    ...(record['input'] !== undefined ? { input: record['input'] } : {}),
    ...(record['output'] !== undefined ? { output: record['output'] } : {}),
    ...(typeof record['errorText'] === 'string' ? { error: record['errorText'] as string } : {}),
  };
}
