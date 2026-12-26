import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { TerminalEnvironment } from "./config";
import type {
  TerminalBundleContext,
  TerminalHarnessBundle,
} from "../shared/contracts";
import { TerminalInteraction } from "../shared/models/TerminalInteraction";
import { TerminalSettings } from "../shared/models/TerminalSettings";
import { TerminalInteractionService } from "./services/TerminalInteractionService";
import { TerminalApprovalService } from "./services/TerminalApprovalService";
import { TerminalSurfaceService } from "./services/TerminalSurfaceService";
import { TerminalController } from "./http/TerminalController";
import { TerminalSource } from "./updates/TerminalSource";
import { TerminalSettingsController } from "./http/TerminalSettingsController";
import { TerminalPtyService } from "./pty/TerminalPtyService";
import { TerminalLiveService } from "./services/TerminalLiveService";
import { TerminalSettingsService } from "./services/TerminalSettingsService";
import { createTerminalTools } from "./tools/terminal.tools";
import { BOTTOM_TERMINAL_PREFIX } from "../shared/live";

void TerminalInteractionService;
void TerminalApprovalService;
void TerminalSurfaceService;
void TerminalPtyService;
void TerminalLiveService;
void TerminalSettingsService;

const log = Logging.for("HarnessTerminalPlugin");

/**
 * @description Terminal harness bundle manifest entrypoint
 * @summary Registers the terminal plugin with the harness bundle context. On
 * registration it applies the stored settings to the interaction and
 * approval services, registers the persisted {@link TerminalInteraction} model,
 * registers {@link AskUserQuestionTool} and claims the question-provider seat
 * when questions are enabled, installs the approval handler on the tool
 * registry (restoring the previous handler on disposal), and, when enabled,
 * contributes {@link TerminalController} and the SSE surface. `registerAlways`
 * mounts {@link TerminalSettingsController}, which outlives a disable. Every
 * registration is pushed through `ctx.effect`, so disabling the plugin unwinds
 * the whole contribution in reverse order.
 * @const terminalBundle
 * @type {TerminalHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-terminal
 * @example
 * ```typescript
 * import terminalBundle from "@decaf-ts/harness-terminal/bundle";
 *
 * console.log(terminalBundle.name); // "terminal"
 * ```
 */
