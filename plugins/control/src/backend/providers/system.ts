/**
 * @description Registers the `system` control surface with health, pending-approval and manifest-describe queries.
 */
import {
  DCP_VERSION,
  controlError,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  guardedHandler,
  hostService,
  objectSchema,
} from "./helpers.js";

const HEALTH_ARGS: ControlJsonSchema = objectSchema({});
const APPROVAL_ARGS: ControlJsonSchema = objectSchema({
  limit: { type: "integer", minimum: 1, maximum: 100 },
});
const DESCRIBE_ARGS: ControlJsonSchema = objectSchema({
  surface: { type: "string" },
  prefix: { type: "string" },
  detail: { type: "string", enum: ["compact", "schema", "full"] },
});

/**
 * @description Registers the system control surface
 * @summary Exposes `system.health` (server descriptor, policy/manifest
 * revisions, deployment and surface ids), `system.approval.status` (pending
 * host tool approvals and interactions), and `system.describe` (policy-filtered
 * manifest). Host approval and interaction brokers are optional; unavailable
 * services yield empty lists rather than errors.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the system surface.
 * @function registerSystemProvider
 * @category Control
 */
export function registerSystemProvider(control: ControlService): () => void {
  const healthHandler = guardedHandler(async () => {
    return {
      ok: true,
      v: DCP_VERSION,
      server: control.buildManifest().server,
      policyRev: control.policyRev,
      manifestRev: control.getManifestRev(),
      deployment: "local",
      surfaces: control.listSurfaces(),
    };
  });
  const approvalStatusHandler = guardedHandler(async (args: Record<string, any>) => {
    const limit =
      typeof args.limit === "number" && args.limit > 0
        ? Math.min(Math.floor(args.limit), 100)
        : 20;
    let toolApprovals: unknown[] = [];
    const broker = hostService("harness-approval-broker");
    if (broker) {
      try {
        if (typeof broker.pending === "function") {
          toolApprovals = (broker.pending() as unknown[]).slice(0, limit);
        } else if (typeof broker.list === "function") {
          toolApprovals = (broker.list() as unknown[]).slice(0, limit);
        }
      } catch {
        toolApprovals = [];
      }
    }
    let interactions: unknown[] = [];
    const interactionService = hostService("harness-interactions");
    if (interactionService && typeof interactionService.listPending === "function") {
      try {
        interactions = ((await interactionService.listPending()) as unknown[]).slice(
          0,
          limit
        );
      } catch {
        interactions = [];
      }
    }
    return {
      toolApprovals,
      pendingInteractions: interactions,
      count: toolApprovals.length + interactions.length,
      policyRev: control.policyRev,
    };
  });
  const describeHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
    const result = await control.describe(
      {
        ...(typeof args.surface === "string" ? { surface: args.surface } : {}),
        ...(typeof args.prefix === "string" ? { prefix: args.prefix } : {}),
        ...(typeof args.detail === "string" ? { detail: args.detail } : {}),
      },
      {
        principal: context.principal,
        tenant: context.tenant,
        workspace: context.workspace,
        session: context.session,
        channel: context.channel ?? "tool",
      }
    );
    return result.result;
  });
  const descriptor = {
    id: "system",
    title: "System",
    version: 1,
    tags: ["control"],
    ops: {},
    queries: {
      "system.health": {
        version: 1,
        summary: "Control plugin health and revisions",
        risk: "read",
        tier: "read",
        args: HEALTH_ARGS,
      },
      "system.approval.status": {
        version: 1,
        summary: "Pending host approvals and interactions",
        risk: "read",
        tier: "read",
        args: APPROVAL_ARGS,
      },
      "system.describe": {
        version: 1,
        summary: "Policy-filtered control manifest",
        risk: "read",
        tier: "read",
        args: DESCRIBE_ARGS,
      },
    },
  };
  return control.registerSurface(descriptor as any, {
    queries: {
      "system.health": healthHandler,
      "system.approval.status": approvalStatusHandler,
      "system.describe": describeHandler,
    },
  });
}

export { controlError };
