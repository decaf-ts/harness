import "reflect-metadata";
import type { RewindRouteDescriptor } from "../../shared/contracts";
import { RewindValidationError } from "../../shared/errors";
import { RewindService } from "../services/RewindService";

/** Largest accepted `POST /sessions/:id/rewind` JSON body, in bytes. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * @description Read the rewind request body as a JSON object
 * @summary Accepts an already-parsed `request.body`, otherwise streams a
 * `application/json` body up to {@link MAX_BODY_BYTES}. A non-JSON or malformed
 * body resolves to `{}` so the service raises the validation error; only an
 * oversized body rejects.
 * @param {any} request - the raw request.
 * @return {Promise<Record<string, any>>} the parsed body or an empty object.
 * @function readJsonBody
 * @category Plugins
 */
async function readJsonBody(request: any): Promise<Record<string, any>> {
  const existing = request?.body;
  if (existing && typeof existing === "object" && !Array.isArray(existing)) {
    return existing as Record<string, any>;
  }
  if (!request || typeof request.on !== "function") return {};
  const contentType = String(
    request.headers?.["content-type"] ?? ""
  ).toLowerCase();
  if (!contentType.includes("application/json")) return {};
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    request.on("data", (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        reject(
          new RewindValidationError("The rewind request body is too large")
        );
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    request.on("end", () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(
          Buffer.concat(chunks).toString("utf8")
        );
        resolve(
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed
            : {}
        );
      } catch {
        resolve({});
      }
    });
    request.on("error", (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

/**
 * @description Resolve the HTTP status for a caught error
 * @param {unknown} error - the caught failure.
 * @return {number} its `4xx`/`5xx` code, or `500` when absent or invalid.
 * @function statusOf
 * @category Plugins
 */
function statusOf(error: unknown): number {
  const code = (error as { code?: unknown })?.code;
  return typeof code === "number" && code >= 400 && code <= 599 ? code : 500;
}

/**
 * @description Write a JSON response once
 * @param {any} response - the raw response.
 * @param {number} status - the HTTP status.
 * @param {Record<string, unknown>} body - the JSON body.
 * @return {void}
 * @function writeJson
 * @category Plugins
 */
function writeJson(
  response: any,
  status: number,
  body: Record<string, unknown>
): void {
  if (response?.headersSent) return;
  response.statusCode = status;
  response.setHeader?.("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

/**
 * @description Write a caught error as a JSON error body
 * @param {any} response - the raw response.
 * @param {unknown} error - the caught failure.
 * @return {void}
 * @function writeError
 * @category Plugins
 */
function writeError(response: any, error: unknown): void {
  const status = statusOf(error);
  const name =
    (error as { name?: unknown })?.name &&
    typeof (error as { name?: unknown }).name === "string"
      ? (error as { name: string }).name
      : "RewindError";
  const message = error instanceof Error ? error.message : String(error);
  writeJson(response, status, { statusCode: status, message, error: name });
}

/**
 * @description HTTP surface of the rewind plugin
 * @summary Exposes `POST /sessions/:id/rewind` as a runtime route. The route is
 * registered through `ctx.registerRoute`, so a disabled plugin answers `404`
 * instead of keeping a stale handler.
 * @class RewindController
 * @category Plugins
 * @example
 * ```typescript
 * await fetch("http://127.0.0.1:3080/sessions/abc/rewind", {
 *   method: "POST",
 *   headers: { "content-type": "application/json" },
 *   body: JSON.stringify({ retractedUserMessageId: "msg-1" }),
 * });
 * ```
 */
export class RewindController {
  constructor(private readonly service: RewindService) {}

  /**
   * @description Build the runtime route descriptor
   * @return {RewindRouteDescriptor} `POST /sessions/:id/rewind`.
   * @method
   * @memberOf RewindController
   */
  route(): RewindRouteDescriptor {
    return {
      method: "post",
      path: "/sessions/:id/rewind",
      description:
        "Forks a session at a retracted user message into a new child session and archives the source.",
      handler: (request, response) => this.handle(request, response),
    };
  }

  /**
   * @description Handle one rewind request
   * @summary Reads `request.params.id` and the JSON body, calls
   * {@link RewindService.rewind}, and responds `200 { newSessionId,
   * sourceArchived }`. Any failure is written with its error status.
   * @param {any} request - the raw request.
   * @param {any} response - the raw response.
   * @return {Promise<void>} resolves after the response is written.
   * @method
   * @memberOf RewindController
   */
  async handle(request: any, response: any): Promise<void> {
    try {
      const sessionId = request?.params?.id;
      if (typeof sessionId !== "string" || sessionId.length === 0) {
        throw new RewindValidationError(
          "A session id is required to rewind"
        );
      }
      const body = await readJsonBody(request);
      const device = Boolean(
        request?.headers?.[Symbol.for("decaf.harness.remote-visitor")]
      );
      const result = await this.service.rewind(sessionId, {
        retractedUserMessageId: body.retractedUserMessageId as string,
        ...(device ? { deviceOrigin: true } : {}),
      });
      writeJson(response, 200, {
        newSessionId: result.newSessionId,
        sourceArchived: result.sourceArchived,
      });
    } catch (error) {
      writeError(response, error);
    }
  }
}
