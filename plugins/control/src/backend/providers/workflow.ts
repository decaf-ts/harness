/**
 * @description Registers the `workflow` control surface for workflow documents, validation, publishing and runs.
 */
import { controlError } from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  argOrTarget,
  guardedHandler,
  objectSchema,
  requireHostService,
  wrapHostError,
} from "./helpers.js";

const LIST_ARGS = objectSchema({ projectId: { type: "string" } });
const ID_ARGS = objectSchema({ id: { type: "string" } }, ["id"]);
const APPLY_ARGS = objectSchema({
  id: { type: "string" },
  projectId: { type: "string" },
  name: { type: "string" },
  description: { type: "string" },
  document: { type: "object" },
});
const VALIDATE_ARGS = objectSchema({
  id: { type: "string" },
  document: { type: "object" },
});
const RUN_ARGS = objectSchema(
  {
    id: { type: "string" },
    input: { type: "object" },
    variables: { type: "object" },
  },
  ["id"]
);
const RESUME_ARGS = objectSchema(
  {
    runId: { type: "string" },
    decision: {},
    values: { type: "object" },
  },
  ["runId"]
);
const CANCEL_ARGS = objectSchema({ runId: { type: "string" }, reason: { type: "string" } }, [
  "runId",
]);

/**
 * @description Registers the workflow control surface
 * @summary Exposes `workflow.list`, `workflow.get`, `workflow.apply` (create or
 * patch), `workflow.validate`, `workflow.publish` (guarded, requires human
 * approval), `workflow.run`, `workflow.resume` and `workflow.cancel`, backed by
 * `harness-workflows`, and publishes `run.status` / `run.finished` events as
 * documents and runs change.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the workflow surface.
 * @function registerWorkflowProvider
 * @category Control
 */
