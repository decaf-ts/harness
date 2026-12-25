import "reflect-metadata";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type {
  OfficeBundleContext,
  OfficeHarnessBundle,
  OfficeSandboxRunner,
} from "../shared/contracts";
import { OfficeEnvironment } from "../shared/config";
import { DEFAULT_OUTPUT_DIRECTORY } from "../shared/defaults";
import { OfficeDisabledError } from "../shared/errors";
import { OfficeKitService } from "./services/OfficeKitService";
import { OfficeOutputStore } from "./services/OfficeOutputStore";
import { createOfficeSandboxRunner } from "./services/OfficeSandbox";
import { OfficeWorkspace } from "./services/OfficeWorkspace";
import { OfficeConvertTool } from "./tools/office-convert.tool";
import { OfficeRecalculateTool } from "./tools/office-recalculate.tool";
import { OfficeRenderTool } from "./tools/office-render.tool";

const log = Logging.for("HarnessOfficePlugin");

function scratchRootOf(configured: string): string {
  return isAbsolute(configured) ? configured : join(tmpdir(), configured);
}

function disabledRunner(): OfficeSandboxRunner {
  return {
    async run() {
      throw new OfficeDisabledError(
        "office engine execution is disabled by configuration"
      );
    },
  };
}

/**
 * @description Office harness bundle manifest entrypoint.
 * @summary Registers the office output store, the admission-controlled kit
 * service and the three model-facing tools. The bundle performs no engine
 * probe at registration time, so an allowlisted plugin always loads even when
 * no office engine is installed; the first call then fails as a structured
 * `unavailable` result. Every registration is pushed through `ctx.effect`, so
 * disabling the plugin unwinds it completely. When the plugin is not installed
 * or not allowlisted this module is never loaded, so no office tool exists and
 * boot is unaffected.
 * @const officeBundle
 * @type {OfficeHarnessBundle}
 */
export const officeBundle: OfficeHarnessBundle = {
  name: "office",
  async register(ctx: OfficeBundleContext): Promise<void> {
    const config = OfficeEnvironment.office;
    if (!config.enabled) {
      log.info("Office plugin is disabled by configuration; registering nothing");
      return;
    }
    const configuredRoot = ctx.tools.settings().workspaceRoot;
    const workspaceRoot =
      typeof configuredRoot === "string" && configuredRoot.length > 0
        ? resolve(configuredRoot)
        : process.cwd();
    const configuredOutput = config.limits.outputDirectory;
    const outputDirectory =
      typeof configuredOutput === "string" && configuredOutput.length > 0
        ? resolve(configuredOutput)
        : join(workspaceRoot, DEFAULT_OUTPUT_DIRECTORY);

    const outputStore = new OfficeOutputStore({
      root: outputDirectory,
      retentionMs: config.limits.outputRetentionMs,
      maxBytes: config.limits.maxOutputStoreBytes,
    });
    await outputStore.initialize();
    ctx.effect(() => {
      void outputStore.dispose();
    });

    const runner = config.sandbox.enabled
      ? createOfficeSandboxRunner({
          executable: config.sandbox.executable,
          scratchDirectory: scratchRootOf(config.sandbox.scratchDirectory),
          timeoutMs: config.sandbox.timeoutMs,
          graceMs: config.sandbox.graceMs,
          maxOutputBytes: config.limits.maxOutputBytes,
          maxProcessOutputBytes: config.sandbox.maxProcessOutputBytes,
          requireConfinement: config.sandbox.requireConfinement,
          sandboxMode: "workspace-write",
          env: ctx.commandEnvironment?.isolatedEnvironment() as NodeJS.ProcessEnv,
        })
      : disabledRunner();

    const kit = new OfficeKitService();
    ctx.effect(
      kit.initialize(
        {
          runner,
          outputStore,
          maxInputBytes: config.limits.maxInputBytes,
          maxOutputBytes: config.limits.maxOutputBytes,
          maxConcurrent: config.sandbox.maxConcurrent,
          maxQueued: config.sandbox.maxQueued,
          timeoutMs: config.sandbox.timeoutMs,
          maxImages: config.limits.maxImages,
          maxImagePixels: config.limits.maxImagePixels,
          maxImageDimension: config.limits.maxImageDimension,
          maxImageBytes: config.limits.maxImageBytes,
          defaultDpi: config.limits.defaultDpi,
          cacheEntries: config.limits.cacheEntries,
          cacheBytes: config.limits.cacheBytes,
        },
        ctx.context
      )
    );

    const workspace = new OfficeWorkspace(workspaceRoot);
    const toolDeps = {
      kit,
      workspace,
      outputStore,
      maxInputBytes: config.limits.maxInputBytes,
      defaultDpi: config.limits.defaultDpi,
    };

    ctx.effect(ctx.tools.register(new OfficeRenderTool(toolDeps), ctx.context));
    ctx.effect(ctx.tools.register(new OfficeConvertTool(toolDeps), ctx.context));
    ctx.effect(
      ctx.tools.register(new OfficeRecalculateTool(toolDeps), ctx.context)
    );

    log.info("Registered office harness bundle", {
      workspaceRoot,
      outputDirectory,
      sandbox: config.sandbox.enabled,
      confinement: config.sandbox.requireConfinement,
    });
  },
};

/**
 * @description Bundles exported by this package.
 * @const bundles
 * @type {OfficeHarnessBundle[]}
 */
export const bundles = [officeBundle];

export default officeBundle;
