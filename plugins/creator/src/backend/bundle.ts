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
import {
  resolveCreatorConsoleEnabled,
  type CreatorConsoleSettings,
} from "./console/config.js";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "./console/CreatorPipelineService.js";
import { CreatorAuditEvent } from "./models/CreatorAuditEvent.js";
import { CreatorRequest } from "./models/CreatorRequest.js";
import type { CreatorPluginOperations } from "./console/types.js";
import { createHarnessImproveTool } from "./tools/harness-improve.tool.js";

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
  /** Global folder of the harness resolved by the host (`HARNESS__HOME`, choice or default). */
  readonly harnessHome?: string;
  /** Harness decaf context forwarded to skill providers. */
  readonly context?: unknown;
  /** Harness plugin loader, used by the creator console apply/rollback stages. */
  readonly plugins?: CreatorPluginOperations;
  /** Harness tool registry, used to expose the model-facing creator tool. */
  readonly tools?: {
    register(tool: unknown, ...args: unknown[]): () => void;
  };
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
  /** Override for the creator console sandbox/limits wiring. */
  console?: Partial<CreatorConsoleSettings>;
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
  description: "Creator console visual theme.",
  stylesheets: ["./theme/creator.css"],
};

/**
 * @description Host surface that may expose `registerSkillProvider` directly.
 * @interface RegisterSkillProviderSurface
 * @memberOf module:harness-creator
 * @category Plugins
 */
interface RegisterSkillProviderSurface {
  /** Registers a bundled skill provider and returns its removal effect. */
  registerSkillProvider?: (provider: BundledSkillProviderContract) => () => void;
}

/**
 * @description Host surface that may expose `registerTheme` directly.
 * @interface RegisterThemeSurface
 * @memberOf module:harness-creator
 * @category Plugins
 */
interface RegisterThemeSurface {
  /** Registers a backend theme contribution and returns its removal effect. */
  registerTheme?: (
    contribution: BackendPluginContribution
  ) => () => void;
}

/**
 * @description Resolves the installed plugin package directory.
 * @summary Uses `context.plugin.directory` when present, otherwise falls back
 * to `process.cwd()` for non-loader hosts.
 * @param {CreatorBundleContext} context The bundle host context.
 * @return {string} the package root directory.
 * @function resolvePackageRoot
 * @memberOf module:harness-creator
 * @category Plugins
 */
function resolvePackageRoot(context: CreatorBundleContext): string {
  const directory = context.plugin?.directory;
  return typeof directory === "string" && directory.length > 0
    ? directory
    : process.cwd();
}

/**
 * @description Resolves the packaged `skills` directory.
 * @param {CreatorBundleContext} context The bundle host context.
 * @return {string} the absolute skills root.
 * @function resolvePackageSkillsRoot
 * @memberOf module:harness-creator
 * @category Plugins
 */
function resolvePackageSkillsRoot(context: CreatorBundleContext): string {
  return join(resolvePackageRoot(context), "skills");
}

/**
 * @description Registers a skill provider through whichever host surface exists.
 * @summary Prefers a direct `registerSkillProvider`, then falls back to
 * `context.skills.registerProvider`.
 * @param {CreatorBundleContext} context The bundle host context.
 * @param {BundledSkillProviderContract} provider The provider to register.
 * @return {function(): void} an effect that unregisters the provider.
 * @throws {Error} when the host exposes neither registration surface.
 * @function registerSkillProvider
 * @memberOf module:harness-creator
 * @category Plugins
 */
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

/**
 * @description Mounts the creator console when the host supports it.
 * @summary No-ops when the console is disabled, when the host lacks
 * `registerModel`, or when the loader is absent (logging a warning). Otherwise
 * it configures the pipeline, registers the request and audit models, and
 * dynamically imports and registers {@link CreatorRequestsController} so the
 * existing controller/bundle tests stay isolated. Failures log a warning rather
 * than failing boot.
 * @param {CreatorBundleContext} context The bundle host context.
 * @param {CreatorBundleOptions} options The bundle options carrying console overrides.
 * @return {Promise<void>} resolves after the mount attempt.
 * @function registerConsole
 * @memberOf module:harness-creator
 * @category Plugins
 */
async function registerConsole(
  context: CreatorBundleContext,
  options: CreatorBundleOptions
): Promise<void> {
  const environment = options.environment ?? process.env;
  if (!resolveCreatorConsoleEnabled(environment)) return;
  const surface = context as CreatorBundleContext & {
    registerModel?: (model: unknown, options?: Record<string, unknown>) => () => void;
  };
  if (typeof surface.registerModel !== "function") return;
  const loader = context.plugins as CreatorPluginOperations | undefined;
  if (!loader || typeof loader.status !== "function") {
    log.warn(
      "The creator console requires the harness plugin loader; request/plan/apply is unavailable"
    );
    return;
  }
  try {
    const pipeline = Service.get<CreatorPipelineService>(
      CREATOR_PIPELINE_SERVICE_KEY
    );
    await pipeline
      .configure({
        loader,
        decafContext: context.context,
        environment,
        settings: options.console,
        harnessHome: context.harnessHome,
      })
      .catch((error: unknown) => {
        log.warn("Creator boot reconciliation failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    context.effect(() => pipeline.reset());
    // A failed update of the loader restores a scaffold without its link: put it back before the next restart.
    const { bus } = context as unknown as {
      bus?: { register(event: string, mode: "emit", handler: () => Promise<void>, ...args: unknown[]): () => void };
    };
    if (bus) {
      context.effect(
        bus.register(
          "plugin.catalog",
          "emit",
          () =>
            pipeline.relink().catch((error: unknown) => {
              log.warn("Creator could not link a scaffolded plugin again", {
                error: error instanceof Error ? error.message : String(error),
              });
            }),
          context.context,
          { description: "Links a scaffolded plugin again after a failed update of the loader." }
        )
      );
    }
    for (const model of [CreatorRequest, CreatorAuditEvent]) {
      context.effect(surface.registerModel.call(context, model));
    }
    const { CreatorRequestsController } = await import(
      "./console/http/CreatorRequestsController.js"
    );
    context.effect(context.registerController(CreatorRequestsController));
    if (context.tools && typeof context.tools.register === "function") {
      context.effect(
        context.tools.register(createHarnessImproveTool(), context.context)
      );
    }
    log.info("Registered creator request pipeline surface");
  } catch (error: unknown) {
    log.warn("The creator console could not be mounted; continuing without it", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * @description Registers the merged creator theme when the host supports it.
 * @summary No-ops when `registerTheme` is absent; registration failures are
 * logged and never fail boot.
 * @param {CreatorBundleContext} context The bundle host context.
 * @param {BackendPluginContribution} theme The theme contribution to register.
 * @return {void}
 * @function registerTheme
 * @memberOf module:harness-creator
 * @category Plugins
 */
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

      await registerConsole(context, options);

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
