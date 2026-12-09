/**
 * @module harness-audit
 * @description Activity and audit plugin for the decaf harness
 * @summary v2 plugin package. It projects core events into an append-only
 * audit trail, contributes the `/audit` page and a rail `statusItem` badge, and
 * mounts the read controllers at `/audit`. Disabling the plugin removes exactly
 * its page, badge, controller, and event subscriptions.
 * @category Plugins
 */
export * from "./contracts";
export * from "./errors";
export * from "./models/audit-entry.model";
export * from "./services/AuditProjectionService";
export * from "./http/AuditController";
export * from "./bundle";
export { auditBundle as default } from "./bundle";
