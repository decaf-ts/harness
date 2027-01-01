/**
 * @description Default in-memory {@link StoryboardAdapter} used by the control plugin until a UI host installs its own.
 */
import { randomUUID } from "node:crypto";
import { controlError } from "@decaf-ts/integrations/control";
import type {
  StoryboardAdapter,
  StoryboardEventDraft,
  StoryboardPatch,
  StoryboardRun,
  StoryboardState,
  StoryboardStep,
} from "../../shared/index.js";

function nowIso(): string {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validateSteps(raw: unknown): StoryboardStep[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw controlError("VALIDATION", "storyboard steps must be an array");
  }
  return raw.map((entry, index) => {
    if (!isRecord(entry)) {
      throw controlError("VALIDATION", `storyboard step ${index} must be an object`);
    }
    const step = { ...(entry as StoryboardStep) };
    if (step.selector !== undefined || step.screenshot !== undefined) {
      if (step.fallback !== true) {
        throw controlError(
          "VALIDATION",
          `storyboard step ${index} uses selector/screenshot without fallback:true`,
          { step: index }
        );
      }
    }
    if (step.action !== undefined) {
      if (
        !isRecord(step.action) ||
        step.action.type !== "control" ||
        typeof step.action.surface !== "string" ||
        typeof step.action.op !== "string"
      ) {
        throw controlError(
          "VALIDATION",
          `storyboard step ${index} action must be { type: "control", surface, op, target?, args? }`,
          { step: index }
        );
      }
      if (
        step.action.args !== undefined &&
        !isRecord(step.action.args)
      ) {
        throw controlError(
          "VALIDATION",
          `storyboard step ${index} control action args must be an object`,
          { step: index }
        );
      }
    }
    if (step.targetRef !== undefined && typeof step.targetRef !== "string") {
      throw controlError(
        "VALIDATION",
        `storyboard step ${index} targetRef must be a string`,
        { step: index }
      );
    }
    if (step.id !== undefined && typeof step.id !== "string") {
      throw controlError(
        "VALIDATION",
        `storyboard step ${index} id must be a string`,
        { step: index }
      );
    }
    return step;
  }).map((step, index) => ({
    ...step,
    id: step.id && step.id.trim() ? step.id : `step-${index + 1}`,
  }));
}

function normalizeWhitelist(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== "string")) {
    throw controlError("VALIDATION", "whitelistRefs must be an array of strings");
  }
  return [...(raw as string[])];
}

function stateOf(run: StoryboardRun): StoryboardState {
  return {
    run: run.run,
    rev: run.rev,
    status: run.status,
    ...(run.title !== undefined ? { title: run.title } : {}),
    ...(run.controlSession !== undefined
      ? { controlSession: run.controlSession }
      : {}),
    ...(run.currentStep !== undefined ? { currentStep: run.currentStep } : {}),
    completedSteps: [...run.completedSteps],
    steps: run.steps.map((step) => ({ ...step })),
    whitelistRefs: [...run.whitelistRefs],
    ...(run.targetRef !== undefined ? { targetRef: run.targetRef } : {}),
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
    ...(run.finishedAt !== undefined ? { finishedAt: run.finishedAt } : {}),
  };
}

/**
 * @description In-memory implementation of the storyboard adapter contract
 * @summary Stores storyboard runs in a process-local map, enforces control
 * session scoping, validates step descriptors (selector/screenshot require
 * `fallback: true`; control actions require `type`, `surface` and `op`), bumps
 * the run revision on every mutation, applies optimistic `rev` checks on
 * patching, and returns event drafts for `step.shown`, `step.completed` and
 * `run.finished`. State is lost when the process exits; a UI layer replaces
 * this adapter through `ControlService.setStoryboardAdapter` for durable or
 * UI-owned storyboards.
 * @class InMemoryStoryboardAdapter
 * @implements StoryboardAdapter
 * @category Control
 * @example
 * ```typescript
 * const adapter = new InMemoryStoryboardAdapter();
 * const { run } = await adapter.start(
 *   { title: "Review", steps: [{ title: "Open file", action: { type: "control", surface: "session", op: "session.focus" } }] },
 *   { controlSession: "s1" }
 * );
 * await adapter.complete({ run: run.run }, { controlSession: "s1" });
 * ```
 */
export class InMemoryStoryboardAdapter implements StoryboardAdapter {
  private readonly runs = new Map<string, StoryboardRun>();

