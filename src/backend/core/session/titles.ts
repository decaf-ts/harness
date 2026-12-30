import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  sessionEventTypes,
  type LlmContent,
  type SessionEvent,
} from "../../../shared/session/models";
import type { SessionLogService } from "./SessionLogService";

/**
 * Durable, log-only event type carrying the latest session title.
 * @const SESSION_TITLE_EVENT
 * @category Session
 */
export const SESSION_TITLE_EVENT = "session/title";

/**
 * Default maximum UTF-8 byte length of an accepted session title.
 * @const DEFAULT_SESSION_TITLE_MAX_BYTES
 * @category Session
 */
export const DEFAULT_SESSION_TITLE_MAX_BYTES = 120;

/**
 * Default maximum number of whitespace-delimited words in the deterministic fallback.
 * @const DEFAULT_SESSION_TITLE_FALLBACK_MAX_WORDS
 * @category Session
 */
export const DEFAULT_SESSION_TITLE_FALLBACK_MAX_WORDS = 8;

/**
 * Default maximum UTF-8 byte length of the deterministic fallback.
 * @const DEFAULT_SESSION_TITLE_FALLBACK_MAX_BYTES
 * @category Session
 */
export const DEFAULT_SESSION_TITLE_FALLBACK_MAX_BYTES = 80;

/**
 * @description Durable ownership record for an accepted session title
 * @summary `user` titles pin the title; later automatic generation must not
 * override them. `fallback` is the deterministic first-prompt title.
 * @typedef SessionTitleSource
 * @category Session
 */
export type SessionTitleSource =
  | { readonly kind: "fallback" }
  | {
      readonly kind: "provider";
      readonly provider: string;
      readonly model?: { provider?: string; model: string };
    }
  | { readonly kind: "user" };

/**
 * @description Payload of the log-only `session/title` event
 * @interface SessionTitleEventData
 * @category Session
 */
export interface SessionTitleEventData {
  readonly title: string;
  readonly messageSeqs: number[];
  readonly source: SessionTitleSource;
}

/**
 * @description Latest folded title plus the durable event envelope facts
 * @interface SessionTitleSnapshot
 * @category Session
 */
export interface SessionTitleSnapshot extends SessionTitleEventData {
  readonly eventSeq: number;
  readonly updatedAt: number;
}

/**
 * @description One eligible human text message exposed to title derivation
 * @interface SessionTitleUserMessage
 * @category Session
 */
export interface SessionTitleUserMessage {
  readonly seq: number;
  readonly text: string;
}

/**
 * @description Configuration for deterministic title derivation
 * @interface SessionTitleConfig
 * @category Session
 */
export interface SessionTitleConfig {
  maxTitleBytes?: number;
  fallbackMaxWords?: number;
  fallbackMaxBytes?: number;
}

/**
 * @description Dependencies accepted by {@link SessionTitleService.initialize}
 * @interface SessionTitleDependencies
 * @category Session
 */
export interface SessionTitleDependencies {
  sessions?: SessionLogService;
}

/* eslint-disable no-control-regex -- terminal escapes and control characters are the input being stripped */
/** Operating-system-command escape sequences, including unterminated tails. */
const OSC_SEQUENCE =
  /(?:\u001B\]|\u009D)(?:(?!\u0007|\u001B\\)[\s\S])*(?:\u0007|\u001B\\|$)/gu;
/** Control-sequence-introducer escapes such as SGR color codes. */
const CSI_SEQUENCE = /(?:\u001B\[|\u009B)[0-?]*[ -/]*[@-~]/gu;
/** Remaining two-byte ESC control sequences. */
const ESC_SEQUENCE = /\u001B[@-_]/gu;
/** Non-whitespace C0/C1 control characters. */
const CONTROL_CHARACTER =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu;
/* eslint-enable no-control-regex */
/** Directional and invisible controls that can make a displayed title deceptive. */
const DIRECTIONAL_CONTROL =
  /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/gu;

function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new HarnessError(
      `session title ${name} must be a positive integer`,
      "SessionTitleError",
      400
    );
  }
}

