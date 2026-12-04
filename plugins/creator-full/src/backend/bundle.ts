import { join } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type {
  BackendPluginContext,
  BackendPluginContribution,
} from "@decaf-ts/integrations/plugins";
import type { BundledSkillProvider } from "@decaf-ts/integrations/plugins/sdk";
import {
  createCreatorSkillProvider,
  createDecafSkillProvider,
  hasSkillDirectories,
} from "./skill/index.js";

const log = Logging.for("HarnessCreatorFullPlugin");

/**
 * @description Plugin id declared by the full creator package.
 * @type {string}
 * @const CREATOR_FULL_PLUGIN_ID
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const CREATOR_FULL_PLUGIN_ID = "creator-full";

/**
 * @description Host context accepted by the full creator bundle.
 * @summary The generic `BackendPluginContext` plus the harness-only surfaces the
 * plugin uses when it is loaded by the harness plugin loader.
 * @interface CreatorFullBundleContext
 * @extends BackendPluginContext
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export interface CreatorFullBundleContext extends BackendPluginContext {
  /** Installed plugin package, present under the harness loader. */
  readonly plugin?: { readonly directory?: string };
  /** Harness decaf context forwarded to skill providers. */
  readonly context?: unknown;
  /** Harness skill registry, used when `registerSkillProvider` is absent. */
  readonly skills?: {
    registerProvider(
      provider: BundledSkillProvider,
      context?: unknown
    ): () => void;
  };
}

/**
 * @description Options used by tests and custom hosts to pin the skill directories.
 * @interface CreatorFullBundleOptions
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export interface CreatorFullBundleOptions {
  /** Absolute path to the bundled creator `skills/creator` directory. */
  creatorSkillsRoot?: string;
  /** Absolute path to the materialized `skills/decaf` directory. */
  decafSkillsRoot?: string;
}

/**
 * @description Data contribution for the full creator theme.
 * @summary Registers `theme/creator-full.css` as a theme contribution with the
 * plugin id as its identity; treating the theme as data keeps it inside the
 * normal contribution catalog and its reversible unload path.
 * @type {BackendPluginContribution}
 * @const CREATOR_FULL_THEME
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const CREATOR_FULL_THEME: BackendPluginContribution = {
  kind: "theme",
  id: CREATOR_FULL_PLUGIN_ID,
  name: CREATOR_FULL_PLUGIN_ID,
  stylesheets: ["./theme/creator-full.css"],
};

interface RegisterSkillProviderSurface {
  registerSkillProvider?: (provider: BundledSkillProvider) => () => void;
}

interface RegisterThemeSurface {
  registerTheme?: (
    contribution: BackendPluginContribution
  ) => () => void;
}

function resolvePackageSkillsRoot(
  context: CreatorFullBundleContext
): string {
  const directory = context.plugin?.directory;
  const base =
    typeof directory === "string" && directory.length > 0
      ? directory
      : process.cwd();
  return join(base, "skills");
}

function registerSkillProvider(
  context: CreatorFullBundleContext,
  provider: BundledSkillProvider
): () => void {
  const surface = context as RegisterSkillProviderSurface;
  if (typeof surface.registerSkillProvider === "function") {
    return surface.registerSkillProvider.call(context, provider);
  }
  if (context.skills && typeof context.skills.registerProvider === "function") {
    return context.skills.registerProvider(provider, context.context);
  }
  throw new Error(
    "The creator-full bundle host exposes neither registerSkillProvider nor skills.registerProvider"
  );
}

function registerTheme(
  context: CreatorFullBundleContext,
  theme: BackendPluginContribution
): void {
  const surface = context as RegisterThemeSurface;
  if (typeof surface.registerTheme !== "function") return;
  try {
    context.effect(surface.registerTheme.call(context, theme));
  } catch (error: unknown) {
    log.warn(
      "The creator-full theme could not be registered; continuing without it",
      {
        error: error instanceof Error ? error.message : String(error),
      }
    );
  }
}

/**
 * @description Full creator bundle shape.
 * @summary The harness loader only needs a stable `name` and a `register` call
 * that installs every contribution through the supplied context.
 * @interface CreatorFullBundle
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export interface CreatorFullBundle {
  /** Bundle name recorded by the harness loader. */
  readonly name: string;
  /** Registers the bundle's skills and theme on a host context. */
  register(context: CreatorFullBundleContext): void;
}

/**
 * @description Builds the full creator bundle.
 * @summary The five creator skills always register at rank `50`. When the
 * materialized `skills/decaf` subset is present, a second provider registers it
 * at rank `60`. A missing or unreadable subset logs a warning and leaves the
 * lean five-skill set in place; it never throws or fails boot.
 * @param {CreatorFullBundleOptions} [options] Optional skill-root overrides.
 * @return {CreatorFullBundle} A bundle with a stable id and a reversible `register`.
 * @function createCreatorFullBundle
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export function createCreatorFullBundle(
  options: CreatorFullBundleOptions = {}
): CreatorFullBundle {
  return {
    name: CREATOR_FULL_PLUGIN_ID,
    register(context: CreatorFullBundleContext): void {
      const packageSkillsRoot = resolvePackageSkillsRoot(context);
      const creatorSkillsRoot =
        options.creatorSkillsRoot ?? join(packageSkillsRoot, "creator");
      const decafSkillsRoot =
        options.decafSkillsRoot ?? join(packageSkillsRoot, "decaf");

      if (!hasSkillDirectories(creatorSkillsRoot)) {
        log.warn("The creator skill directory is missing or empty", {
          creatorSkillsRoot,
        });
      }
      context.effect(
        registerSkillProvider(
          context,
          createCreatorSkillProvider(creatorSkillsRoot)
        )
      );

      if (hasSkillDirectories(decafSkillsRoot)) {
        try {
          context.effect(
            registerSkillProvider(
              context,
              createDecafSkillProvider(decafSkillsRoot)
            )
          );
        } catch (error: unknown) {
          log.warn(
            "The materialized decaf-ts skills could not be registered; falling back to the five creator skills",
            {
              decafSkillsRoot,
              error: error instanceof Error ? error.message : String(error),
            }
          );
        }
      } else {
        log.warn(
          "The materialized decaf-ts skills are absent; falling back to the five creator skills",
          { decafSkillsRoot }
        );
      }

      registerTheme(context, CREATOR_FULL_THEME);
    },
  };
}

/**
 * @description Full creator bundle.
 * @type {CreatorFullBundle}
 * @const creatorFullBundle
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const creatorFullBundle = createCreatorFullBundle();

/**
 * @description Bundles exported by this package.
 * @summary The harness loader reads the v2 `decaf.harness.plugin` entry and
 * registers each listed bundle exactly once.
 * @type {CreatorFullBundle[]}
 * @const bundles
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export const bundles = [creatorFullBundle];

/**
 * @description Default bundle export of the package.
 * @summary Lets `import creatorFullBundle from "@decaf-ts/harness-creator-full"`
 * resolve to the full bundle without reaching through the named export.
 * @memberOf module:harness-creator-full
 * @category Plugins
 */
export default creatorFullBundle;
