/**
 * @description Registers the `session` control surface for creating, listing, reading and focusing conversations.
 */
import { Service } from "@decaf-ts/core";
import {
  controlError,
  createHandle,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  argOrTarget,
  guardedHandler,
  hostService,
  objectSchema,
  requireHostService,
  wrapHostError,
} from "./helpers.js";

const CREATE_ARGS: ControlJsonSchema = objectSchema({
  workspace: { type: "string" },
  project: { type: "string" },
  title: { type: "string" },
});

const LIST_ARGS: ControlJsonSchema = objectSchema({
  workspace: { type: "string" },
  project: { type: "string" },
  limit: { type: "integer", minimum: 1, maximum: 100 },
});

const STATE_ARGS: ControlJsonSchema = objectSchema({
  session: { type: "string" },
});

const FOCUS_ARGS: ControlJsonSchema = objectSchema({
  session: { type: "string" },
  panel: { type: "string" },
});

function compactSession(session: Record<string, any>): Record<string, unknown> {
  const id = String(session.sessionId ?? session.id);
  return {
    sessionRef: createHandle("session", id),
    sessionId: id,
    ...(session.title !== undefined ? { title: session.title } : {}),
    ...(session.status !== undefined ? { status: session.status } : {}),
    ...(session.workspaceId !== undefined
      ? { workspaceRef: createHandle("workspace", String(session.workspaceId)) }
      : {}),
    ...(session.projectId !== undefined
      ? { projectRef: createHandle("project", String(session.projectId)) }
      : {}),
    ...(session.updatedAt !== undefined ? { updatedAt: session.updatedAt } : {}),
    ...(session.createdAt !== undefined ? { createdAt: session.createdAt } : {}),
  };
}

async function resolveWorkspace(raw: string | undefined): Promise<Record<string, any> | undefined> {
  if (!raw) return undefined;
  const registry = requireHostService("harness-workspace-registry");
  if (typeof registry.list !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "workspace registry is unavailable");
  }
  let items: Array<Record<string, any>>;
  try {
    items = (await registry.list()) as Array<Record<string, any>>;
  } catch (error) {
    return wrapHostError(error);
  }
  const needle = raw.trim().toLowerCase();
  const match = items.find(
    (workspace) =>
      String(workspace.id ?? "").toLowerCase() === needle ||
      String(workspace.title ?? "").toLowerCase() === needle ||
      String(workspace.path ?? "").toLowerCase() === needle
  );
  if (!match) {
    throw controlError("NOT_FOUND", "workspace was not found", {
      workspace: raw,
    });
  }
  return match;
}

async function resolveProject(raw: string): Promise<string> {
  const projects = hostService("harness-projects");
  if (!projects || typeof projects.list !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "project service is unavailable", {
      service: "harness-projects",
    });
  }
  let items: Array<Record<string, any>>;
  try {
    items = (await projects.list()) as Array<Record<string, any>>;
  } catch (error) {
    return wrapHostError(error);
  }
  const needle = raw.trim().toLowerCase();
  const match = items.find(
    (project) =>
      String(project.id ?? "").toLowerCase() === needle ||
      String(project.key ?? "").toLowerCase() === needle ||
      String(project.name ?? "").toLowerCase() === needle
  );
  if (!match?.id) {
    throw controlError("NOT_FOUND", "project was not found", { project: raw });
  }
  return String(match.id);
}

const createHandler = guardedHandler(async (args: Record<string, any>) => {
  const workspaceRaw =
    typeof args.workspace === "string" && args.workspace.trim()
      ? args.workspace.trim()
      : undefined;
  const projectRaw =
    typeof args.project === "string" && args.project.trim()
      ? args.project.trim()
      : undefined;
  if (workspaceRaw && projectRaw) {
    throw controlError(
      "VALIDATION",
      "workspace and project are mutually exclusive for session.create"
    );
  }
  const sessions = requireHostService("harness-session-api");
  if (typeof sessions.create !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "session service is unavailable");
  }
  let workspace: Record<string, any> | undefined;
  let projectId: string | undefined;
  if (projectRaw) {
    projectId = await resolveProject(projectRaw);
  } else if (workspaceRaw) {
    workspace = await resolveWorkspace(workspaceRaw);
  } else {
    const registry = hostService("harness-workspace-registry");
    if (registry && typeof registry.baseline === "function") {
      try {
        const baseline = (await registry.baseline()) as Record<string, any>;
        if (typeof baseline.activeWorkspaceId === "string") {
          workspace = { id: baseline.activeWorkspaceId };
        }
      } catch {
        workspace = undefined;
      }
    }
  }
  const body: Record<string, unknown> = {};
  if (workspace?.id) body.workspaceId = String(workspace.id);
  if (projectId) body.projectId = projectId;
  if (typeof args.title === "string" && args.title.trim()) {
    body.title = args.title.trim();
  }
  let session: Record<string, any>;
  try {
    session = (await sessions.create(body)) as Record<string, any>;
  } catch (error) {
    return wrapHostError(error);
  }
  const id = String(session.sessionId ?? session.id);
  return {
    sessionRef: createHandle("session", id),
    sessionId: id,
    ...(session.title !== undefined ? { title: session.title } : {}),
    ...(session.workspaceId !== undefined
      ? { workspaceRef: createHandle("workspace", String(session.workspaceId)) }
      : workspace?.id
        ? { workspaceRef: createHandle("workspace", String(workspace.id)) }
        : {}),
    ...(projectId ? { projectRef: createHandle("project", projectId) } : {}),
  };
});