function cleanTitleText(input: string): string {
  return input
    .replace(OSC_SEQUENCE, "")
    .replace(CSI_SEQUENCE, "")
    .replace(ESC_SEQUENCE, "")
    .replace(CONTROL_CHARACTER, "")
    .replace(DIRECTIONAL_CONTROL, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * @description Truncate a string to a UTF-8 byte budget without splitting a code point
 * @summary Walks the string by code point so a multi-byte character is never
 * cut in half; returns the longest leading prefix within the budget.
 * @param {string} input - normalized title text.
 * @param {number} maxBytes - positive UTF-8 byte budget.
 * @return {string} the truncated text.
 * @function truncateTitleUtf8
 * @category Session
 */
export function truncateTitleUtf8(input: string, maxBytes: number): string {
  assertPositiveInteger("maxBytes", maxBytes);
  if (Buffer.byteLength(input, "utf8") <= maxBytes) return input;
  let used = 0;
  let output = "";
  for (const character of input) {
    const bytes = Buffer.byteLength(character, "utf8");
    if (used + bytes > maxBytes) break;
    output += character;
    used += bytes;
  }
  return output;
}

/**
 * @description Normalize one accepted session title and enforce its byte budget
 * @summary Removes terminal control sequences and deceptive directional
 * characters, collapses whitespace to one line, then truncates by UTF-8 bytes.
 * @param {string} input - untrusted title text.
 * @param {number} [maxBytes] - positive maximum encoded size.
 * @return {string} a terminal-safe one-line title, possibly empty after sanitization.
 * @function normalizeSessionTitle
 * @category Session
 */
export function normalizeSessionTitle(
  input: string,
  maxBytes: number = DEFAULT_SESSION_TITLE_MAX_BYTES
): string {
  if (typeof input !== "string") {
    throw new HarnessError(
      "session title must be a string",
      "SessionTitleError",
      400
    );
  }
  return truncateTitleUtf8(cleanTitleText(input), maxBytes).trimEnd();
}

/**
 * @description Derive the deterministic first-prompt fallback title
 * @param {string} input - text from the first eligible human message.
 * @param {number} [maxWords] - positive whitespace-delimited word cap.
 * @param {number} [maxBytes] - positive UTF-8 byte cap.
 * @return {string} the normalized leading words within both limits.
 * @function fallbackSessionTitle
 * @category Session
 */
export function fallbackSessionTitle(
  input: string,
  maxWords: number = DEFAULT_SESSION_TITLE_FALLBACK_MAX_WORDS,
  maxBytes: number = DEFAULT_SESSION_TITLE_FALLBACK_MAX_BYTES
): string {
  assertPositiveInteger("maxWords", maxWords);
  const words = cleanTitleText(input)
    .split(" ")
    .filter(Boolean)
    .slice(0, maxWords);
  return truncateTitleUtf8(words.join(" "), maxBytes).trimEnd();
}

/**
 * @description Extract visible text from LLM content for title derivation
 * @summary Text blocks are concatenated; reasoning and tool-call blocks are
 * ignored so a title is derived from what the user actually said.
 * @param {LlmContent | undefined} content - the message content.
 * @return {string} newline-joined visible text.
 * @function extractSessionTitleText
 * @category Session
 */
export function extractSessionTitleText(
  content: LlmContent | undefined
): string {
  if (content === undefined || content === null) return "";
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") {
      parts.push(block.text);
    }
  }
  return parts.join("\n");
}

function asMessageSeqs(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is number =>
      typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0
  );
}

function asTitleSource(value: unknown): SessionTitleSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { kind: "fallback" };
  }
  const record = value as Record<string, unknown>;
  if (record.kind === "user") return { kind: "user" };
  if (record.kind === "provider") {
    const provider =
      typeof record.provider === "string" && record.provider.length > 0
        ? record.provider
        : "provider";
    const modelRecord =
      record.model && typeof record.model === "object"
        ? (record.model as Record<string, unknown>)
        : undefined;
    const model =
      modelRecord && typeof modelRecord.model === "string"
        ? {
            ...(typeof modelRecord.provider === "string"
              ? { provider: modelRecord.provider }
              : {}),
            model: modelRecord.model,
          }
        : undefined;
    return { kind: "provider", provider, ...(model ? { model } : {}) };
  }
  return { kind: "fallback" };
}

/**
 * @description Project one durable event into a title event payload
 * @param {SessionEvent | null | undefined} event - the candidate event.
 * @return {SessionTitleEventData | null} the parsed payload, or null.
 * @function asSessionTitleEvent
 * @category Session
 */
