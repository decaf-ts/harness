/* eslint-disable @typescript-eslint/no-require-imports -- a fresh module registry needs require */
/**
 * Load the session and schedule services in a fresh module registry, so a test
 * holds what one more process would: its own service instances and adapter
 * caches over the same files. Initialize them before the next call, since a
 * lazy adapter import uses the registry current at that moment.
 */
export function otherProcess() {
  jest.resetModules();
  require("reflect-metadata");
  return {
    SessionLogService: require("../../../../src/backend/core/session/SessionLogService")
      .SessionLogService as typeof import("../../../../src/backend/core/session/SessionLogService").SessionLogService,
    ScheduleService: require("../../../../src/backend/core/schedule/ScheduleService")
      .ScheduleService as typeof import("../../../../src/backend/core/schedule/ScheduleService").ScheduleService,
    SessionEvent: require("../../../../src/shared/session/models")
      .SessionEvent as typeof import("../../../../src/shared/session/models").SessionEvent,
    Repository: require("@decaf-ts/core")
      .Repository as typeof import("@decaf-ts/core").Repository,
  };
}
