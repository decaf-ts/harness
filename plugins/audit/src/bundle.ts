import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { AuditError } from "./errors";
import { AuditEntry } from "./models/audit-entry.model";
import { AuditController } from "./http/AuditController";
import type { AuditProjectionService } from "./services/AuditProjectionService";
import "./services/AuditProjectionService";

/**
 * @description Contribution id of the Audit page
 * @const AUDIT_PAGE_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-audit
 */
export const AUDIT_PAGE_ID = "audit";

/**
 * @description Contribution id of the Audit rail status item
 * @const AUDIT_STATUS_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-audit
 */
export const AUDIT_STATUS_ID = "audit.badge";

/**
 * @description Register one page/contribution and record its disposer
 * @param {HarnessBundleContext} ctx - the bundle context.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @returns {void}
 * @throws {AuditError} when the context exposes no registration surface.
 * @function contribute
 * @category Plugins
 * @memberOf module:harness-audit
 */
export function contribute(
  ctx: HarnessBundleContext,
  contribution: PluginContributionLike
): void {
  if (contribution.kind === "page" && typeof ctx.registerPage === "function") {
    ctx.effect(ctx.registerPage(contribution));
    return;
  }
  if (typeof ctx.registerContribution === "function") {
    ctx.effect(ctx.registerContribution(contribution));
    return;
  }
  if (ctx.contributions) {
    ctx.effect(
      ctx.contributions.register(contribution, { pluginId: ctx.pluginId })
    );
    return;
  }
  throw new AuditError(
    "audit plugin: the bundle context cannot register contributions",
    "AuditRegistrationError",
    500
  );
}

/**
 * @description Audit plugin bundle
 * @summary Registers the append-only `AuditEntry` model, attaches the event
 * projection to core channels, contributes the `/audit` page and a rail
 * `statusItem` badge fed by `GET /audit/count`, and mounts
 * {@link AuditController}. Every registration is a reversible effect.
 * @const auditBundle
 * @type {HarnessBundle}
 * @category Plugins
 * @memberOf module:harness-audit
 * @example
 * ```typescript
 * import auditBundle from "@decaf-ts/harness-audit";
 *
 * console.log(auditBundle.name); // "audit"
 * ```
 */
export const auditBundle: HarnessBundle = {
  name: "audit",
  register(ctx: HarnessBundleContext): void {
    if (typeof ctx.registerModel !== "function") {
      throw new AuditError(
        "audit plugin requires a registerModel-capable context",
        "AuditRegistrationError",
        500
      );
    }
    ctx.effect(ctx.registerModel(AuditEntry));

    if (!ctx.bus) {
      throw new AuditError(
        "audit plugin requires the harness event bus",
        "AuditRegistrationError",
        500
      );
    }
    const projection = Service.get<AuditProjectionService>(
      "harness-audit-projection"
    );
    projection.attach({ bus: ctx.bus, context: ctx.context });
    ctx.effect(() => {
      projection.detach();
      return projection.drain();
    });

    contribute(ctx, {
      kind: "page",
      id: AUDIT_PAGE_ID,
      path: "/audit",
      title: "Audit",
      description: "Append-only audit trail of harness activity.",
      component: "HarnessAuditPage",
      order: 46,
    });
    contribute(ctx, {
      kind: "statusItem",
      id: AUDIT_STATUS_ID,
      order: 46,
      data: {
        title: "Audit",
        description: "Audit trail badge showing the recorded entry count.",
        severity: "info",
        path: "/audit",
        badgeSource: "/audit/count",
        badgeField: "total",
      },
    });

    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(AuditController));
    }
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @type {ReadonlyArray<HarnessBundle>}
 * @category Plugins
 * @memberOf module:harness-audit
 */
export const bundles = [auditBundle];

/**
 * @description Default export of the audit bundle
 * @category Plugins
 * @memberOf module:harness-audit
 */
export default auditBundle;
