import { HarnessError } from "../../../shared/errors";
import {
  isSandboxMode,
  SANDBOX_MODES,
  type SandboxMode,
  type SandboxModelContext,
  type SandboxPolicyResolver,
} from "./SandboxPolicy";
import type { JsonSchema, ToolExecutionContext } from "./Tool";

/**
 * @description Tools whose one call may run in a wider sandbox mode
 * @summary Only the ones whose process belongs to the call. A persistent shell
 * or terminal would keep the wider mode for later calls.
 * @const ESCALATING_TOOLS
 * @category Tools
 */
export const ESCALATING_TOOLS: ReadonlySet<string> = new Set([
  "shell",
  "job_create",
]);

/**
 * @description Schema of the two arguments of a one-call wider retry
 * @const ESCALATION_PARAMETERS
 * @category Tools
 */
export const ESCALATION_PARAMETERS: Record<string, JsonSchema> = {
  sandbox_permissions: {
    type: "string",
    enum: ["workspace-write", "danger-full-access"],
    description:
      "Ask to run this one call in a wider sandbox mode, after it was denied or the sandbox was unavailable. The user must approve it. Needs justification.",
  },
  justification: {
    type: "string",
    description: "Why this call needs the wider mode; shown to the user.",
  },
};

/**
 * @description Appended to a result the sandbox stopped
 * @const ESCALATION_HINT
 * @category Tools
 */
export const ESCALATION_HINT =
  "If this call is needed, retry it once with sandbox_permissions and justification; the user must approve it. Do not work around the denial.";

/**
 * @description Judge the wider mode one call asks for
 * @param {Record<string, unknown>} args - arguments the model wrote.
 * @param {SandboxMode} current - mode the session's calls run in.
 * @param {SandboxMode} [cap] - widest mode allowed, for a child session.
 * @returns {object | undefined} `undefined` when nothing wider is asked,
 * `refusal` when the request is not acceptable, else the mode and the reason to
 * show to the user.
 * @function judgeEscalation
 * @category Tools
 */
export function judgeEscalation(
  args: Record<string, unknown>,
  current: SandboxMode,
  cap?: SandboxMode
): { refusal: string } | { mode: SandboxMode; reason: string } | undefined {
  const wanted = args["sandbox_permissions"];
  if (wanted === undefined || wanted === current) return undefined;
  const rank = (mode: SandboxMode): number => SANDBOX_MODES.indexOf(mode);
  if (!isSandboxMode(wanted) || rank(wanted) < rank(current)) {
    return {
      refusal: `sandbox_permissions must be wider than the current mode "${current}"`,
    };
  }
  const justification = args["justification"];
  if (typeof justification !== "string" || !justification.trim()) {
    return { refusal: "sandbox_permissions needs a justification" };
  }
  if (cap && rank(wanted) > rank(cap)) {
    return { refusal: "a child session is never wider than its parent" };
  }
  const effect =
    wanted === "danger-full-access"
      ? "runs without isolation, with full access"
      : `runs in the wider mode "${wanted}"`;
  return {
    mode: wanted,
    reason: `This call only ${effect}. Justification given by the model: ${justification.trim()}`,
  };
}

/**
 * @description The mode a tool passes to the sandbox for one call
 * @summary The arguments are written by the model, so a wider mode counts only
 * with the grant the registry stamps on the context after an approval.
 * @param {Record<string, unknown>} args - arguments of the call.
 * @param {ToolExecutionContext} context - context carrying the grant.
 * @param {SandboxPolicyResolver} sandbox - the tool's resolver.
 * @param {SandboxModelContext} request - session and workspace of the call.
 * @returns {SandboxMode | undefined} the granted mode, or `undefined` for an
 * ordinary call.
 * @throws {HarnessError} `SANDBOX_ESCALATION_REFUSED` (403) without a grant.
 * @function grantedMode
 * @category Tools
 */
export function grantedMode(
  args: Record<string, unknown>,
  context: ToolExecutionContext,
  sandbox: SandboxPolicyResolver,
  request: SandboxModelContext
): SandboxMode | undefined {
  const wanted = args["sandbox_permissions"];
  if (wanted === undefined) return undefined;
  if (context.sandboxGrant && context.sandboxGrant === wanted) {
    return context.sandboxGrant;
  }
  if (wanted === sandbox.resolve(request).mode) return undefined;
  throw new HarnessError(
    `sandbox_permissions "${String(wanted)}" was not approved for this call`,
    "SANDBOX_ESCALATION_REFUSED",
    403
  );
}

/**
 * @description Tell the model how to ask for one wider retry
 * @param {unknown} error - failure of a confinement.
 * @returns {unknown} the same error, its message completed when the sandbox was
 * unavailable.
 * @function withEscalationHint
 * @category Tools
 */
export function withEscalationHint(error: unknown): unknown {
  const failure = error as Error & { sandboxCode?: string };
  if (failure?.sandboxCode === "SANDBOX_UNAVAILABLE") {
    failure.message = `${failure.message}. ${ESCALATION_HINT}`;
  }
  return error;
}
