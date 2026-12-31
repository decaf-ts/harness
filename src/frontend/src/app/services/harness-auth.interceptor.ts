/**
 * @module app/services/harness-auth
 * @description HTTP interceptor that asks the sign-in state again on a `401`.
 * @summary A `401` on a route that is not `/auth/*` asks `DcfHarnessAuthService.recheck`; the
 * answer decides whether the page stays (an admitted page: PIN or approval) or opens the login
 * screen. The refusal still reaches the caller unchanged.
 */
import { HttpErrorResponse, type HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { catchError, throwError } from "rxjs";
import { DcfHarnessAuthService } from "@decaf-ts/harness-core/ui/shell";

/** Whether the URL belongs to the account routes, whose refusals the forms handle themselves. */
function isAuthRoute(url: string): boolean {
  try {
    const path = new URL(url, "http://harness.local").pathname;
    return /(^|\/)auth(\/|$)/.test(path);
  } catch {
    return /(^|\/)auth(\/|$)/.test(url);
  }
}

/**
 * @description Interceptor of a refused harness request
 * @param {HttpRequest<unknown>} request - the outgoing request.
 * @param {HttpHandlerFn} next - the next interceptor in the chain.
 * @return {Observable<HttpEvent<unknown>>} the forwarded response stream.
 * @function harnessAuthInterceptor
 * @category Client
 */
export const harnessAuthInterceptor: HttpInterceptorFn = (request, next) => {
  if (isAuthRoute(request.url)) return next(request);
  const auth = inject(DcfHarnessAuthService);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        void auth.recheck();
      }
      return throwError(() => error);
    })
  );
};
