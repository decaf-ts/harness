import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { HarnessError } from "../errors";

/**
 * @description Roles understood by the harness LLM message vocabulary
 * @summary Mirrors the upstream DeepSeek harness message roles. The LLM adapter
 * layer (SAA-1758) refines the wire types; the session log only needs the
 * message identity, role, and content to project durable history.
 * @typedef LlmRole
 * @category Session
 */
export type LlmRole = "system" | "developer" | "user" | "assistant" | "tool";

/**
 * @description Content carried by an LLM message
 * @summary Either a plain string or the provider content-block array.
 * @typedef LlmContent
 * @category Session
 */
export type LlmContent = string | Array<Record<string, any>>;

/**
 * @description Minimal LLM message projected from the session log
 * @summary Reproduces the identity/role/content contract of the upstream
 * `Message` type without binding the core session log to a provider adapter.
 * Additional provider fields (tool calls, usage, reasoning) travel in the
 * index signature.
 * @interface LlmMessage
 * @category Session
 */
export interface LlmMessage {
  id: string;
  role: LlmRole;
  content: LlmContent;
  [key: string]: any;
}

/**
 * @description Message field holding what a provider needs to take its own answer back
 * @summary Signed or encrypted reasoning, kept with the assistant message in the durable log.
 * It is opaque, tagged by the adapter with provider id, format and model, and it never leaves
 * the harness: {@link withoutProviderReplay} removes it from everything that goes out.
 * @const PROVIDER_REPLAY_FIELD
 * @category Session
 */
export const PROVIDER_REPLAY_FIELD = "providerReplay";

/**
 * @description Copy of a value with every {@link PROVIDER_REPLAY_FIELD} removed
 * @summary Looks through arrays and plain or model objects. A value without the field is
 * returned as it is, the same reference; the input is never changed.
 * @param {T} value - an event, a payload, a request or a message.
 * @return {T} the value without the field.
 * @function withoutProviderReplay
 * @category Session
 */
export function withoutProviderReplay<T>(value: T): T {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const items = value.map((item) => withoutProviderReplay(item));
    return items.some((item, index) => item !== value[index]) ? (items as T) : value;
  }
  const proto = Object.getPrototypeOf(value);
  const source = value as Record<string, unknown>;
  let changed = Object.prototype.hasOwnProperty.call(source, PROVIDER_REPLAY_FIELD);
  const entries: [string, unknown][] = [];
  for (const key of Object.keys(source)) {
    if (key === PROVIDER_REPLAY_FIELD) continue;
    const next = withoutProviderReplay(source[key]);
    if (next !== source[key]) changed = true;
    entries.push([key, next]);
  }
  if (!changed) return value;
  return Object.assign(Object.create(proto), Object.fromEntries(entries)) as T;
}

/**
 * @description Allowed lifecycle states for a harness session
 * @const SESSION_STATUSES
 * @category Session
 */
export const SESSION_STATUSES = ["active", "archived"] as const;

/**
 * @description Origins of a session whose turns another agent started and waits for
 * @summary Such a session never asks the user, and a stop of its parent stops it. A fork, a rewind and the
 * conversation of a schedule are on their own.
 * @const DELEGATED_SESSION_ORIGINS
 * @category Session
 */
export const DELEGATED_SESSION_ORIGINS: ReadonlySet<string> = new Set([
  "subagent",
  "agentic",
  "workflow",
]);

/**
 * @description Lifecycle state of a harness session
 * @typedef SessionStatus
 * @category Session
 */
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/**
 * @description What makes a conversation the one of the lead of a team
 * @summary The team whose root is the agent of the conversation, and whether each
 * code task gets its own folder. A fork does not copy it; a rewind does, because it is
 * the same conversation going on.
 * @interface SessionOrchestration
 * @category Session
 */
export interface SessionOrchestration {
  /** Team (`AgentHierarchy`) whose root is the agent of the conversation. */
  teamId: string;
  /** Whether each code task gets its own folder. */
  worktrees: boolean;
}

/**
 * @description What makes a conversation a room
 * @summary A conversation of the person with several agents: each one answers in turn, reads what
 * was said before and may call another of the room. A fork and a rewind both copy it.
 * @interface SessionRoom
 * @category Session
 */
