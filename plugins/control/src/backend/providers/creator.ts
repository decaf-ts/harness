/**
 * @description Registers the `creator` control surface for creator requests, plans, builds and catalogs; approval mutations stay human-only.
 */
import { controlError } from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  argOrTarget,
  guardedHandler,
  hostService,
  objectSchema,
  requireHostService,
  wrapHostError,
} from "./helpers.js";

const LIST_ARGS = objectSchema({ limit: { type: "integer", minimum: 1, maximum: 100 } });
const GET_ARGS = objectSchema({ id: { type: "string" } }, ["id"]);
const CREATE_ARGS = objectSchema(
  {
    action: { type: "string", enum: ["install", "update", "remove"] },
    prompt: { type: "string" },
    target: { type: "string" },
    source: { type: "string" },
    parts: { type: "object" },
    files: { type: "array", items: { type: "object" } },
  },
  ["prompt"]
);
const ID_ARGS = objectSchema({ id: { type: "string" } }, ["id"]);
const PLAN_ARGS = objectSchema(
  { id: { type: "string" }, prompt: { type: "string" }, target: { type: "string" }, parts: { type: "object" } },
  ["id"]
);
const BUILD_ARGS = objectSchema({ id: { type: "string" } }, ["id"]);
const GUARDED_ARGS = objectSchema(
  { id: { type: "string" }, reason: { type: "string" } },
  ["id"]
);

function creatorPipeline() {
  return requireHostService("harness-creator-pipeline");
}

function humanOnly(op: string): never {
  throw controlError(
    "CAPABILITY_NOT_ALLOWED",
    `${op} is human-only and must be performed in the host creator console`,
    {
      surface: "creator",
      op,
      humanOnly: true,
      approvalSurface: "host-creator-console",
    }
  );
}

/**
 * @description Registers the creator control surface
 * @summary Exposes creator request/list/get/create/plan/build/preview/diff
 * operations backed by `harness-creator-pipeline`, plus `creator.tools.catalog`
 * and `creator.skills.list`. `creator.approve`, `creator.apply` and
 * `creator.rollback` are declared guarded but answer
 * `CAPABILITY_NOT_ALLOWED` (`humanOnly: true`) because they must be performed
 * in the host creator console.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the creator surface.
 * @function registerCreatorProvider
 * @category Control
 */
