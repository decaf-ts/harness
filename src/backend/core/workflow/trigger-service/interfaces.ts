import type { ProjectService } from "../../project/ProjectService";
import type { ScheduleService } from "../../schedule/ScheduleService";
import type { WorkflowService } from "../WorkflowService";

/**
 * @description Collaborators of {@link WorkflowTriggerService}
 * @summary The workflow service that runs documents and tells publishes,
 * removals and ends; the project service that says whether a project works
 * now; and the clock, for tests.
 * @interface WorkflowTriggerDependencies
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowTriggerDependencies {
  workflows: WorkflowService;
  projects?: Pick<ProjectService, "stopped" | "onChange">;
  /** The schedules owner; `ScheduleService.current` when absent. */
  schedules?: () => ScheduleService;
  now?: () => number;
}

/**
 * @description What a person changes when turning a trigger on or off
 * @interface WorkflowTriggerSetInput
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowTriggerSetInput {
  on: boolean;
  atOnce?: number;
  perHour?: number;
}

/**
 * @description The human check of turning a trigger on
 * @summary `approve` verifies the credential or the PIN and throws when it
 * does not; absent, a trigger that needs a person's word is refused.
 * @interface WorkflowTriggerSetOrder
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowTriggerSetOrder {
  approve?: () => Promise<unknown>;
}
