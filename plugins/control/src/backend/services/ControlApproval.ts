import { canonicalJson, controlError } from "@decaf-ts/integrations/control";

type AnyRecord = Record<string, any>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function denied(details: Record<string, unknown>, message: string): Error {
  return controlError("APPROVAL_DENIED", message, details);
}

export interface ControlApprovalCheckRequest {
  approvalId: string;
  broker: AnyRecord;
  surface: string;
  op: string;
  args: Record<string, unknown>;
  target?: string;
  channel: string;
  principal: string;
  session?: string;
  details: Record<string, unknown>;
}

export class ControlApprovalGuard {
  private readonly consumed = new Set<string>();

  async verify(request: ControlApprovalCheckRequest): Promise<void> {
    const { approvalId, broker, surface, op, args, target, channel, principal, session, details } =
      request;
    if (this.consumed.has(approvalId)) {
      throw denied({ ...details, approvalId, singleUse: true }, "approval was already used");
    }
    const snapshot = await broker.get(approvalId);
    if (!snapshot) {
      throw denied({ ...details, approvalId }, "approval id was not found");
    }
    if (snapshot.status === "pending") {
      throw controlError("APPROVAL_REQUIRED", "approval is still pending", {
        ...details,
        approvalId,
      });
    }
    if (snapshot.status === "consumed" || snapshot.consumed === true) {
      throw denied({ ...details, approvalId, singleUse: true }, "approval was already used");
    }
    if (snapshot.status !== "approved") {
      throw denied({ ...details, approvalId }, "approval was rejected");
    }
    const boundRequest = isRecord(snapshot.request) ? snapshot.request : undefined;
    const bindings = boundRequest
      ? hasOwn(boundRequest, "binding")
        ? isRecord(boundRequest.binding)
          ? boundRequest.binding
          : undefined
        : isRecord(boundRequest.args)
          ? boundRequest.args
          : undefined
      : undefined;
    if (!bindings) {
      throw denied({ ...details, approvalId }, "approval has no bound request");
    }
    const boundSurface = bindings.surface;
    if (typeof boundSurface !== "string" || !boundSurface.trim()) {
      throw denied({ ...details, approvalId }, "approval has no bound surface");
    }
    if (boundSurface !== surface) {
      throw denied({ ...details, approvalId }, "approval does not match this surface");
    }
    const boundOp = bindings.op ?? bindings.query;
    if (typeof boundOp !== "string" || !boundOp.trim()) {
      throw denied({ ...details, approvalId }, "approval has no bound operation");
    }
    if (boundOp !== op) {
      throw denied({ ...details, approvalId }, "approval does not match this operation");
    }
    if (!hasOwn(bindings, "args") || !isRecord(bindings.args)) {
      throw denied({ ...details, approvalId }, "approval has no bound arguments");
    }
    if (canonicalJson(bindings.args) !== canonicalJson(args)) {
      throw denied({ ...details, approvalId }, "approval does not match these arguments");
    }
    if (!hasOwn(bindings, "target")) {
      throw denied({ ...details, approvalId }, "approval has no bound target");
    }
    const boundTarget = bindings.target;
    if (
      !(
        boundTarget === null ||
        (typeof boundTarget === "string" && boundTarget.trim().length > 0)
      )
    ) {
      throw denied({ ...details, approvalId }, "approval has no bound target");
    }
    const expectedTarget = target === undefined ? null : target;
    if (boundTarget !== expectedTarget) {
      throw denied({ ...details, approvalId }, "approval does not match this target");
    }
    if (!hasOwn(bindings, "channel")) {
      throw denied({ ...details, approvalId }, "approval has no bound channel");
    }
    const boundChannel = bindings.channel;
    if (typeof boundChannel !== "string" || !boundChannel.trim()) {
      throw denied({ ...details, approvalId }, "approval has no bound channel");
    }
    if (boundChannel !== channel) {
      throw denied({ ...details, approvalId }, "approval does not match this channel");
    }
    if (!hasOwn(bindings, "principal")) {
      throw denied({ ...details, approvalId }, "approval has no bound principal");
    }
    const boundPrincipal = bindings.principal;
    if (typeof boundPrincipal !== "string" || !boundPrincipal.trim()) {
      throw denied({ ...details, approvalId }, "approval has no bound principal");
    }
    if (boundPrincipal !== principal) {
      throw denied({ ...details, approvalId }, "approval does not match this principal");
    }
    const rawActor =
      (isRecord(snapshot.decision) ? snapshot.decision.actor : undefined) ??
      snapshot.actor;
    const actor = typeof rawActor === "string" ? rawActor.trim().toLowerCase() : "";
    if (!actor) {
      throw denied({ ...details, approvalId }, "self-approval is not allowed");
    }
    const candidates = [
      principal,
      boundPrincipal,
      session,
      boundRequest?.principal,
      boundRequest?.sessionId,
    ]
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      .map((value) => value.trim().toLowerCase());
    if (candidates.includes(actor)) {
      throw denied({ ...details, approvalId }, "self-approval is not allowed");
    }
    if (this.consumed.has(approvalId)) {
      throw denied({ ...details, approvalId, singleUse: true }, "approval was already used");
    }
    this.consumed.add(approvalId);
    if (typeof broker.consume === "function") {
      try {
        await broker.consume(approvalId);
      } catch {
        throw denied({ ...details, approvalId, singleUse: true }, "approval was already used");
      }
    }
  }
}
