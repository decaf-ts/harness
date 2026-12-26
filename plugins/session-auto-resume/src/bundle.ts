import "reflect-metadata";
import { Service, type Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  SESSION_AUTO_RESUME_PLUGIN_ID,
  SESSION_AUTO_RESUME_SERVICE_KEY,
  SESSION_AUTO_RESUME_TRACKING_KEY,
} from "./contracts";
import { SessionAutoResumeEnvironment } from "./config";
import {
  AutoResumeMarker,
  AutoResumeRun,
  AutoResumeState,
} from "./models/auto-resume.models";
import {
  SessionAutoResumeService,
  type AgentsLike,
  type EventBusLike,
  type LlmLike,
  type SessionLogLike,
  type TurnTrackingLike,
} from "./services/SessionAutoResumeService";
import { SessionAutoResumeController } from "./http/SessionAutoResumeController";
import { RecoverySource } from "./backend/updates/RecoverySource";

const log = Logging.for("HarnessSessionAutoResumeBundle");

/**
 * @description Bundle context surface used by the auto-resume plugin
 * @summary Mirrors the harness bundle context. Every registration returns a
 * disposer that is collected through `effect`, so disabling the plugin removes
 * its models, controller, event subscriptions, and timer.
 * @interface SessionAutoResumeBundleContext
 * @category Plugins
 */
export interface SessionAutoResumeBundleContext {
  readonly pluginId?: string;
  readonly context: Context;
  readonly bus: EventBusLike;
  readonly sessions: SessionLogLike;
  readonly agents: AgentsLike;
  readonly llm?: LlmLike;
  registerModel(model: unknown): () => void;
  registerController?(controller: unknown): () => void;
  effect(disposer: () => void): void;
}

/**
 * @description Session auto-resume harness bundle
 * @summary Registers the three durable state models, resolves the core
 * turn-tracking hook, attaches the service to durable session events, starts
 * one recovery run, and mounts the controller. Registration is skipped entirely
 * when the plugin is not enabled, so a disabled plugin has no startup hook and
 * no recovery endpoints.
 * @const sessionAutoResumeBundle
 * @category Plugins
 * @example
 * ```typescript
 * import sessionAutoResumeBundle from "@decaf-ts/harness-session-auto-resume";
 *
 * console.log(sessionAutoResumeBundle.name); // "session-auto-resume"
 * ```
 */
export const sessionAutoResumeBundle = {
  name: SESSION_AUTO_RESUME_PLUGIN_ID,
  async register(ctx: SessionAutoResumeBundleContext): Promise<void> {
    const service = Service.get<SessionAutoResumeService>(
      SESSION_AUTO_RESUME_SERVICE_KEY
    );
    service.configure(SessionAutoResumeEnvironment.sessionAutoResume);

    ctx.effect(ctx.registerModel(AutoResumeState));
    ctx.effect(ctx.registerModel(AutoResumeMarker));
    ctx.effect(ctx.registerModel(AutoResumeRun));

    const tracking = Service.get(SESSION_AUTO_RESUME_TRACKING_KEY) as unknown as TurnTrackingLike;
    ctx.effect(
      service.attach({
        bus: ctx.bus,
        sessions: ctx.sessions,
        agents: ctx.agents,
        turnTracking: tracking,
        ...(ctx.llm ? { llm: ctx.llm } : {}),
        context: ctx.context,
      })
    );
    ctx.effect(
      ctx.bus.register(
        "workspace/session-deleted",
        "parallel",
        async (payload: { sessionId?: unknown }) => {
          const sessionId =
            typeof payload?.sessionId === "string" ? payload.sessionId : "";
          if (!sessionId) return;
          try {
            await service.forgetSession(sessionId, ctx.context);
          } catch (error: unknown) {
            log.warn("session-auto-resume: could not forget a deleted conversation", {
              sessionId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        },
        ctx.context,
        { description: "Removes the recovery marker of a deleted conversation." }
      )
    );
    ctx.effect(() => {
      void service.stop();
    });

    try {
      await service.start(ctx.context);
    } catch (error: unknown) {
      // A recovery scan failure must not abort the host boot; the controller
      // still exposes an empty view and the next run can recover.
      log.error("Session auto-resume startup scan failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    if (ctx.registerController) {
      ctx.effect(ctx.registerController(SessionAutoResumeController));
    }
    const updates = Service.get<Service & { register(source: RecoverySource): () => void }>(
      "harness-update-sources"
    );
    ctx.effect(updates.register(new RecoverySource()));

    log.info("Registered session auto-resume bundle", {
      ...service.configuration(),
    });
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @type {ReadonlyArray<typeof sessionAutoResumeBundle>}
 * @category Plugins
 */
export const bundles = [sessionAutoResumeBundle];

/**
 * @description Default export of the session auto-resume bundle
 * @category Plugins
 */
export default sessionAutoResumeBundle;
