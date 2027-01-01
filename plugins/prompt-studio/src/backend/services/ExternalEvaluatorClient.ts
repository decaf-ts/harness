/**
 * @module harness-prompt-studio/backend/services/ExternalEvaluatorClient
 * @description Outbound calls of the External evaluator
 * @summary The saved URL is statically checked at save (http or https, no credentials, no blocked
 * address unless the operator set `DECAF_EGRESS_ALLOW_PRIVATE_HOSTS`). At run time the request
 * goes through `egressFetchOnce` of `@decaf-ts/integrations/web`: the host is resolved and pinned
 * and a private, loopback, link-local or reserved address sends nothing; redirects are never
 * followed, the answer must be `200` JSON of at most 64 kB and of the door 3 shape, the body of at
 * most 1 MB, and no key, token, cookie or stored header of the harness is sent.
 */
import { Service } from "@decaf-ts/core";
import {
  allowPrivateEgressFromEnvironment,
  assertEgressUrl,
  egressFetchOnce,
} from "@decaf-ts/integrations/web";
import type { PromptStudioExternalConfig } from "../../shared/evaluators.js";
import { PromptStudioValidationError } from "../../shared/errors.js";
import { redactSensitiveText } from "@decaf-ts/harness-plugin-sdk/shared";

/** Version tag of the external evaluation protocol (door 3). */
export const EXTERNAL_EVALUATOR_PROTOCOL_VERSION = 1;
/** Largest request body accepted before sending, in bytes (1 MB). */
export const EXTERNAL_REQUEST_BODY_MAX = 1024 * 1024;
/** Largest answer body accepted, in bytes (64 kB). */
export const EXTERNAL_ANSWER_BODY_MAX = 64 * 1024;

/** What one external run answers. */
export interface ExternalEvaluatorOutcome {
  status: "passed" | "failed" | "error";
  reason?: string;
  score?: number;
}

/**
 * @description Check an external evaluator URL at save
 * @summary Refuses anything that is not `http` or `https`, a URL holding credentials, or a host
 * naming a blocked address while `DECAF_EGRESS_ALLOW_PRIVATE_HOSTS` is unset. The message of the
 * egress guard is kept as the `400` reason.
 * @param {string} url - the URL typed by the person.
 * @throws {PromptStudioValidationError} with the guard's reason.
 * @function validateExternalUrl
 */
export function validateExternalUrl(url: string): void {
  try {
    assertEgressUrl(url, {
      allowPrivateHosts: allowPrivateEgressFromEnvironment(),
    });
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new PromptStudioValidationError(reason);
  }
}

function tooLarge(body: string): boolean {
  return Buffer.byteLength(body, "utf8") > EXTERNAL_REQUEST_BODY_MAX;
}

async function readLimited(
  response: Response,
  limit: number
): Promise<string | undefined> {
  const header = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(header) && header > limit) return undefined;
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

/**
 * @description Run one external evaluator against the person's service
 * @summary Posts `{ version: 1, output, variables, sent }` as JSON to the stored URL under the
 * egress guard and answers `passed`, `failed` or `error` with the answer's score and reason.
 * @param {PromptStudioExternalConfig} config - the URL and timeout.
 * @param {{ output: string; variables: unknown; sent: unknown }} payload - the completion data.
 * @param {string} [projectId] - the project of the completion; a paused or archived project sends
 * nothing.
 * @return {Promise<ExternalEvaluatorOutcome>} the outcome.
 * @function runExternalEvaluator
 */
export async function runExternalEvaluator(
  config: PromptStudioExternalConfig,
  payload: { output: string; variables: unknown; sent: unknown },
  projectId?: string
): Promise<ExternalEvaluatorOutcome> {
  try {
    validateExternalUrl(config.url);
  } catch (error: unknown) {
    return {
      status: "error",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
  if (projectId) {
    try {
      const projects = Service.get<any>("harness-projects");
      if (projects && typeof projects.stopped === "function") {
        const stop = await projects.stopped({ projectId });
        if (stop) {
          return {
            status: "error",
            reason: `The project "${stop.name ?? projectId}" is ${stop.reason} and starts nothing`,
          };
        }
      }
    } catch {
      // a missing project service sends the request as usual
    }
  }
  const body = JSON.stringify({
    version: EXTERNAL_EVALUATOR_PROTOCOL_VERSION,
    output: payload.output ?? "",
    variables: payload.variables ?? [],
    sent: payload.sent ?? [],
  });
  if (tooLarge(body)) {
    return {
      status: "error",
      reason: `The external request body is larger than ${EXTERNAL_REQUEST_BODY_MAX} bytes`,
    };
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = async (): Promise<ExternalEvaluatorOutcome> => {
    const { response } = await egressFetchOnce(
      config.url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
        },
        body,
        signal: controller.signal,
        redirect: "manual",
      } as RequestInit,
      {
        allowPrivateHosts: allowPrivateEgressFromEnvironment(),
        maxRedirects: 0,
      }
    );
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      return {
        status: "error",
        reason: `The external answer was a redirect (${response.status}); redirects are not followed`,
      };
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => undefined);
      return {
        status: "error",
        reason: `The external service answered ${response.status}`,
      };
    }
    const text = await readLimited(response, EXTERNAL_ANSWER_BODY_MAX);
    if (text === undefined) {
      return {
        status: "error",
        reason: `The external answer is larger than ${EXTERNAL_ANSWER_BODY_MAX} bytes`,
      };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        status: "error",
        reason: "The external answer is not valid JSON",
      };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        status: "error",
        reason: "The external answer is not a JSON object",
      };
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record["passed"] !== "boolean") {
      return {
        status: "error",
        reason: "The external answer carries no boolean passed",
      };
    }
    if (
      record["score"] !== undefined &&
      (typeof record["score"] !== "number" || !Number.isFinite(record["score"]))
    ) {
      return {
        status: "error",
        reason: "The external answer carries a non-numeric score",
      };
    }
    if (record["reason"] !== undefined && typeof record["reason"] !== "string") {
      return {
        status: "error",
        reason: "The external answer carries a non-string reason",
      };
    }
    const outcome: ExternalEvaluatorOutcome = {
      status: record["passed"] === true ? "passed" : "failed",
      ...(typeof record["reason"] === "string" ? { reason: record["reason"] } : {}),
      ...(typeof record["score"] === "number" && Number.isFinite(record["score"])
        ? { score: record["score"] }
        : {}),
    };
    return outcome;
  };
  try {
    const timeoutMs = Math.round((config.timeoutSeconds ?? 10) * 1000);
    return await Promise.race([
      send(),
      new Promise<ExternalEvaluatorOutcome>((resolve) => {
        timer = setTimeout(() => {
          controller.abort();
          resolve({
            status: "error",
            reason: `The external service did not answer within ${config.timeoutSeconds} s`,
          });
        }, timeoutMs);
      }),
    ]);
  } catch (error: unknown) {
    const message = redactSensitiveText(
      error instanceof Error ? error.message : String(error)
    );
    return {
      status: "error",
      reason: message || "The external request failed",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