export interface SessionRoom {
  /** Agents of the room, in the order they entered; up to 12. */
  members: string[];
  /** The one that answers when nobody is named; absent is the first of `members`. */
  lead?: string;
}

/**
 * @description Title of a room until the first message names its text
 * @const ROOM_DEFAULT_TITLE
 * @category Session
 */
export const ROOM_DEFAULT_TITLE = "New room";

/**
 * @description A durable harness session
 * @summary Persisted through the decaf model stack and renderable by
 * for-angular. The primary key is the session id; the log itself lives in
 * {@link SessionEvent}.
 * @class Session
 * @category Session
 * @example
 * ```typescript
 * const session = new Session({
 *   sessionId: "3f0c…",
 *   title: "First conversation",
 *   model: "deepseek-chat",
 *   status: "active",
 * });
 * ```
 */
@table("harness_sessions")
@uimodel("div", { class: "dcf-session" })
@model()
export class Session extends Model {
  constructor(data?: ModelArg<Session>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.session.id.label",
    hidden: true,
  })
  sessionId!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.session.title.label",
    placeholder: "harness.session.title.placeholder",
  })
  title!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.session.createdAt.label",
    type: "datetime",
  })
  createdAt!: Date;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.session.updatedAt.label",
    type: "datetime",
  })
  updatedAt!: Date;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.session.model.label",
    placeholder: "harness.session.model.placeholder",
  })
  model!: string;

  /**
   * Provider id the session's model runs on. Sessions created from the
   * persisted default record both fields so a turn can select the same
   * provider after a restart.
   */
  @prop()
  provider?: string;

  /** Reasoning effort of the last message; unset keeps the provider's default. */
  @prop()
  reasoningEffort?: string;

  /**
   * Context project for the session, when the session belongs to one.
   * A session is scoped to a project, a workspace, or nothing.
   */
  @prop()
  @column()
  projectId?: string;

  /**
   * Context workspace for the session, when the session belongs to one.
   * Mutually exclusive with {@link projectId}.
   */
  @prop()
  @column()
  workspaceId?: string;

  /**
   * Session-specific settings. Persisted only when the session actually has
   * settings; a normal session leaves this unset.
   */
  @prop()
  settings?: Record<string, any>;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.session.status.label",
  })
  status!: SessionStatus;

  /**
   * Source session this session was forked from, when it is a child.
   */
  @prop()
  parentSessionId?: string;

  /**
   * How the session was created; a normal session is unset, while a fork uses
   * `"fork"` and a rewind uses `"rewind"`.
   */
  @prop()
  origin?: string;

  /**
   * Number of events copied from the parent before the child's live writes;
   * also the `seq` of the child's `session/end-seed` boundary.
   */
  @prop()
  inheritedEventCount?: number;

  /**
   * True when a remote device opened the conversation. Such a conversation,
   * and every child it has, stays at the highest mode a device may use.
   */
  @prop()
  deviceOrigin?: boolean;

  /**
   * Agent profile whose conversation this is, when one owns it. Written when
   * the conversation is created and never changed; every later turn asks
   * `AgentProfileService.runtimeOfSession` for its text, model, tools, skills, mode
   * and limits.
   */
  @prop()
  agentProfileId?: string;

  /**
   * Agent revision this conversation runs on: a published one, or, below zero, the
   * content an agent never published had. Fixed for a run; a main conversation
   * takes the present one at each message of the person. Absent means the draft.
   */
  @prop()
  agentRevision?: number;

  /** Task whose agent works in this conversation */
  @prop()
  @column()
  taskId?: string;

  /** Team whose lead this conversation is, when it is an orchestration. */
  @prop()
  orchestration?: SessionOrchestration;

  /** The one conversation of its agent with the person in this workspace. */
  @prop()
  agentMain?: boolean;

  /** What makes this conversation a room, when it is one. */
  @prop()
  room?: SessionRoom;
}

/**
 * @description A single durable, append-only session event
 * @summary The log's atomic record. `id` is `${sessionId}:${seq}` so events are
 * globally addressable while remaining ordered per session. Events are never
 * updated or deleted; readers fold them into transcripts.
 * @class SessionEvent
 * @category Session
 * @example
 * ```typescript
 * const event = new SessionEvent({
 *   id: `${sessionId}:0`,
 *   sessionId,
 *   seq: 0,
 *   type: "user/message",
 *   payload: message,
 *   ts: Date.now(),
 * });
 * ```
 */
