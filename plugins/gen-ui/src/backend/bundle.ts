import "reflect-metadata";
import { isAbsolute, join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { GenuiEnvironment } from "../shared/config.js";
import type { GenuiBundleContext, GenuiHarnessBundle } from "../shared/contracts.js";
import { GenuiController } from "./http/GenuiController.js";
import {
  GENUI_FENCE_SECTION,
  GENUI_FENCE_TEXT,
  GENUI_MINIMAL_FENCE_TEXT,
  GENUI_PROMPT_ORDER,
  GENUI_QUICK_REFERENCE,
  GENUI_REFERENCE_SECTION,
} from "./prompts.js";
import { GenuiAssetService } from "./services/GenuiAssetService.js";
import { GenuiActionService } from "./services/GenuiActionService.js";
import { GenuiFenceFeedbackService } from "./services/GenuiFenceFeedbackService.js";
import { GenuiSkillProvider } from "./skill/GenuiSkillProvider.js";
import { RenderUiTool, ValidateGenuiTool } from "./tools/genui.tools.js";

void GenuiAssetService;
void GenuiActionService;
void GenuiFenceFeedbackService;

const log = Logging.for("HarnessGenuiPlugin");

/**
 * @description GenUI harness bundle manifest entrypoint
 * @summary Registers the audit-required surface of upstream
 * `@changfenhuang/dsh-genui` 0.16.0: the fence-teaching prompt sections, the
 * bundled `genui` skill, the `render_ui` and `validate_dsh_ui` model tools, the
 * turn-boundary fence-repair loop, the action relay, and the `/genui` HTTP
 * surface (action intake plus the hardened lazy-engine asset route). The dsh-go
 * native projection, standalone artifact export, gallery, achievements, and
 * installers are dropped per the SAA-2026 verdict. Every registration is pushed
 * through `ctx.effect`, so disabling the plugin unwinds the contribution.
 * @const genuiBundle
 * @type {GenuiHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import genuiBundle from "@decaf-ts/harness-genui/bundle";
 *
 * console.log(genuiBundle.name); // "genui"
 * ```
 */
export const genuiBundle: GenuiHarnessBundle = {
  name: "genui",
  register(ctx: GenuiBundleContext): void {
    const settings = GenuiEnvironment.genui;
    const fenceEnabled = settings.fence.section !== false;
    const actions = Service.get<GenuiActionService>("harness-genui-actions");
    const feedback = Service.get<GenuiFenceFeedbackService>(
      "harness-genui-fence-feedback"
    );
    const assets = Service.get<GenuiAssetService>("harness-genui-assets");

    if (fenceEnabled) {
      ctx.effect(
        ctx.prompts.section(
          {
            name: GENUI_FENCE_SECTION,
            order: GENUI_PROMPT_ORDER,
            interpolate: false,
            text:
              settings.fence.section === "minimal"
                ? GENUI_MINIMAL_FENCE_TEXT
                : GENUI_FENCE_TEXT,
          },
          ctx.context
        )
      );
    }
    if (fenceEnabled || settings.tools.renderUi) {
      ctx.effect(
        ctx.prompts.section(
          {
            name: GENUI_REFERENCE_SECTION,
            order: GENUI_PROMPT_ORDER + 1,
            interpolate: false,
            text: GENUI_QUICK_REFERENCE,
          },
          ctx.context
        )
      );
    }

    const provider = new GenuiSkillProvider(ctx.plugin.directory);
    ctx.effect(ctx.skills.registerProvider(provider, ctx.context));

    if (settings.tools.renderUi) {
      ctx.effect(ctx.tools.register(new RenderUiTool(), ctx.context));
    }
    if (settings.tools.validate) {
      ctx.effect(
        ctx.tools.register(new ValidateGenuiTool(fenceEnabled), ctx.context)
      );
    }

    actions.configure(settings.actions.enabled, ctx.context);
    feedback.configure(settings.fence.feedback, ctx.context);
    if (settings.fence.feedback) {
      ctx.effect(
        ctx.bus.register<Record<string, unknown>>(
          "agent/turn-stopping",
          "emit",
          async (payload) => {
            try {
              await feedback.handleTurnStopping(payload, ctx.context);
            } catch (error: unknown) {
              log.warn(
                "The genui fence-feedback loop failed; the turn is left untouched",
                {
                  error: error instanceof Error ? error.message : String(error),
                }
              );
            }
          },
          ctx.context
        )
      );
    }

    if (settings.assets.enabled) {
      const directory = isAbsolute(settings.assets.directory)
        ? settings.assets.directory
        : join(ctx.plugin.directory, settings.assets.directory);
      assets.configure(directory, ctx.context);
    }

    if (settings.surface.enabled && ctx.registerController) {
      ctx.effect(ctx.registerController(GenuiController));
    }

    log.info("Registered genui harness bundle", {
      fenceSection: settings.fence.section,
      fenceFeedback: settings.fence.feedback,
      renderUiTool: settings.tools.renderUi,
      validateTool: settings.tools.validate,
      actions: settings.actions.enabled,
      assets: settings.assets.enabled,
      surface: settings.surface.enabled,
    });
  },
};

/**
 * @description All bundles exported by this plugin package
 * @summary The harness loader resolves the package's `decaf.harness.plugin`
 * manifest to `./dist/bundle.js` and registers every exported bundle in order.
 * @const bundles
 * @type {Array<GenuiHarnessBundle>}
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const bundles = [genuiBundle];

/**
 * @description Default export of the plugin bundle
 * @category Plugins
 * @memberOf module:harness-genui
 */
export default genuiBundle;