export function asSessionTitleEvent(
  event: SessionEvent | null | undefined
): SessionTitleEventData | null {
  if (!event || event.type !== SESSION_TITLE_EVENT) return null;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  if (typeof payload.title !== "string") return null;
  const title = payload.title.trim();
  if (title.length === 0) return null;
  return {
    title,
    messageSeqs: asMessageSeqs(payload.messageSeqs),
    source: asTitleSource(payload.source),
  };
}

/**
 * @description Register the log-only `session/title` event type
 * @param {Object} [registry] - registry to extend.
 * @return {function(): void} a reversible disposer.
 * @function registerSessionTitleEventType
 * @category Session
 */
export function registerSessionTitleEventType(
  registry: typeof sessionEventTypes = sessionEventTypes
): () => void {
  return registry.register({
    type: SESSION_TITLE_EVENT,
    description:
      "Latest accepted session title (log-only; never enters the model transcript)",
  });
}

/**
 * @description Fold the latest title from a session log
 * @summary Last-wins over `session/title` events; returns an immutable copy so
 * callers cannot mutate log-owned payloads.
 * @param {SessionEvent[]} events - the session log in seq order.
 * @return {SessionTitleSnapshot | undefined} the latest title, if any.
 * @function foldSessionTitle
 * @category Session
 */
export function foldSessionTitle(
  events: readonly SessionEvent[]
): SessionTitleSnapshot | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const data = asSessionTitleEvent(events[index]);
    if (data) {
      return {
        ...data,
        messageSeqs: [...data.messageSeqs],
        eventSeq: events[index].seq,
        updatedAt: events[index].ts,
      };
    }
  }
  return undefined;
}

/**
 * @description Collect eligible human text messages from a session log
 * @param {SessionEvent[]} events - the session log in seq order.
 * @return {SessionTitleUserMessage[]} eligible messages with exact source seqs.
 * @function collectSessionTitleMessages
 * @category Session
 */
export function collectSessionTitleMessages(
  events: readonly SessionEvent[]
): SessionTitleUserMessage[] {
  const messages: SessionTitleUserMessage[] = [];
  for (const event of events) {
    if (event.type !== "user/message") continue;
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    const content = payload.content as LlmContent | undefined;
    const text = extractSessionTitleText(content);
    if (normalizeSessionTitle(text, Number.MAX_SAFE_INTEGER).length === 0) {
      continue;
    }
    messages.push({ seq: event.seq, text });
  }
  return messages;
}

/**
 * @description Resolved deterministic-title limits
 * @interface ResolvedSessionTitleConfig
 * @category Session
 */
interface ResolvedSessionTitleConfig {
  maxTitleBytes: number;
  fallbackMaxWords: number;
  fallbackMaxBytes: number;
}

/**
 * @description Log-backed session title persistence and rename
 * @summary Titles are append-only `session/title` events folded last-wins, so
 * a rename survives restart without mutating history and newer events never
 * rewrite an older one. An explicit `rename` records a `user` source that pins
 * the title against later automatic derivation. Dates and message bounds come
 * from the durable log; the service holds no per-session state.
 * @class SessionTitleService
 * @category Session
 * @example
 * ```typescript
 * const titles = new SessionTitleService();
 * titles.initialize({ sessions });
 * const renamed = await titles.rename(sessionId, "Deployment rollback review");
 * const current = await titles.get(sessionId);
 * ```
 */