@table("harness_session_events")
@uimodel("div", { class: "dcf-session-event" })
@model()
export class SessionEvent extends Model {
  constructor(data?: ModelArg<SessionEvent>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.sessionEvent.id.label",
    hidden: true,
  })
  id!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.sessionEvent.sessionId.label",
  })
  sessionId!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.sessionEvent.seq.label",
  })
  seq!: number;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.sessionEvent.type.label",
  })
  type!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.sessionEvent.payload.label",
  })
  payload!: Record<string, any>;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.sessionEvent.ts.label",
    type: "datetime",
  })
  ts!: number;
}

/**
 * @description Definition of one session event type
 * @summary The event-type registry is open: plugins register new types at load
 * time, and a definition may declare that its events derive an LLM message.
 * @interface SessionEventTypeDefinition
 * @category Session
 */
export interface SessionEventTypeDefinition {
  type: string;
  description?: string;
  messageRole?: LlmRole;
  /**
   * Where the message object lives in the event payload.
   * `null` means the payload itself is the message; the default is `message`.
   */
  messageField?: string | null;
}

const BUILTIN_SESSION_EVENT_TYPES: SessionEventTypeDefinition[] = [
  {
    type: "session/created",
    description: "A session row was created",
  },
  {
    type: "session/updated",
    description: "A session row changed",
  },
  {
    type: "turn/start",
    description: "A model turn started",
  },
  {
    type: "turn/end",
    description: "A model turn ended",
  },
  {
    type: "step/start",
    description: "A turn step started",
  },
  {
    type: "step/end",
    description: "A turn step ended",
  },
  {
    type: "user/message",
    description: "A user message entered the transcript",
    messageRole: "user",
    messageField: null,
  },
  {
    type: "system/message",
    description: "A system message entered the transcript",
    messageRole: "system",
    messageField: "message",
  },
  {
    type: "developer/message",
    description: "A developer message entered the transcript",
    messageRole: "developer",
    messageField: "message",
  },
  {
    type: "assistant/message",
    description: "An assistant message entered the transcript",
    messageRole: "assistant",
    messageField: "message",
  },
  {
    type: "tool/call",
    description: "The model requested a tool call",
  },
  {
    type: "tool/result",
    description: "A tool call produced its transcript message",
    messageRole: "tool",
    messageField: "message",
  },
  {
    type: "request/header",
    description: "The request epoch header snapshot",
  },
  {
    type: "request/context",
    description: "The resolved request route metadata",
  },
  {
    type: "session/end-seed",
    description:
      "Marks the end of a session's inherited seed prefix and the start of its live writes",
  },
  {
    type: "session/rewind",
    description: "A session was rewound into a new forked session",
  },
  {
    type: "skills/catalog-update",
    description: "The available skill catalog changed mid-session",
    messageRole: "user",
    messageField: "message",
  },
];

/**
 * @description Open registry of session event types
 * @summary Mirrors the upstream `SessionEventMap`: built-in types are seeded at
 * construction and plugins extend the registry through {@link register}, which
 * returns a reversible disposer. Projection for derivation is driven by the
 * definition, so a plugin can make its own event type message-producing.
 * @class SessionEventTypeRegistry
 * @category Session
 */
export class SessionEventTypeRegistry {
  private readonly types = new Map<string, SessionEventTypeDefinition>();

  constructor(
    definitions: SessionEventTypeDefinition[] = BUILTIN_SESSION_EVENT_TYPES
  ) {
    for (const definition of definitions) {
      this.register(definition);
    }
  }

