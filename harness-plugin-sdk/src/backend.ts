/**
 * @description Backend-contract pass-through for plugin authors.
 * @summary Re-exports the standalone backend plugin contract from
 * `@decaf-ts/integrations/plugins` so backend plugin modules can import their
 * types from the SDK. It is type-forwarding only apart from the two runtime
 * guards; the SDK never imports harness internals.
 * @namespace backend
 * @memberOf module:harness-plugin-sdk
 */
export type * from "@decaf-ts/integrations/plugins";
export {
  isBackendPluginContribution,
  isBackendPluginManifestEntry,
} from "@decaf-ts/integrations/plugins";
