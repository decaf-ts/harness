import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  type ApprovalAccessGrant,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { TerminalError } from "../../shared/errors";
import { TerminalSurfaceService } from "../services/TerminalSurfaceService";
import { TerminalPtyService } from "../pty/TerminalPtyService";
import type { TerminalPtySpawnRequest } from "../pty/types";
import type {
  TerminalApprovalAuthorization,
  TerminalInteractionSnapshot,
  TerminalInteractionSubmission,
} from "../../shared/interactions";

interface ApprovalAccessServiceLike {
  verify(headers?: ApprovalAccessHeaders): ApprovalAccessGrant;
}

function surface(): TerminalSurfaceService {
  return Service.get<TerminalSurfaceService>("harness-terminal-surface");
}

function pty(): TerminalPtyService {
  return Service.get<TerminalPtyService>("harness-terminal-pty");
}

/**
 * Verify a human approval credential through the server-side approval access
 * service. Loopback alone is never authentication; a missing verifier fails
 * closed with 401.
 * @param {ApprovalAccessHeaders} headers - approval access headers carrying the human credential or nonce.
 * @returns {TerminalApprovalAuthorization} the verified actor and credential source.
 */
function verifyApproval(
  headers: ApprovalAccessHeaders | undefined
): TerminalApprovalAuthorization {
  let service: ApprovalAccessServiceLike | undefined;
  try {
    const candidate = Service.get<any>(
      APPROVAL_ACCESS_SERVICE_KEY
    ) as ApprovalAccessServiceLike | undefined;
    if (candidate && typeof candidate.verify === "function") {
      service = candidate;
    }
  } catch {
    service = undefined;
  }
  if (!service) {
    throw new TerminalError(
      "Human approval authentication is unavailable; failing closed",
      "TerminalApprovalUnauthorizedError",
      401
    );
  }
  const grant = service.verify(headers ?? {});
  const actor =
    grant && typeof grant.actor === "string" ? grant.actor.trim() : "";
  if (!grant || grant.allowed !== true || !actor) {
    throw new TerminalError(
      "A valid human approval credential or nonce is required",
      "TerminalApprovalUnauthorizedError",
      401
    );
  }
  return { actor, credentialSource: grant.via };
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string | undefined {
  const raw = headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

/**
 * Resolve the trusted owner of a PTY request.
 *
 * The gateway/auth layer is responsible for setting `x-harness-owner` (or the
 * session header); a query `owner` is accepted only as a fallback for direct
 * local use. Bodies never carry an owner, so a caller cannot select another
 * owner's sessions through the payload.
 */
function ownerOf(
  headers: Record<string, string | string[] | undefined> | undefined,
  queryOwner?: string
): string {
  return (
    headerValue(headers, "x-harness-owner") ??
    headerValue(headers, "x-harness-session-id") ??
    (typeof queryOwner === "string" && queryOwner.trim().length > 0
      ? queryOwner.trim()
      : "default")
  );
}

function numberQuery(
  value: string | undefined,
  name: string,
  fallback?: number
): number | undefined {
  if (value === undefined || value.length === 0) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new TerminalError(
      `PTY ${name} must be a number`,
      "TerminalValidationError",
      400
    );
  }
  return parsed;
}

/**
 * @description REST surface for pending terminal interactions
 * @summary Mounted at `/terminal` when the plugin's `surface.enabled` setting is
 * true. The routes let the web terminal client list and read interactions,
 * submit answers or approval decisions, and cancel pending requests. Every
 * handler delegates to {@link TerminalSurfaceService} with the request context.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class TerminalController
 * @category Plugins
 * @example
 * ```typescript
 * const response = await fetch(
 *   "http://127.0.0.1:3080/terminal/interactions?sessionId=session-1",
 * );
 * const pending = await response.json();
 * console.log(pending.length);
 * ```
 */
@Controller("terminal")
export class TerminalController {
  static readonly description =
    "Serves pending terminal interactions and persistent PTY session endpoints under /terminal.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List pending interactions for a session
   * @param {string} [sessionId] - restrict to one durable session.
   * @returns {Array<TerminalInteractionSnapshot>} pending snapshots, oldest first.
   */
  @Get("interactions")
  pending(
    @Query("sessionId") sessionId?: string
  ): TerminalInteractionSnapshot[] {
    return surface().pending(sessionId, this.context);
  }

  /**
   * @description Read one interaction snapshot
   * @param {string} id - the interaction id.
   * @returns {Promise<TerminalInteractionSnapshot>} the current snapshot.
   */
  @Get("interactions/:id")
  snapshot(@Param("id") id: string): Promise<TerminalInteractionSnapshot> {
    return surface().snapshot(id, this.context);
  }

  /**
   * @description Answer a question or record an approval decision
   * @summary Approval-kind interactions require a verified human credential or
   * single-use nonce from {@link ApprovalAccessService}; the recorded actor is
   * derived from that grant and client-supplied identity fields are ignored.
   * Questions keep the unauthenticated answer contract. Validation of the
   * answer shape for the interaction kind happens in
   * {@link TerminalSurfaceService.submit}.
   * @param {string} id - the interaction id.
   * @param {TerminalInteractionSubmission} body - the answer body.
   * @param {object} [headers] - request headers carrying the human credential.
   * @returns {Promise<TerminalInteractionSnapshot>} the settled snapshot.
   * @throws {TerminalError} with status 401 when an approval lacks a valid human credential.
   * @throws {TerminalError} when the body has no answer object.
   */
  @Post("interactions/:id/answer")
  async answer(
    @Param("id") id: string,
    @Body() body: TerminalInteractionSubmission,
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<TerminalInteractionSnapshot> {
    const current = await surface().snapshot(id, this.context);
    const authorization =
      current.kind === "approval" ? verifyApproval(headers) : undefined;
    if (!body || typeof body !== "object" || !body.answer || typeof body.answer !== "object") {
      throw new TerminalError(
        "An answer submission requires an answer object",
        "TerminalValidationError",
        400
      );
    }
    return surface().submit(id, body, authorization, this.context);
  }

  /**
   * @description Cancel a pending interaction
   * @summary Approval-kind cancellations require the same verified human
   * credential as approval decisions so a pending approval cannot be denied or
   * withdrawn anonymously. Question cancellation stays unauthenticated.
   * @param {string} id - the interaction id.
   * @param {object} [body] - optional body carrying an optional `reason` for the cancellation.
   * @param {object} [headers] - request headers carrying the human credential.
   * @returns {Promise<TerminalInteractionSnapshot>} the cancelled snapshot.
   * @throws {TerminalError} with status 401 when an approval lack a valid human credential.
   */
  @Post("interactions/:id/cancel")
  async cancel(
    @Param("id") id: string,
    @Body() body: { reason?: string } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<TerminalInteractionSnapshot> {
    const current = await surface().snapshot(id, this.context);
    const authorization =
      current.kind === "approval" ? verifyApproval(headers) : undefined;
    return surface().cancel(id, body?.reason, authorization, this.context);
  }

  /**
   * @description List the caller's persistent PTY sessions
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner when no identity header is present.
   * @returns {Promise<Array<TerminalPtyInfo>>} the owner-visible sessions.
   */
  @Get("pty/sessions")
  ptySessions(
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Query("owner") owner?: string
  ) {
    return pty().list(ownerOf(headers, owner));
  }

  /**
   * @description Open a persistent PTY session and return its snapshot frame
   * @param {TerminalPtySpawnRequest} body - program, directory, and dimensions.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `snapshot` frame.
   */
  @Post("pty/sessions")
  ptyOpen(
    @Body() body: TerminalPtySpawnRequest = {},
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    if (body.argv !== undefined) {
      if (
        !Array.isArray(body.argv) ||
        body.argv.length === 0 ||
        !body.argv.every((item) => typeof item === "string")
      ) {
        throw new TerminalError(
          "PTY argv must be a non-empty array of strings",
          "TerminalValidationError",
          400
        );
      }
    }
    return pty().open(ownerOf(headers, owner), body ?? {});
  }

  /**
   * @description Reconnect to a session and return a complete screen snapshot
   * @param {string} id - the PTY session id.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `snapshot` frame.
   */
  @Get("pty/sessions/:id")
  ptySnapshot(
    @Param("id") id: string,
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    return pty().reconnect(ownerOf(headers, owner), id);
  }

  /**
   * @description Read a newest-relative scrollback page
   * @param {string} id - the PTY session id.
   * @param {string} [offset] - newest-relative line offset.
   * @param {string} [count] - maximum lines to return.
   * @param {string} [max_bytes] - maximum UTF-8 bytes to return.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `output` frame.
   */
  @Get("pty/sessions/:id/read")
  ptyRead(
    @Param("id") id: string,
    @Query("offset") offset?: string,
    @Query("count") count?: string,
    @Query("max_bytes") maxBytes?: string,
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    return pty().read(ownerOf(headers, owner), id, {
      offset: numberQuery(offset, "offset", 0),
      count: numberQuery(count, "count"),
      ...(numberQuery(maxBytes, "max_bytes") !== undefined
        ? { maxBytes: numberQuery(maxBytes, "max_bytes") }
        : {}),
    });
  }

  /**
   * @description Write ordered input to a session
   * @param {string} id - the PTY session id.
   * @param {object} body - `{ data, submit?, wait?, timeoutMs? }`.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `ack` frame.
   */
  @Post("pty/sessions/:id/input")
  ptyInput(
    @Param("id") id: string,
    @Body() body: { data?: string; submit?: boolean; wait?: boolean; timeoutMs?: number },
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    if (!body || typeof body.data !== "string") {
      throw new TerminalError(
        "PTY input requires a string data field",
        "TerminalValidationError",
        400
      );
    }
    return pty().write(ownerOf(headers, owner), id, {
      data: body.data,
      ...(body.submit !== undefined ? { submit: body.submit } : {}),
      ...(body.wait !== undefined ? { wait: body.wait } : {}),
      ...(body.timeoutMs !== undefined ? { timeoutMs: body.timeoutMs } : {}),
    });
  }

  /**
   * @description Deliver a signal to the session foreground process group
   * @param {string} id - the PTY session id.
   * @param {object} body - `{ signal }`.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `ack` frame.
   */
  @Post("pty/sessions/:id/signal")
  ptySignal(
    @Param("id") id: string,
    @Body() body: { signal?: string },
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    if (!body || typeof body.signal !== "string") {
      throw new TerminalError(
        "PTY signal requires a signal string",
        "TerminalValidationError",
        400
      );
    }
    return pty().signal(ownerOf(headers, owner), id, body.signal);
  }

  /**
   * @description Resize a session's emulated screen
   * @param {string} id - the PTY session id.
   * @param {object} body - `{ cols, rows }`.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `state` frame.
   */
  @Post("pty/sessions/:id/resize")
  ptyResize(
    @Param("id") id: string,
    @Body() body: { cols?: number; rows?: number },
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    if (!body || !Number.isInteger(body.cols) || !Number.isInteger(body.rows)) {
      throw new TerminalError(
        "PTY resize requires integer cols and rows",
        "TerminalValidationError",
        400
      );
    }
    return pty().resize(
      ownerOf(headers, owner),
      id,
      body.cols as number,
      body.rows as number
    );
  }

  /**
   * @description Close a session and return its terminal state frame
   * @param {string} id - the PTY session id.
   * @param {object} [body] - optional `{ reason }`.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `state` frame.
   */
  @Post("pty/sessions/:id/close")
  ptyClose(
    @Param("id") id: string,
    @Body() body: { reason?: string } = {},
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    return pty().close(ownerOf(headers, owner), id, body?.reason);
  }

  /**
   * @description Close a session via DELETE (same contract as POST close)
   * @param {string} id - the PTY session id.
   * @param {object} headers - trusted request identity headers.
   * @param {string} [owner] - local fallback owner.
   * @returns {Promise<object>} the `state` frame.
   */
  @Delete("pty/sessions/:id")
  ptyDelete(
    @Param("id") id: string,
    @Headers() headers: Record<string, string | string[] | undefined> = {},
    @Query("owner") owner?: string
  ) {
    return pty().close(ownerOf(headers, owner), id);
  }
}
