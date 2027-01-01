import {
  DCP_VERSION,
  assertValidEnvelope,
  controlError,
  executeBatch,
  type ControlAvailabilityContext,
  type ControlBatchEnvelope,
  type ControlDescribeResult,
  type ControlExecutionContext,
  type ControlOpDescriptor,
  type ControlPolicyDecision,
  type ControlPolicyEvaluator,
  type ControlPolicyRequest,
  type ControlQueryDescriptor,
  type ControlRegistry,
  type ControlSurfaceDescriptor,
  type MemoryIdempotencyStore,
} from "@decaf-ts/integrations/control";
import type { ControlAuditEntry } from "../contracts.js";
import type { ControlVoiceResolution } from "../../shared/index.js";
import type { ControlExecutionContextInput } from "./ControlService.js";
import {
  compilePhrase,
  fullOpName,
  isRecord,
  normalizeChannel,
  normalizeUtterance,
  protectedUiSettingKey,
} from "./controlSupport.js";

export interface ControlDescribeFlowDeps {
  registry: ControlRegistry;
  evaluator: ControlPolicyEvaluator;
  policyRev: () => string;
  audit: (record: ControlAuditEntry) => void;
}

export async function describeControl(
  input: unknown,
  context: ControlExecutionContextInput,
  deps: ControlDescribeFlowDeps
): Promise<{ ok: true; v: string; result: ControlDescribeResult }> {
  const body = isRecord(input) ? input : {};
  const selector = isRecord(body.describe) ? body.describe : body;
  const channel = normalizeChannel(context.channel ?? "tool");
  const detail = selector.detail;
  if (
    detail !== undefined &&
    !["compact", "schema", "full"].includes(String(detail))
  ) {
    throw controlError("VALIDATION", "unknown manifest detail level", {
      detail,
    });
  }
  const tags =
    selector.tags !== undefined
      ? Array.isArray(selector.tags) &&
        selector.tags.every((tag) => typeof tag === "string")
        ? (selector.tags as string[])
        : (() => {
            throw controlError("VALIDATION", "tags must be an array of strings");
          })()
      : undefined;
  const result = deps.registry.describe({
    policy: deps.evaluator,
    principal: context.principal ?? "",
    tenant: context.tenant,
    workspace: context.workspace,
    session: context.session,
    channel,
    ...(detail !== undefined ? { detail: detail as "compact" | "schema" | "full" } : {}),
    ...(typeof selector.surface === "string" ? { surface: selector.surface } : {}),
    ...(typeof selector.prefix === "string" ? { prefix: selector.prefix } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(typeof selector.manifestRev === "string"
      ? { manifestRev: selector.manifestRev }
      : typeof body.manifestRev === "string"
        ? { manifestRev: body.manifestRev }
        : {}),
    ...(typeof selector.policyRev === "string"
      ? { policyRev: selector.policyRev }
      : typeof body.policyRev === "string"
        ? { policyRev: body.policyRev }
        : {}),
  });
  deps.audit({
    timestamp: new Date().toISOString(),
    principal: context.principal ?? "",
    ...(context.session !== undefined ? { session: context.session } : {}),
    channel,
    policyRev: deps.policyRev(),
    op: "control.describe",
    surface: "system",
    decision: "allow",
    reasonCode: "ALLOWED",
    reason: "manifest described",
    kind: "call",
  });
  return { ok: true, v: DCP_VERSION, result };
}

export interface ControlVoiceFlowDeps {
  registry: ControlRegistry;
  policyRequest: (
    surface: ControlSurfaceDescriptor,
    name: string,
    kind: "op" | "query" | "event",
    descriptor: any,
    args: Record<string, unknown> | undefined,
    context: ControlExecutionContextInput,
    channel: "voice"
  ) => ControlPolicyRequest;
  evaluate: (request: ControlPolicyRequest) => ControlPolicyDecision;
  audit: (record: ControlAuditEntry) => void;
  auditCall: (
    request: ControlPolicyRequest,
    decision: ControlPolicyDecision,
    outcome: Record<string, unknown>
  ) => void;
}

export function voiceResolveControl(
  input: unknown,
  context: ControlExecutionContextInput,
  deps: ControlVoiceFlowDeps
): ControlVoiceResolution | null {
  const body = isRecord(input) ? input : {};
  const utterance = body.utterance;
  if (typeof utterance !== "string" || !utterance.trim()) {
    throw controlError("VALIDATION", "voice.resolve requires an utterance string");
  }
  if (utterance.length > 2000) {
    throw controlError("VALIDATION", "utterance is too long");
  }
  const normalized = normalizeUtterance(utterance);
  const channel = "voice" as const;
  for (const entry of deps.registry.listSurfaces()) {
    const surface = entry.descriptor;
    for (const opName of Object.keys(surface.ops ?? {}).sort()) {
      const descriptor = surface.ops![opName];
      if (!Array.isArray(descriptor.phrases) || descriptor.phrases.length === 0) {
        continue;
      }
      for (const phrase of descriptor.phrases) {
        const compiled = compilePhrase(phrase);
        const match = compiled.regex.exec(normalized);
        if (!match) continue;
        const args: Record<string, unknown> = {};
        compiled.slots.forEach((slot, index) => {
          const captured = (match[index + 1] ?? "").trim();
          args[slot] = captured;
        });
        const request = deps.policyRequest(
          surface,
          opName,
          "op",
          descriptor,
          args,
          context,
          channel
        );
        const decision = deps.evaluate(request);
        if (!decision.allow) {
          deps.audit({
            timestamp: new Date().toISOString(),
            principal: context.principal ?? "",
            ...(context.session !== undefined ? { session: context.session } : {}),
            channel,
            policyRev: decision.policyRev,
            op: fullOpName(surface.id, opName),
            surface: surface.id,
            decision: "deny",
            reasonCode: decision.reasonCode,
            reason: decision.reason,
            kind: "decision",
          });
          return null;
        }
        deps.auditCall(request, decision, {});
        return {
          surface: surface.id,
          op: fullOpName(surface.id, opName),
          args,
          channel,
          policyRev: decision.policyRev,
        };
      }
    }
  }
  return null;
}

export interface ControlBatchFlowDeps {
  registry: ControlRegistry;
  evaluator: ControlPolicyEvaluator;
  surfaceOf: (surfaceId: string) => ControlSurfaceDescriptor | undefined;
  policyRequest: (
    surface: ControlSurfaceDescriptor,
    name: string,
    kind: "op" | "query" | "event",
    descriptor: any,
    args: Record<string, unknown> | undefined,
    context: ControlExecutionContextInput,
    channel: any
  ) => ControlPolicyRequest;
  evaluate: (request: ControlPolicyRequest) => ControlPolicyDecision;
  audit: (record: ControlAuditEntry) => void;
  auditCall: (
    request: ControlPolicyRequest,
    decision: ControlPolicyDecision,
    outcome: Record<string, unknown>
  ) => void;
  availability: () => ControlAvailabilityContext;
  limits: () => any;
  policyRev: () => string;
  resolveRevision: (
    surfaceId: string,
    opName: string,
    kind: "op" | "query",
    target: string | undefined,
    args: Record<string, unknown>,
    context: { session?: string }
  ) => Promise<{ rev: number }>;
  idempotencyStore: MemoryIdempotencyStore;
}

export async function batchControl(
  input: unknown,
  context: ControlExecutionContextInput,
  flow: ControlBatchFlowDeps
): Promise<Record<string, unknown>> {
  const raw = isRecord(input) ? { ...input } : {};
  if (context.autoVersion === true && raw.v === undefined) raw.v = DCP_VERSION;
  assertValidEnvelope(raw, "batch", flow.limits());
  const envelope = raw as ControlBatchEnvelope;
  const channel = normalizeChannel(context.channel ?? "tool");
  const session = envelope.session ?? context.session;
  for (const step of envelope.steps) {
    if (!step || typeof step !== "object") continue;
    const opName =
      typeof step.op === "string"
        ? step.op
        : typeof step.query === "string"
          ? step.query
          : "";
    if (!opName) continue;
    const key = protectedUiSettingKey(
      opName,
      isRecord(step.args) ? step.args : {},
      step.target
    );
    if (key === undefined) continue;
    const error = {
      code: "POLICY_DENIED" as const,
      message: "protected settings are never control-writable",
      details: {
        policyRev: flow.policyRev(),
        reasonCode: "PROTECTED_SETTING",
        entry: key,
      },
    };
    return {
      ok: false,
      v: DCP_VERSION,
      result: {
        ok: false,
        results: [],
        completed: 0,
        partial: false,
        steps: [],
        error,
      },
      error,
    };
  }
  const deps = {
    registry: flow.registry,
    policy: flow.evaluator,
    principal: context.principal ?? "",
    ...(context.tenant !== undefined ? { tenant: context.tenant } : {}),
    ...(context.workspace !== undefined ? { workspace: context.workspace } : {}),
    ...(session !== undefined ? { session } : {}),
    channel,
    limits: flow.limits(),
    supportsAtomic: false,
    availability: flow.availability(),
    resolveRevision: async (info: {
      surface: string;
      op: string;
      kind: "op" | "query";
      target?: string;
      stepIndex: number;
      step: { args?: Record<string, unknown> };
      context: ControlExecutionContext;
    }) => {
      const resolved = await flow.resolveRevision(
        info.surface,
        info.op,
        info.kind,
        info.target,
        info.step.args ?? {},
        { session }
      );
      return resolved.rev;
    },
    idempotencyStore: flow.idempotencyStore,
  };
  const requests: Array<{
    surface: ControlSurfaceDescriptor;
    name: string;
    decision: ControlPolicyDecision;
    request: ControlPolicyRequest;
  } | null> = [];
  for (const step of envelope.steps) {
    const surface = flow.surfaceOf(step.surface);
    if (!surface) {
      requests.push(null);
      continue;
    }
    let reg:
      | { name: string; descriptor: ControlOpDescriptor | ControlQueryDescriptor }
      | undefined;
    let kind: "op" | "query";
    if (step.op !== undefined) {
      kind = "op";
      const found = flow.registry.getOp(step.surface, step.op);
      reg = found
        ? { name: found.name, descriptor: found.descriptor }
        : undefined;
    } else if (step.query !== undefined) {
      kind = "query";
      const found = flow.registry.getQuery(step.surface, step.query);
      reg = found
        ? { name: found.name, descriptor: found.descriptor }
        : undefined;
    } else {
      continue;
    }
    if (!reg) {
      requests.push(null);
      continue;
    }
    const request = flow.policyRequest(
      surface,
      reg.name,
      kind,
      reg.descriptor,
      isRecord(step.args) ? step.args : {},
      { ...context, target: step.target, session },
      channel
    );
    const decision = flow.evaluate(request);
    requests.push({
      surface,
      name: reg.name,
      decision,
      request,
    });
  }
  const result = await executeBatch(envelope, deps as any);
  for (let index = 0; index < result.completed; index += 1) {
    const entry = requests[index];
    if (entry) {
      flow.auditCall(entry.request, entry.decision, {
        result: result.results[index],
      });
    }
  }
  if (!result.ok && result.error) {
    flow.audit({
      timestamp: new Date().toISOString(),
      principal: context.principal ?? "",
      ...(session !== undefined ? { session } : {}),
      channel,
      policyRev: flow.policyRev(),
      op: "control.batch",
      surface: "system",
      decision: "deny",
      reasonCode: "NOT_ALLOWED",
      reason: result.error.message,
      kind: "call",
    });
  }
  const error = result.ok
    ? undefined
    : result.error ??
      (result.approvalRequired
        ? {
            code: "APPROVAL_REQUIRED" as const,
            message: "batch step requires human approval on the host approval surface",
          }
        : undefined);
  return {
    ok: result.ok,
    v: DCP_VERSION,
    result,
    ...(error ? { error } : {}),
    ...(result.approvalRequired
      ? { approvalRequired: result.approvalRequired }
      : {}),
  };
}
