/**
 * @module harness-webhook/backend/github/GithubWebhookController
 * @description Raw HTTP handler for the signed GitHub webhook ingress.
 * @summary Serves `POST /webhooks/github/<segment>`: checks enabled and path,
 * content type (415), bounds the raw body while reading (413, stops reading),
 * required delivery/event headers (400), secret availability (503), the
 * `X-Hub-Signature-256` HMAC over the exact raw bytes (401), then parses JSON
 * (400), dispatches the delivery fire-and-forget and answers 202. Only the
 * delivery id and status are logged; the secret, signature and body never are.
 */
import {
  isWebhookPath,
  webhookPathSegment,
} from "@decaf-ts/harness-plugin-sdk/webhook-path";
import type {
  VerifiedWebhookDelivery,
  WebhookSettings,
} from "../../shared/contracts.js";
import { WebhookError } from "../../shared/errors.js";
import {
  GITHUB_DELIVERY_HEADER,
  GITHUB_EVENT_HEADER,
  GITHUB_SIGNATURE_HEADER,
  isGitHubJsonContentType,
  readSingleGitHubHeader,
  verifyGithubSignature,
} from "./signature.js";

/** HTTP refusal whose message is safe to return without request data. */
export class WebhookHttpError extends WebhookError {
  constructor(
    readonly status: 400 | 401 | 404 | 413 | 415 | 503,
    message: string
  ) {
    super(message, "WebhookHttpError", status);
  }
}

/** Dependencies for one GitHub webhook ingress handler. */
export interface GithubWebhookDependencies {
  getSettings(): WebhookSettings;
  runtime: { dispatch(delivery: VerifiedWebhookDelivery): void };
  env?: () => NodeJS.ProcessEnv;
  now?: () => number;
  log?: (entry: { deliveryId: string; status: number }) => void;
}

function headerValue(
  headers: Record<string, unknown> | undefined,
  name: string
): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, raw] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() !== wanted) continue;
    if (typeof raw === "string") return raw;
    if (Array.isArray(raw)) return raw.length === 1 ? String(raw[0]) : undefined;
  }
  return undefined;
}

function declaredLength(
  headers: Record<string, unknown> | undefined
): number | undefined {
  const value = headerValue(headers, "content-length");
  if (value === undefined) return undefined;
  if (!/^(0|[1-9]\d*)$/.test(value.trim())) {
    throw new WebhookHttpError(400, "invalid Content-Length");
  }
  const length = Number(value.trim());
  if (!Number.isSafeInteger(length)) {
    throw new WebhookHttpError(413, "request body is too large");
  }
  return length;
}

function readBoundedBody(
  request: any,
  maxBodyBytes: number
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    let declared: number | undefined;
    try {
      declared = declaredLength(request?.headers);
    } catch (error: unknown) {
      reject(
        error instanceof WebhookHttpError
          ? error
          : new WebhookHttpError(400, "invalid Content-Length")
      );
      return;
    }
    if (declared !== undefined && declared > maxBodyBytes) {
      reject(new WebhookHttpError(413, "request body is too large"));
      return;
    }
    if (request?.aborted === true || request?.destroyed === true) {
      reject(new WebhookHttpError(400, "request body was aborted"));
      return;
    }
    if (
      request?.readableEnded === true ||
      request?.complete === true ||
      request?.readable === false
    ) {
      reject(new WebhookHttpError(400, "request body was already read"));
      return;
    }
    if (typeof request?.on !== "function") {
      reject(new WebhookHttpError(400, "request body was already read"));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const cleanup = (): void => {
      request.removeListener?.("data", onData);
      request.removeListener?.("end", onEnd);
      request.removeListener?.("error", onError);
      request.removeListener?.("aborted", onError);
      request.removeListener?.("close", onClose);
    };
    const onData = (raw: Buffer | string): void => {
      if (settled) return;
      if (request?.aborted === true || request?.destroyed === true) {
        onError();
        return;
      }
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw));
      size += chunk.byteLength;
      if (size > maxBodyBytes) {
        settled = true;
        cleanup();
        request.pause?.();
        reject(new WebhookHttpError(413, "request body is too large"));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Buffer.concat(chunks, size));
    };
    const onError = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new WebhookHttpError(400, "request body was aborted"));
    };
    const onClose = (): void => {
      if (settled) return;
      if (request?.complete === true && request?.readableEnded === true) {
        onEnd();
        return;
      }
      onError();
    };
    request.on("data", onData);
    request.on("end", onEnd);
    request.on("error", onError);
    request.on("aborted", onError);
    request.on("close", onClose);
  });
}