const listHandler = guardedHandler(async (args: Record<string, any>) => {
  const sessions = requireHostService("harness-session-api");
  if (typeof sessions.list !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "session service is unavailable");
  }
  let rows: Array<Record<string, any>>;
  try {
    rows = (await sessions.list()) as Array<Record<string, any>>;
  } catch (error) {
    return wrapHostError(error);
  }
  const workspaceFilter =
    typeof args.workspace === "string" ? args.workspace.trim().toLowerCase() : undefined;
  const projectFilter =
    typeof args.project === "string" ? args.project.trim().toLowerCase() : undefined;
  const limit =
    typeof args.limit === "number" && args.limit > 0
      ? Math.min(Math.floor(args.limit), 100)
      : 30;
  const filtered = rows.filter((session) => {
    if (
      workspaceFilter &&
      String(session.workspaceId ?? "").toLowerCase() !== workspaceFilter
    ) {
      return false;
    }
    if (
      projectFilter &&
      String(session.projectId ?? "").toLowerCase() !== projectFilter
    ) {
      return false;
    }
    return true;
  });
  return {
    items: filtered.slice(0, limit).map(compactSession),
    count: Math.min(filtered.length, limit),
  };
});

const stateHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
  const sessions = requireHostService("harness-session-api");
  if (typeof sessions.get !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "session service is unavailable");
  }
  const sessionId = argOrTarget(args, ["session", "sessionRef"], context.target);
  if (!sessionId) {
    throw controlError("VALIDATION", "session.state requires a session id or ref");
  }
  let session: Record<string, any>;
  try {
    session = (await sessions.get(sessionId)) as Record<string, any>;
  } catch (error) {
    return wrapHostError(error);
  }
  let scope: Record<string, unknown> = {};
  if (typeof sessions.getContext === "function") {
    try {
      scope = (await sessions.getContext(sessionId)) as Record<string, unknown>;
    } catch {
      scope = {};
    }
  }
  return {
    ...compactSession(session),
    scope,
  };
});

const focusHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
  const sessionId = argOrTarget(args, ["session", "sessionRef"], context.target);
  if (!sessionId) {
    throw controlError("VALIDATION", "session.focus requires a session id or ref");
  }
  const ui = (context as { ui?: Record<string, unknown> }).ui;
  void ui;
  let control: ControlService | undefined;
  try {
    control = Service.get<ControlService>("harness-control");
  } catch {
    control = undefined;
  }
  const handler = control?.getUiHandler?.("session.focus");
  if (!handler) {
    throw controlError(
      "CAPABILITY_UNAVAILABLE",
      "session.focus requires an attached UI handler",
      { op: "session.focus", reason: "UI_NOT_ATTACHED" }
    );
  }
  const result = await handler(
    {
      session: sessionId,
      ...(typeof args.panel === "string" ? { panel: args.panel } : {}),
    },
    context
  );
  return {
    sessionRef: createHandle("session", sessionId),
    focused: true,
    ...(result && typeof result === "object" ? (result as object) : {}),
  };
});

/**
 * @description Registers the session control surface
 * @summary Exposes `session.create` (optionally inside a resolved workspace
 * or project, defaulting to the active workspace), `session.list` (compact),
 * `session.focus` (delegates to a UI handler attached for `session.focus`, or
 * answers `CAPABILITY_UNAVAILABLE`), `session.state`, and the
 * `session.changed` event declaration. `session.create` is exposed as the
 * curated `/new [workspace]` command with voice phrases for starting a session.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the session surface.
 * @function registerSessionProvider
 * @category Control
 */
export function registerSessionProvider(control: ControlService): () => void {
  return control.registerSurface(
    {
      id: "session",
      title: "Conversations",
      version: 1,
      tags: ["control"],
      ops: {
        "session.create": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary:
            "Create a session, optionally inside a workspace or project",
          args: CREATE_ARGS,
          command: { name: "new", title: "New session", hint: "[workspace]" },
          phrases: [
            "open a new session in {workspace}",
            "start a session in {workspace}",
          ],
          backing: { type: "provider", provider: "harness-session-api" },
        },
        "session.focus": {
          kind: "execute",
          risk: "ui",
          tier: "app",
          version: 1,
          summary: "Focus a session or panel in the attached UI",
          args: FOCUS_ARGS,
          phrases: ["focus the session {session}", "open the panel {panel}"],
          backing: { type: "ui", provider: "harness-ui" },
        },
        "session.list": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary: "List sessions (compact)",
          args: LIST_ARGS,
          backing: { type: "provider", provider: "harness-session-api" },
        },
      },
      queries: {
        "session.state": {
          version: 1,
          summary: "Read one session state",
          view: ["summary", "full"],
          risk: "read",
          tier: "read",
          args: STATE_ARGS,
          backing: { type: "provider", provider: "harness-session-api" },
        },
        "session.list": {
          version: 1,
          summary: "List sessions (compact)",
          risk: "read",
          tier: "read",
          args: LIST_ARGS,
          backing: { type: "provider", provider: "harness-session-api" },
        },
      },
      events: {
        "session.changed": {
          version: 1,
          summary: "A session was created, updated or removed",
          payload: "SessionDelta",
          risk: "read",
          tier: "read",
        },
      },
    },
    {
      ops: {
        "session.create": createHandler,
        "session.focus": focusHandler,
        "session.list": listHandler,
      },
      queries: {
        "session.state": stateHandler,
        "session.list": listHandler,
      },
      events: { "session.changed": () => undefined },
    }
  );
}
