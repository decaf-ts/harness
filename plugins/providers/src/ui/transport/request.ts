/**
 * @module harness-providers/ui/transport/request
 * @description One request of the clients of the providers plugin.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import type { ProvidersClientOptions } from "./providers.client";

/**
 * @description Send one JSON request to the harness
 * @summary A refused one throws the server's own message, which the screen shows; it never carries a key.
 * @param {string} baseUrl - Harness API base URL, without a trailing slash.
 * @param {ProvidersClientOptions} options - token and fetch overrides.
 * @param {string} method - HTTP method.
 * @param {string} path - path of the route.
 * @param {unknown} [body] - sent as JSON.
 * @return {Promise<T>} the parsed answer.
 * @throws {HarnessError} `ProvidersRequestError` with the status of a refused request.
 * @function requestJson
 */
export async function requestJson<T>(
  baseUrl: string,
  { token, fetchImpl }: ProvidersClientOptions,
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  const response = await (fetchImpl ?? globalThis.fetch.bind(globalThis))(baseUrl + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let answer: any;
  try {
    answer = text ? JSON.parse(text) : undefined;
  } catch {
    answer = undefined;
  }
  if (!response.ok) {
    throw new HarnessError(failureReason(answer) ?? `HTTP ${response.status}`, "ProvidersRequestError", response.status);
  }
  return answer as T;
}
