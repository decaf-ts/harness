import {
  StoryboardTutorialEngine,
  deserializeStoryboardTutorial,
  serializeStoryboardTutorial,
  type StoryboardTutorialScenario,
  type StoryboardTutorialService,
  type StoryboardTutorialState,
  type StoryboardTutorialStep,
} from "@decaf-ts/for-angular/storyboard";
import { uiError } from "./control-ui.handlers";

export interface ControlStoryboardStepAction {
  type: "control";
  surface: string;
  op: string;
  target?: string;
  args?: Record<string, unknown>;
}

export interface ControlStoryboardStep {
  id?: string;
  title?: string;
  description?: string;
  targetRef?: string;
  whitelistRefs?: string[];
  action?: ControlStoryboardStepAction | Record<string, unknown>;
  selector?: string;
  screenshot?: boolean | string;
  fallback?: true;
  completion?: { requireAction?: boolean; [key: string]: unknown } | false;
  [key: string]: unknown;
}

export interface ControlStoryboardState {
  run: string;
  rev: number;
  status: "running" | "completed" | "aborted";
  title?: string;
  controlSession?: string;
  currentStep?: string;
  completedSteps: string[];
  steps: ControlStoryboardStep[];
  whitelistRefs: string[];
  targetRef?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
}

export interface ControlStoryboardEventDraft {
  name: "step.shown" | "step.completed" | "run.finished";
  payload: Record<string, unknown>;
  target?: string;
}

export interface ControlStoryboardPatch {
  title?: string;
  steps?: ControlStoryboardStep[];
  currentStep?: string;
  targetRef?: string;
  whitelistRefs?: string[];
}

export interface ControlStoryboardResult {
  run: ControlStoryboardState;
  events?: ControlStoryboardEventDraft[];
}

interface Context {
  controlSession?: string;
}

interface RunRecord {
  runId: string;
  controlSession?: string;
  steps: ControlStoryboardStep[];
  title?: string;
  targetRef?: string;
  whitelistRefs: string[];
  status: ControlStoryboardState["status"];
  currentStep?: string;
  completedSteps: string[];
  rev: number;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  reason?: string;
  engine: StoryboardTutorialEngine<Record<string, unknown>>;
}

type StoryboardStateWithRev = StoryboardTutorialState<Record<string, unknown>> & { rev?: number };

type StoryboardEngineWithPatch = StoryboardTutorialEngine<Record<string, unknown>> & {
  patch?: (patch: Record<string, unknown>, options?: { expectedRev?: number }) => unknown;
};

type StoryboardPlayerWithRegister = StoryboardTutorialService<Record<string, unknown>> & {
  register?: (scenario: StoryboardTutorialScenario<Record<string, unknown>>) => unknown;
};

function nowIso(): string {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validateControlSteps(raw: unknown): ControlStoryboardStep[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw uiError("VALIDATION", "storyboard steps must be an array");
  }
  return raw.map((entry, index) => {
    if (!isRecord(entry)) {
      throw uiError("VALIDATION", `storyboard step ${index} must be an object`);
    }
    const step = { ...(entry as ControlStoryboardStep) };
    if (step.selector !== undefined || step.screenshot !== undefined) {
      if (step.fallback !== true) {
        throw uiError(
          "VALIDATION",
          `storyboard step ${index} uses selector/screenshot without fallback:true`,
          { step: index }
        );
      }
    }
    if (step.action !== undefined) {
      const action = step.action as Record<string, unknown>;
      if (
        !isRecord(action) ||
        action['type'] !== "control" ||
        typeof action['surface'] !== "string" ||
        typeof action['op'] !== "string"
      ) {
        throw uiError(
          "VALIDATION",
          `storyboard step ${index} action must be { type: "control", surface, op, target?, args? }`,
          { step: index }
        );
      }
      if (action['args'] !== undefined && !isRecord(action['args'])) {
        throw uiError("VALIDATION", `storyboard step ${index} control action args must be an object`, {
          step: index,
        });
      }
    }
    if (step.targetRef !== undefined && typeof step.targetRef !== "string") {
      throw uiError("VALIDATION", `storyboard step ${index} targetRef must be a string`, { step: index });
    }
    if (step.id !== undefined && typeof step.id !== "string") {
      throw uiError("VALIDATION", `storyboard step ${index} id must be a string`, { step: index });
    }
    return {
      ...step,
      id: step.id && step.id.trim() ? step.id : `step-${index + 1}`,
    };
  });
}

function normalizeWhitelist(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== "string")) {
    throw uiError("VALIDATION", "whitelistRefs must be an array of strings");
  }
  return [...(raw as string[])];
}

