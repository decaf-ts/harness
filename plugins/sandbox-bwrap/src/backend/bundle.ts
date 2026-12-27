import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type {
  SandboxBwrapBundleContext,
  SandboxBwrapHarnessBundle,
  SandboxBwrapPolicyServiceContract,
} from "../shared/contracts";
import { resolveBwrapProgram } from "../shared/config";
import {
  BwrapSandboxProvider,
  type BwrapSandboxProviderConfig,
} from "./BwrapSandboxProvider";

const log = Logging.for("HarnessSandboxBwrapPlugin");

/**
 * @description Service key of the core logical sandbox policy service
 * @const SANDBOX_POLICY_SERVICE_KEY
 * @category Plugins
 */
export const SANDBOX_POLICY_SERVICE_KEY = "harness-sandbox-policy";

/**
 * @description Stable registration id used for the bwrap runner
 * @const SANDBOX_BWRAP_PROVIDER_ID
 * @category Plugins
 */
export const SANDBOX_BWRAP_PROVIDER_ID = "sandbox-bwrap";

/**
 * @description Highest-priority registration so this runner wins over a
 * lower-priority fallback runner when both are present.
 * @const SANDBOX_BWRAP_PROVIDER_PRIORITY
 * @category Plugins
 */
export const SANDBOX_BWRAP_PROVIDER_PRIORITY = 100;

/**
 * @description Create the sandbox-bwrap harness bundle
 * @summary Resolves the core `harness-sandbox-policy` singleton and registers a
 * {@link BwrapSandboxProvider} through its reversible `registerProvider` seam.
 * Both the provider registration and the provider disposal are collected with
 * `ctx.effect`, so disabling the plugin removes the OS runner and the policy
 * falls back to logical-only. No UI, tool, controller, model, or route is
 * registered, so a disabled plugin leaves no ghost surface.
 * @param {BwrapSandboxProviderConfig} [config] - optional provider overrides
 * (program, probe timeout, platform, probe) used by tests and embedders.
 * @return {SandboxBwrapHarnessBundle} the bundle.
 * @function createSandboxBwrapBundle
 * @category Plugins
 * @example
 * ```typescript
 * import sandboxBwrapBundle from "@decaf-ts/harness-sandbox-bwrap";
 *
 * console.log(sandboxBwrapBundle.name); // "sandbox-bwrap"
 * ```
 */
export function createSandboxBwrapBundle(
  config: BwrapSandboxProviderConfig = {}
): SandboxBwrapHarnessBundle {
  return {
    name: SANDBOX_BWRAP_PROVIDER_ID,
    register(ctx: SandboxBwrapBundleContext): void {
      const service = Service.get(
        SANDBOX_POLICY_SERVICE_KEY
      ) as unknown as SandboxBwrapPolicyServiceContract;
      const provider = new BwrapSandboxProvider(config);
      const disposeRegistration = service.registerProvider(provider, {
        id: SANDBOX_BWRAP_PROVIDER_ID,
        priority: SANDBOX_BWRAP_PROVIDER_PRIORITY,
      });
      ctx.effect(disposeRegistration);
      ctx.effect(() => provider.dispose());
      if (typeof ctx.registerService === "function") {
        ctx.effect(
          ctx.registerService(SANDBOX_BWRAP_PROVIDER_ID, provider, {
            description:
              "Registers the bubblewrap (bwrap) OS-level sandboxed command runner with the sandbox policy service.",
          })
        );
      }
      log.info("Registered sandbox-bwrap harness bundle", {
        program: resolveBwrapProgram(config.program),
        platform: config.platform ?? process.platform,
      });
    },
  };
}

/**
 * @description The sandbox-bwrap harness bundle
 * @const sandboxBwrapBundle
 * @type {SandboxBwrapHarnessBundle}
 * @category Plugins
 */
export const sandboxBwrapBundle: SandboxBwrapHarnessBundle =
  createSandboxBwrapBundle();

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @type {SandboxBwrapHarnessBundle[]}
 * @category Plugins
 */
export const bundles = [sandboxBwrapBundle];

/**
 * @description Default export of the sandbox-bwrap bundle
 * @category Plugins
 */
export default sandboxBwrapBundle;
