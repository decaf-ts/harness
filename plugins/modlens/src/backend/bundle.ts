import "reflect-metadata";
import { expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { ModlensEnvironment } from "../shared/config";
import type {
  ModlensBundleContext,
  ModlensHarnessBundle,
} from "../shared/contracts";
import {
  DEFAULT_TOOL_NAME,
  MODLENS_PROMPT_GUIDANCE,
  MODLENS_PROMPT_ORDER,
  MODLENS_PROMPT_SECTION,
} from "../shared/defaults";
import { ModlensVisionService } from "./services/ModlensVisionService";
import { ModlensSkillProvider } from "./skill/ModlensSkillProvider";
import { ModlensSettingsController } from "./http/ModlensSettingsController";
import { ModlensSettings, type ModlensSettingsData } from "../shared/models/ModlensSettings";
import { ModlensSettingsService } from "./services/ModlensSettingsService";
import { ReadImageTool } from "./tools/read-image.tool";

void ModlensVisionService;
void ModlensSettingsService;
// The service validates and merges every write: no generated route. Applied here, as `shared/` cannot import for-nest.
expose("never")(ModlensSettings);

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
  registerAlways(ctx: ModlensBundleContext): void {
    ctx.effect(ctx.registerModel(ModlensSettings, { always: true }));
    if (ctx.registerController) ctx.effect(ctx.registerController(ModlensSettingsController, { always: true }));
  },
  async register(ctx: ModlensBundleContext): Promise<void> {
    const config = ModlensEnvironment.modlens;
    ctx.effect(ctx.registerModel(ModlensSettings));
    if (!config.enabled) {
      log.info("The modlens plugin is disabled by configuration");
      return;
    }

    const vision = Service.get<ModlensVisionService>("harness-modlens");
    const store = Service.get<ModlensSettingsService>("harness-modlens-settings");

    const disposers: Array<() => void> = [];
    const keep = (disposer: () => void): void => {
      disposers.push(disposer);
    };
    const remove = (): void => disposers.splice(0).reverse().forEach((dispose) => dispose());
    /** Everything a saved setting changes; run again on each save. */
    const apply = (settings: ModlensSettingsData): void => {
      remove();
      vision.configure(settings);

      if (settings.skillsEnabled) {
        const provider = new ModlensSkillProvider(ctx.plugin.directory);
        keep(ctx.skills.registerProvider(provider, ctx.context));
      }

      keep(
        ctx.tools.register(
          new ReadImageTool(vision, {
            name: settings.toolName,
            requiresApproval: settings.requiresApproval,
          }),
          ctx.context
        )
      );

      if (settings.promptsEnabled) {
        keep(
          ctx.prompts.section(
            {
              name: MODLENS_PROMPT_SECTION,
              description:
                "Instructs the model to call modlens_read_image when a message references an image.",
              order: MODLENS_PROMPT_ORDER,
              interpolate: false,
              text: MODLENS_PROMPT_GUIDANCE.replaceAll(DEFAULT_TOOL_NAME, settings.toolName),
            },
            ctx.context
          )
        );
      }
    };

    const saved = await store.stored(ctx.context);
    ctx.effect(() => {
      remove();
      vision.configure(undefined);
    });
    apply(saved ?? (await store.get(ctx.context)));
    // While no row was saved the service keeps reading the environment.
    if (!saved) vision.configure(undefined);
    ctx.effect(store.onChange(apply));

    log.info("Registered the modlens vision bridge");
  },
};
