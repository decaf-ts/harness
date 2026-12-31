/**
 * @module app/services/api-credentials
 * @description Keeps cookies on cross-origin requests of the page to the harness API.
 * @summary The `fetch` wrapper is installed only when the API origin differs from the page origin;
 * with the same origin it is not installed and nothing is added to any request. HttpClient gets
 * `withCredentials` from `harnessApiBaseInterceptor`; the live streams already send credentials.
 */
import { resolveHarnessApiBase } from "./harness-api.client";

/** Minimal scope the wrapper reads and writes. */
export interface FetchCredentialsScope {
  fetch?: typeof fetch;
  location?: { origin?: string; href?: string };
  [key: string]: unknown;
}

function originOf(url: string, base?: string): string | undefined {
  try {
    return new URL(url, base).origin;
  } catch {
    return undefined;
  }
}

/**
 * @description Whether the harness API origin differs from the page origin
 * @param {FetchCredentialsScope} [scope] - scope holding the location and the API base global.
 * @return {boolean} true when the API leaves the origin of the page.
 * @function harnessApiIsCrossOrigin
 */
export function harnessApiIsCrossOrigin(
  scope: FetchCredentialsScope = globalThis as unknown as FetchCredentialsScope,
): boolean {
  const page = scope.location;
  if (!page?.origin || page.origin === "null") return false;
  const apiOrigin = originOf(
    resolveHarnessApiBase(scope as Record<string, unknown>),
    page.href,
  );
  return apiOrigin !== undefined && apiOrigin !== page.origin;
}

/**
 * @description Wraps `fetch` to send cookies on cross-origin requests
 * @summary Installed in `main.ts` once the environment is published as globals. Only when the API
 * origin differs from the page origin: same-origin calls are untouched. A request that already
 * says which credentials to send keeps its choice.
 * @param {FetchCredentialsScope} [scope] - scope holding `fetch`, `location` and the API base global.
 * @return {function(): void} removes the wrapper, when installed.
 * @function installHarnessFetchCredentials
 */
export function installHarnessFetchCredentials(
  scope: FetchCredentialsScope = globalThis as unknown as FetchCredentialsScope,
): () => void {
  const original = scope.fetch;
  if (typeof original !== "function" || !harnessApiIsCrossOrigin(scope)) {
    return () => undefined;
  }
  const page = scope.location!;
  const wrapped = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;
    const origin = originOf(raw, page.href);
    if (origin === undefined || origin === page.origin) {
      return original.call(scope, input, init);
    }
    if (init && "credentials" in init && init.credentials !== undefined) {
      return original.call(scope, input, init);
    }
    if (typeof Request !== "undefined" && input instanceof Request && !init) {
      return original.call(scope, new Request(input, { credentials: "include" }));
    }
    return original.call(scope, input, { ...(init ?? {}), credentials: "include" });
  }) as typeof fetch;
  scope.fetch = wrapped;
  return () => {
    if (scope.fetch === wrapped) scope.fetch = original;
  };
}
