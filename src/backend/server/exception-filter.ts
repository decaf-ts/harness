import "reflect-metadata";
import { ArgumentsHost, Catch, NotFoundException } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { DecafExceptionFilter } from "@decaf-ts/for-nest";
import { LoggedEnvironment } from "@decaf-ts/logging";
import { HierarchyValidationError } from "../core/hierarchy/errors";
import { GoalError } from "../core/goal/errors";
import { WorkspaceError } from "../core/workspace/errors";
import { HarnessHomeError } from "../core/home/errors";

/**
 * @description Harness exception filter
 * @summary Extends the decaf Nest exception filter to reshape unmapped
 * `NotFoundException` responses into the harness error envelope. Known
 * exceptions keep the decaf handling; `NotFoundException` is logged through
 * `logError` and answered with `status`, `error`, `timestamp`, `path`, and
 * `method`. Error names are hidden in production while messages are exposed
 * outside it.
 * @param {ModuleRef} [moduleRef] - optional Nest module reference used to resolve services while logging.
 * @class HarnessExceptionFilter
 * @extends DecafExceptionFilter
 * @category Server
 */
@Catch()
export class HarnessExceptionFilter extends DecafExceptionFilter {
  constructor(moduleRef?: ModuleRef) {
    super(
      moduleRef as unknown as ConstructorParameters<
        typeof DecafExceptionFilter
      >[0]
    );
  }

  /**
   * @description Convert an exception into an HTTP response
   * @summary Handles `NotFoundException` directly and delegates every other
   * exception to the decaf base filter.
   * @param {Error} exception - the thrown exception.
   * @param {ArgumentsHost} host - the Nest arguments host.
   * @returns {Promise<void>} resolves once the response or delegated handling completes.
   */
  override async catch(exception: Error, host: ArgumentsHost) {
    if (exception instanceof NotFoundException) {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse();
      const request = ctx.getRequest();
      const status = exception.getStatus();
      await this.logError(request, exception);
      response.status(status).json({
        status,
        error:
          LoggedEnvironment.env === "production"
            ? exception.name
            : exception.message,
        timestamp: new Date().toISOString(),
        path: request.url,
        method: request.method,
      });
      return;
    }
    if (exception instanceof GoalError) {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse();
      const request = ctx.getRequest();
      const status = exception.code;
      await this.logError(request, exception);
      response.status(status).json({
        status,
        error:
          LoggedEnvironment.env === "production"
            ? `[${exception.name}][${status}]`
            : exception.message,
        reason: exception.reason,
        code: exception.reason,
        timestamp: new Date().toISOString(),
        path: request.url,
        method: request.method,
      });
      return;
    }
    if (exception instanceof WorkspaceError) {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse();
      const request = ctx.getRequest();
      await this.logError(request, exception);
      response.status(exception.code).json({
        status: exception.code,
        error:
          LoggedEnvironment.env === "production"
            ? `[${exception.name}][${exception.code}]`
            : exception.message,
        reason: exception.reason,
        ...(exception.activity ? { activity: exception.activity } : {}),
        timestamp: new Date().toISOString(),
        path: request.url,
        method: request.method,
      });
      return;
    }
    if (exception instanceof HarnessHomeError) {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse();
      const request = ctx.getRequest();
      await this.logError(request, exception);
      response.status(exception.code).json({
        status: exception.code,
        error:
          LoggedEnvironment.env === "production"
            ? `[${exception.name}][${exception.code}]`
            : exception.message,
        reason: exception.reason,
        code: exception.reason,
        timestamp: new Date().toISOString(),
        path: request.url,
        method: request.method,
      });
      return;
    }
    if (exception instanceof HierarchyValidationError) {
      // Surface the per-issue list (cycle, depth, duplicate, parent, …) so the
      // Studio hierarchy editor can render the exact backend validation reason
      // inline instead of only a generic summary message.
      const ctx = host.switchToHttp();
      const response = ctx.getResponse();
      const request = ctx.getRequest();
      await this.logError(request, exception);
      response.status(422).json({
        status: 422,
        error:
          LoggedEnvironment.env === "production"
            ? `[HierarchyValidationError][422]`
            : exception.message,
        issues: exception.issues,
        timestamp: new Date().toISOString(),
        path: request.url,
        method: request.method,
      });
      return;
    }
    return super.catch(exception, host);
  }
}
