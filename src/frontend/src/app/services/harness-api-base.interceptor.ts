import type { HttpInterceptorFn } from "@angular/common/http";
import {
  resolveHarnessApiBase,
  resolveHarnessApiToken,
} from "./harness-api.client";

const SERVER_RELATIVE_ROOTS = ["/files"];

/**
 * @description Angular interceptor that targets and authenticates harness requests
 * @summary Rewrites server-relative roots such as `/files` to the resolved
 * harness base URL, then, for any request whose final URL targets that base
 * (rewritten or already absolute), attaches `Authorization: Bearer <token>`
 * from {@link resolveHarnessApiToken} unless the caller already set the
 * header. This keeps REST calls aligned with the server's REST auth guard and
 * with the token used for live event streams.
 * @param {HttpRequest<unknown>} request - the outgoing request.
 * @param {HttpHandlerFn} next - the next interceptor in the chain.
 * @return {Observable<HttpEvent<unknown>>} the forwarded response stream.
 * @function harnessApiBaseInterceptor
 * @category Client
 */
export const harnessApiBaseInterceptor: HttpInterceptorFn = (request, next) => {
  const base = resolveHarnessApiBase();
  const rootRelative = SERVER_RELATIVE_ROOTS.some(
    (root) => request.url === root || request.url.startsWith(`${root}/`),
  );
  let forwarded = rootRelative
    ? request.clone({ url: `${base}${request.url}` })
    : request;
  const targetsHarnessApi =
    rootRelative ||
    forwarded.url === base ||
    forwarded.url.startsWith(`${base}/`);
  if (!targetsHarnessApi) return next(forwarded);
  const token = resolveHarnessApiToken();
  if (token && !forwarded.headers.has("Authorization")) {
    forwarded = forwarded.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }
  if (requestIsCrossOrigin(forwarded.url)) {
    forwarded = forwarded.clone({ withCredentials: true });
  }
  return next(forwarded);
};

/** Whether the request leaves the origin of the page, so its cookies ride along. */
function requestIsCrossOrigin(url: string): boolean {
  const location = (
    globalThis as {
      location?: { origin?: string; href?: string };
    }
  ).location;
  if (!location?.origin || location.origin === "null") return false;
  try {
    return new URL(url, location.href).origin !== location.origin;
  } catch {
    return false;
  }
}
