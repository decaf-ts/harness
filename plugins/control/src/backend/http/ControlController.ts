/**
 * @description Nest controller exposing the dcp-1 control protocol under `/control/v1`.
 * @summary Maps each protocol route onto {@link ControlService}, derives a
 * hashed caller principal, and forwards selected caller authorization and
 * approval headers so in-process controller-route handlers see the same
 * credentials and approval tokens.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import {
  DCP_VERSION,
  toControlError,
  type ControlChannel,
} from "@decaf-ts/integrations/control";
import type { ControlExecutionContextInput, ControlService } from "../services/ControlService.js";
import { httpStatusForControlCode } from "../services/ControlService.js";

function control(): ControlService {
  return Service.get<ControlService>("harness-control");
}

function hashIdentity(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 12);
}

/**
 * @description Builds the control execution context from an HTTP request
 * @summary Derives a hashed principal from the bearer token or desktop secret
 * (never storing the raw value), selects the channel from the explicit
 * argument, body `channel` or `tool`, reads the optional body `session`, and
 * copies the caller's authorization, approval token/PIN, desktop secret,
 * forwarding/IP, origin, host, user-agent and content-type headers into
 * `requestHeaders` for in-process controller-route parity.
 * @param {any} request - the incoming request carrying headers.
 * @param {Record<string, unknown>} [body={}] - parsed request body or query.
 * @param {ControlChannel} [channel] - explicit channel override.
 * @return {ControlExecutionContextInput} the derived execution context.
 * @function requestContext
 * @category Control
 * @memberOf module:harness-control
 */
function requestContext(
  request: any,
  body: Record<string, unknown> = {},
  channel?: ControlChannel
): ControlExecutionContextInput {
  const headers = request?.headers ?? {};
  const authorization =
    typeof headers.authorization === "string" ? headers.authorization : undefined;
  let principal = "local";
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    const token = match ? match[1].trim() : "";
    if (token) principal = `token:${hashIdentity(token)}`;
  } else if (typeof headers["x-harness-desktop-secret"] === "string") {
    const secret = String(headers["x-harness-desktop-secret"]).trim();
    if (secret) principal = `desktop:${hashIdentity(secret)}`;
  }
  const requestedChannel =
    channel ??
    (typeof body.channel === "string" ? (body.channel as ControlChannel) : "tool");
  const session =
    typeof body.session === "string" && body.session.trim()
      ? body.session.trim()
      : undefined;
  const requestHeaders: Record<string, string | string[]> = {};
  for (const name of [
    "authorization",
    "x-harness-desktop-secret",
    "x-harness-approval-token",
    "x-harness-approval-pin",
    "x-forwarded-for",
    "x-real-ip",
    "origin",
    "host",
    "user-agent",
    "content-type",
  ]) {
    const value = headers[name];
    if (typeof value === "string") requestHeaders[name] = value;
    else if (Array.isArray(value)) {
      requestHeaders[name] = value.map((entry: unknown) => String(entry));
    }
  }
  return {
    principal,
    channel: requestedChannel,
    ...(session ? { session } : {}),
    ...(Object.keys(requestHeaders).length ? { requestHeaders } : {}),
  };
}

function writeResponse(res: any, payload: Record<string, unknown>): void {
  const status =
    payload.ok === false
      ? httpStatusForControlCode(
          (payload.error as { code?: string } | undefined)?.code
        )
      : 200;
  res.status(status);
  res.json(payload);
}

async function respond(
  res: any,
  run: () => Promise<Record<string, unknown>>
): Promise<void> {
  try {
    const payload = await run();
    writeResponse(res, payload);
  } catch (error) {
    const info = toControlError(error).toInfo();
    res.status(httpStatusForControlCode(info.code));
    res.json({ ok: false, v: DCP_VERSION, error: info });
  }
}

