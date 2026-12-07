import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type {
  BackendPluginContext,
  BackendPluginContribution,
} from "@decaf-ts/integrations/plugins";
import type { BundledSkillProviderContract } from "@decaf-ts/harness-plugin-sdk";
import {
  createCreatorSkillProvider,
  hasSkillDirectories,
} from "./skill/index.js";
import { CreatorController } from "./http/CreatorController.js";
import {
  CREATOR_UNLOCK_SERVICE_KEY,
  CreatorUnlockService,
} from "./unlock/CreatorUnlockService.js";
import type { DecryptedTree } from "./unlock/crypto.js";

const log = Logging.for("HarnessCreatorPlugin");

/**
 * @description Plugin id declared by the merged creator package.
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
      provider: BundledSkillProviderContract,
      context?: unknown
    ): () => void;
    revisionNumber?(context?: unknown): number;
  };
}

/**
 * @description Options used by tests and custom hosts to pin the skill roots.
 * @interface CreatorBundleOptions
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBundleOptions {
  /** Absolute path to the five first-party creator skills directory. */
  creatorSkillsRoot?: string;
  /** Absolute path to the encrypted decaf payload directory. */
  contentRoot?: string;
  /** Environment source for the boot-time unlock; defaults to `process.env`. */
  environment?: NodeJS.ProcessEnv;
  /** Override for the payload decryptor, used by tests. */
  decryptTree?: (contentRoot: string, key: string) => Promise<DecryptedTree>;
  /** Override for the clock, used by rate-limit tests. */
  now?: () => number;
}

/**
 * @description Data contribution for the merged creator theme.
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
  registerSkillProvider?: (provider: BundledSkillProviderContract) => () => void;
}

interface RegisterThemeSurface {
  registerTheme?: (
    contribution: BackendPluginContribution
  ) => () => void;
}

function resolvePackageRoot(context: CreatorBundleContext): string {
  const directory = context.plugin?.directory;
  return typeof directory === "string" && directory.length > 0
    ? directory
    : process.cwd();
}

function resolvePackageSkillsRoot(context: CreatorBundleContext): string {
  return join(resolvePackageRoot(context), "skills");
}

function registerSkillProvider(
  context: CreatorBundleContext,
  provider: BundledSkillProviderContract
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
 * @description Creator bundle shape.
 * @summary The harness loader only needs a stable `name` and a `register` call
 * that installs every contribution through the supplied context.
 * @interface CreatorBundle
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorBundle {
  /** Bundle name recorded by the harness loader. */
  readonly name: string;
  /** Registers the bundle's skills, unlock surface, controller, and theme. */
  register(context: CreatorBundleContext): void | Promise<void>;
}

/**
 * @description Builds the merged creator bundle.
 * @summary The five first-party creator skills always register at rank `50`.
 * The gated decaf subset registers at rank `60` only after a successful unlock:
 * at boot from `CREATOR__WITH_AI__KEY` (or its documented fallbacks), or at
 * runtime through `POST /creator/unlock`. A missing key logs one informational
 * line and leaves the five first-party skills in place; a wrong key logs a
 * sanitized warning and never fails boot. Registering a provider increments the
 * skill-registry revision and publishes `skills/change`, so an unlock is picked
 * up live without a restart. The controller is mounted at boot through
 * `registerController`, so the creator plugin must be boot-allowlisted.
 * @param {CreatorBundleOptions} [options] Optional skill/content-root overrides.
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
    async register(context: CreatorBundleContext): Promise<void> {
      const packageRoot = resolvePackageRoot(context);
      const creatorSkillsRoot =
        options.creatorSkillsRoot ?? join(resolvePackageSkillsRoot(context), "creator");
      const contentRoot =
        options.contentRoot ?? join(packageRoot, "content", "decaf");

      if (!hasSkillDirectories(creatorSkillsRoot)) {
        log.warn("The creator skills directory is missing or empty", {
          creatorSkillsRoot,
        });
      }
      context.effect(
        registerSkillProvider(
          context,
          createCreatorSkillProvider(creatorSkillsRoot)
        )
      );

      const unlock = Service.get<CreatorUnlockService>(
        CREATOR_UNLOCK_SERVICE_KEY
      );
      unlock.configure({
        contentRoot,
        registerProvider: (provider) => registerSkillProvider(context, provider),
        registryRevision: () =>
          context.skills?.revisionNumber?.(context.context) ?? 0,
        decryptTree: options.decryptTree,
        now: options.now,
        environment: options.environment,
      });
      context.effect(() => unlock.lock());
      await unlock.tryUnlockFromEnvironment(options.environment);

      if (typeof context.registerController === "function") {
        context.effect(context.registerController(CreatorController));
      }

      registerTheme(context, CREATOR_THEME);
    },
  };
}

/**
 * @description Merged creator bundle.
 * @type {CreatorBundle}
 * @const creatorBundle
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const creatorBundle = createCreatorBundle();

/**
 * @description Bundles exported by this package.
 * @summary The harness loader reads the v2 `decaf.plugin` entry and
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
 * to the merged bundle without reaching through the named export.
 * @memberOf module:harness-creator
 * @category Plugins
 */
export default creatorBundle;
