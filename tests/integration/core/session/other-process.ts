import { vi } from "vitest";

/**
 * Load the session and schedule services in a fresh module graph, so a test
 * holds what one more process would: its own service instances and adapter
 * caches over the same files. Initialize them before the next call, since a
 * lazy adapter import uses the registry current at that moment.
 */
export async function otherProcess() {
  vi.resetModules();
  await import("reflect-metadata");
  const { SessionLogService } = await import(
    "../../../../src/backend/core/session/SessionLogService"
  );
  const { ScheduleService } = await import(
    "../../../../src/backend/core/schedule/ScheduleService"
  );
  const { SessionEvent } = await import(
    "../../../../src/shared/session/models"
  );
  const { Repository } = await import("@decaf-ts/core");
  return { SessionLogService, ScheduleService, SessionEvent, Repository };
}