function toTutorialStep(
  step: ControlStoryboardStep,
  index: number
): StoryboardTutorialStep<Record<string, unknown>> {
  const mapped: Record<string, unknown> = {
    ...step,
    id: step.id ?? `step-${index + 1}`,
  };
  if (mapped['description'] !== undefined && mapped['content'] === undefined) {
    mapped['content'] = mapped['description'];
  }
  if (mapped['target'] === undefined && typeof mapped['selector'] === "string") {
    mapped['target'] = mapped['selector'];
  }
  const action = mapped['action'];
  if (isRecord(action) && action['type'] === "control") {
    mapped['action'] = { type: "click" };
  }
  return mapped as unknown as StoryboardTutorialStep<Record<string, unknown>>;
}

function buildScenario(
  runId: string,
  input: {
    title?: string;
    steps: ControlStoryboardStep[];
    targetRef?: string;
    whitelistRefs?: string[];
  }
): StoryboardTutorialScenario<Record<string, unknown>> {
  const serialized: Record<string, unknown> = {
    id: runId,
    schemaVersion: 1,
    steps: input.steps.map((step, index) => toTutorialStep(step, index)),
  };
  if (input.title !== undefined) serialized['name'] = input.title;
  if (input.targetRef !== undefined) serialized['targetRef'] = input.targetRef;
  if (input.whitelistRefs !== undefined) serialized['whitelistRefs'] = input.whitelistRefs;
  try {
    return deserializeStoryboardTutorial<Record<string, unknown>>(serialized);
  } catch (error) {
    throw uiError(
      "VALIDATION",
      error instanceof Error ? error.message : String(error)
    );
  }
}

export class ControlStoryboardAdapter {
  private readonly runs = new Map<string, RunRecord>();

  constructor(
    private readonly options: {
      player?: StoryboardTutorialService<Record<string, unknown>>;
      executeControl?: (
        action: ControlStoryboardStepAction,
        context: Record<string, unknown>
      ) => Promise<unknown>;
      now?: () => string;
      idFactory?: () => string;
    } = {}
  ) {}

  private now(): string {
    return (this.options.now ?? nowIso)();
  }

  private nextRunId(): string {
    if (this.options.idFactory) return this.options.idFactory();
    return `sbr_${Math.random().toString(36).slice(2, 14)}`;
  }

  private scoped(runId: string, context: Context): RunRecord {
    const run = this.runs.get(runId);
    if (!run) {
      throw uiError("NOT_FOUND", "storyboard run was not found", { surface: "storyboard" });
    }
    if (
      context?.controlSession !== undefined &&
      run.controlSession !== undefined &&
      run.controlSession !== context.controlSession
    ) {
      throw uiError("NOT_FOUND", "storyboard run was not found", { surface: "storyboard" });
    }
    return run;
  }

