import "reflect-metadata";
import type { HarnessBundle, BundleContext } from "../types.js";

/**
 * @description Web application bundle
 * @summary Enables the server-side surfaces the browser app depends on. The
 * SSE bridge stays a generic server capability; this bundle only asks the
 * injected server surface to switch it on and adds the web prompt section.
 * @const webAppBundle
 * @category Plugins
 */
export const webAppBundle: HarnessBundle = {
  name: "web-app",
  register(ctx: BundleContext): void {
    if (ctx.enableSse) {
      ctx.effect(ctx.enableSse());
    }
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:web",
          order: -850,
          text: "A browser client is attached through the harness web surface; stream progress as session events.",
        },
        ctx.context
      )
    );
  },
};
