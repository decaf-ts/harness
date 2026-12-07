import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { TerminalEnvironment } from "../shared/config";
import type {
  TerminalBundleContext,
  TerminalHarnessBundle,
} from "../shared/contracts";
import { TerminalInteraction } from "../shared/models/terminal-interaction.model";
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
import { TerminalPtyService } from "./pty/TerminalPtyService";

void TerminalInteractionService;
void TerminalQuestionsService;
void TerminalApprovalService;
void TerminalSurfaceService;
void TerminalPtyService;

const log = Logging.for("HarnessTerminalPlugin");

/**
 * @description Terminal harness bundle manifest entrypoint
 * @summary Registers the terminal plugin with the harness bundle context. On
 * registration it applies the environment timeouts to the interaction and
 * approval services, registers the persisted {@link TerminalInteraction} model,
 * registers {@link AskUserQuestionTool} and claims the question-provider seat
 * when questions are enabled, installs the approval handler on the tool
 * registry (restoring the previous handler on disposal), and, when enabled,
 * contributes {@link TerminalController} and the SSE surface. Every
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
  register(ctx: TerminalBundleContext): void {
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
    void surface;

    interactions.configure(
      {
        questionTimeoutMs: settings.questions.timeoutMs,
        approvalTimeoutMs: settings.approval.timeoutMs,
      }
    );
    approvals.configure({
      enabled: settings.approval.enabled,
      timeoutMs: settings.approval.timeoutMs,
    });

    ctx.effect(ctx.registerModel(TerminalInteraction));

    let seatAction = "disabled";
    if (settings.questions.enabled) {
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
    if (ctx.enableSse) {
      ctx.effect(ctx.enableSse());
    }

    log.info("Registered terminal harness bundle", {
      questions: settings.questions.enabled,
      questionTimeoutMs: settings.questions.timeoutMs,
      approvalTimeoutMs: settings.approval.timeoutMs,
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
