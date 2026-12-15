import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { ModlensEnvironment } from "../shared/config";
import type {
  ModlensBundleContext,
  ModlensHarnessBundle,
} from "../shared/contracts";
import {
  MODLENS_PROMPT_GUIDANCE,
  MODLENS_PROMPT_ORDER,
  MODLENS_PROMPT_SECTION,
} from "../shared/defaults";
import { ModlensVisionService } from "./services/ModlensVisionService";
import { ModlensSkillProvider } from "./skill/ModlensSkillProvider";
import { ReadImageTool } from "./tools/read-image.tool";

void ModlensVisionService;

const log = Logging.for("HarnessModlensPlugin");

/**
 * @description Harness plugin bundle registering the modlens vision bridge
 * @summary Reads {@link ModlensEnvironment.modlens} and, when the plugin is
 * enabled, obtains {@link ModlensVisionService} from the decaf `Service`
 * registry, then registers the {@link ReadImageTool}, the
 * {@link ModlensSkillProvider} (when skills are enabled) and the
 * `modlens:vision-bridge` prompt section (when prompts are enabled). Every
 * registration is tracked through `ctx.effect` for teardown. Disabled
 * providers and a disabled plugin are skipped without failing registration.
 * @const {ModlensHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { modlensBundle } from "@decaf-ts/harness-modlens";
 *
 * await modlensBundle.register(ctx);
 * ```
 */
export const modlensBundle: ModlensHarnessBundle = {
  name: "modlens",
  register(ctx: ModlensBundleContext): void {
    const config = ModlensEnvironment.modlens;
    if (!config.enabled) {
      log.info("The modlens plugin is disabled by configuration");
      return;
    }

    const vision = Service.get<ModlensVisionService>("harness-modlens");

    if (config.skills.enabled) {
      const provider = new ModlensSkillProvider(ctx.plugin.directory);
      ctx.effect(ctx.skills.registerProvider(provider, ctx.context));
    }

    ctx.effect(
      ctx.tools.register(
        new ReadImageTool(vision, {
          name: config.tool.name,
          requiresApproval: config.tool.requiresApproval,
        }),
        ctx.context
      )
    );

    if (config.prompts.enabled) {
      ctx.effect(
        ctx.prompts.section(
          {
            name: MODLENS_PROMPT_SECTION,
            description:
              "Instructs the model to call modlens_read_image when a message references an image.",
            order: MODLENS_PROMPT_ORDER,
            interpolate: false,
            text: MODLENS_PROMPT_GUIDANCE,
          },
          ctx.context
        )
      );
    }

    log.info("Registered the modlens vision bridge", {
      tool: config.tool.name,
      skills: config.skills.enabled,
      prompt: config.prompts.enabled,
    });
  },
};
