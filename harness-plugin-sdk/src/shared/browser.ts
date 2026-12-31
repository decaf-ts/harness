/**
 * @module harness-plugin-sdk/shared/browser
 * @description Browser-safe shared contracts of the plugin SDK.
 * @summary The entries a screen may load: only pure modules, with no `node:*`
 * import and no Node-only global. The frontend tsconfigs map
 * `@decaf-ts/harness-plugin-sdk/shared` here so the Angular build reads the
 * source without the server-only modules of the package.
 */
export * from "./redaction";
export * from "./sensitive";
export * from "./task-events";
export * from "./remote-visitor";
export * from "./agents";
