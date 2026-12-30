/**
 * @module harness-providers/cli
 * @description The CLIs installed on this computer, as providers of the chat
 * @summary The second entry of the plugin. A CLI has no address and no key: the harness starts its
 * program, which uses its own login. `src/cli` may import `src/shared`, and never the reverse.
 * @category Plugins
 */
import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  ProvidersBundleContext,
} from "../shared/contracts";

/**
 * @description Plugin bundle of the CLIs installed on this computer
 * @summary Like `providersBundle`, it loads its backend only on a context with a server side.
 * @const cliBundle
 * @category Providers
 */
export const cliBundle: HarnessBundle = {
  name: "providers-cli",
  register(ctx: HarnessBundleContext): void | Promise<void> {
    const backend = ctx as ProvidersBundleContext;
    if (typeof backend.registerModel !== "function") return;
    return import("./backend/index").then((module) => module.registerCliBackend(ctx, backend));
  },
};
