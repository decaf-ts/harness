import "reflect-metadata";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { WorkflowEnvironment } from "../shared/config";
import type {
  WorkflowBundleContext,
  WorkflowHarnessBundle,
  WorkflowSkillProvider,
} from "../shared/contracts";
import { WorkflowRoleConfiguration } from "../shared/models/WorkflowRoleConfiguration";
import { WorkflowPreferences } from "../shared/models/WorkflowPreferences";
import { WorkflowPotetoMode } from "../shared/models/WorkflowPotetoMode";
import { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk";
import { WorkflowCatalogueService } from "./services/WorkflowCatalogueService";
import { WorkflowPotetoCheckpointService } from "./services/WorkflowPotetoCheckpointService";
import { WorkflowPotetoService } from "./services/WorkflowPotetoService";
import { WorkflowPreferencesService } from "./services/WorkflowPreferencesService";
import { WorkflowReasoningService } from "./services/WorkflowReasoningService";
import { WorkflowReadonlyService } from "./services/WorkflowReadonlyService";
import { WorkflowRoleService } from "./services/WorkflowRoleService";
import { WorkflowSubagentService } from "./services/WorkflowSubagentService";
import { PstackInterruptTool } from "./tools/pstack-interrupt.tool";
import { PstackModelsTool } from "./tools/pstack-models.tool";
import { PstackRolesTool } from "./tools/pstack-roles.tool";
import { PstackSubagentTool } from "./tools/pstack-subagent.tool";
import { WorkflowController } from "./http/WorkflowController";
import { WorkflowSettingsController } from "./http/WorkflowSettingsController";

void WorkflowRoleConfiguration;
void WorkflowPreferences;
void WorkflowPreferencesService;
void WorkflowRoleService;
void WorkflowCatalogueService;
void WorkflowSubagentService;
void WorkflowPotetoService;
void WorkflowPotetoCheckpointService;
void WorkflowReadonlyService;
void WorkflowReasoningService;

const log = Logging.for("HarnessWorkflowPlugin");

const POTETO_FALLBACK =
  "Poteto workflow is active. Follow the `poteto-mode` skill strictly for every request; do not skip any required step or rule it names.";

/**
 * @description Workflow harness bundle manifest entrypoint
 * @summary Registers the audit-required surface of upstream `dsh-pstack`:
 * the three bundled skill filesystems as read-only catalog providers, the
 * read-only `pstack_models` catalogue, the persisted role catalog/service with
 * `pstack_roles`, one-child-per-call delegation with `pstack_subagent` and
 * `pstack_interrupt`, the three child presets, read-only session enforcement,
 * and the poteto settings/prompt surface. Every registration is pushed through
 * `ctx.effect`, so disabling the plugin unwinds the contribution.
 * @const workflowBundle
 * @type {WorkflowHarnessBundle}
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * import workflowBundle from "@decaf-ts/harness-workflow/bundle";
 *
 * console.log(workflowBundle.name); // "workflow"
 * ```
 */
export const workflowBundle: WorkflowHarnessBundle = {
  name: "workflow",
  async registerAlways(ctx: WorkflowBundleContext): Promise<void> {
    ctx.effect(ctx.registerModel(WorkflowPreferences, { always: true }));
    if (ctx.registerController) {
      ctx.effect(
        ctx.registerController(WorkflowSettingsController, { always: true })
      );
    }
  },
  async register(ctx: WorkflowBundleContext): Promise<void> {
    const settings = WorkflowEnvironment.workflow;
    const catalogue = Service.get<WorkflowCatalogueService>(
      "harness-workflow-catalogue"
    );
    const roles = Service.get<WorkflowRoleService>("harness-workflow-roles");
    const subagents = Service.get<WorkflowSubagentService>(
      "harness-workflow-subagents"
    );
    const readonly = Service.get<WorkflowReadonlyService>(
      "harness-workflow-readonly"
    );
    const poteto = Service.get<WorkflowPotetoService>(
      "harness-workflow-poteto"
    );
    const reasoning = Service.get<WorkflowReasoningService>(
      "harness-workflow-reasoning"
    );
    const checkpoint = Service.get<WorkflowPotetoCheckpointService>(
      "harness-workflow-poteto-checkpoint"
    );

    ctx.effect(ctx.registerModel(WorkflowRoleConfiguration));
    ctx.effect(ctx.registerModel(WorkflowPreferences));
    ctx.effect(ctx.registerModel(WorkflowPotetoMode));
    ctx.effect(reasoning.install(ctx.context));

    const skillRoot = join(ctx.plugin.directory, "skills");
    const providers: BundledSkillProvider[] = [];
    if (settings.skills.enabled) {
      if (settings.skills.authored) {
        providers.push(
          new BundledSkillProvider({
            name: "workflow-authored",
            description: "Bundled provider for the authored workflow skills.",
            root: join(skillRoot, "authored"),
            rank: settings.skills.ranks.authored,
          })
        );
      }
      if (settings.skills.pstack) {
        providers.push(
          new BundledSkillProvider({
            name: "workflow-pstack",
            description: "Bundled provider for the pstack workflow skills.",
            root: join(skillRoot, "pstack", "skills"),
            rank: settings.skills.ranks.pstack,
          })
        );
      }
      if (settings.skills.vendored) {
        providers.push(
          new BundledSkillProvider({
            name: "workflow-vendored",
            description:
              "Bundled provider for the vendored third-party workflow skills.",
            root: join(skillRoot, "vendored"),
            rank: settings.skills.ranks.vendored,
          })
        );
      }
      for (const provider of providers) {
        ctx.effect(
          ctx.skills.registerProvider(
            provider as unknown as WorkflowSkillProvider,
            ctx.context
          )
        );
      }
    }

    if (settings.models.enabled) {
      ctx.effect(ctx.tools.register(new PstackModelsTool(catalogue), ctx.context));
    }
    if (settings.roles.enabled) {
      ctx.effect(ctx.tools.register(new PstackRolesTool(roles), ctx.context));
    }
    if (settings.subagent.enabled) {
      ctx.effect(
        ctx.tools.register(new PstackSubagentTool(subagents), ctx.context)
      );
      ctx.effect(
        ctx.tools.register(new PstackInterruptTool(subagents), ctx.context)
      );
    }

    if (settings.readonly.enabled) {
      ctx.effect(readonly.install(ctx.context));
      ctx.tools.configure({}, ctx.context);
    }

    if (settings.poteto.enabled) {
      let skillText = POTETO_FALLBACK;
      try {
        const skill = await ctx.skills.load("poteto-mode");
        if (skill?.content) skillText = skill.content;
      } catch (error: unknown) {
        log.warn(
          `The poteto-mode skill is unavailable; using the short reminder: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      ctx.effect(await poteto.initialize(skillText));
    }

    ctx.effect(
      ctx.bus.register(
        "workspace/session-deleted",
        "parallel",
        async (payload: { sessionId?: unknown }) => {
          const sessionId =
            typeof payload?.sessionId === "string" ? payload.sessionId : "";
          if (!sessionId) return;
          try {
            await poteto.deleteSession(sessionId, ctx.context as any);
          } catch (error: unknown) {
            log.warn(
              "workflow: could not remove the poteto mode of a deleted conversation",
              {
                sessionId,
                error: error instanceof Error ? error.message : String(error),
              }
            );
          }
          checkpoint.clear(sessionId);
          readonly.clearReadonly(sessionId, ctx.context as any);
        },
        ctx.context,
        { description: "Removes the poteto mode of a deleted conversation." }
      )
    );
    if (settings.surface.enabled && ctx.registerController) {
      ctx.effect(ctx.registerController(WorkflowController));
    }
    if (ctx.enableSse) {
      ctx.effect(ctx.enableSse());
    }

    log.info("Registered workflow harness bundle", {
      skillProviders: providers.map((provider) => provider.name),
      models: settings.models.enabled,
      roles: settings.roles.enabled,
      subagent: settings.subagent.enabled,
      maxDepth: settings.subagent.maxDepth,
      readonly: settings.readonly.enabled,
      poteto: settings.poteto.enabled,
      surface: settings.surface.enabled,
    });
  },
};

/**
 * @description All bundles exported by this plugin package
 * @summary The harness loader scans the package's v2 `decaf.plugin`
 * entry (`./lib/esm/index.js`) and registers every exported bundle in order.
 * @const bundles
 * @type {Array<WorkflowHarnessBundle>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const bundles = [workflowBundle];

/**
 * @description Default export of the plugin bundle
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export default workflowBundle;
