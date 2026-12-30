import type { LlmMessage } from "../../../shared/session/models";
import type { LlmProvider } from "../llm/LlmService";
import { HarnessError } from "../../../shared/errors";

/**
 * @description Lifecycle states an {@link Agent} can occupy
 * @summary `idle` is the resting state, `running` is set at the start of a turn,
 * `stopped` records a cancelled turn, and `error` records a failed turn whose
 * message is kept in {@link Agent.lastError}.
 * @typedef AgentStatus
 * @category Agent
 */
export type AgentStatus = "idle" | "running" | "stopped" | "error";

/**
 * @description Provider/model pair an agent is configured to use
 * @summary The optional `provider` lets a caller pin the LLM provider, while a
 * bare `model` id is resolved against whichever provider the
 * {@link AgentLoopService} ends up using.
 * @interface AgentModelSelection
 * @category Agent
 */
export interface AgentModelSelection {
  /**
   * @description Optional provider selector for this model
   * @type {LlmProvider | string}
   */
  provider?: LlmProvider | string;
  /**
   * @description Provider-specific model identifier
   * @type {string}
   */
  model: string;
}

/**
 * @description Input accepted by {@link Agent.enqueue}
 * @summary Either raw content or a pre-built user message. When `message` is
 * supplied it wins and `content` is ignored; otherwise the entry is built from
 * `id` (or a generated id) and `content`.
 * @interface AgentInput
 * @category Agent
 */
export interface AgentInput {
  /**
   * @description Optional identity for the generated user message
   * @type {string}
   */
  id?: string;
  /**
   * @description Raw text content for the user message
   * @type {string}
   */
  content: string;
  /**
   * @description Pre-built user message; takes precedence over `content`
   * @type {LlmMessage}
   */
  message?: LlmMessage;
}

/**
 * @description One queued item in an agent's inbox
 * @summary Pairs the user message with the identity used for ordering and the
 * wall-clock time at which it was accepted.
 * @interface AgentInboxEntry
 * @category Agent
 */
export interface AgentInboxEntry {
  /**
   * @description Entry identity; always the message id
   * @type {string}
   */
  id: string;
  /**
   * @description The queued user message
   * @type {LlmMessage}
   */
  message: LlmMessage;
  /**
   * @description Acceptance time in milliseconds since the Unix epoch
   * @type {number}
   */
  receivedAt: number;
}

/**
 * @description Construction options for an {@link Agent}
 * @summary `sessionId` scopes the agent and is required. When `id` is omitted
 * the agent derives `agent-<sessionId>`.
 * @interface AgentOptions
 * @category Agent
 */
export interface AgentOptions {
  /**
   * @description Optional explicit agent identity
   * @type {string}
   */
  id?: string;
  /**
   * @description Session the agent belongs to
   * @type {string}
   */
  sessionId: string;
  /**
   * @description Optional provider/model selection snapshot
   * @type {AgentModelSelection}
   */
  model?: AgentModelSelection;
  /**
   * @description Optional default selection used when no explicit model is set
   * @summary This is the per-agent default-model metadata. Resolution order is
   * owned by `AgentDefaultModelRegistry`; the agent only carries the value.
   * @type {AgentModelSelection}
   */
  defaultModel?: AgentModelSelection;
}

/**
 * @description Non-persisted agent identity, inbox, and lifecycle state
 * @summary Holds the FIFO input queue and status snapshot for one session. The
 * agent performs no I/O and is not persisted; durable history lives in the
 * session log owned by {@link AgentLoopService}.
 * @class Agent
 * @category Agent
 * @example
 * ```typescript
 * const agent = new Agent({ sessionId: "session-1" });
 * agent.enqueue("hello");
 * const entry = agent.dequeue();
 * ```
 */
