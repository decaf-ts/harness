import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type {
  RewindBundleContext,
  RewindHarnessBundle,
} from "../shared/contracts";
import { RewindController } from "./http/RewindController";
import { RewindService } from "./services/RewindService";

const log = Logging.for("HarnessRewindPlugin");

/**
 * @description Session rewind/retract harness bundle
 * @summary Resolves the singleton `harness-rewind` service and mounts its
 * runtime route through `ctx.registerRoute`. The registration is collected as a
 * reversible effect, so disabling the plugin removes `POST
 * /sessions/:id/rewind` and the path answers `404` on the next request.
 * @const rewindBundle
 * @category Plugins
 * @example
 * ```typescript
 * import rewindBundle from "@decaf-ts/harness-rewind";
 *
 * console.log(rewindBundle.name); // "rewind"
 * ```
 */
export const rewindBundle: RewindHarnessBundle = {
  name: "rewind",
  async register(ctx: RewindBundleContext): Promise<void> {
    const service = Service.get<RewindService>("harness-rewind");
    const controller = new RewindController(service);
    if (ctx.registerRoute) {
      ctx.effect(ctx.registerRoute(controller.route()));
    }
    log.info("Registered rewind harness bundle");
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @type {ReadonlyArray<RewindHarnessBundle>}
 * @category Plugins
 */
export const bundles = [rewindBundle];

/**
 * @description Default export of the rewind bundle
 * @category Plugins
 */
export default rewindBundle;