  private stateOf(run: RunRecord): ControlStoryboardState {
    return {
      run: run.runId,
      rev: run.rev,
      status: run.status,
      ...(run.title !== undefined ? { title: run.title } : {}),
      ...(run.controlSession !== undefined ? { controlSession: run.controlSession } : {}),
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

  private syncFromEngine(run: RunRecord, bumpRev = false): void {
    const state = run.engine.state as StoryboardStateWithRev | null;
    if (state) {
      if (typeof state.rev === "number") run.rev = state.rev;
      else if (bumpRev) run.rev += 1;
      run.currentStep = state.steps[0]?.id;
      run.completedSteps = [...state.completed];
      run.status = state.status === "idle" ? "running" : state.status;
    }
  }

  async list(
    input: { status?: string; limit?: number },
    context: Context
  ): Promise<{ runs: ControlStoryboardState[] }> {
    const limit =
      typeof input?.limit === "number" && input.limit > 0
        ? Math.min(Math.floor(input.limit), 100)
        : 20;
    const runs = [...this.runs.values()]
      .filter(
        (run) =>
          context?.controlSession === undefined ||
          run.controlSession === undefined ||
          run.controlSession === context.controlSession
      )
      .filter((run) => !input?.status || run.status === input.status)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, limit)
      .map((run) => this.stateOf(run));
    return { runs };
  }

  async get(input: { run: string }, context: Context): Promise<{ run: ControlStoryboardState }> {
    const run = this.scoped(input?.run, context);
    return { run: this.stateOf(run) };
  }

  async start(
    input: {
      title?: string;
      steps?: ControlStoryboardStep[];
      targetRef?: string;
      whitelistRefs?: string[];
      controlSession?: string;
    },
    context: Context
  ): Promise<ControlStoryboardResult> {
    const steps = validateControlSteps(input?.steps);
    const whitelist = normalizeWhitelist(input?.whitelistRefs) ?? [];
    const runId = this.nextRunId();
    const controlSession = input?.controlSession ?? context?.controlSession;
    const scenario = buildScenario(runId, {
      title: input?.title,
      steps,
      ...(typeof input?.targetRef === "string" ? { targetRef: input.targetRef } : {}),
      ...(input?.whitelistRefs !== undefined ? { whitelistRefs: whitelist } : {}),
    });
    const engine = new StoryboardTutorialEngine<Record<string, unknown>>();
    engine.start(scenario);
    const timestamp = this.now();
    const run: RunRecord = {
      runId,
      ...(controlSession !== undefined ? { controlSession } : {}),
      steps,
      ...(typeof input?.title === "string" ? { title: input.title } : {}),
      ...(typeof input?.targetRef === "string" ? { targetRef: input.targetRef } : {}),
      whitelistRefs: whitelist,
      status: "running",
      completedSteps: [],
      rev: 1,
      startedAt: timestamp,
      updatedAt: timestamp,
      engine,
    };
    this.syncFromEngine(run);
    this.runs.set(runId, run);
    const player = this.options.player as StoryboardPlayerWithRegister | undefined;
    if (typeof player?.register === "function") player.register(scenario);
    try {
      this.options.player?.trigger(serializeStoryboardTutorial(scenario), { persist: false });
    } catch {
      // The player is an optional display surface; the adapter state is authoritative.
    }
    const events: ControlStoryboardEventDraft[] = [];
    if (run.currentStep) {
      const index = run.steps.findIndex((step) => step.id === run.currentStep);
      events.push({
        name: "step.shown",
        target: runId,
        payload: {
          run: runId,
          rev: run.rev,
          step: run.currentStep,
          index,
          stepDescriptor: run.steps[index] ?? run.steps[0],
        },
      });
    }
    return { run: this.stateOf(run), events };
  }

  async patch(
    input: { run: string; patch: ControlStoryboardPatch; rev?: number },
    context: Context
  ): Promise<ControlStoryboardResult> {
    const run = this.scoped(input?.run, context);
    if (run.status !== "running") {
      throw uiError("CONFLICT", "storyboard run is not running", {
        run: run.runId,
        status: run.status,
      });
    }
    if (input.rev !== undefined && input.rev !== run.rev) {
      throw uiError("STALE_REVISION", "storyboard run revision is stale", {
        current: this.stateOf(run),
        rev: run.rev,
      });
    }
    const patch = isRecord(input?.patch) ? input.patch : {};
    const nextSteps = patch['steps'] !== undefined ? validateControlSteps(patch['steps']) : undefined;
    const whitelist = patch['whitelistRefs'] !== undefined ? normalizeWhitelist(patch['whitelistRefs']) ?? [] : undefined;
    let nextTitle: string | undefined;
    if (patch['title'] !== undefined) {
      if (typeof patch['title'] !== "string") {
        throw uiError("VALIDATION", "storyboard title must be a string");
      }
      nextTitle = patch['title'] as string;
    }
    if (patch['targetRef'] !== undefined && typeof patch['targetRef'] !== "string") {
      throw uiError("VALIDATION", "storyboard targetRef must be a string");
    }
    if (nextSteps) {
      for (const step of nextSteps) {
        if (!step.id) throw uiError("VALIDATION", "storyboard steps require ids");
      }
    }
    const tutorialPatch: Record<string, unknown> = {
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      ...(typeof patch['targetRef'] === "string" ? { targetRef: patch['targetRef'] } : {}),
      ...(whitelist !== undefined ? { whitelistRefs: whitelist } : {}),
      ...(typeof patch['currentStep'] === "string" ? { currentStep: patch['currentStep'] } : {}),
    };
    if (nextSteps) {
      tutorialPatch['steps'] = nextSteps.map((step, index) => toTutorialStep(step, index));
    }
    const engineWithPatch = run.engine as StoryboardEngineWithPatch;
    if (typeof engineWithPatch.patch === "function") {
      try {
        engineWithPatch.patch(tutorialPatch, { expectedRev: run.rev });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw uiError(message.includes("stale") ? "STALE_REVISION" : "VALIDATION", message);
      }
      if (nextSteps) run.steps = nextSteps;
      if (nextTitle !== undefined) run.title = nextTitle;
      if (typeof patch['targetRef'] === "string") run.targetRef = patch['targetRef'] as string;
      if (whitelist !== undefined) run.whitelistRefs = whitelist;
      this.syncFromEngine(run);
    } else {
      const candidateSteps = nextSteps ?? run.steps;
      if (candidateSteps.length === 0) {
        throw uiError("VALIDATION", "storyboard tutorial has no active step");
      }
      if (
        typeof patch['currentStep'] === "string" &&
        !candidateSteps.some((step) => step.id === patch['currentStep'])
      ) {
        throw uiError(
          "VALIDATION",
          `storyboard currentStep "${patch['currentStep']}" is not a known step`
        );
      }
      if (nextSteps) run.steps = nextSteps;
      if (nextTitle !== undefined) run.title = nextTitle;
      if (typeof patch['targetRef'] === "string") run.targetRef = patch['targetRef'] as string;
      if (whitelist !== undefined) run.whitelistRefs = whitelist;
      const previous = run.engine.state as StoryboardTutorialState<Record<string, unknown>> | null;
      const scenario = buildScenario(run.runId, {
        ...(run.title !== undefined ? { title: run.title } : {}),
        steps: run.steps,
        ...(run.targetRef !== undefined ? { targetRef: run.targetRef } : {}),
        ...(run.whitelistRefs !== undefined ? { whitelistRefs: run.whitelistRefs } : {}),
      });
      const engine = new StoryboardTutorialEngine<Record<string, unknown>>();
      engine.restore(scenario, {
        context: (previous?.context ?? {}) as Record<string, unknown>,
        cursor: previous?.cursor ?? run.completedSteps.length,
        completed: [...run.completedSteps],
      });
      const requestedStep =
        typeof patch['currentStep'] === "string" ? patch['currentStep'] : run.currentStep;
      const active = engine.state;
      if (requestedStep && active && active.steps[0]?.id !== requestedStep) {
        if (active.steps.some((step) => step.id === requestedStep)) engine.goTo(requestedStep);
      }
      run.engine = engine;
      this.syncFromEngine(run, true);
    }
    run.updatedAt = this.now();
    const events: ControlStoryboardEventDraft[] = [];
    if (run.currentStep) {
      const index = run.steps.findIndex((step) => step.id === run.currentStep);
      events.push({
        name: "step.shown",
        target: run.runId,
        payload: {
          run: run.runId,
          rev: run.rev,
          step: run.currentStep,
          index,
          patched: true,
        },
      });
    }
    return { run: this.stateOf(run), events };
  }

  async nav(
    input: { run: string; to?: string | number; direction?: "next" | "prev" },
    context: Context
  ): Promise<ControlStoryboardResult> {
    const run = this.scoped(input?.run, context);
    if (run.status !== "running") {
      throw uiError("CONFLICT", "storyboard run is not running", {
        run: run.runId,
        status: run.status,
      });
    }
    try {
      if (input.to !== undefined) {
        let stepId: string | undefined;
        if (typeof input.to === "number") {
          const index = Math.floor(input.to);
          stepId =
            index === 0
              ? run.currentStep
              : run.steps.filter((step) => !run.completedSteps.includes(step.id as string))[index]?.id;
        } else if (/^\d+$/.test(input.to)) {
          const index = Number(input.to);
          stepId =
            index === 0
              ? run.currentStep
              : run.steps.filter((step) => !run.completedSteps.includes(step.id as string))[index]?.id;
        } else {
          stepId = input.to;
        }
        if (!stepId) throw uiError("VALIDATION", "storyboard navigation target is out of range");
        run.engine.goTo(stepId);
      } else if (input.direction === "prev") {
        run.engine.previous();
      } else {
        const remaining = (run.engine.state?.steps ?? []) as { id?: string }[];
        const next = remaining[1];
        if (!next?.id) {
          throw uiError("VALIDATION", "storyboard navigation target is out of range");
        }
        run.engine.goTo(next.id);
      }
    } catch (error) {
      if ((error as { code?: string })?.code) throw error;
      throw uiError("VALIDATION", error instanceof Error ? error.message : String(error));
    }
    if (run.engine.state) {
      this.syncFromEngine(run, true);
    } else {
      if (run.currentStep && !run.completedSteps.includes(run.currentStep)) {
        run.completedSteps = [...run.completedSteps, run.currentStep];
      }
      run.rev += 1;
    }
    run.updatedAt = this.now();
    if (!run.engine.state) {
      run.status = "completed";
      run.finishedAt = run.updatedAt;
      run.currentStep = undefined;
      return {
        run: this.stateOf(run),
        events: [
          {
            name: "run.finished",
            target: run.runId,
            payload: { run: run.runId, status: "completed", rev: run.rev },
          },
        ],
      };
    }
    const index = run.steps.findIndex((step) => step.id === run.currentStep);
    return {
      run: this.stateOf(run),
      events: [
        {
          name: "step.shown",
          target: run.runId,
          payload: { run: run.runId, rev: run.rev, step: run.currentStep, index },
        },
      ],
    };
  }

  async complete(
    input: { run: string; step?: string },
    context: Context
  ): Promise<ControlStoryboardResult> {
    const run = this.scoped(input?.run, context);
    if (run.status !== "running") {
      throw uiError("CONFLICT", "storyboard run is not running", {
        run: run.runId,
        status: run.status,
      });
    }
    const active = run.currentStep;
    if (!active) throw uiError("VALIDATION", "storyboard run has no active step");
    if (input.step !== undefined && input.step !== active) {
      throw uiError("VALIDATION", "storyboard step is not the active step", {
        run: run.runId,
        step: input.step,
      });
    }
    const descriptor = run.steps.find((step) => step.id === active);
    const action = descriptor?.action as ControlStoryboardStepAction | undefined;
    const before = new Set(run.completedSteps);
    let advanced: boolean;
    if (action?.type === "control") {
      if (!this.options.executeControl) {
        throw uiError("CAPABILITY_UNAVAILABLE", "control action executor is not attached", {
          surface: action.surface,
          op: action.op,
        });
      }
      await this.options.executeControl(action, context as Record<string, unknown>);
      advanced = await run.engine.complete("action");
    } else {
      advanced = await run.engine.complete("external");
    }
    if (!advanced) {
      return { run: this.stateOf(run), events: [] };
    }
    if (run.engine.state) {
      this.syncFromEngine(run, true);
    } else {
      if (!run.completedSteps.includes(active)) {
        run.completedSteps = [...run.completedSteps, active];
      }
      run.rev += 1;
    }
    run.updatedAt = this.now();
    const events: ControlStoryboardEventDraft[] = [
      {
        name: "step.completed",
        target: run.runId,
        payload: { run: run.runId, step: active, rev: run.rev },
      },
    ];
    if (!run.engine.state) {
      run.status = "completed";
      run.finishedAt = run.updatedAt;
      run.currentStep = undefined;
      events.push({
        name: "run.finished",
        target: run.runId,
        payload: { run: run.runId, status: "completed", rev: run.rev },
      });
    } else {
      const index = run.steps.findIndex((step) => step.id === run.currentStep);
      events.push({
        name: "step.shown",
        target: run.runId,
        payload: { run: run.runId, rev: run.rev, step: run.currentStep, index },
      });
    }
    void before;
    return { run: this.stateOf(run), events };
  }

  async abort(
    input: { run: string; reason?: string },
    context: Context
  ): Promise<ControlStoryboardResult> {
    const run = this.scoped(input?.run, context);
    if (run.status !== "running") {
      throw uiError("CONFLICT", "storyboard run is not running", {
        run: run.runId,
        status: run.status,
      });
    }
    run.engine.abort();
    run.status = "aborted";
    if (typeof input.reason === "string") run.reason = input.reason;
    run.rev += 1;
    run.updatedAt = this.now();
    run.finishedAt = run.updatedAt;
    run.currentStep = undefined;
    return {
      run: this.stateOf(run),
      events: [
        {
          name: "run.finished",
          target: run.runId,
          payload: {
            run: run.runId,
            status: "aborted",
            rev: run.rev,
            ...(run.reason !== undefined ? { reason: run.reason } : {}),
          },
        },
      ],
    };
  }

  async end(input: { run: string }, context: Context): Promise<ControlStoryboardResult> {
    const run = this.scoped(input?.run, context);
    if (run.status !== "running") {
      throw uiError("CONFLICT", "storyboard run is not running", {
        run: run.runId,
        status: run.status,
      });
    }
    run.engine.end();
    run.status = "completed";
    run.rev += 1;
    run.updatedAt = this.now();
    run.finishedAt = run.updatedAt;
    run.currentStep = undefined;
    return {
      run: this.stateOf(run),
      events: [
        {
          name: "run.finished",
          target: run.runId,
          payload: { run: run.runId, status: "completed", rev: run.rev },
        },
      ],
    };
  }

  async state(input: { run: string }, context: Context): Promise<{ run: ControlStoryboardState }> {
    const run = this.scoped(input?.run, context);
    return { run: this.stateOf(run) };
  }
}