export class Agent {
  /**
   * @description Agent identity; explicit or derived as `agent-<sessionId>`
   * @type {string}
   * @readonly
   */
  readonly id: string;
  /**
   * @description Session this agent belongs to
   * @type {string}
   * @readonly
   */
  readonly sessionId: string;
  /**
   * @description FIFO queue of accepted inputs, oldest first
   * @type {Array<AgentInboxEntry>}
   * @readonly
   */
  readonly inbox: AgentInboxEntry[] = [];
  /**
   * @description Current lifecycle state; starts as `idle`
   * @type {AgentStatus}
   */
  status: AgentStatus = "idle";
  /**
   * @description Provider/model selection currently bound to the agent
   * @type {AgentModelSelection}
   */
  model?: AgentModelSelection;
  /**
   * @description Per-agent default selection used when {@link Agent.model} is absent
   * @type {AgentModelSelection}
   */
  defaultModel?: AgentModelSelection;
  /**
   * @description Message of the last failure, set only while `status` is `error`
   * @type {string}
   */
  lastError?: string;

  /**
   * @description Create an agent for a session
   * @param {AgentOptions} options - identity, session, and optional model.
   * @throws {HarnessError} when `options.sessionId` is missing or empty.
   */
  constructor(options: AgentOptions) {
    if (!options?.sessionId) {
      throw new HarnessError("An agent requires a session id");
    }
    this.id = options.id ?? `agent-${options.sessionId}`;
    this.sessionId = options.sessionId;
    this.model = options.model;
    this.defaultModel = options.defaultModel;
  }

  /**
   * @description The selection to use when no explicit model is bound
   * @summary Returns the agent's explicit {@link Agent.model} when present,
   * otherwise the per-agent {@link Agent.defaultModel}. Callers resolve global
   * defaults and provider fallbacks through `AgentDefaultModelRegistry`.
   * @return {AgentModelSelection | undefined} the effective agent-level selection.
   * @method
   */
  get effectiveModel(): AgentModelSelection | undefined {
    return this.model ?? this.defaultModel;
  }

  /**
   * @description Append input to the agent inbox
   * @summary Wraps a string as a generated user message, or reuses a supplied
   * message and its id. The entry is pushed onto {@link Agent.inbox} and its
   * acceptance time is recorded in milliseconds since the Unix epoch.
   * @param {string | AgentInput} input - raw content or a pre-built message.
   * @return {AgentInboxEntry} the accepted entry.
   * @throws {HarnessError} when no string content can be resolved.
   * @method
   */
  enqueue(input: string | AgentInput): AgentInboxEntry {
    const content = typeof input === "string" ? input : input?.content;
    if (typeof content !== "string") {
      throw new HarnessError("Agent input content must be a string");
    }
    const message =
      typeof input === "string"
        ? {
            id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
            role: "user" as const,
            content,
          }
        : input.message ?? {
            id: input.id ?? `user-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
            role: "user" as const,
            content,
          };
    const entry: AgentInboxEntry = {
      id: message.id,
      message,
      receivedAt: Date.now(),
    };
    this.inbox.push(entry);
    return entry;
  }

  /**
   * @description Remove and return the oldest inbox entry
   * @return {AgentInboxEntry | undefined} the next entry, or undefined when empty.
   * @method
   */
  dequeue(): AgentInboxEntry | undefined {
    return this.inbox.shift();
  }

  /**
   * @description Number of entries waiting in the inbox
   * @return {number} the current inbox depth.
   */
  get pending(): number {
    return this.inbox.length;
  }

  /**
   * @description Update the lifecycle state and failure message
   * @summary Setting `error` stores `error` (or `"agent failed"` when omitted)
   * in {@link Agent.lastError}; every other status clears it.
   * @param {AgentStatus} status - the new state.
   * @param {string} [error] - failure message used only for the `error` state.
   * @return {void}
   * @method
   */
  setStatus(status: AgentStatus, error?: string): void {
    this.status = status;
    this.lastError = status === "error" ? error ?? "agent failed" : undefined;
  }
}
