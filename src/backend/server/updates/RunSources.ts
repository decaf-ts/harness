import type { MaybeContextualArg } from "@decaf-ts/core";
import { AGENTIC_RUN_UPDATES, WORKFLOW_RUN_UPDATES } from "../../../shared/updates";
import type { AgenticRunService } from "../../core/agentic/AgenticRunService";
import type { WorkflowService } from "../../core/workflow/WorkflowService";

/**
 * @description The services the workflow run source reads
 * @summary The run lookup proves the run exists before a page listens; the live half of the
 * service emits each event of the run from now on.
 * @interface WorkflowRunSourceDependencies
 * @category Server
 */
export interface WorkflowRunSourceDependencies {
  /** Proves the run exists before a page listens. */
  getRun: WorkflowService["getRun"];
  /** Emits each live event of the run. */
  liveRun: WorkflowService["liveRun"];
}

/**
 * @description One workflow run as a source of updates
 * @summary An item is a run id. `check` reads the run and refuses an unknown one; `open`
 * subscribes to the live half of the workflow service and sends each event from now on as a piece.
 * It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class WorkflowRunSource
 * @category Server
 */
export class WorkflowRunSource {
  readonly name = WORKFLOW_RUN_UPDATES;
  private readonly args: MaybeContextualArg<any>;

  /**
   * @param {WorkflowRunSourceDependencies} deps - the run lookup and its live events.
   * @param {...MaybeContextualArg} args - decaf context given to the workflow service.
   */
  constructor(
    private readonly deps: WorkflowRunSourceDependencies,
    ...args: MaybeContextualArg<any>
  ) {
    this.args = args;
  }

  /**
   * @param {string} id - the run id.
   * @returns {Promise<void>} resolves for a known run.
   * @throws {WorkflowRunNotFoundError} (404) for an unknown run.
   */
  async check(id: string): Promise<void> {
    await this.deps.getRun(id, ...this.args);
  }

  /**
   * @param {string} id - the run id.
   * @param {function(unknown=): Promise<void>} changed - called with each live run event.
   * @returns {Promise<function(): void>} ends the subscription to the live events.
   */
  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    const subscription = this.deps.liveRun(id, ...this.args).subscribe({
      next: (event) => void changed(event),
      error: () => undefined,
    });
    return () => subscription.unsubscribe();
  }
}

/**
 * @description The services the agentic run source reads
 * @summary The run lookup proves the run exists before a page listens; the live half of the
 * service emits each event of the run's conversations from now on.
 * @interface AgenticRunSourceDependencies
 * @category Server
 */
export interface AgenticRunSourceDependencies {
  /** Proves the run exists before a page listens. */
  get: AgenticRunService["get"];
  /** Emits each live frame of the run. */
  liveRun: AgenticRunService["liveRun"];
}

/**
 * @description One agentic run as a source of updates
 * @summary An item is a run id. `check` reads the run and refuses an unknown one; `open`
 * subscribes to the live half of the agentic service and sends each frame from now on as a piece,
 * a child that begins later included. It has the shape of the `UpdateSource` of
 * `@decaf-ts/harness/shared`.
 * @class AgenticRunSource
 * @category Server
 */
export class AgenticRunSource {
  readonly name = AGENTIC_RUN_UPDATES;
  private readonly args: MaybeContextualArg<any>;

  /**
   * @param {AgenticRunSourceDependencies} deps - the run lookup and its live frames.
   * @param {...MaybeContextualArg} args - decaf context given to the agentic service.
   */
  constructor(
    private readonly deps: AgenticRunSourceDependencies,
    ...args: MaybeContextualArg<any>
  ) {
    this.args = args;
  }

  /**
   * @param {string} id - the run id.
   * @returns {Promise<void>} resolves for a known run.
   * @throws {AgenticRunNotFoundError} (404) for an unknown run.
   */
  async check(id: string): Promise<void> {
    await this.deps.get(id, ...this.args);
  }

  /**
   * @param {string} id - the run id.
   * @param {function(unknown=): Promise<void>} changed - called with each live run frame.
   * @returns {Promise<function(): void>} ends the subscription to the live frames.
   */
  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    const subscription = this.deps.liveRun(id, ...this.args).subscribe({
      next: (frame) => void changed(frame),
      error: () => undefined,
    });
    return () => subscription.unsubscribe();
  }
}
