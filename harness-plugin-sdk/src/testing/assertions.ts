import { PluginError } from "@decaf-ts/ui-decorators/plugin";
import type {
  BundleServiceCall,
  BundleServiceName,
  MockHarnessBundleContext,
} from "./bundle-context";

export {
  assertContribution,
  assertNoContribution,
  assertCatalogContains,
  assertContributionOrder,
  requireContribution,
} from "@decaf-ts/integrations/plugins/sdk";
export type { ExpectedContribution } from "@decaf-ts/integrations/plugins/sdk";

const BUNDLE_SERVICE_NAMES: BundleServiceName[] = [
  "tools",
  "prompts",
  "skills",
  "agents",
  "llm",
];

/**
 * @description Asserts that a value is a harness bundle context mock.
 * @summary Checks for the five service proxies (tools, prompts, skills, agents,
 * llm) and an `effect` collector. Narrows the value so later assertions can use
 * the typed mock.
 * @param {unknown} value Value to validate.
 * @returns {asserts value is MockHarnessBundleContext}
 * @throws {PluginError} When the value is not a bundle context mock.
 * @function assertBundleContext
 * @memberOf module:harness-plugin-sdk.testing
 */
export function assertBundleContext(value: unknown): asserts value is MockHarnessBundleContext {
  if (!value || typeof value !== "object") {
    throw new PluginError("Expected a harness BundleContext mock object");
  }
  const context = value as Partial<MockHarnessBundleContext>;
  for (const name of BUNDLE_SERVICE_NAMES) {
    if (!context[name] || typeof context[name] !== "object") {
      throw new PluginError(
        `Expected harness BundleContext mock to expose the "${name}" service`
      );
    }
  }
  if (typeof context.effect !== "function") {
    throw new PluginError(
      "Expected harness BundleContext mock to expose an effect() collector"
    );
  }
}

function matchingCalls(
  context: MockHarnessBundleContext,
  service: BundleServiceName,
  method: string
): BundleServiceCall[] {
  return context.calls.filter(
    (call) => call.service === service && call.method === method
  );
}

/**
 * @description Asserts that a service method was called and returns that call.
 * @param {MockHarnessBundleContext} context Bundle context mock.
 * @param {BundleServiceName} service Service name.
 * @param {string} method Method name.
 * @returns {BundleServiceCall} The first matching call record.
 * @throws {PluginError} When the method was never called.
 * @function assertBundleServiceCall
 * @memberOf module:harness-plugin-sdk.testing
 */
export function assertBundleServiceCall(
  context: MockHarnessBundleContext,
  service: BundleServiceName,
  method: string
): BundleServiceCall {
  const call = matchingCalls(context, service, method)[0];
  if (!call) {
    throw new PluginError(
      `Expected ${service}.${method}() to be called on the harness BundleContext mock`
    );
  }
  return call;
}

/**
 * @description Asserts that a service method was not called.
 * @param {MockHarnessBundleContext} context Bundle context mock.
 * @param {BundleServiceName} service Service name.
 * @param {string} method Method name.
 * @returns {void}
 * @throws {PluginError} When the method was called at least once.
 * @function assertNoBundleServiceCall
 * @memberOf module:harness-plugin-sdk.testing
 */
export function assertNoBundleServiceCall(
  context: MockHarnessBundleContext,
  service: BundleServiceName,
  method: string
): void {
  if (matchingCalls(context, service, method).length) {
    throw new PluginError(
      `Expected ${service}.${method}() not to be called on the harness BundleContext mock`
    );
  }
}

/**
 * @description Asserts the exact number of calls to a service method.
 * @param {MockHarnessBundleContext} context Bundle context mock.
 * @param {BundleServiceName} service Service name.
 * @param {string} method Method name.
 * @param {number} count Expected call count.
 * @returns {void}
 * @throws {PluginError} When the actual call count differs.
 * @function assertBundleServiceCallCount
 * @memberOf module:harness-plugin-sdk.testing
 */
export function assertBundleServiceCallCount(
  context: MockHarnessBundleContext,
  service: BundleServiceName,
  method: string,
  count: number
): void {
  const actual = matchingCalls(context, service, method).length;
  if (actual !== count) {
    throw new PluginError(
      `Expected ${service}.${method}() to be called ${count} time(s); found ${actual}`
    );
  }
}
