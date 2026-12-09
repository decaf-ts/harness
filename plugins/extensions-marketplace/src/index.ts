/**
 * @module harness-extensions-marketplace
 * @description Extensions marketplace plugin for the decaf harness
 * @summary v2 plugin package. The bundle contributes the `/extensions` page and
 * mounts `MarketplaceController` at `/marketplace` for the curated first-party
 * catalog. Installed plugins stay core at `GET /plugins`; per-plugin detail
 * reuses `GET /plugins/:id/detail`; install is tool-only and approval-gated
 * (no raw REST install route). Disabling the plugin removes exactly its page and
 * catalog controller.
 * @category Plugins
 */
export * from "./contracts";
export * from "./catalog";
export * from "./errors";
export * from "./http/MarketplaceController";
export * from "./bundle";
export { marketplaceBundle as default } from "./bundle";
