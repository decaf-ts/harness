/**
 * @module harness-plugin-sdk
 * @summary Thin harness adapter over the generic plugin SDK.
 * @description Re-exports the authoring SDK from
 * `@decaf-ts/integrations/plugins/sdk` and adds only the harness-specific test
 * double (`BundleContext` mock) and harness assertions. The generic
 * define/collect/dedupe/order/catalog/mock utilities and the bundled skill
 * provider live in `@decaf-ts/integrations`; import them from there when a
 * package does not need the harness surfaces.
 */
export * from "@decaf-ts/integrations/plugins/sdk";
export * from "./skills";
export * from "./shared/redaction";
export {
  BUNDLED_SKILL_NAME_PATTERN,
  BundledSkillProvider,
  createBundledSkillProvider,
  type BundledSkillCandidate,
  type BundledSkillContent,
  type BundledSkillInclude,
  type BundledSkillLayer,
  type BundledSkillProviderConfig,
  type BundledSkillProviderContract,
} from "./skills";
export {
  createMockBundleContext,
  type BundleServiceCall,
  type BundleServiceName,
  type MockBundleContextOptions,
  type MockBundleService,
  type MockBundleServices,
  type MockHarnessBundleContext,
  type MockInstalledPlugin,
} from "./testing/bundle-context";
export {
  assertBundleContext,
  assertBundleServiceCall,
  assertBundleServiceCallCount,
  assertNoBundleServiceCall,
} from "./testing/assertions";
