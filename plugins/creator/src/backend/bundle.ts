import { join } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type {
  BackendPluginContext,
  BackendPluginContribution,
} from "@decaf-ts/integrations/plugins";
import type { BundledSkillProvider } from "@decaf-ts/integrations/plugins/sdk";
import {
  createCreatorSkillProvider,
  hasSkillDirectories,
} from "./skill/index.js";

const log = Logging.for("HarnessCreatorPlugin");

/**
 * @description Plugin id declared by the lean creator package.
 * @type {string}
 * @const CREATOR_PLUGIN_ID
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_PLUGIN_ID = "creator";

/**
 * @description Host context accepted by the creator bundle.
 * @summary The generic `BackendPluginContext` plus the harness-only surfaces the
 * plugin uses when it is loaded by the harness plugin loader: the installed
 * package directory and the live `SkillRegistryService`.
 * @interface CreatorBundleContext
 * @extends BackendPluginContext
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBundleContext extends BackendPluginContext {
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
 * @description Options used by tests and custom hosts to pin the skill directory.
 * @interface CreatorBundleOptions
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBundleOptions {
  /** Absolute path to the bundled `skills/` directory. */
  skillsRoot?: string;
}

/**
 * @description Data contribution for the creator theme.
 * @summary Registers `theme/creator.css` as a theme contribution with the
 * plugin id as its identity; treating the theme as data keeps it inside the
 * normal contribution catalog and its reversible unload path.
 * @type {BackendPluginContribution}
 * @const CREATOR_THEME
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_THEME: BackendPluginContribution = {
  kind: "theme",
  id: CREATOR_PLUGIN_ID,
  name: CREATOR_PLUGIN_ID,
  stylesheets: ["./theme/creator.css"],
};

interface RegisterSkillProviderSurface {
  registerSkillProvider?: (provider: BundledSkillProvider) => () => void;
}

interface RegisterThemeSurface {
  registerTheme?: (
    contribution: BackendPluginContribution
  ) => () => void;
}

function resolveSkillsRoot(
  context: CreatorBundleContext,
  override?: string
): string {
  if (override) return override;
  const directory = context.plugin?.directory;
  const base =
    typeof directory === "string" && directory.length > 0
      ? directory
      : process.cwd();
  return join(base, "skills");
}

function registerSkillProvider(
  context: CreatorBundleContext,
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
    "The creator bundle host exposes neither registerSkillProvider nor skills.registerProvider"
  );
}

function registerTheme(
  context: CreatorBundleContext,
  theme: BackendPluginContribution
): void {
  const surface = context as RegisterThemeSurface;
  if (typeof surface.registerTheme !== "function") return;
  try {
    context.effect(surface.registerTheme.call(context, theme));
  } catch (error: unknown) {
    log.warn(
      "The creator theme could not be registered; continuing without it",
      {
        error: error instanceof Error ? error.message : String(error),
      }
    );
  }
}

/**
 * @description Creator bundle shape shared by the lean and full profiles.
 * @summary The harness loader only needs a stable `name` and a `register` call
 * that installs every contribution through the supplied context.
 * @interface CreatorBundle
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBundle {
  /** Bundle name recorded by the harness loader. */
  readonly name: string;
  /** Registers the bundle's skills and theme on a host context. */
  register(context: CreatorBundleContext): void;
}

/**
 * @description Builds the lean creator bundle.
 * @summary The bundle registers the bundled creator skill provider at rank `50`
 * and the creator theme as data. Every registration is routed through
 * `context.effect`, so disabling the plugin unwinds it. A missing `skills/`
 * directory only logs a warning; it never fails boot.
 * @param {CreatorBundleOptions} [options] Optional skill-root override.
 * @return {CreatorBundle} A bundle with a stable id and a reversible `register`.
 * @function createCreatorBundle
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function createCreatorBundle(
  options: CreatorBundleOptions = {}
): CreatorBundle {
  return {
    name: CREATOR_PLUGIN_ID,
    register(context: CreatorBundleContext): void {
      const skillsRoot = resolveSkillsRoot(context, options.skillsRoot);
      if (!hasSkillDirectories(skillsRoot)) {
        log.warn("The creator skills directory is missing or empty", {
          skillsRoot,
        });
      }
      context.effect(
        registerSkillProvider(
          context,
          createCreatorSkillProvider(skillsRoot)
        )
      );
      registerTheme(context, CREATOR_THEME);
    },
  };
}

/**
 * @description Lean creator bundle.
 * @type {CreatorBundle}
 * @const creatorBundle
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const creatorBundle = createCreatorBundle();

/**
 * @description Bundles exported by this package.
 * @summary The harness loader reads the v2 `decaf.harness.plugin` entry and
 * registers each listed bundle exactly once.
 * @type {CreatorBundle[]}
 * @const bundles
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const bundles = [creatorBundle];

/**
 * @description Default bundle export of the package.
 * @summary Lets `import creatorBundle from "@decaf-ts/harness-creator"` resolve
 * to the lean bundle without reaching through the named export.
 * @memberOf module:harness-creator
 * @category Plugins
 */
export default creatorBundle;
