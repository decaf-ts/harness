import { TaskHandler } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  SCHEDULE_DELIVERY_CLASSIFICATION,
  type ScheduleDeliveryResult,
} from "./types";

/** Input carried by one `schedule/deliver` core task. */
export interface ScheduleDeliveryTaskInput {
  scheduleId: string;
  occurrenceAt: number;
}

/** Delivery callback bound by {@link ScheduleService} while it is active. */
export type ScheduleDeliveryRunner = (
  scheduleId: string,
  occurrenceAt: number
) => Promise<ScheduleDeliveryResult | undefined>;

let activeRunner: ScheduleDeliveryRunner | undefined;

/** Bind the active schedule service as the task engine delivery runner. */
export function setScheduleDeliveryRunner(
  runner: ScheduleDeliveryRunner | undefined
): void {
  activeRunner = runner;
}

/**
 * Core task handler that turns one due occurrence into a durable session
 * delivery.
 *
 * The handler intentionally holds no state: the owning {@link ScheduleService}
 * binds itself through {@link setScheduleDeliveryRunner} while active, so the
 * generic `@decaf-ts/core` task engine can execute deliveries on its own loop.
 */
export class ScheduleDeliveryHandler extends TaskHandler<
  ScheduleDeliveryTaskInput,
  ScheduleDeliveryResult | undefined
> {
  constructor() {
    super();
  }

  override get type(): string {
    return SCHEDULE_DELIVERY_CLASSIFICATION;
  }

  async run(
    input: ScheduleDeliveryTaskInput
  ): Promise<ScheduleDeliveryResult | undefined> {
    if (!activeRunner) {
      throw new HarnessError(
        "schedule delivery task ran without an active schedule service",
        "ScheduleDeliveryError",
        503
      );
    }
    return activeRunner(input.scheduleId, input.occurrenceAt);
  }
}
