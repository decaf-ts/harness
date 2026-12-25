import "reflect-metadata";
import { expose } from "@decaf-ts/for-nest";
import { isAbsolute, join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { GenuiEnvironment } from "../shared/config";
import type { GenuiBundleContext, GenuiHarnessBundle } from "../shared/contracts";
import { GenuiController } from "./http/GenuiController";
import { GenuiSettingsController } from "./http/GenuiSettingsController";
import { GenuiSettings, type GenuiSettingsData } from "../shared/models/GenuiSettings";
import { GenuiSettingsService } from "./services/GenuiSettingsService";
import {
  GENUI_FENCE_SECTION,
  GENUI_FENCE_TEXT,
  GENUI_MINIMAL_FENCE_TEXT,
  GENUI_PROMPT_ORDER,
  GENUI_QUICK_REFERENCE,
  GENUI_REFERENCE_SECTION,
} from "./prompts";
import { GenuiAssetService } from "./services/GenuiAssetService";
import { GenuiActionService } from "./services/GenuiActionService";
import { GenuiFenceFeedbackService } from "./services/GenuiFenceFeedbackService";
import { GenuiEngineService } from "./services/GenuiEngineService";
import { GenuiEnginesController } from "./http/GenuiEnginesController";
import { GenuiEnginesStream } from "./live/GenuiEnginesStream";
import { GenuiSkillProvider } from "./skill/GenuiSkillProvider";
import { GENUI_VALIDATE_TOOL_LEGACY_NAME, RenderUiTool, ValidateGenuiTool } from "./tools/genui.tools";

void GenuiAssetService;
void GenuiActionService;
void GenuiFenceFeedbackService;
void GenuiEngineService;
void GenuiSettingsService;
// The service validates and merges every write: no generated route. Applied here, as `shared/` cannot import for-nest.
expose("never")(GenuiSettings);

const log = Logging.for("HarnessGenuiPlugin");

/**
 * @description GenUI harness bundle manifest entrypoint
 * @summary Registers the audit-required surface of upstream
 * `@changfenhuang/dsh-genui` 0.16.0: the fence-teaching prompt sections, the
 * bundled `genui` skill, the `render_ui` and `validate_decaf_ui` model tools
 * (plus the legacy validator alias imported from the tools module), the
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
  registerAlways(ctx: GenuiBundleContext): void {
    ctx.effect(ctx.registerModel(GenuiSettings, { always: true }));
    if (ctx.registerController) ctx.effect(ctx.registerController(GenuiSettingsController, { always: true }));
  },
  async register(ctx: GenuiBundleContext): Promise<void> {
    const store = Service.get<GenuiSettingsService>("harness-genui-settings");
    const actions = Service.get<GenuiActionService>("harness-genui-actions");
    const feedback = Service.get<GenuiFenceFeedbackService>(
      "harness-genui-fence-feedback"
    );
    const assets = Service.get<GenuiAssetService>("harness-genui-assets");
    const engines = Service.get<GenuiEngineService>("harness-genui-engines");
    engines.configure();
    assets.useEngines(engines);
    ctx.effect(() => engines.dispose());
    if (ctx.registerController) ctx.effect(ctx.registerController(GenuiEnginesController));
    if (typeof ctx.registerLive === "function") ctx.effect(ctx.registerLive(new GenuiEnginesStream()));
    ctx.effect(ctx.registerModel(GenuiSettings));

    const provider = new GenuiSkillProvider(ctx.plugin.directory);
    ctx.effect(ctx.skills.registerProvider(provider, ctx.context));

    const disposers: Array<() => void> = [];
    const keep = (disposer: () => void): void => {
      disposers.push(disposer);
    };
    const remove = (): void => disposers.splice(0).reverse().forEach((dispose) => dispose());
    /** Everything a saved setting changes; run again on each save. */
    const apply = (settings: GenuiSettingsData): void => {
      remove();
      const fenceEnabled = settings.fenceSection !== "off";

      if (fenceEnabled) {
        keep(
          ctx.prompts.section(
            {
              name: GENUI_FENCE_SECTION,
              description:
                "Teaches the model how and when to render reply UI with the decaf-ui fence.",
              order: GENUI_PROMPT_ORDER,
              interpolate: false,
              text:
                settings.fenceSection === "minimal"
                  ? GENUI_MINIMAL_FENCE_TEXT
                  : GENUI_FENCE_TEXT,
            },
            ctx.context
          )
        );
      }
      if (fenceEnabled || settings.renderUi) {
        keep(
          ctx.prompts.section(
            {
              name: GENUI_REFERENCE_SECTION,
              description:
                "Provides the fallback GenUI component vocabulary and field quick reference.",
              order: GENUI_PROMPT_ORDER + 1,
              interpolate: false,
              text: GENUI_QUICK_REFERENCE,
            },
            ctx.context
          )
        );
      }

      if (settings.renderUi) {
        keep(ctx.tools.register(new RenderUiTool(), ctx.context));
      }
      if (settings.validate) {
        keep(
          ctx.tools.register(new ValidateGenuiTool(fenceEnabled), ctx.context)
        );
        keep(
          ctx.tools.register(
            new ValidateGenuiTool(fenceEnabled, GENUI_VALIDATE_TOOL_LEGACY_NAME),
            ctx.context
          )
        );
      }

      actions.configure(settings.actions, ctx.context);
      feedback.configure(settings.fenceFeedback, ctx.context);
      if (settings.fenceFeedback) {
        keep(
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
            ctx.context,
            {
              description:
                "Checks finished turns for invalid decaf-ui fences and enqueues a repair turn when needed.",
            }
          )
        );
      }

      const { directory } = GenuiEnvironment.genui.assets;
      assets.configure(
        settings.assets
          ? isAbsolute(directory)
            ? directory
            : join(ctx.plugin.directory, directory)
          : undefined,
        ctx.context
      );
      if (settings.assets) {
        void engines.installMissing(ctx.context).catch((error: unknown) => {
          log.warn("Could not install the GenUI engines", {
            error: error instanceof Error ? error.message : String(error),
          });
        });
      }
    };

    const first = await store.get(ctx.context);
    ctx.effect(remove);
    apply(first);
    ctx.effect(store.onChange(apply));

    // The routes are mounted once: a change of `surface` needs a restart, or the plugin turned off and on.
    if (first.surface && ctx.registerController) {
      ctx.effect(ctx.registerController(GenuiController));
    }

    log.info("Registered genui harness bundle", { ...first });
  },
};

/**
 * @description All bundles exported by this plugin package
 * @summary The harness loader resolves the package's v2 `decaf.plugin`
 * entry (`./lib/esm/index.js`) and registers every exported bundle in order.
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