function respond(response: any, status: number, message?: string): void {
  if (typeof response?.writeHead === "function") {
    response.writeHead(
      status,
      message === undefined
        ? undefined
        : { "content-type": "text/plain; charset=utf-8" }
    );
    response.end(message);
    return;
  }
  if (typeof response?.status === "function") {
    if (message !== undefined) {
      response.setHeader?.("content-type", "text/plain; charset=utf-8");
    }
    response.status(status);
    response.end?.(message);
    return;
  }
  response.statusCode = status;
  response.end?.(message);
}

function parseBody(rawBody: Buffer): Record<string, unknown> {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(rawBody);
  } catch {
    throw new WebhookHttpError(400, "request body is not valid UTF-8");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new WebhookHttpError(400, "request body is not valid JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new WebhookHttpError(400, "GitHub webhook payload must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

/**
 * @description Raw request handler of the signed GitHub webhook ingress
 * @class GithubWebhookController
 * @category Plugins
 */
export class GithubWebhookController {
  private readonly deps: GithubWebhookDependencies;

  constructor(deps: GithubWebhookDependencies) {
    this.deps = deps;
  }

  /**
   * @description Handle one webhook request
   * @param {any} request - the raw incoming request (before any body parser).
   * @param {any} response - the response to answer.
   * @return {Promise<void>} resolves once the response is written.
   * @method handle
   */
  readonly handle = async (request: any, response: any): Promise<void> => {
    let deliveryId = "";
    let status: number | undefined;
    try {
      const settings = this.deps.getSettings();
      const segment =
        typeof request?.params?.segment === "string"
          ? request.params.segment
          : "";
      const expectedSegment = webhookPathSegment(settings.path) ?? "";
      const incomingPath =
        typeof request?.originalUrl === "string"
          ? request.originalUrl
          : typeof request?.url === "string"
            ? request.url
            : typeof request?.path === "string"
              ? request.path
              : undefined;
      if (
        !settings.enabled ||
        !isWebhookPath(settings.path) ||
        incomingPath !== settings.path ||
        segment.length === 0 ||
        segment !== expectedSegment
      ) {
        throw new WebhookHttpError(404, "webhook not found");
      }
      const contentType = headerValue(request?.headers, "content-type");
      if (!isGitHubJsonContentType(contentType)) {
        throw new WebhookHttpError(415, "content type must be application/json");
      }
      const rawBody = await readBoundedBody(request, settings.maxBodyBytes);
      const deliveryHeader = readSingleGitHubHeader(
        request?.headers,
        GITHUB_DELIVERY_HEADER
      );
      if (!deliveryHeader.value) {
        throw new WebhookHttpError(400, `missing ${GITHUB_DELIVERY_HEADER} header`);
      }
      deliveryId = deliveryHeader.value;
      const eventHeader = readSingleGitHubHeader(
        request?.headers,
        GITHUB_EVENT_HEADER
      );
      if (!eventHeader.value) {
        throw new WebhookHttpError(400, `missing ${GITHUB_EVENT_HEADER} header`);
      }
      const env = this.deps.env?.() ?? process.env;
      const secret = env[settings.secretEnv];
      if (typeof secret !== "string" || secret.length === 0) {
        throw new WebhookHttpError(503, "GitHub webhook secret is unavailable");
      }
      const signatureHeader = readSingleGitHubHeader(
        request?.headers,
        GITHUB_SIGNATURE_HEADER
      );
      if (
        !signatureHeader.value ||
        !verifyGithubSignature(secret, rawBody, signatureHeader.value)
      ) {
        throw new WebhookHttpError(401, "invalid webhook signature");
      }
      const payload = parseBody(rawBody);
      const delivery: VerifiedWebhookDelivery<"github"> = {
        kind: "github",
        source: settings.source,
        deliveryId,
        event: { name: eventHeader.value, payload },
        receivedAt: this.deps.now?.() ?? Date.now(),
      };
      this.deps.runtime.dispatch(delivery);
      status = 202;
      respond(response, 202);
    } catch (error: unknown) {
      if (error instanceof WebhookHttpError) {
        status = error.status;
        respond(response, error.status, error.message);
      } else {
        status = 503;
        respond(response, 503, "webhook ingress is unavailable");
      }
    } finally {
      try {
        this.deps.log?.({ deliveryId, status: status ?? 503 });
      } catch {
        // Logging must never affect the response.
      }
    }
  };
}

/**
 * @description Build one GitHub webhook ingress handler
 * @param {GithubWebhookDependencies} deps - settings source, runtime and logger.
 * @return {GithubWebhookController} the configured handler.
 * @function createGithubWebhookController
 * @category Plugins
 */
export function createGithubWebhookController(
  deps: GithubWebhookDependencies
): GithubWebhookController {
  return new GithubWebhookController(deps);
}
