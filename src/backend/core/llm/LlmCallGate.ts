/**
 * @module core/llm/LlmCallGate
 * @description Admission checks for model calls that have no conversation
 * @summary Core service `harness-llm-call-gate`: the server registers its
 * paused-project and budget checks here, and a caller asks `check` before a
 * call starts. A check that throws is logged as a warning and the call goes on.
 */
import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";

const log = Logging.for("HarnessLlmCallGate");

/** The call a gate check decides on. */
export interface LlmCallInput {
  projectId?: string;
  provider?: string;
  runId?: string;
}

/** A refused call: the reason shown to the person and whether the limit only asks. */
export interface LlmCallStop {
  reason: string;
  ask: boolean;
}

/** A check registered on the gate. */
export type LlmCallCheck = (
  call: LlmCallInput
) => LlmCallStop | undefined | Promise<LlmCallStop | undefined>;

/**
 * @description Admission gate for model calls outside a conversation
 * @summary `use` registers a check and returns its disposer; `check` asks every
 * registered check in registration order and answers the first stop, or
 * `undefined` when all pass. A check that throws is logged as a warning and
 * skipped, so the call continues.
 * @class LlmCallGate
 * @extends Service
 * @category Llm
 */
@service("harness-llm-call-gate")
export class LlmCallGate extends Service {
  private readonly checks = new Set<LlmCallCheck>();

  constructor() {
    super();
  }

  /**
   * @description Register a check asked before a call
   * @param {LlmCallCheck} check - the check to ask.
   * @return {function(): void} removes the check.
   */
  use(check: LlmCallCheck): () => void {
    this.checks.add(check);
    return () => {
      this.checks.delete(check);
    };
  }

  /**
   * @description Ask every registered check; answer the first stop
   * @param {LlmCallInput} call - the project, provider and run of the call.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<LlmCallStop | undefined>} the stop, or `undefined` when the call may start.
   */
  async check(
    call: LlmCallInput,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmCallStop | undefined> {
    const { log: logger } = (await this.logCtx(args, "check", true)).for(
      this.check
    );
    for (const check of [...this.checks]) {
      let stop: LlmCallStop | undefined;
      try {
        stop = await check(call);
      } catch (error: unknown) {
        logger.warn("An LLM call gate check failed; the call goes on", {
          projectId: call.projectId,
          provider: call.provider,
          runId: call.runId,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
      if (stop) {
        log.debug("An LLM call gate check stopped the call", {
          projectId: call.projectId,
          provider: call.provider,
          runId: call.runId,
          reason: stop.reason,
        });
        return stop;
      }
    }
    return undefined;
  }
}
