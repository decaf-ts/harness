import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { InboxError } from "./errors";
import { InboxItem } from "./models/inbox-item.model";
import { InboxController } from "./http/InboxController";
import type { InboxProjectionService } from "./services/InboxProjectionService";
import "./services/InboxProjectionService";

/**
 * @description Contribution id of the Inbox page
 * @const INBOX_PAGE_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export const INBOX_PAGE_ID = "inbox";

/**
 * @description Contribution id of the Inbox rail status item
 * @const INBOX_STATUS_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export const INBOX_STATUS_ID = "inbox.badge";

/**
 * @description Register one page/contribution and record its disposer
 * @param {HarnessBundleContext} ctx - the bundle context.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @returns {void}
 * @throws {InboxError} when the context exposes no registration surface.
 * @function contribute
 * @category Plugins
 * @memberOf module:harness-inbox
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
  throw new InboxError(
    "inbox plugin: the bundle context cannot register contributions",
    "InboxRegistrationError",
    500
  );
}

/**
 * @description Inbox plugin bundle
 * @summary Registers the persisted `InboxItem` model, attaches the event
 * projection to core channels, contributes the `/inbox` page and a rail
 * `statusItem` badge fed by `GET /inbox/badge`, and mounts
 * {@link InboxController}. Every registration is a reversible effect, so
 * disabling the plugin removes exactly its page, badge, controller, and event
 * subscriptions.
 * @const inboxBundle
 * @type {HarnessBundle}
 * @category Plugins
 * @memberOf module:harness-inbox
 * @example
 * ```typescript
 * import inboxBundle from "@decaf-ts/harness-inbox";
 *
 * console.log(inboxBundle.name); // "inbox"
 * ```
 */
export const inboxBundle: HarnessBundle = {
  name: "inbox",
  register(ctx: HarnessBundleContext): void {
    if (typeof ctx.registerModel !== "function") {
      throw new InboxError(
        "inbox plugin requires a registerModel-capable context",
        "InboxRegistrationError",
        500
      );
    }
    ctx.effect(ctx.registerModel(InboxItem));

    if (!ctx.bus) {
      throw new InboxError(
        "inbox plugin requires the harness event bus",
        "InboxRegistrationError",
        500
      );
    }
    const projection = Service.get<InboxProjectionService>(
      "harness-inbox-projection"
    );
    projection.attach({ bus: ctx.bus, context: ctx.context });
    ctx.effect(() => projection.detach());

    contribute(ctx, {
      kind: "page",
      id: INBOX_PAGE_ID,
      path: "/inbox",
      title: "Inbox",
      description: "Unified inbox of agent questions, approvals, and notices.",
      component: "HarnessInboxPage",
      order: 45,
    });
    contribute(ctx, {
      kind: "statusItem",
      id: INBOX_STATUS_ID,
      order: 45,
      data: {
        title: "Inbox",
        description: "Inbox badge showing the unread item count.",
        severity: "info",
        path: "/inbox",
        badgeSource: "/inbox/badge",
        badgeField: "unread",
      },
    });

    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(InboxController));
    }
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @type {ReadonlyArray<HarnessBundle>}
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export const bundles = [inboxBundle];

/**
 * @description Default export of the inbox bundle
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export default inboxBundle;
