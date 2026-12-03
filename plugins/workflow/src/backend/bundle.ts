import "reflect-metadata";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { WorkflowEnvironment } from "../shared/config.js";
import type {
  WorkflowBundleContext,
  WorkflowHarnessBundle,
} from "../shared/contracts.js";
import { WorkflowRoleConfiguration } from "../shared/models/workflow-role.model.js";
import { WorkflowPreferences } from "../shared/models/workflow-preferences.model.js";
import { BundledSkillProvider } from "./skills/BundledSkillProvider.js";
import { WorkflowCatalogueService } from "./services/WorkflowCatalogueService.js";
import { WorkflowPotetoService } from "./services/WorkflowPotetoService.js";
import { WorkflowPreferencesService } from "./services/WorkflowPreferencesService.js";
import { WorkflowReadonlyService } from "./services/WorkflowReadonlyService.js";
import { WorkflowRoleService } from "./services/WorkflowRoleService.js";
import { WorkflowSubagentService } from "./services/WorkflowSubagentService.js";
import { PstackInterruptTool } from "./tools/pstack-interrupt.tool.js";
import { PstackModelsTool } from "./tools/pstack-models.tool.js";
import { PstackRolesTool } from "./tools/pstack-roles.tool.js";
import { PstackSubagentTool } from "./tools/pstack-subagent.tool.js";
import { WorkflowController } from "./http/WorkflowController.js";

void WorkflowRoleConfiguration;
void WorkflowPreferences;
void WorkflowPreferencesService;
void WorkflowRoleService;
void WorkflowCatalogueService;
void WorkflowSubagentService;
void WorkflowPotetoService;
void WorkflowReadonlyService;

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

    ctx.effect(ctx.registerModel(WorkflowRoleConfiguration));
    ctx.effect(ctx.registerModel(WorkflowPreferences));

    const skillRoot = join(ctx.plugin.directory, "skills");
    const providers: BundledSkillProvider[] = [];
    if (settings.skills.enabled) {
      if (settings.skills.authored) {
        providers.push(
          new BundledSkillProvider({
            name: "workflow-authored",
            root: join(skillRoot, "authored"),
            rank: settings.skills.ranks.authored,
          })
        );
      }
      if (settings.skills.pstack) {
        providers.push(
          new BundledSkillProvider({
            name: "workflow-pstack",
            root: join(skillRoot, "pstack", "skills"),
            rank: settings.skills.ranks.pstack,
          })
        );
      }
      if (settings.skills.vendored) {
        providers.push(
          new BundledSkillProvider({
            name: "workflow-vendored",
            root: join(skillRoot, "vendored"),
            rank: settings.skills.ranks.vendored,
          })
        );
      }
      for (const provider of providers) {
        ctx.effect(ctx.skills.registerProvider(provider, ctx.context));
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
 * @summary The harness loader scans the package's v2 `decaf.harness.plugin`
 * entry (`./dist/index.js`) and registers every exported bundle in order.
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