export function registerWorkflowProvider(control: ControlService): () => void {
  const workflows = () => requireHostService("harness-workflows");
  const listHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    try {
      const items = await service.list(
        {
          ...(typeof args.projectId === "string" ? { projectId: args.projectId } : {}),
        },
        context as any
      );
      return { items, count: Array.isArray(items) ? items.length : 0 };
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const getHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "workflow.get requires an id");
    try {
      if (typeof args.revision === "number" && typeof service.getVersion === "function") {
        return await service.getVersion(id, args.revision, context as any);
      }
      return await service.get(id, context as any);
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const applyHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    try {
      if (typeof args.id === "string" && args.id) {
        const patch: Record<string, unknown> = {};
        for (const key of ["name", "description", "document"]) {
          if (args[key] !== undefined) patch[key] = args[key];
        }
        const updated = await service.update(args.id, patch, context as any);
        control.publishEvent(
          "workflow",
          "run.status",
          { workflowId: args.id, action: "apply" },
          String(args.id)
        );
        return updated;
      }
      if (typeof service.create !== "function") {
        throw controlError("CAPABILITY_UNAVAILABLE", "workflow creation is unavailable");
      }
      const created = await service.create(
        {
          ...(typeof args.name === "string" ? { name: args.name } : {}),
          ...(typeof args.description === "string"
            ? { description: args.description }
            : {}),
          ...(args.document !== undefined ? { document: args.document } : {}),
          ...(typeof args.projectId === "string" ? { projectId: args.projectId } : {}),
        },
        context as any
      );
      control.publishEvent(
        "workflow",
        "run.status",
        { workflowId: (created as Record<string, unknown>)?.id, action: "apply" },
        (created as Record<string, unknown>)?.id as string | undefined
      );
      return created;
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const validateHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    try {
      if (typeof args.id === "string" && args.id && typeof service.validateById === "function") {
        return await service.validateById(args.id, context as any);
      }
      if (typeof service.validate === "function") {
        return await service.validate(args.document);
      }
      throw controlError("CAPABILITY_UNAVAILABLE", "workflow validation is unavailable");
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const publishHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "workflow.publish requires an id");
    try {
      const version = await service.publish(id, context as any);
      control.publishEvent(
        "workflow",
        "run.status",
        { workflowId: id, action: "publish" },
        id
      );
      return version;
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const runHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "workflow.run requires an id");
    try {
      const run = await service.run(
        id,
        {
          ...(args.input !== undefined ? { input: args.input } : {}),
          ...(args.variables !== undefined ? { variables: args.variables } : {}),
        },
        {},
        context as any
      );
      const runId = (run as Record<string, unknown>)?.runId;
      control.publishEvent(
        "workflow",
        "run.status",
        { workflowId: id, runId, action: "run" },
        typeof runId === "string" ? runId : id
      );
      return run;
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const resumeHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    const runId = argOrTarget(args, ["runId", "id"], context.target);
    if (!runId) throw controlError("VALIDATION", "workflow.resume requires a run id");
    try {
      const body: Record<string, unknown> = {};
      if (args.decision !== undefined) body.decision = args.decision;
      if (args.values !== undefined) body.values = args.values;
      const run = await service.resume(runId, body, {}, context as any);
      control.publishEvent(
        "workflow",
        "run.status",
        { runId, action: "resume" },
        runId
      );
      return run;
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const cancelHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const service = workflows();
    const runId = argOrTarget(args, ["runId", "id"], context.target);
    if (!runId) throw controlError("VALIDATION", "workflow.cancel requires a run id");
    try {
      const result = await service.cancelRun(
        runId,
        typeof args.reason === "string" ? args.reason : undefined,
        context as any
      );
      control.publishEvent(
        "workflow",
        "run.finished",
        { runId, status: "cancelled" },
        runId
      );
      return result;
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const descriptor = {
    id: "workflow",
    title: "Workflows",
    version: 1,
    tags: ["control"],
    ops: {
      "workflow.list": {
        kind: "query",
        risk: "read",
        tier: "read",
        version: 1,
        summary: "List workflows",
        args: LIST_ARGS,
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.get": {
        kind: "query",
        risk: "read",
        tier: "read",
        version: 1,
        summary: "Read one workflow or published revision",
        args: objectSchema({
          id: { type: "string" },
          revision: { type: "integer", minimum: 1 },
        }),
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.apply": {
        kind: "execute",
        risk: "write",
        tier: "app",
        version: 1,
        summary: "Create or patch a workflow document",
        args: APPLY_ARGS,
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.validate": {
        kind: "query",
        risk: "read",
        tier: "read",
        version: 1,
        summary: "Validate a workflow document",
        args: VALIDATE_ARGS,
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.publish": {
        kind: "execute",
        risk: "guarded",
        tier: "workflow",
        version: 1,
        summary: "Publish a workflow version (human approval required)",
        args: ID_ARGS,
        requiresApproval: true,
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.run": {
        kind: "execute",
        risk: "write",
        tier: "app",
        version: 1,
        summary: "Start a workflow run",
        args: RUN_ARGS,
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.resume": {
        kind: "execute",
        risk: "write",
        tier: "app",
        version: 1,
        summary: "Resume a workflow run at a human gate",
        args: RESUME_ARGS,
        backing: { type: "provider", provider: "harness-workflows" },
      },
      "workflow.cancel": {
        kind: "execute",
        risk: "write",
        tier: "app",
        version: 1,
        summary: "Cancel a workflow run",
        args: CANCEL_ARGS,
        backing: { type: "provider", provider: "harness-workflows" },
      },
    },
    events: {
      "run.status": {
        version: 1,
        summary: "Workflow run status changed",
        payload: "WorkflowRunStatus",
        risk: "read",
        tier: "read",
      },
      "run.finished": {
        version: 1,
        summary: "Workflow run finished",
        payload: "WorkflowRunFinished",
        risk: "read",
        tier: "read",
      },
    },
  };
  return control.registerSurface(descriptor as any, {
    ops: {
      "workflow.list": listHandler,
      "workflow.get": getHandler,
      "workflow.apply": applyHandler,
      "workflow.validate": validateHandler,
      "workflow.publish": publishHandler,
      "workflow.run": runHandler,
      "workflow.resume": resumeHandler,
      "workflow.cancel": cancelHandler,
    },
    events: {
      "run.status": () => undefined,
      "run.finished": () => undefined,
    },
  });
}