/**
 * @description HTTP surface for the dcp-1 control protocol
 * @summary Mounts the control routes under `/control/v1`. Each route derives a
 * principal from the bearer token or desktop secret header (hashed, never
 * stored raw), forwards the body/query, channel and selected caller
 * authorization/approval headers to {@link ControlService}, and serializes
 * either the dcp-1 envelope or a mapped control error with its HTTP status.
 * @class ControlController
 * @category Control
 * @memberOf module:harness-control
 */
@Controller("control/v1")
export class ControlController {
  static readonly description =
    "Serves the dcp-1 control protocol under /control/v1.";

  private service(): ControlService {
    return control();
  }

  /**
   * Handles `POST /control/v1/describe`.
   * @return {Promise<void>} writes the filtered manifest envelope to the response.
   * @function describe
   */
  @Post("describe")
  async describe(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().describe(body ?? {}, context);
    });
  }

  /**
   * Handles `GET /control/v1/describe`.
   * @return {Promise<void>} writes the filtered manifest envelope to the response.
   * @function describeGet
   */
  @Get("describe")
  async describeGet(
    @Query() query: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, query);
      return this.service().describe(query ?? {}, context);
    });
  }

  /**
   * Handles `POST /control/v1/query`.
   * @return {Promise<void>} writes the query envelope to the response.
   * @function query
   */
  @Post("query")
  async query(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().query(body, context);
    });
  }

  /**
   * Handles `POST /control/v1/execute`.
   * @return {Promise<void>} writes the execute envelope to the response.
   * @function execute
   */
  @Post("execute")
  async execute(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().execute(body, context);
    });
  }

  /**
   * Handles `POST /control/v1/batch`.
   * @return {Promise<void>} writes the batch envelope to the response.
   * @function batch
   */
  @Post("batch")
  async batch(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().batch(body, context);
    });
  }

  /**
   * Handles `POST /control/v1/subscriptions`.
   * @return {Promise<void>} writes the subscription creation envelope to the response.
   * @function subscribe
   */
  @Post("subscriptions")
  async subscribe(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().subscribe(body, context);
    });
  }

  /**
   * Handles `GET /control/v1/subscriptions/:id/events`.
   * @return {Promise<void>} writes the next event page for the subscription.
   * @function subscriptionEvents
   */
  @Get("subscriptions/:id/events")
  async subscriptionEvents(
    @Param("id") id: string,
    @Query() query: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, {});
      const limit =
        query.limit !== undefined && Number.isFinite(Number(query.limit))
          ? Number(query.limit)
          : undefined;
      const after =
        typeof query.after === "string"
          ? query.after
          : typeof query.cursor === "string"
            ? query.cursor
            : undefined;
      const result = this.service().subscriptionEvents(id, {
        ...(after !== undefined ? { after } : {}),
        ...(limit !== undefined ? { limit } : {}),
        channel: context.channel ?? "tool",
      });
      return { ok: true, v: DCP_VERSION, result };
    });
  }

  /**
   * Handles `POST /control/v1/wait`.
   * @return {Promise<void>} writes the waited event page to the response.
   * @function wait
   */
  @Post("wait")
  async wait(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().wait(body, context);
    });
  }

  /**
   * Handles `POST /control/v1/jobs`.
   * @return {Promise<void>} writes the jobs envelope to the response.
   * @function jobs
   */
  @Post("jobs")
  async jobs(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body);
      return this.service().jobs(body, context);
    });
  }

  /**
   * Handles `POST /control/v1/voice/resolve`.
   * @summary Resolves the utterance on the `voice` channel and returns the
   * matched operation or `null` without executing it.
   * @return {Promise<void>} writes the voice resolution envelope to the response.
   * @function voiceResolve
   */
  @Post("voice/resolve")
  async voiceResolve(
    @Body() body: Record<string, unknown> = {},
    @Req() request: any,
    @Res() res: any
  ): Promise<void> {
    await respond(res, async () => {
      const context = requestContext(request, body, "voice");
      const resolution = this.service().voiceResolve(body, context);
      return { ok: true, v: DCP_VERSION, result: resolution };
    });
  }
}
