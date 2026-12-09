/**
 * @module harness-inbox
 * @description Attention inbox plugin for the decaf harness
 * @summary v2 plugin package. It projects core events into a persisted
 * read/mark-read inbox, contributes the `/inbox` page and a rail `statusItem`
 * badge, and mounts the read controllers at `/inbox`. Disabling the plugin
 * removes exactly its page, badge, controller, and event subscriptions.
 * @category Plugins
 */
export * from "./contracts";
export * from "./errors";
export * from "./models/inbox-item.model";
export * from "./services/InboxProjectionService";
export * from "./http/InboxController";
export * from "./bundle";
export { inboxBundle as default } from "./bundle";
