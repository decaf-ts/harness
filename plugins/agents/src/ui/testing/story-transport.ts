/**
 * @module harness-agents/ui/testing/story-transport
 * @description Adapter for stories and specs: an `AgentsTransport` over the fake `HarnessUiApi`.
 * @summary The stories and specs of the teams and the team run hold their fake data in the core fake API
 * (Observables). This adapter turns each call into the promise of `AGENTS_TRANSPORT`, reading the fake API at call
 * time so an override set by a story or spec applies.
 */
import { firstValueFrom } from "rxjs";
import type { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { AgentsTransport } from "../transport/agents.transport";

/**
 * @description Transport over a `HarnessUiApi` fake
 * @param {HarnessUiApi} api - the fake API with its mocked methods.
 * @return {AgentsTransport} the transport the team and run screens inject.
 * @function storyTransport
 */
export function storyTransport(api: HarnessUiApi | Record<string, any>): AgentsTransport {
  const source = api as HarnessUiApi;
  const notUsed = (): Promise<never> =>
    Promise.reject(new HarnessError("This story does not use that request", "StoryTransportError", 501));
  return {
    list: () => firstValueFrom(source.agents()),
    create: () => notUsed(),
    update: () => notUsed(),
    remove: () => notUsed(),
    publish: () => notUsed(),
    versions: () => notUsed(),
    restore: () => notUsed(),
    pause: () => notUsed(),
    resume: () => notUsed(),
    test: () => notUsed(),
    tools: () => Promise.resolve([]),
    skills: () => Promise.resolve([]),
    teams: () => firstValueFrom(source.hierarchies()).then((rows) => rows.map((row) => ({ id: row.id, name: row.name }))),
    settings: () => notUsed(),
    saveSettings: () => notUsed(),
    rules: () => notUsed(),
    createRule: () => notUsed(),
    updateRule: () => notUsed(),
    deleteRule: () => notUsed(),
    restoreRule: () => notUsed(),
    approvalAccess: () => Promise.resolve({ secret: null }),
    hierarchies: (filter) => firstValueFrom(source.hierarchies(filter)),
    hierarchy: (id) => firstValueFrom(source.hierarchy(id)),
    createHierarchy: (body) => firstValueFrom(source.createHierarchy(body)),
    updateHierarchy: (id, body) => firstValueFrom(source.updateHierarchy(id, body)),
    deleteHierarchy: (id) => firstValueFrom(source.deleteHierarchy(id)),
    copyHierarchy: (id) => firstValueFrom(source.copyHierarchy(id)),
    addHierarchyNode: (id, body) => firstValueFrom(source.addHierarchyNode(id, body)),
    updateHierarchyNode: (id, nodeId, body) => firstValueFrom(source.updateHierarchyNode(id, nodeId, body)),
    removeHierarchyNode: (id, nodeId) => firstValueFrom(source.removeHierarchyNode(id, nodeId)),
    reorderHierarchyNodes: (id, body) => firstValueFrom(source.reorderHierarchyNodes(id, body)),
    resolveHierarchy: (id) => firstValueFrom(source.resolveHierarchy(id)),
    startRun: (body) => firstValueFrom(source.startAgenticRun(body)),
    run: (runId) => firstValueFrom(source.agenticRun(runId)),
    cancelRun: (runId, reason) => firstValueFrom(source.cancelAgenticRun(runId, reason)),
    sessionEvents: (sessionId) => firstValueFrom(source.sessionEvents(sessionId)),
    sessionApprovals: () => Promise.resolve([]),
    workspaces: () => firstValueFrom(source.workspaces()),
  };
}

/** The team and run requests the older screen stories never call; spread into their transport stubs. */
export const teamRunTransportStubs: Pick<
  AgentsTransport,
  | "hierarchies"
  | "hierarchy"
  | "createHierarchy"
  | "updateHierarchy"
  | "deleteHierarchy"
  | "copyHierarchy"
  | "addHierarchyNode"
  | "updateHierarchyNode"
  | "removeHierarchyNode"
  | "reorderHierarchyNodes"
  | "resolveHierarchy"
  | "startRun"
  | "run"
  | "cancelRun"
  | "sessionEvents"
  | "sessionApprovals"
  | "workspaces"
> = {
  hierarchies: async () => [],
  hierarchy: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 404)),
  createHierarchy: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  updateHierarchy: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  deleteHierarchy: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  copyHierarchy: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  addHierarchyNode: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  updateHierarchyNode: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  removeHierarchyNode: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  reorderHierarchyNodes: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  resolveHierarchy: () => Promise.reject(new HarnessError("No team in this story", "StoryTransportError", 501)),
  startRun: () => Promise.reject(new HarnessError("No run in this story", "StoryTransportError", 501)),
  run: () => Promise.reject(new HarnessError("No run in this story", "StoryTransportError", 501)),
  cancelRun: () => Promise.reject(new HarnessError("No run in this story", "StoryTransportError", 501)),
  sessionEvents: async () => [],
  sessionApprovals: async () => [],
  workspaces: async () => [],
};
