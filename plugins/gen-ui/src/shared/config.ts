import { Environment } from "@decaf-ts/logging";

/**
 * @description Fence prompt depth published to the model
 * @summary `full` actively suggests UI for comparison, trend, structure, and
 * interaction tasks; `minimal` only teaches the syntax and leaves usage to the
 * user; `false` disables the fence section and the fence tools.
 * @typedef GenuiFenceSection
 * @category Plugins
 * @memberOf module:harness-genui
 */
export type GenuiFenceSection = "full" | "minimal";

/**
 * @description Environment shape consumed by the GenUI plugin
 * @summary Grouped under `genui` so nested `GENUI__...` variables override the
 * defaults through `Environment.accumulate`. The fence section, the two model
 * tools, the turn-boundary repair loop, the action intake, the lazy asset
 * route, and the HTTP surface are separately gated.
 * @interface GenuiEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface GenuiEnvironmentShape {
  genui: {
    /** Fence teaching settings. */
    fence: {
      /** Prompt depth; `false` disables the fence section and channel. */
      section: GenuiFenceSection | false;
      /** Steer one correction into a turn whose final fence cannot render. */
      feedback: boolean;
    };
    /** Model tool registration. */
    tools: {
      /** Register `render_ui` (tool-row rendering). */
      renderUi: boolean;
      /** Register `validate_decaf_ui` (pre-flight validation). */
      validate: boolean;
    };
    /** Interaction loop settings. */
    actions: {
      /** Accept `POST /genui/actions` and relay the action to the model. */
      enabled: boolean;
    };
    /** Lazy engine asset route settings. */
    assets: {
      /** Serve the renderer's lazy engine bundles from this plugin. */
      enabled: boolean;
      /** Directory relative to the plugin package (flat `.js` files only). */
      directory: string;
    };
    /** HTTP surface gate. */
    surface: {
      /** Register the GenUI controllers. */
      enabled: boolean;
    };
  };
}

/**
 * @description Accumulated process environment for the GenUI plugin
 * @summary Built from the defaults below with `Environment.accumulate`. The
 * full fence section, both tools, the repair loop, the action intake, and the
 * asset route are enabled; the asset directory resolves to `dist/assets`
 * inside the installed plugin package.
 * @const GenuiEnvironment
 * @type {GenuiEnvironmentShape}
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import { GenuiEnvironment } from "@decaf-ts/harness-genui";
 *
 * console.log(GenuiEnvironment.genui.fence.section); // "full"
 * console.log(GenuiEnvironment.genui.tools.renderUi); // true
 * ```
 */
export const GenuiEnvironment = Environment.accumulate<GenuiEnvironmentShape>({
  genui: {
    fence: {
      section: "full",
      feedback: true,
    },
    tools: {
      renderUi: true,
      validate: true,
    },
    actions: {
      enabled: true,
    },
    assets: {
      enabled: true,
      directory: "dist/assets",
    },
    surface: {
      enabled: true,
    },
  },
});
