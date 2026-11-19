import type { HttpInterceptorFn } from "@angular/common/http";
import { resolveHarnessApiBase } from "./harness-api.client";

const SERVER_RELATIVE_ROOTS = ["/files"];

export const harnessApiBaseInterceptor: HttpInterceptorFn = (request, next) => {
  const targetsHarnessApi = SERVER_RELATIVE_ROOTS.some(
    (root) => request.url === root || request.url.startsWith(`${root}/`),
  );
  if (!targetsHarnessApi) return next(request);
  return next(
    request.clone({ url: `${resolveHarnessApiBase()}${request.url}` }),
  );
};