  /**
   * @param {Function} [now=nowIso] - clock returning ISO timestamps, injectable for deterministic tests.
   */
  constructor(private readonly now: () => string = nowIso) {}

  private scoped(
    run: StoryboardRun | undefined,
    context: { controlSession?: string }
  ): StoryboardRun {
    if (!run) {
      throw controlError("NOT_FOUND", "storyboard run was not found", {
        surface: "storyboard",
      });
    }
    if (
      context.controlSession !== undefined &&
      run.controlSession !== undefined &&
      run.controlSession !== context.controlSession
    ) {
      throw controlError("NOT_FOUND", "storyboard run was not found", {
        surface: "storyboard",
      });
    }
    return run;
  }

  /**
   * Lists visible storyboard runs sorted by most recent update.
   * @param {{ status?: string, limit?: number }} input - optional status filter and limit (bounded to 100, default 20).
   * @param {{ controlSession?: string }} context - session scope; runs of other sessions are hidden.
   * @return {Promise<{ runs: StoryboardState[] }>} the matching run snapshots.
   * @function list
   */
  async list(
    input: { status?: string; limit?: number },
    context: { controlSession?: string }
  ): Promise<{ runs: StoryboardState[] }> {
    const limit =
      typeof input.limit === "number" && input.limit > 0
        ? Math.min(Math.floor(input.limit), 100)
        : 20;
    const runs = [...this.runs.values()]
      .filter(
        (run) =>
          context.controlSession === undefined ||
          run.controlSession === undefined ||
          run.controlSession === context.controlSession
      )
      .filter((run) => !input.status || run.status === input.status)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, limit)
      .map(stateOf);
    return { runs };
  }

  /**
   * Reads one storyboard run snapshot.
   * @param {{ run: string }} input - the run id.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState }>} the run snapshot.
   * @throws {ControlError} `NOT_FOUND` when the run does not exist or is scoped to another session.
   * @function get
   */
  async get(
    input: { run: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState }> {
    const run = this.scoped(this.runs.get(input.run), context);
    return { run: stateOf(run) };
  }

  /**
   * Creates a new running storyboard run.
   * @summary Validates the supplied steps (assigning default ids `step-<n>`),
   * normalizes the whitelist, assigns a `sbr_` id and revision 1, sets the
   * first step as current when present, and emits a `step.shown` draft.
   * @param {Object} input - optional title, steps, target/whitelist refs, and control session.
   * @param {{ controlSession?: string }} context - fallback control session scope.
   * @return {Promise<{ run: StoryboardState, events?: StoryboardEventDraft[] }>} the new run and event drafts.
   * @function start
   */
  async start(
    input: {
      title?: string;
      steps?: StoryboardStep[];
      targetRef?: string;
      whitelistRefs?: string[];
      controlSession?: string;
    },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; events?: StoryboardEventDraft[] }> {
    const steps = validateSteps(input.steps);
    const whitelist = normalizeWhitelist(input.whitelistRefs) ?? [];
    const timestamp = this.now();
    const runId = `sbr_${randomUUID().slice(0, 12)}`;
    const controlSession = input.controlSession ?? context.controlSession;
    const run: StoryboardRun = {
      run: runId,
      rev: 1,
      ...(typeof input.title === "string" ? { title: input.title } : {}),
      status: "running",
      ...(controlSession !== undefined ? { controlSession } : {}),
      ...(typeof input.targetRef === "string"
        ? { targetRef: input.targetRef }
        : {}),
      whitelistRefs: whitelist,
      ...(steps.length ? { currentStep: steps[0].id as string } : {}),
      steps,
      completedSteps: [],
      startedAt: timestamp,
      updatedAt: timestamp,
    };
    this.runs.set(runId, run);
    const events: StoryboardEventDraft[] = [];
    if (run.currentStep) {
      events.push({
        name: "step.shown",
        target: runId,
        payload: {
          run: runId,
          rev: run.rev,
          step: run.currentStep,
          index: 0,
          stepDescriptor: steps[0] as unknown as Record<string, unknown>,
        },
      });
    }
    return { run: stateOf(run), events };
  }

  /**
   * Patches a running storyboard run with optional revision CAS.
   * @summary Applying `rev` requires it to match the current run revision
   * (`STALE_REVISION` otherwise); patches may update title, steps, target/whitelist
   * refs and the current step. Emits `step.shown` when a current step remains.
   * @param {{ run: string, patch: StoryboardPatch, rev?: number }} input - run id, patch and expected revision.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState, events?: StoryboardEventDraft[] }>} the updated run and event drafts.
   * @throws {ControlError} `NOT_FOUND`, `CONFLICT`, `STALE_REVISION`, or `VALIDATION`.
   * @function patch
   */
  async patch(
    input: { run: string; patch: StoryboardPatch; rev?: number },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; events?: StoryboardEventDraft[] }> {
    const run = this.scoped(this.runs.get(input.run), context);
    if (run.status !== "running") {
      throw controlError("CONFLICT", "storyboard run is not running", {
        run: run.run,
        status: run.status,
      });
    }
    if (input.rev !== undefined && input.rev !== run.rev) {
      throw controlError("STALE_REVISION", "storyboard run revision is stale", {
        current: stateOf(run),
        rev: run.rev,
      });
    }
    const patch = isRecord(input.patch) ? input.patch : {};
    if (patch.steps !== undefined) run.steps = validateSteps(patch.steps);
    if (patch.title !== undefined) {
      if (typeof patch.title !== "string") {
        throw controlError("VALIDATION", "storyboard title must be a string");
      }
      run.title = patch.title;
    }
    if (patch.targetRef !== undefined) {
      if (typeof patch.targetRef !== "string") {
        throw controlError("VALIDATION", "storyboard targetRef must be a string");
      }
      run.targetRef = patch.targetRef;
    }
    if (patch.whitelistRefs !== undefined) {
      run.whitelistRefs = normalizeWhitelist(patch.whitelistRefs) ?? [];
    }
    if (patch.currentStep !== undefined) {
      if (
        typeof patch.currentStep !== "string" ||
        !run.steps.some((step) => step.id === patch.currentStep)
      ) {
        throw controlError("VALIDATION", "storyboard currentStep is not a known step");
      }
      run.currentStep = patch.currentStep;
    } else if (
      run.currentStep &&
      !run.steps.some((step) => step.id === run.currentStep)
    ) {
      run.currentStep = run.steps[0]?.id;
    }
    run.rev += 1;
    run.updatedAt = this.now();
    const events: StoryboardEventDraft[] = [];
    if (run.currentStep) {
      const index = run.steps.findIndex((step) => step.id === run.currentStep);
      events.push({
        name: "step.shown",
        target: run.run,
        payload: {
          run: run.run,
          rev: run.rev,
          step: run.currentStep,
          index,
          patched: true,
        },
      });
    }
    return { run: stateOf(run), events };
  }

  /**
   * Navigates a running storyboard run to another step.
   * @summary Accepts a step id, numeric index, or `next`/`prev` direction;
   * out-of-range targets raise `VALIDATION`. Emits a `step.shown` draft.
   * @param {{ run: string, to?: string | number, direction?: "next" | "prev" }} input - run id and navigation target.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState, events?: StoryboardEventDraft[] }>} the updated run and event drafts.
   * @function nav
   */
  async nav(
    input: { run: string; to?: string | number; direction?: "next" | "prev" },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; events?: StoryboardEventDraft[] }> {
    const run = this.scoped(this.runs.get(input.run), context);
    if (run.status !== "running") {
      throw controlError("CONFLICT", "storyboard run is not running", {
        run: run.run,
        status: run.status,
      });
    }
    let index = run.steps.findIndex((step) => step.id === run.currentStep);
    if (index < 0) index = 0;
    if (typeof input.to === "number") {
      index = Math.floor(input.to);
    } else if (typeof input.to === "string") {
      const byId = run.steps.findIndex((step) => step.id === input.to);
      const byIndex = /^\d+$/.test(input.to) ? Number(input.to) : NaN;
      index = byId >= 0 ? byId : Number.isInteger(byIndex) ? byIndex : -1;
    } else if (input.direction === "prev") {
      index -= 1;
    } else {
      index += 1;
    }
    if (index < 0 || index >= run.steps.length) {
      throw controlError("VALIDATION", "storyboard navigation target is out of range", {
        run: run.run,
        steps: run.steps.length,
      });
    }
    run.currentStep = run.steps[index].id as string;
    run.rev += 1;
    run.updatedAt = this.now();
    return {
      run: stateOf(run),
      events: [
        {
          name: "step.shown",
          target: run.run,
          payload: {
            run: run.run,
            rev: run.rev,
            step: run.currentStep,
            index,
          },
        },
      ],
    };
  }

  /**
   * Completes a step and advances or finishes the storyboard run.
   * @summary Marks the given or current step completed, advances to the next
   * step (`step.shown`) or marks the run completed with `run.finished` when all
   * steps are done. Emits `step.completed` with the new revision.
   * @param {{ run: string, step?: string }} input - run id and optional step id.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState, events?: StoryboardEventDraft[] }>} the updated run and event drafts.
   * @function complete
   */
  async complete(
    input: { run: string; step?: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; events?: StoryboardEventDraft[] }> {
    const run = this.scoped(this.runs.get(input.run), context);
    if (run.status !== "running") {
      throw controlError("CONFLICT", "storyboard run is not running", {
        run: run.run,
        status: run.status,
      });
    }
    const stepId = input.step ?? run.currentStep;
    if (!stepId || !run.steps.some((step) => step.id === stepId)) {
      throw controlError("VALIDATION", "storyboard step is not known", {
        run: run.run,
      });
    }
    if (!run.completedSteps.includes(stepId)) run.completedSteps.push(stepId);
    const events: StoryboardEventDraft[] = [
      {
        name: "step.completed",
        target: run.run,
        payload: { run: run.run, step: stepId },
      },
    ];
    const currentIndex = run.steps.findIndex((step) => step.id === stepId);
    const next = run.steps[currentIndex + 1];
    if (next) {
      run.currentStep = next.id as string;
      events.push({
        name: "step.shown",
        target: run.run,
        payload: {
          run: run.run,
          step: run.currentStep,
          index: currentIndex + 1,
        },
      });
    } else if (run.completedSteps.length >= run.steps.length) {
      run.status = "completed";
      run.finishedAt = this.now();
      events.push({
        name: "run.finished",
        target: run.run,
        payload: { run: run.run, status: "completed" },
      });
    }
    run.rev += 1;
    run.updatedAt = this.now();
    for (const event of events) event.payload = { ...event.payload, rev: run.rev };
    return { run: stateOf(run), events };
  }

  /**
   * Aborts a running storyboard run with an optional reason.
   * @param {{ run: string, reason?: string }} input - run id and optional abort reason.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState, events?: StoryboardEventDraft[] }>} the aborted run and a `run.finished` draft.
   * @function abort
   */
  async abort(
    input: { run: string; reason?: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; events?: StoryboardEventDraft[] }> {
    const run = this.scoped(this.runs.get(input.run), context);
    if (run.status !== "running") {
      throw controlError("CONFLICT", "storyboard run is not running", {
        run: run.run,
        status: run.status,
      });
    }
    run.status = "aborted";
    if (typeof input.reason === "string") run.reason = input.reason;
    run.rev += 1;
    run.updatedAt = this.now();
    run.finishedAt = run.updatedAt;
    return {
      run: stateOf(run),
      events: [
        {
          name: "run.finished",
          target: run.run,
          payload: {
            run: run.run,
            status: "aborted",
            rev: run.rev,
            ...(run.reason !== undefined ? { reason: run.reason } : {}),
          },
        },
      ],
    };
  }

  /**
   * Ends a running storyboard run successfully.
   * @param {{ run: string }} input - the run id to end.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState, events?: StoryboardEventDraft[] }>} the completed run and a `run.finished` draft.
   * @function end
   */
  async end(
    input: { run: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; events?: StoryboardEventDraft[] }> {
    const run = this.scoped(this.runs.get(input.run), context);
    if (run.status !== "running") {
      throw controlError("CONFLICT", "storyboard run is not running", {
        run: run.run,
        status: run.status,
      });
    }
    run.status = "completed";
    run.rev += 1;
    run.updatedAt = this.now();
    run.finishedAt = run.updatedAt;
    return {
      run: stateOf(run),
      events: [
        {
          name: "run.finished",
          target: run.run,
          payload: { run: run.run, status: "completed", rev: run.rev },
        },
      ],
    };
  }

  /**
   * Reads the compact state of one storyboard run.
   * @param {{ run: string }} input - the run id.
   * @param {{ controlSession?: string }} context - session scope for access enforcement.
   * @return {Promise<{ run: StoryboardState }>} the run snapshot.
   * @function state
   */
  async state(
    input: { run: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState }> {
    const run = this.scoped(this.runs.get(input.run), context);
    return { run: stateOf(run) };
  }
}