@service("harness-session-title")
export class SessionTitleService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private sessionsRef?: SessionLogService;
  private config: ResolvedSessionTitleConfig = {
    maxTitleBytes: DEFAULT_SESSION_TITLE_MAX_BYTES,
    fallbackMaxWords: DEFAULT_SESSION_TITLE_FALLBACK_MAX_WORDS,
    fallbackMaxBytes: DEFAULT_SESSION_TITLE_FALLBACK_MAX_BYTES,
  };

  constructor() {
    super();
  }

  private get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  /**
   * @description Configure the title service
   * @param {SessionTitleDependencies} [deps] - optional explicit session log.
   * @param {SessionTitleConfig} [config] - optional deterministic limits.
   * @param {...MaybeContextualArg} args - unused contextual args.
   * @return {function(): void} a disposer clearing the explicit dependency.
   * @method
   * @memberOf SessionTitleService
   */
  initialize(
    deps: SessionTitleDependencies = {},
    config: SessionTitleConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    if (deps.sessions) this.sessionsRef = deps.sessions;
    const maxTitleBytes =
      config.maxTitleBytes ?? DEFAULT_SESSION_TITLE_MAX_BYTES;
    const fallbackMaxWords =
      config.fallbackMaxWords ?? DEFAULT_SESSION_TITLE_FALLBACK_MAX_WORDS;
    const fallbackMaxBytes =
      config.fallbackMaxBytes ?? DEFAULT_SESSION_TITLE_FALLBACK_MAX_BYTES;
    assertPositiveInteger("maxTitleBytes", maxTitleBytes);
    assertPositiveInteger("fallbackMaxWords", fallbackMaxWords);
    assertPositiveInteger("fallbackMaxBytes", fallbackMaxBytes);
    if (fallbackMaxBytes > maxTitleBytes) {
      throw new HarnessError(
        "session title fallbackMaxBytes must not exceed maxTitleBytes",
        "SessionTitleError",
        400
      );
    }
    this.config = { maxTitleBytes, fallbackMaxWords, fallbackMaxBytes };
    void args;
    return () => {
      this.sessionsRef = undefined;
    };
  }

  /**
   * @description Read the latest title for a session
   * @summary Folds `session/title` events; when none exists, returns the base
   * title recorded on the session row as a synthetic snapshot (`eventSeq: -1`).
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionTitleSnapshot | undefined>} the latest title.
   * @method
   * @memberOf SessionTitleService
   */
  async get(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTitleSnapshot | undefined> {
    const events = await this.sessionLog.history(sessionId, ...args);
    const folded = foldSessionTitle(events);
    if (folded) return folded;
    const session = await this.sessionLog.getSession(sessionId, ...args);
    const title = normalizeSessionTitle(
      session.title ?? "",
      this.config.maxTitleBytes
    );
    if (title.length === 0) return undefined;
    return {
      title,
      messageSeqs: [],
      source: { kind: "fallback" },
      eventSeq: -1,
      updatedAt: toEpoch(session.updatedAt ?? session.createdAt),
    };
  }

  /**
   * @description Persist an explicit user rename
   * @summary Normalizes and appends a `user`-sourced `session/title` event,
   * pinning the title against later automatic derivation.
   * @param {string} sessionId - the session to rename.
   * @param {string} title - raw user input.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionTitleSnapshot>} the accepted title.
   * @throws {HarnessError} when the title normalizes to empty or the session is unknown.
   * @method
   * @memberOf SessionTitleService
   */
  async rename(
    sessionId: string,
    title: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTitleSnapshot> {
    await this.sessionLog.getSession(sessionId, ...args);
    const normalized = normalizeSessionTitle(title, this.config.maxTitleBytes);
    if (normalized.length === 0) {
      throw new HarnessError(
        "session title must contain visible characters",
        "SessionTitleError",
        400
      );
    }
    return this.persist(sessionId, normalized, [], { kind: "user" }, args);
  }

  /**
   * @description Derive and persist the deterministic first-prompt fallback
   * @summary No-op when a title event already exists. Derives from the oldest
   * eligible human text message within the configured word/byte caps.
   * @param {string} sessionId - the session to title.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<SessionTitleSnapshot | undefined>} the title, or undefined when underivable.
   * @method
   * @memberOf SessionTitleService
   */
  async applyFallback(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionTitleSnapshot | undefined> {
    const events = await this.sessionLog.history(sessionId, ...args);
    const existing = foldSessionTitle(events);
    if (existing) return existing;
    const first = collectSessionTitleMessages(events)[0];
    if (!first) return undefined;
    const title = fallbackSessionTitle(
      first.text,
      this.config.fallbackMaxWords,
      this.config.fallbackMaxBytes
    );
    if (title.length === 0) return undefined;
    return this.persist(
      sessionId,
      title,
      [first.seq],
      { kind: "fallback" },
      args
    );
  }

  private async persist(
    sessionId: string,
    title: string,
    messageSeqs: number[],
    source: SessionTitleSource,
    args: MaybeContextualArg<any>[]
  ): Promise<SessionTitleSnapshot> {
    const event = await this.sessionLog.append(
      sessionId,
      SESSION_TITLE_EVENT,
      { title, messageSeqs, source },
      ...args
    );
    return {
      title,
      messageSeqs: [...messageSeqs],
      source,
      eventSeq: event.seq,
      updatedAt: event.ts,
    };
  }
}

function toEpoch(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}
