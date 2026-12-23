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
import {
  TERMINAL_QUESTION_PROVIDER_ID,
  TerminalQuestionsService,
  tagVerifiedQuestionProvider,
  type TerminalQuestionProvider,
} from "./services/TerminalQuestionsService";
import { TerminalApprovalService } from "./services/TerminalApprovalService";
import { TerminalSurfaceService } from "./services/TerminalSurfaceService";
import { AskUserQuestionTool } from "./tools/ask-user-question.tool";
import { TerminalController } from "./http/TerminalController";
import { TerminalSettingsController } from "./http/TerminalSettingsController";
import { TerminalPtyService } from "./pty/TerminalPtyService";
import { TerminalLiveService } from "./services/TerminalLiveService";
import { TerminalSettingsService } from "./services/TerminalSettingsService";
import { createTerminalTools } from "./tools/terminal.tools";
import { BOTTOM_TERMINAL_PREFIX } from "../shared/live";

void TerminalInteractionService;
void TerminalQuestionsService;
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
    const questions = Service.get<TerminalQuestionsService>(
      "harness-terminal-questions"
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

    let seatAction = "disabled";
    if (stored.questionsEnabled) {
      ctx.effect(
        ctx.tools.register(new AskUserQuestionTool(questions), ctx.context)
      );
      const provider: TerminalQuestionProvider = {
        id: TERMINAL_QUESTION_PROVIDER_ID,
        ask: (request, options, ...args) =>
          questions.askAsProvider(request, options, ...args),
      };
      tagVerifiedQuestionProvider(provider);
      const seat = questions.registerProvider(provider);
      seatAction = seat.action;
      if (!seat.claimed) {
        log.error(
          `Terminal user-question provider seat was not claimed; incumbent "${seat.incumbentId}" keeps answering model questions`,
          { action: seat.action, verified: seat.verified }
        );
      }
    }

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
      questions: stored.questionsEnabled,
      questionTimeoutMs: stored.questionTimeoutMs,
      approvalTimeoutMs: stored.approvalTimeoutMs,
      seat: seatAction,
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