export function registerCreatorProvider(control: ControlService): () => void {
  const listHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    if (typeof pipeline.list !== "function") {
      throw controlError("CAPABILITY_UNAVAILABLE", "creator pipeline is unavailable");
    }
    try {
      const items = await pipeline.list(context as any);
      const limit =
        typeof args.limit === "number" && args.limit > 0
          ? Math.min(Math.floor(args.limit), 100)
          : 30;
      const sliced = Array.isArray(items) ? items.slice(0, limit) : items;
      return { items: sliced, count: Array.isArray(sliced) ? sliced.length : 0 };
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const getHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "creator.get requires an id");
    try {
      return await pipeline.get(id, context as any);
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const createHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    if (typeof pipeline.create !== "function") {
      throw controlError("CAPABILITY_UNAVAILABLE", "creator pipeline is unavailable");
    }
    try {
      return await pipeline.create(args, context as any);
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const planHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "creator.plan requires an id");
    try {
      return await pipeline.plan(id, args, context as any);
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const buildHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "creator.build requires an id");
    try {
      return await pipeline.build(id, context as any);
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const previewHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "creator.preview requires an id");
    try {
      const view = (await pipeline.get(id, context as any)) as Record<string, unknown>;
      return {
        id,
        status: view?.status,
        preview: view?.preview,
        diff: view?.diff,
        plan: view?.plan,
      };
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const diffHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const pipeline = creatorPipeline();
    const id = argOrTarget(args, ["id"], context.target);
    if (!id) throw controlError("VALIDATION", "creator.diff requires an id");
    try {
      const view = (await pipeline.get(id, context as any)) as Record<string, unknown>;
      return { id, status: view?.status, diff: view?.diff };
    } catch (error) {
      return wrapHostError(error);
    }
  });
  const toolsCatalogHandler = guardedHandler(async () => {
    const tools = hostService("harness-tools");
    if (!tools || typeof tools.list !== "function") {
      throw controlError("CAPABILITY_UNAVAILABLE", "tool registry is unavailable");
    }
    const definitions = (tools.list() as Array<Record<string, unknown>>).map(
      (definition) => ({
        name: definition.name,
        description: definition.description,
        requiresApproval: definition.requiresApproval === true,
      })
    );
    return { items: definitions, count: definitions.length };
  });
  const skillsListHandler = guardedHandler(async () => {
    const skills = hostService("harness-skills");
    if (!skills) {
      throw controlError("CAPABILITY_UNAVAILABLE", "skill registry is unavailable");
    }
    if (typeof skills.list === "function") {
      const items = await skills.list();
      return { items, count: Array.isArray(items) ? items.length : 0 };
    }
    if (typeof skills.catalog === "function") {
      const items = await skills.catalog();
      return { items, count: Array.isArray(items) ? items.length : 0 };
    }
    throw controlError("CAPABILITY_UNAVAILABLE", "skill listing is unavailable");
  });
  const approveHandler = guardedHandler(async () => humanOnly("creator.approve"));
  const applyHandler = guardedHandler(async () => humanOnly("creator.apply"));
  const rollbackHandler = guardedHandler(async () => humanOnly("creator.rollback"));
  const descriptor = {
    id: "creator",
    title: "Creator",
    version: 1,
    tier: "creator",
    tags: ["control", "creator"],
    ops: {
      "creator.request": {
        kind: "execute",
        risk: "write",
        tier: "creator",
        version: 1,
        summary: "Create a creator request",
        args: CREATE_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.create": {
        kind: "execute",
        risk: "write",
        tier: "creator",
        version: 1,
        summary: "Create a creator request",
        args: CREATE_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.list": {
        kind: "query",
        risk: "read",
        tier: "creator",
        version: 1,
        summary: "List creator requests",
        args: LIST_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.get": {
        kind: "query",
        risk: "read",
        tier: "creator",
        version: 1,
        summary: "Read one creator request",
        args: GET_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.plan": {
        kind: "execute",
        risk: "write",
        tier: "creator",
        version: 1,
        summary: "Plan a creator request",
        args: PLAN_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.build": {
        kind: "execute",
        risk: "write",
        tier: "creator",
        version: 1,
        summary: "Build a creator request in the confined sandbox",
        args: BUILD_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.preview": {
        kind: "query",
        risk: "read",
        tier: "creator",
        version: 1,
        summary: "Read preview and diff of a creator request",
        args: ID_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.diff": {
        kind: "query",
        risk: "read",
        tier: "creator",
        version: 1,
        summary: "Read diff of a creator request",
        args: ID_ARGS,
        backing: { type: "provider", provider: "harness-creator-pipeline" },
      },
      "creator.approve": {
        kind: "execute",
        risk: "guarded",
        tier: "creator",
        version: 1,
        summary: "Approve a creator request (human-only)",
        args: GUARDED_ARGS,
        requiresApproval: true,
        backing: { type: "host-only", provider: "harness-creator-console" },
      },
      "creator.apply": {
        kind: "execute",
        risk: "guarded",
        tier: "creator",
        version: 1,
        summary: "Apply a creator request (human-only)",
        args: GUARDED_ARGS,
        requiresApproval: true,
        backing: { type: "host-only", provider: "harness-creator-console" },
      },
      "creator.rollback": {
        kind: "execute",
        risk: "guarded",
        tier: "creator",
        version: 1,
        summary: "Rollback an applied creator request (human-only)",
        args: GUARDED_ARGS,
        requiresApproval: true,
        backing: { type: "host-only", provider: "harness-creator-console" },
      },
      "creator.tools.catalog": {
        kind: "query",
        risk: "read",
        tier: "creator",
        version: 1,
        summary: "List host tool catalog",
        args: objectSchema({}),
        backing: { type: "provider", provider: "harness-tools" },
      },
      "creator.skills.list": {
        kind: "query",
        risk: "read",
        tier: "creator",
        version: 1,
        summary: "List host skill catalog",
        args: objectSchema({}),
        backing: { type: "provider", provider: "harness-skills" },
      },
    },
  };
  return control.registerSurface(descriptor as any, {
    ops: {
      "creator.request": createHandler,
      "creator.create": createHandler,
      "creator.list": listHandler,
      "creator.get": getHandler,
      "creator.plan": planHandler,
      "creator.build": buildHandler,
      "creator.preview": previewHandler,
      "creator.diff": diffHandler,
      "creator.approve": approveHandler,
      "creator.apply": applyHandler,
      "creator.rollback": rollbackHandler,
      "creator.tools.catalog": toolsCatalogHandler,
      "creator.skills.list": skillsListHandler,
    },
  });
}
