/**
 * @description Registers the `storyboard` control surface backed by the configured {@link StoryboardAdapter}.
 */
import {
  controlError,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import type { StoryboardEventDraft } from "../../shared/index.js";
import {
  argOrTarget,
  guardedHandler,
  objectSchema,
} from "./helpers.js";

const RUN_REF: ControlJsonSchema = { type: "string" };
const STEPS_SCHEMA: ControlJsonSchema = {
  type: "array",
  items: { type: "object" },
};
const WHITELIST_SCHEMA: ControlJsonSchema = {
  type: "array",
  items: { type: "string" },
};

const LIST_ARGS = objectSchema({
  status: { type: "string", enum: ["running", "completed", "aborted"] },
  limit: { type: "integer", minimum: 1, maximum: 100 },
});
const GET_ARGS = objectSchema({ run: RUN_REF });
const START_ARGS = objectSchema({
  title: { type: "string" },
  steps: STEPS_SCHEMA,
  targetRef: { type: "string" },
  whitelistRefs: WHITELIST_SCHEMA,
});
const PATCH_ARGS = objectSchema(
  {
    run: RUN_REF,
    patch: objectSchema({
      title: { type: "string" },
      steps: STEPS_SCHEMA,
      currentStep: { type: "string" },
      targetRef: { type: "string" },
      whitelistRefs: WHITELIST_SCHEMA,
    }),
  },
  ["patch"]
);
const NAV_ARGS = objectSchema({
  run: RUN_REF,
  to: { type: ["string", "integer"] },
  direction: { type: "string", enum: ["next", "prev"] },
});
const STEP_ARGS = objectSchema({ run: RUN_REF, step: { type: "string" } });
const RUN_ARGS = objectSchema({ run: RUN_REF });
const ABORT_ARGS = objectSchema({ run: RUN_REF, reason: { type: "string" } });

/**
 * @description Registers the storyboard control surface
 * @summary Exposes `storyboard.list`, `storyboard.get`, `storyboard.start`,
 * `storyboard.patch`, `storyboard.nav`, `storyboard.complete`,
 * `storyboard.abort`, `storyboard.end` and `storyboard.state` plus the matching
 * queries and the `step.shown`, `step.completed`, `run.finished` events. Every
 * handler delegates to the service's active {@link StoryboardAdapter}, scopes
 * access by control session, honors `expectedRev` on patch, and publishes any
 * adapter event drafts on the control event buffer.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the storyboard surface.
 * @function registerStoryboardProvider
 * @category Control
 */
export function registerStoryboardProvider(control: ControlService): () => void {
  const sessionOf = (context: Record<string, unknown>) => ({
    controlSession:
      typeof context.session === "string" ? context.session : undefined,
  });
  const publish = async (
    runId: string,
    result: { events?: StoryboardEventDraft[]; event?: StoryboardEventDraft }
  ): Promise<void> => {
    const events = result.events ?? (result.event ? [result.event] : []);
    for (const event of events) {
      control.publishEvent(
        "storyboard",
        event.name,
        event.payload,
        event.target ?? runId
      );
    }
  };
  const listHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const adapter = control.getStoryboardAdapter();
    return adapter.list(
      {
        ...(typeof args.status === "string" ? { status: args.status } : {}),
        ...(typeof args.limit === "number" ? { limit: args.limit } : {}),
      },
      sessionOf(context as Record<string, unknown>)
    );
  });
  const getHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.get requires a run id");
    const result = await control.getStoryboardAdapter().get({ run }, sessionOf(context as Record<string, unknown>));
    return result;
  });
  const startHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const adapter = control.getStoryboardAdapter();
    const result = await adapter.start(
      {
        ...(typeof args.title === "string" ? { title: args.title } : {}),
        ...(Array.isArray(args.steps) ? { steps: args.steps as any } : {}),
        ...(typeof args.targetRef === "string" ? { targetRef: args.targetRef } : {}),
        ...(Array.isArray(args.whitelistRefs)
          ? { whitelistRefs: args.whitelistRefs as string[] }
          : {}),
        ...(typeof context.session === "string"
          ? { controlSession: context.session }
          : {}),
      },
      sessionOf(context as Record<string, unknown>)
    );
    await publish(result.run.run, result);
    return result.run;
  });
  const patchHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.patch requires a run id");
    const adapter = control.getStoryboardAdapter();
    const patch = (args.patch ?? {}) as Record<string, unknown>;
    const result = await adapter.patch(
      {
        run,
        patch: patch as any,
        ...(typeof context.expectedRev === "number"
          ? { rev: context.expectedRev }
          : {}),
      },
      sessionOf(context as Record<string, unknown>)
    );
    await publish(run, result);
    return result.run;
  });
  const navHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.nav requires a run id");
    const adapter = control.getStoryboardAdapter();
    const result = await adapter.nav(
      {
        run,
        ...(typeof args.to === "string" || typeof args.to === "number"
          ? { to: args.to }
          : {}),
        ...(args.direction === "next" || args.direction === "prev"
          ? { direction: args.direction }
          : {}),
      },
      sessionOf(context as Record<string, unknown>)
    );
    await publish(run, result);
    return result.run;
  });
  const completeHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.complete requires a run id");
    const adapter = control.getStoryboardAdapter();
    const result = await adapter.complete(
      {
        run,
        ...(typeof args.step === "string" ? { step: args.step } : {}),
      },
      sessionOf(context as Record<string, unknown>)
    );
    await publish(run, result);
    return result.run;
  });
  const abortHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.abort requires a run id");
    const adapter = control.getStoryboardAdapter();
    const result = await adapter.abort(
      {
        run,
        ...(typeof args.reason === "string" ? { reason: args.reason } : {}),
      },
      sessionOf(context as Record<string, unknown>)
    );
    await publish(run, result);
    return result.run;
  });
  const endHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.end requires a run id");
    const adapter = control.getStoryboardAdapter();
    const result = await adapter.end(
      { run },
      sessionOf(context as Record<string, unknown>)
    );
    await publish(run, result);
    return result.run;
  });
  const stateHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const run = argOrTarget(args, ["run", "runId"], context.target);
    if (!run) throw controlError("VALIDATION", "storyboard.state requires a run id");
    const result = await control.getStoryboardAdapter().state(
      { run },
      sessionOf(context as Record<string, unknown>)
    );
    return result;
  });
  return control.registerSurface(
    {
      id: "storyboard",
      title: "Storyboard",
      version: 1,
      tags: ["control"],
      ops: {
        "storyboard.list": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary: "List storyboard runs scoped to the control session",
          args: LIST_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.get": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary: "Read one storyboard run",
          args: GET_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.start": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary: "Start a storyboard run with semantic step descriptors",
          args: START_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.patch": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary: "Patch a storyboard run with revision CAS",
          args: PATCH_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.nav": {
          kind: "execute",
          risk: "ui",
          tier: "app",
          version: 1,
          summary: "Navigate to a storyboard step",
          args: NAV_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.complete": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary: "Complete the current storyboard step",
          args: STEP_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.abort": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary: "Abort a storyboard run",
          args: ABORT_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.end": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary: "End a storyboard run successfully",
          args: RUN_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
        "storyboard.state": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary: "Read the compact state of a storyboard run",
          args: RUN_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
      },
      queries: {
        "storyboard.state": {
          version: 1,
          summary: "Read the compact state of a storyboard run",
          view: ["summary", "full"],
          risk: "read",
          tier: "read",
          args: RUN_ARGS,
          backing: { type: "provider", provider: "harness-control-storyboard" },
        },
      },
      events: {
        "step.shown": {
          version: 1,
          summary: "A storyboard step was shown",
          payload: "StoryboardStepShown",
          risk: "read",
          tier: "read",
          tags: ["storyboard"],
        },
        "step.completed": {
          version: 1,
          summary: "A storyboard step was completed",
          payload: "StoryboardStepCompleted",
          risk: "read",
          tier: "read",
          tags: ["storyboard"],
        },
        "run.finished": {
          version: 1,
          summary: "A storyboard run finished",
          payload: "StoryboardRunFinished",
          risk: "read",
          tier: "read",
          tags: ["storyboard"],
        },
      },
    },
    {
      ops: {
        "storyboard.list": listHandler,
        "storyboard.get": getHandler,
        "storyboard.start": startHandler,
        "storyboard.patch": patchHandler,
        "storyboard.nav": navHandler,
        "storyboard.complete": completeHandler,
        "storyboard.abort": abortHandler,
        "storyboard.end": endHandler,
        "storyboard.state": stateHandler,
      },
      queries: { "storyboard.state": stateHandler },
      events: {
        "step.shown": () => undefined,
        "step.completed": () => undefined,
        "run.finished": () => undefined,
      },
    }
  );
}