  /**
   * @description Register (or replace) a session event type
   * @param {SessionEventTypeDefinition} definition - the type definition.
   * @return {function(): void} a disposer that removes only this definition.
   * @method
   * @memberOf SessionEventTypeRegistry
   */
  register(definition: SessionEventTypeDefinition): () => void {
    if (!definition?.type) {
      throw new HarnessError(
        "A session event type definition requires a non-empty type"
      );
    }
    const previous = this.types.get(definition.type);
    this.types.set(definition.type, { ...definition });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (previous) {
        this.types.set(definition.type, previous);
      } else if (this.types.get(definition.type)?.type === definition.type) {
        this.types.delete(definition.type);
      }
    };
  }

  /**
   * @description Resolve a registered event type
   * @param {string} type - the event type name.
   * @return {SessionEventTypeDefinition | undefined} the definition, if known.
   * @method
   * @memberOf SessionEventTypeRegistry
   */
  get(type: string): SessionEventTypeDefinition | undefined {
    return this.types.get(type);
  }

  /**
   * @description Whether an event type is registered
   * @param {string} type - the event type name.
   * @return {boolean} true when the type is known.
   * @method
   * @memberOf SessionEventTypeRegistry
   */
  has(type: string): boolean {
    return this.types.has(type);
  }

  /**
   * @description Snapshot the registered event types
   * @return {SessionEventTypeDefinition[]} every registered definition.
   * @method
   * @memberOf SessionEventTypeRegistry
   */
  list(): SessionEventTypeDefinition[] {
    return [...this.types.values()];
  }
}

/**
 * @description Process-wide session event type registry
 * @summary Plugins import this singleton to extend the event vocabulary; tests
 * may construct an isolated {@link SessionEventTypeRegistry}.
 * @const sessionEventTypes
 * @category Session
 */
export const sessionEventTypes = new SessionEventTypeRegistry();

/**
 * @description Whether a message content value is empty
 * @summary Empty system/developer/assistant messages host step metadata (such
 * as a max-tokens usage) but must not enter the provider transcript.
 * @param {LlmContent | undefined} content - the content to inspect.
 * @return {boolean} true when the content carries no visible payload.
 * @function isEmptyContent
 * @category Session
 */
export function isEmptyContent(content: LlmContent | undefined): boolean {
  if (content === undefined || content === null) return true;
  if (typeof content === "string") return content.trim().length === 0;
  return Array.isArray(content) && content.length === 0;
}

/**
 * @description Coerce an unknown payload into an {@link LlmMessage}
 * @summary Validates only the invariant the log needs to replay history: a
 * non-empty identity and content, plus a role (falling back to the role
 * declared by the event type).
 * @param {unknown} value - the candidate message object.
 * @param {LlmRole} [fallbackRole] - role used when the message omits one.
 * @return {LlmMessage | null} the message, or null when the payload is not one.
 * @function asLlmMessage
 * @category Session
 */
export function asLlmMessage(
  value: unknown,
  fallbackRole?: LlmRole
): LlmMessage | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, any>;
  if (typeof record["id"] !== "string" || record["id"].length === 0)
    return null;
  if (record["content"] === undefined) return null;
  const role =
    typeof record["role"] === "string" ? record["role"] : fallbackRole;
  if (!role) return null;
  return { ...record, role: role as LlmRole } as LlmMessage;
}

/**
 * @description Project one durable session event into an LLM message
 * @summary Mirrors the upstream `deriveMessages` projection: `user/message`
 * carries the message directly, `system`/`developer`/`assistant` carry it under
 * `payload.message` and empty content is skipped, and `tool/result` carries its
 * transcript message under `payload.message`. Every other event type is trace
 * data and derives nothing, unless a plugin registers it as message-producing
 * in {@link sessionEventTypes}.
 * @param {SessionEvent} event - the durable event to project.
 * @return {LlmMessage | null} the derived message, or null.
 * @function deriveMessageFromEvent
 * @category Session
 */
export function deriveMessageFromEvent(
  event: Pick<SessionEvent, "type" | "payload" | "seq">
): LlmMessage | null {
  const definition = sessionEventTypes.get(event.type);
  if (!definition?.messageRole) return null;

  const payload = event.payload as Record<string, any> | undefined;
  const field =
    definition.messageField === undefined ? "message" : definition.messageField;
  const candidate =
    field === null ? payload : payload ? payload[field] : undefined;
  const message = asLlmMessage(candidate, definition.messageRole);
  if (!message) return null;
  if (definition.messageRole !== "user" && isEmptyContent(message.content)) {
    return null;
  }
  return message;
}
