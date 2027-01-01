/**
 * @description Registers the `workspace` control surface for listing and selecting workspaces.
 */
import {
  controlError,
  createHandle,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  argOrTarget,
  guardedHandler,
  objectSchema,
  requireHostService,
  wrapHostError,
} from "./helpers.js";

const LIST_ARGS: ControlJsonSchema = objectSchema({
  limit: { type: "integer", minimum: 1, maximum: 100 },
});

const SELECT_ARGS: ControlJsonSchema = objectSchema({
  workspace: { type: "string" },
});

function compactWorkspace(workspace: Record<string, any>): Record<string, unknown> {
  const id = String(workspace.id);
  return {
    workspaceRef: createHandle("workspace", id),
    id,
    ...(workspace.title !== undefined ? { title: workspace.title } : {}),
    ...(workspace.path !== undefined ? { path: workspace.path } : {}),
    ...(workspace.active !== undefined ? { active: workspace.active } : {}),
    ...(workspace.createdAt !== undefined ? { createdAt: workspace.createdAt } : {}),
    ...(workspace.updatedAt !== undefined ? { updatedAt: workspace.updatedAt } : {}),
  };
}

const listHandler = guardedHandler(async (args: Record<string, any>) => {
  const registry = requireHostService("harness-workspace-registry");
  if (typeof registry.list !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "workspace registry is unavailable");
  }
  let workspaces: Array<Record<string, any>>;
  try {
    workspaces = (await registry.list()) as Array<Record<string, any>>;
  } catch (error) {
    return wrapHostError(error);
  }
  const limit =
    typeof args.limit === "number" && args.limit > 0
      ? Math.min(Math.floor(args.limit), 100)
      : 50;
  let activeId: string | undefined;
  if (typeof registry.baseline === "function") {
    try {
      const baseline = (await registry.baseline()) as Record<string, any>;
      activeId = baseline.activeWorkspaceId;
    } catch {
      activeId = undefined;
    }
  }
  return {
    items: workspaces.slice(0, limit).map((workspace) =>
      compactWorkspace({
        ...workspace,
        ...(activeId !== undefined ? { active: workspace.id === activeId } : {}),
      })
    ),
    count: Math.min(workspaces.length, limit),
    ...(activeId ? { activeWorkspaceRef: createHandle("workspace", activeId) } : {}),
  };
});

const selectHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
  const registry = requireHostService("harness-workspace-registry");
  if (typeof registry.select !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "workspace selection is unavailable");
  }
  let workspaceId = argOrTarget(args, ["workspace", "workspaceRef"], context.target);
  let workspaces: Array<Record<string, any>> = [];
  try {
    if (typeof registry.list === "function") {
      workspaces = (await registry.list()) as Array<Record<string, any>>;
    }
    if (workspaceId) {
      const needle = workspaceId.toLowerCase();
      const match = workspaces.find(
        (workspace) =>
          String(workspace.id).toLowerCase() === needle ||
          String(workspace.title ?? "").toLowerCase() === needle ||
          String(workspace.path ?? "").toLowerCase() === needle
      );
      if (!match) {
        throw controlError("NOT_FOUND", "workspace was not found", {
          workspace: workspaceId,
        });
      }
      workspaceId = String(match.id);
    } else if (workspaces.length > 0) {
      workspaceId = String(workspaces[0].id);
    }
    const result = (await registry.select(workspaceId)) as Record<string, any> | undefined;
    const selected = result?.workspace ?? result ?? workspaces.find((w) => w.id === workspaceId);
    if (!selected?.id) {
      throw controlError("NOT_FOUND", "no workspace is available to select");
    }
    return {
      ...compactWorkspace(selected),
      active: true,
    };
  } catch (error) {
    return wrapHostError(error);
  }
});

/**
 * @description Registers the workspace control surface
 * @summary Exposes `workspace.list` (compact workspaces with the active id
 * marked), `workspace.select` (select by id/title/path or the first available
 * workspace), the `workspace.list` query and the `workspace.changed` event
 * declaration, backed by `harness-workspace-registry`.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the workspace surface.
 * @function registerWorkspaceProvider
 * @category Control
 */
export function registerWorkspaceProvider(control: ControlService): () => void {
  return control.registerSurface(
    {
      id: "workspace",
      title: "Workspaces",
      version: 1,
      tags: ["control"],
      ops: {
        "workspace.list": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary: "List workspaces (compact)",
          args: LIST_ARGS,
          command: false,
          backing: { type: "provider", provider: "harness-workspace-registry" },
        },
        "workspace.select": {
          kind: "execute",
          risk: "ui",
          tier: "app",
          version: 1,
          summary: "Select the active workspace",
          args: SELECT_ARGS,
          command: false,
          backing: { type: "provider", provider: "harness-workspace-registry" },
        },
      },
      queries: {
        "workspace.list": {
          version: 1,
          summary: "List workspaces (compact)",
          risk: "read",
          tier: "read",
          args: LIST_ARGS,
          backing: { type: "provider", provider: "harness-workspace-registry" },
        },
      },
      events: {
        "workspace.changed": {
          version: 1,
          summary: "Workspace registry changed",
          payload: "WorkspaceDelta",
          risk: "read",
          tier: "read",
        },
      },
    },
    {
      ops: {
        "workspace.list": listHandler,
        "workspace.select": selectHandler,
      },
      queries: { "workspace.list": listHandler },
      events: { "workspace.changed": () => undefined },
    }
  );
}
