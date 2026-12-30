import "reflect-metadata";
import { ModelService, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import {
  FilesNotFoundError,
  FilesTooLargeError,
  FilesValidationError,
} from "../../shared/errors";
import {
  QUOTE_STORE_CAP,
  QUOTE_STORE_MAX_BYTES,
  QUOTE_TEXT_MAX_LENGTH,
  type FileQuote,
} from "../../shared/quotes";
import { relativeSegments } from "../confined-files";
import { SessionQuotes } from "../models/SessionQuotes";

const SESSION_ID = /^[A-Za-z0-9._-]{1,128}$/;
const QUOTE_ID = /^[A-Za-z0-9._-]{1,64}$/;

function onlyKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

function positive(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

/** One record of a request, rebuilt from its checked fields. */
function record(value: unknown): FileQuote {
  const invalid = () => new FilesValidationError("Invalid chip record");
  if (!onlyKeys(value, ["id", "kind", "path", "lines", "text"])) throw invalid();
  const { id, kind, path, lines, text } = value;
  if (typeof id !== "string" || !QUOTE_ID.test(id)) throw invalid();
  if (kind !== "quote" && kind !== "file" && kind !== "folder") throw invalid();
  if (typeof text !== "string" || !text || text.length > QUOTE_TEXT_MAX_LENGTH) throw invalid();
  // "." is the chip of the workspace folder; other paths have no empty segment.
  const root = path === "." && kind === "folder";
  const segments = relativeSegments(path);
  if (!root && (!segments.length || segments.join("/") !== path)) throw invalid();
  const quote: FileQuote = { id, kind: kind as FileQuote["kind"], path: path as string, text };
  if (lines === undefined) return quote;
  if (!onlyKeys(lines, ["start", "end"])) throw invalid();
  const { start, end } = lines;
  if (!positive(start) || !positive(end) || end < start) throw invalid();
  return { ...quote, lines: { start, end } };
}

/**
 * @description Keep the composer chips of each session on the server
 * @summary Registered as `harness-files-quotes`. The whole list of a session is
 * replaced, and an empty one removes the row. When a conversation is deleted for
 * good its row leaves through `deleteSession`; a request for an unknown one
 * drops whatever row it had. Chip text is never logged.
 * @class FileQuotesService
 * @extends Service
 * @category Plugins
 */
@service("harness-files-quotes")
export class FileQuotesService extends Service {
  private persistence?: ModelService<SessionQuotes>;

  constructor() {
    super();
  }

  /**
   * @description Chips of a session, in the order they were saved
   * @param {string} sessionId - durable session id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<FileQuote[]>} the list, empty when none.
   * @throws {FilesValidationError} (400) malformed id.
   * @throws {FilesNotFoundError} (404) unknown session.
   */
  async get(sessionId: string, ...args: MaybeContextualArg<any>): Promise<FileQuote[]> {
    await this.logCtx(args, "get", true);
    await this.assertSession(sessionId, ...args);
    const row = await this.row(sessionId, ...args);
    return row ? JSON.parse(row.quotes) : [];
  }

  /**
   * @description Replace the chips of a session
   * @param {string} sessionId - durable session id.
   * @param {unknown} body - exactly `{ quotes: FileQuote[] }`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<FileQuote[]>} the stored list.
   * @throws {FilesValidationError} (400) bad body, more than 200 records or a repeated id.
   * @throws {FilesNotFoundError} (404) unknown session.
   * @throws {FilesTooLargeError} (413) more than 524288 bytes.
   */
  async set(
    sessionId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<FileQuote[]> {
    const { log } = (await this.logCtx(args, "set", true)).for(this.set);
    if (typeof sessionId === "string" && SESSION_ID.test(sessionId)) {
      await this.assertDeviceMayWrite(sessionId);
    }
    if (!onlyKeys(body, ["quotes"]) || !Array.isArray(body["quotes"])) {
      throw new FilesValidationError("The request body is { quotes }");
    }
    if (body["quotes"].length > QUOTE_STORE_CAP) {
      throw new FilesValidationError(`A session keeps at most ${QUOTE_STORE_CAP} chips`);
    }
    const quotes = body["quotes"].map(record);
    if (new Set(quotes.map((quote) => quote.id)).size !== quotes.length) {
      throw new FilesValidationError("Chip ids must be unique");
    }
    const serialized = JSON.stringify(quotes);
    if (Buffer.byteLength(serialized) > QUOTE_STORE_MAX_BYTES) {
      throw new FilesTooLargeError("The chips of a session are too large");
    }
    await this.assertSession(sessionId, ...args);
    const existing = await this.row(sessionId, ...args);
    const next = new SessionQuotes({
      id: sessionId,
      quotes: serialized,
      updatedAt: Date.now(),
    });
    if (!quotes.length) {
      if (existing) await this.repo().delete(sessionId, ...(args as []));
    } else if (existing) await this.repo().update(next, ...args);
    else await this.repo().create(next, ...args);
    log.info("Saved composer chips", { sessionId, chips: quotes.length });
    return quotes;
  }

  /**
   * @description Remove the chips row of a conversation deleted for good
   * @param {string} sessionId - durable session id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>}
   */
  async deleteSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    const existing = await this.row(sessionId, ...args);
    if (!existing) return;
    try {
      await this.repo().delete(sessionId, ...(args as []));
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }

  private repo(): ModelService<SessionQuotes> {
    this.persistence ??= ModelService.forModel<SessionQuotes, ModelService<SessionQuotes>>(
      SessionQuotes
    );
    return this.persistence;
  }

  private async row(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionQuotes | undefined> {
    try {
      return await this.repo().read(id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  private async assertDeviceMayWrite(sessionId: string): Promise<void> {
    let sessions: any;
    try {
      sessions = Service.get("harness-sessions");
    } catch {
      return;
    }
    if (typeof sessions?.assertDeviceMayWrite === "function") {
      await sessions.assertDeviceMayWrite(sessionId);
    }
  }

  private async assertSession(id: string, ...args: MaybeContextualArg<any>): Promise<void> {
    if (typeof id !== "string" || !SESSION_ID.test(id)) {
      throw new FilesValidationError("Malformed session id");
    }
    const sessions = Service.get("harness-sessions") as unknown as {
      getSession(id: string, ...args: unknown[]): Promise<unknown>;
    };
    try {
      await sessions.getSession(id, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      if (await this.row(id, ...args)) await this.repo().delete(id, ...(args as []));
      throw new FilesNotFoundError("Unknown session");
    }
  }
}
