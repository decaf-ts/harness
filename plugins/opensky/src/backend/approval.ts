import { canonicalJson, controlError } from "@decaf-ts/integrations/control";
import {
  DESKTOP_ALL_GUARD_EFFECTS,
  DESKTOP_ALL_GUARD_REQUIRES_APPROVAL,
  DESKTOP_ALL_GUARD_RISKS,
  DESKTOP_SURFACE_ID,
  type DesktopAnyOpName,
  type DesktopGuardAdapter,
  type DesktopGuardEffect,
  type DesktopGuardRequest,
  type DesktopRunnerContext,
  type DesktopSurfaceProviderOptions,
} from "../shared/contracts.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * @description Returns the guard effect for a desktop operation.
 * @param {DesktopAnyOpName} op - desktop operation name (core or extended).
 * @returns {DesktopGuardEffect} the effect from
 * {@link DESKTOP_ALL_GUARD_EFFECTS} for the operation.
 * @function desktopGuardEffectFor
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function desktopGuardEffectFor(op: DesktopAnyOpName): DesktopGuardEffect {
  return DESKTOP_ALL_GUARD_EFFECTS[op];
}

/**
 * @description Returns the control risk level for a desktop operation.
 * @param {DesktopAnyOpName} op - desktop operation name (core or extended).
 * @returns {ControlRisk} the risk from {@link DESKTOP_ALL_GUARD_RISKS} for the
 * operation.
 * @function desktopGuardRiskFor
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function desktopGuardRiskFor(op: DesktopAnyOpName) {
  return DESKTOP_ALL_GUARD_RISKS[op];
}

/**
 * @description Reports whether a desktop operation requires human approval.
 * @param {DesktopAnyOpName} op - desktop operation name (core or extended).
 * @returns {boolean} `true` when {@link DESKTOP_ALL_GUARD_REQUIRES_APPROVAL}
 * marks the operation as approval-gated.
 * @function desktopGuardRequiresApproval
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function desktopGuardRequiresApproval(op: DesktopAnyOpName): boolean {
  return DESKTOP_ALL_GUARD_REQUIRES_APPROVAL[op] === true;
}

/**
 * @description Detects whether an approval was granted by the requester itself.
 * @summary Compares the decision actor (case-insensitively) against the request
 * principal, the original request principal, the requesting session and the
 * snapshot request session id; missing or blank actors fail closed as self.
 * @param {object} snapshot - approval snapshot with optional request, decision and actor.
 * @param {string} [snapshot.request.principal] - original requester principal.
 * @param {string} [snapshot.request.sessionId] - original requester session id.
 * @param {string} [snapshot.decision.actor] - approver identity.
 * @param {string} [snapshot.actor] - fallback approver identity.
 * @param {object} request - current request identity.
 * @param {string} [request.principal] - current requester principal.
 * @param {string} [request.session] - current requester session.
 * @returns {boolean} `true` when the actor matches the requester or its session.
 * @function isSelfApproval
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isSelfApproval(
  snapshot: {
    request?: { principal?: string; sessionId?: string };
    decision?: { actor?: string };
    actor?: string;
  },
  request: { principal?: string; session?: string }
): boolean {
  const rawActor = snapshot.decision?.actor ?? snapshot.actor;
  const normalized =
    typeof rawActor === "string" ? rawActor.trim().toLowerCase() : "";
  if (!normalized) return true;
  const candidates = [
    request.principal,
    snapshot.request?.principal,
    request.session,
    snapshot.request?.sessionId,
  ];
  return candidates.some(
    (value) =>
      typeof value === "string" && value.trim().toLowerCase() === normalized
  );
}

/**
 * @description Verifies that an approval is bound to the exact desktop request.
 * @summary Rejects missing bindings, another surface, a different operation,
 * target, revision or canonical argument set. Revision may be read from `rev`,
 * `expect.rev` or `expectedRev`; arguments fall back to `{}`.
 * @param {unknown} bound - stored approval binding (the snapshot request args).
 * @param {Pick<DesktopGuardRequest, "op" | "target" | "rev" | "args">} request - current guard request.
 * @returns {void}
 * @throws {ControlError} `APPROVAL_DENIED` when the binding is missing or does
 * not match the request.
 * @function verifyDesktopApprovalBinding
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function verifyDesktopApprovalBinding(
  bound: unknown,
  request: Pick<DesktopGuardRequest, "op" | "target" | "rev" | "args">
): void {
  if (!isRecord(bound)) {
    throw controlError("APPROVAL_DENIED", "approval has no bound request", {
      op: request.op,
      target: request.target,
    });
  }
  if (bound.surface !== DESKTOP_SURFACE_ID) {
    throw controlError(
      "APPROVAL_DENIED",
      "approval is not bound to the desktop surface",
      { surface: bound.surface ?? null, expected: DESKTOP_SURFACE_ID }
    );
  }
  const boundOp = bound.op ?? bound.opName;
  if (boundOp !== request.op) {
    throw controlError("APPROVAL_DENIED", "approval does not match this operation", {
      boundOp: boundOp ?? null,
      op: request.op,
    });
  }
  if (bound.target !== request.target) {
    throw controlError("APPROVAL_DENIED", "approval does not match this target", {
      boundTarget: bound.target ?? null,
      target: request.target,
    });
  }
  const boundRev =
    typeof bound.rev === "number"
      ? bound.rev
      : isRecord(bound.expect) && typeof bound.expect.rev === "number"
        ? bound.expect.rev
        : typeof bound.expectedRev === "number"
          ? bound.expectedRev
          : undefined;
  if (boundRev !== request.rev) {
    throw controlError("APPROVAL_DENIED", "approval does not match this revision", {
      boundRev: boundRev ?? null,
      rev: request.rev,
    });
  }
  const boundArgs = bound.args === undefined ? {} : bound.args;
  if (canonicalJson(boundArgs) !== canonicalJson(request.args)) {
    throw controlError("APPROVAL_DENIED", "approval does not match these arguments", {
      op: request.op,
      target: request.target,
    });
  }
}

/**
 * @description Creates the default desktop guard adapter.
 * @summary Classifies operations, enforces single-use host approvals for gated
 * operations, rejects self-approval and mismatched bindings, and rechecks the
 * target revision after approval when a recheck is configured. Non-gated
 * operations authorize without an approval id.
 * @param {Pick<DesktopSurfaceProviderOptions, "brokerProvider" | "recheckTarget">} [options] - optional broker provider and drift recheck.
 * @returns {DesktopGuardAdapter} a stateful guard adapter tracking consumed approvals.
 * @function createDesktopGuardAdapter
 * @mermaid
 * sequenceDiagram
 *   autonumber
 *   participant Caller as Caller
 *   participant Guard as DesktopGuardAdapter
 *   participant Broker as ApprovalBroker
 *   Caller->>Guard: authorize(request)
 *   Guard->>Broker: get(approvalId)
 *   Broker-->>Guard: DesktopApprovalSnapshot
 *   Guard-->>Caller: { approvalId }
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function createDesktopGuardAdapter(
  options: Pick<
    DesktopSurfaceProviderOptions,
    "brokerProvider" | "recheckTarget"
  > = {}
): DesktopGuardAdapter {
  const consumed = new Set<string>();
  const recheckTarget = options.recheckTarget;
  return {
    effectFor: desktopGuardEffectFor,
    riskFor: desktopGuardRiskFor,
    requiresApproval: desktopGuardRequiresApproval,
    async authorize(request: DesktopGuardRequest): Promise<{ approvalId?: string }> {
      if (!desktopGuardRequiresApproval(request.op)) return {};
      const details = {
        approvalRequired: true,
        surface: DESKTOP_SURFACE_ID,
        op: request.op,
        target: request.target,
        rev: request.rev,
        risk: DESKTOP_ALL_GUARD_RISKS[request.op],
        approvalSurface: "host",
      };
      const approvalId = request.approvalId;
      if (!approvalId) {
        throw controlError(
          "APPROVAL_REQUIRED",
          "desktop operation requires human approval on the host approval surface",
          details
        );
      }
      if (consumed.has(approvalId)) {
        throw controlError("APPROVAL_DENIED", "approval was already used", {
          ...details,
          approvalId,
          singleUse: true,
        });
      }
      const broker = request.broker ?? options.brokerProvider?.();
      if (!broker || typeof broker.get !== "function") {
        throw controlError(
          "APPROVAL_REQUIRED",
          "approval broker is unavailable; resolve approval on the host approval surface",
          { ...details, approvalId }
        );
      }
      const snapshot = await broker.get(approvalId);
      if (!snapshot) {
        throw controlError("APPROVAL_DENIED", "approval id was not found", {
          ...details,
          approvalId,
        });
      }
      if (snapshot.status === "pending") {
        throw controlError("APPROVAL_REQUIRED", "approval is still pending", {
          ...details,
          approvalId,
        });
      }
      if (snapshot.status !== "approved") {
        throw controlError("APPROVAL_DENIED", "approval was rejected", {
          ...details,
          approvalId,
        });
      }
      if (
        isSelfApproval(snapshot, {
          principal: request.principal,
          ...(request.session !== undefined ? { session: request.session } : {}),
        })
      ) {
        throw controlError(
          "APPROVAL_DENIED",
          "self-approval is not allowed for desktop operations",
          { ...details, approvalId }
        );
      }
      verifyDesktopApprovalBinding(snapshot.request?.args, request);
      return { approvalId };
    },
    async recheckTarget(
      input: {
        op: DesktopAnyOpName;
        target: string;
        rev: number;
        args: Record<string, unknown>;
      },
      context: DesktopRunnerContext
    ): Promise<boolean> {
      if (!recheckTarget) return false;
      return (await recheckTarget(input, context)) === true;
    },
    consume(approvalId: string): void {
      if (consumed.has(approvalId)) {
        throw controlError("APPROVAL_DENIED", "approval was already used", {
          approvalId,
          singleUse: true,
        });
      }
      consumed.add(approvalId);
    },
  };
}
