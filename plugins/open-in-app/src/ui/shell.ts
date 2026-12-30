/**
 * @module harness-open-in-app/ui/shell
 * @description What the application needs from the open-in-app plugin at start (`@decaf-ts/harness-open-in-app/ui/shell`).
 * @summary Nothing here may import a component.
 */
export { OpenInAppPlugin } from "./plugin";
export { OpenInAppClient } from "./transport/open-in-app.client";
export type { OpenInAppClientOptions } from "./transport/open-in-app.client";
export { formatLaunchFailure, kindFallbackIcon, orderMenuApps } from "./helpers/apps";
