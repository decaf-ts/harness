import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { redactDeep } from "@decaf-ts/harness-plugin-sdk";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import type { SessionEvent } from "../../../shared/session/models";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { AttachmentService } from "../../core/attachment/AttachmentService";
import {
  loadFflate,
  type FflateModule,
} from "../../core/session/export";

/**
 * @description Uncompressed size cap of one session export archive (200 MiB)
 * @const SESSION_EXPORT_MAX_BYTES
 * @category Server
 */
export const SESSION_EXPORT_MAX_BYTES = 200 * 1024 * 1024;

/**
 * @description Root file name of the exported session event log
 * @const SESSION_EXPORT_LOG_FILENAME
 * @category Server
 */
export const SESSION_EXPORT_LOG_FILENAME = "session.jsonl";

const SAFE_SEGMENT = /[^A-Za-z0-9_-]/g;
const SHA256_HEX = /^[a-f0-9]{64}$/;

function safeSegment(value: string): string {
  return value.replace(SAFE_SEGMENT, "_") || "session";
}

/**
 * @description Export archive filename for one session (AD-045)
 * @param {string} sessionId - the root session id.
 * @return {string} `harness-session-<id>.zip`.
 * @function sessionExportFilename
 * @category Server
 */
export function sessionExportFilename(sessionId: string): string {
  return `harness-session-${safeSegment(sessionId)}.zip`;
}

/**
 * @description Collaborators of {@link SessionExportService}
 * @interface SessionExportDependencies
 * @category Server
 */
export interface SessionExportDependencies {
  readonly sessions: SessionLogService;
  readonly attachments?: AttachmentService;
}

/**
 * @description One finished export archive
 * @interface SessionExportArchive
 * @category Server
 */
export interface SessionExportArchive {
  /** Download filename (`harness-session-<id>.zip`). */
  readonly filename: string;
  /** Archive media type (`application/zip`). */
  readonly contentType: "application/zip";
  /** Complete ZIP bytes. */
  readonly bytes: Uint8Array;
}

function serializeEvents(events: readonly SessionEvent[]): string {
  const lines = events.map((event) =>
    JSON.stringify(
      redactDeep({
        id: event.id,
        sessionId: event.sessionId,
        seq: event.seq,
        type: event.type,
        payload: event.payload,
        ts: event.ts,
      })
    )
  );
  return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

function collectAttachmentIds(
  value: unknown,
  ids: Set<string>,
  depth = 0,
  seen = new Set<unknown>()
): void {
  if (depth > 16 || value === null || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectAttachmentIds(entry, ids, depth + 1, seen);
    }
    return;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["sha256"] === "string" &&
    typeof record["id"] === "string" &&
    record["id"].length > 0
  ) {
    ids.add(record["id"]);
  }
  for (const entry of Object.values(record)) {
    collectAttachmentIds(entry, ids, depth + 1, seen);
  }
}

function childSessionIds(events: readonly SessionEvent[]): string[] {
  const children: string[] = [];
  for (const event of events) {
    if (event.type !== "subagent/child") continue;
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    const child = payload["childSessionId"];
    if (typeof child === "string" && child.length > 0) children.push(child);
  }
  return children;
}

/**
 * @description Build the ZIP export of one session
 * @summary The archive holds `session.jsonl` (the event log with secrets
 * redacted through `redactDeep`), one `subagents/<id>.jsonl` per child session
 * named by a `subagent/child` event, and `attachments/<sha256>` for every
 * attachment reference the exported events carry. Attachment bytes are read
 * through {@link AttachmentService} with the caller's context, deduplicated by
 * content hash, and named only by that hash so no user path can shape an entry.
 * The uncompressed size of every entry is summed before the first ZIP byte is
 * produced; over {@link SESSION_EXPORT_MAX_BYTES} the export fails with 413.
 * @class SessionExportService
 * @category Server
 */
export class SessionExportService {
  /** Uncompressed size cap in bytes; defaults to 200 MiB. */
  maxBytes: number = SESSION_EXPORT_MAX_BYTES;

  /** Loader of the optional archive writer; injectable for tests. */
  loadArchiveWriter: () => Promise<FflateModule> = loadFflate;

  constructor(private readonly deps: SessionExportDependencies) {}

  /**
   * @description Export one session as a ZIP archive
   * @param {string} sessionId - the root session id.
   * @param {...MaybeContextualArg<any>} args - request-scoped decaf context.
   * @return {Promise<SessionExportArchive>} the filename and archive bytes.
   * @throws {SessionNotFoundError} when the session does not exist.
   * @throws {HarnessError} `SessionExportTooLargeError` (413) when the
   * uncompressed total exceeds {@link maxBytes}.
   */
  async exportSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionExportArchive> {
    try {
      await this.deps.sessions.getSession(sessionId, ...args);
    } catch (error: unknown) {
      if (error instanceof HarnessError) throw error;
      throw new SessionNotFoundError(`Session "${sessionId}" was not found`);
    }
    const rootEvents = await this.deps.sessions.history(sessionId, ...args);
    const files: Array<{ path: string; bytes: Uint8Array }> = [];
    const attachmentIds = new Set<string>();
    const rootText = serializeEvents(rootEvents);
    for (const event of rootEvents) {
      collectAttachmentIds(event.payload, attachmentIds);
    }
    files.push({
      path: SESSION_EXPORT_LOG_FILENAME,
      bytes: new TextEncoder().encode(rootText),
    });
    const visited = new Set<string>([sessionId]);
    const queue = childSessionIds(rootEvents);
    while (queue.length > 0) {
      const childId = queue.shift() as string;
      if (visited.has(childId)) continue;
      visited.add(childId);
      let childEvents: SessionEvent[];
      try {
        childEvents = await this.deps.sessions.history(childId, ...args);
      } catch (error: unknown) {
        if (error instanceof SessionNotFoundError) continue;
        throw error;
      }
      for (const event of childEvents) {
        collectAttachmentIds(event.payload, attachmentIds);
      }
      files.push({
        path: `subagents/${safeSegment(childId)}.jsonl`,
        bytes: new TextEncoder().encode(serializeEvents(childEvents)),
      });
      queue.push(...childSessionIds(childEvents));
    }
    if (attachmentIds.size > 0) {
      if (!this.deps.attachments) {
        throw new HarnessError(
          "Session export needs attachment storage for referenced attachments",
          "SessionExportAttachmentsUnavailableError",
          500
        );
      }
      const exported = new Set<string>();
      for (const id of attachmentIds) {
        let content;
        try {
          content = await this.deps.attachments.content(id, ...args);
        } catch {
          continue;
        }
        const sha256 = content.attachment.sha256;
        if (typeof sha256 !== "string" || !SHA256_HEX.test(sha256)) continue;
        if (exported.has(sha256)) continue;
        exported.add(sha256);
        files.push({
          path: `attachments/${sha256}`,
          bytes: new Uint8Array(content.data),
        });
      }
    }
    const total = files.reduce((sum, file) => sum + file.bytes.byteLength, 0);
    if (total > this.maxBytes) {
      throw new HarnessError(
        `Session export would exceed ${this.maxBytes} uncompressed bytes`,
        "SessionExportTooLargeError",
        413
      );
    }
    const { zipSync } = await this.loadArchiveWriter();
    const zippable: Record<string, Uint8Array> = {};
    for (const file of files) {
      zippable[file.path] = file.bytes;
    }
    return {
      filename: sessionExportFilename(sessionId),
      contentType: "application/zip",
      bytes: zipSync(zippable, { level: 6 }),
    };
  }
}