export const terminalBundle: TerminalHarnessBundle = {
  name: "terminal",
  registerAlways(ctx: TerminalBundleContext): void {
    if (ctx.registerController) {
      ctx.effect(
        ctx.registerController(TerminalSettingsController, { always: true })
      );
    }
  },
  async register(ctx: TerminalBundleContext): Promise<void> {
    const settings = TerminalEnvironment.terminal;
    const interactions = Service.get<TerminalInteractionService>(
      "harness-terminal-interactions"
    );
    const approvals = Service.get<TerminalApprovalService>(
      "harness-terminal-approvals"
    );
    const surface = Service.get<TerminalSurfaceService>(
      "harness-terminal-surface"
    );
    const storedSettings = Service.get<TerminalSettingsService>(
      "harness-terminal-settings"
    );
    void surface;
    void interactions;
    void approvals;

    ctx.effect(ctx.registerModel(TerminalInteraction));
    ctx.effect(ctx.registerModel(TerminalSettings));

    const stored = await storedSettings.get(ctx.context);
    storedSettings.applyLive(stored, ctx.context);

    const previous = ctx.tools.settings(ctx.context);
    ctx.tools.configure(
      {
        approvalHandler: (request: any) => approvals.handle(request),
      },
      ctx.context
    );
    ctx.effect(() =>
      ctx.tools.configure(
        { approvalHandler: previous.approvalHandler },
        ctx.context
      )
    );

    if (settings.surface.enabled && ctx.registerController) {
      ctx.effect(ctx.registerController(TerminalController));
    }
    const pty = Service.get<TerminalPtyService>("harness-terminal-pty");
    ctx.effect(() => {
      void pty.dispose();
    });
    const live = Service.get<TerminalLiveService>("harness-terminal-live");
    // Without the builders a terminal gets no variable of the server.
    if (ctx.commandEnvironment) {
      live.configure({
        childEnvironment: ctx.commandEnvironment.childEnvironment,
        environmentWithoutInternalNames:
          ctx.commandEnvironment.environmentWithoutInternalNames,
      });
    }
    let agentToolsDisposer: (() => void) | undefined;
    const syncAgentTools = (enabled: boolean): void => {
      if (enabled) {
        if (!agentToolsDisposer) {
          const disposers = createTerminalTools(live).map((tool) =>
            ctx.tools.register(tool, ctx.context)
          );
          agentToolsDisposer = () => {
            for (const dispose of disposers) {
              try {
                dispose();
              } catch {
                // The registry may already be unwound.
              }
            }
          };
        }
      } else if (agentToolsDisposer) {
        const dispose = agentToolsDisposer;
        agentToolsDisposer = undefined;
        dispose();
        void live.closeAgentTerminals("agent tools disabled");
      }
    };
    syncAgentTools(stored.agentTools);
    ctx.effect(() => {
      agentToolsDisposer?.();
      agentToolsDisposer = undefined;
    });
    ctx.effect(
      storedSettings.onChange((next) => {
        syncAgentTools(next.agentTools);
      })
    );
    ctx.effect(() => {
      void live.dispose();
    });
    // After the service, so it leaves first: the pages hear that the stream is gone, not that it ended.
    if (settings.surface.enabled) {
      const updates = Service.get<Service & { register(source: TerminalSource): () => void }>(
        "harness-update-sources"
      );
      ctx.effect(updates.register(new TerminalSource(live)));
    }
    if (typeof ctx.bus.register === "function") {
      ctx.effect(
        ctx.bus.register(
          "workspace/session-archived",
          "parallel",
          (payload: { sessionId?: unknown }) => {
            if (typeof payload?.sessionId !== "string") return;
            void live.closeSessionTerminals(payload.sessionId);
          },
          ctx.context,
          { description: "Closes the live terminals of an archived session." }
        )
      );
      ctx.effect(
        ctx.bus.register(
          "workspace/session-deleted",
          "parallel",
          async (payload: { sessionId?: unknown }) => {
            if (typeof payload?.sessionId !== "string" || !payload.sessionId) return;
            const sessionId = payload.sessionId;
            void live.closeSessionTerminals(sessionId);
            try {
              await interactions.deleteSession(sessionId, ctx.context);
            } catch (error: unknown) {
              log.warn("terminal: could not remove the interactions of a deleted conversation", {
                sessionId,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          },
          ctx.context,
          { description: "Removes the stored interactions of a deleted conversation." }
        )
      );
      ctx.effect(
        ctx.bus.register(
          "workspace/registry",
          "emit",
          (frame: { type?: unknown; workspaceId?: unknown }) => {
            if (frame?.type !== "remove" || typeof frame.workspaceId !== "string") return;
            void live.close("", `${BOTTOM_TERMINAL_PREFIX}${frame.workspaceId}`);
          },
          ctx.context,
          { description: "Closes the bottom terminal of a removed workspace." }
        )
      );
    }
    if (ctx.enableSse) {
      ctx.effect(ctx.enableSse());
    }

    log.info("Registered terminal harness bundle", {
      approvalTimeoutMs: stored.approvalTimeoutMs,
    });
  },
};

/**
 * @description All bundles exported by this plugin package
 * @summary The harness loader resolves the package's v2 `decaf.plugin`
 * entry (`./lib/esm/index.js`) and registers every exported bundle in order.
 * @const bundles
 * @type {Array<TerminalHarnessBundle>}
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const bundles = [terminalBundle];

/**
 * @description Default export of the plugin bundle
 * @summary Convenience alias for {@link terminalBundle} so direct
 * `import bundle from "@decaf-ts/harness-terminal/bundle"` matches the loader's
 * single-bundle shape.
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export default terminalBundle;
