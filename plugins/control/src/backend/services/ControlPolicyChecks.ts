import {
  requiresHumanApproval,
  type ControlChannel,
  type ControlOpDescriptor,
  type ControlPolicyRequest,
  type ControlQueryDescriptor,
  type ControlRegistry,
  type ControlSurfaceDescriptor,
} from "@decaf-ts/integrations/control";

export interface ControlPolicyCheckDeps {
  registry: ControlRegistry;
  surfaceOf: (surfaceId: string) => ControlSurfaceDescriptor | undefined;
  policyRequest: (
    surface: ControlSurfaceDescriptor,
    name: string,
    kind: "op" | "query" | "event",
    descriptor: any,
    args: Record<string, unknown> | undefined,
    context: any,
    channel: ControlChannel
  ) => ControlPolicyRequest;
  allows: (request: ControlPolicyRequest) => boolean;
}

export function isControlOpAllowed(
  deps: ControlPolicyCheckDeps,
  surfaceId: string,
  name: string,
  kind: "op" | "query" | "event",
  args?: Record<string, unknown>,
  channel: ControlChannel = "tool"
): boolean {
  const surface = deps.surfaceOf(surfaceId);
  if (!surface) return false;
  if (kind === "op") {
    const op = deps.registry.getOp(surfaceId, name);
    if (!op) return false;
    const request = deps.policyRequest(
      surface,
      op.name,
      "op",
      op.descriptor,
      args,
      {},
      channel
    );
    return deps.allows(request);
  }
  if (kind === "query") {
    const query = deps.registry.getQuery(surfaceId, name);
    if (!query) return false;
    const request = deps.policyRequest(
      surface,
      query.name,
      "query",
      query.descriptor,
      args,
      {},
      channel
    );
    return deps.allows(request);
  }
  const event = deps.registry.getEvent(surfaceId, name);
  if (!event) return false;
  const request = deps.policyRequest(
    surface,
    event.name,
    "event",
    event.descriptor,
    undefined,
    {},
    channel
  );
  return deps.allows(request);
}

export function controlNeedsApproval(
  deps: ControlPolicyCheckDeps,
  surfaceId: string,
  name: string,
  kind: "op" | "query"
): boolean {
  const surface = deps.surfaceOf(surfaceId);
  if (!surface) return false;
  const registered: { name: string; descriptor: ControlOpDescriptor | ControlQueryDescriptor } | undefined =
    kind === "op"
      ? deps.registry.getOp(surfaceId, name)
      : deps.registry.getQuery(surfaceId, name);
  if (!registered) return false;
  const request = deps.policyRequest(
    surface,
    registered.name,
    kind,
    registered.descriptor,
    undefined,
    {},
    "tool"
  );
  if (!deps.allows(request)) return false;
  return requiresHumanApproval(registered.descriptor);
}
