/**
 * @namespace harness-plugin-sdk
 * @summary Self-contained authoring SDK for decaf harness plugins.
 * @description Re-exports the standalone plugin API surface
 * (`@decaf-ts/ui-decorators/plugin`), the decorator-first
 * {@link defineBundle}/{@link definePlugin} wrappers, the shared contribution
 * models/catalog, and the in-memory test utilities. The decorator metadata is
 * authoritative; the wrappers only collect and register it. This package
 * depends on the standalone plugin API packages, never on the harness runtime.
 * @memberOf module:harness-plugin-sdk
 */
export * from "./shared/index";
export * from "./testing/index";
export { defineBundle, definePlugin, registerContributions } from "./define";
export type {
  DefineBundleOptions,
  DefinePluginOptions,
} from "./define";
export * from "@decaf-ts/ui-decorators/plugin";
