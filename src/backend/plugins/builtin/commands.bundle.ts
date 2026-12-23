import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { defineCommand } from "@decaf-ts/integrations/plugins/sdk";
import { registerCommandEventTypes } from "../../../shared/commands/types";
import { BUILTIN_COMMAND_DEFINITION_IDS } from "../../../shared/commands/builtin";
import type { CommandHandler } from "../commands/types";
import type { HarnessBundle } from "../types";
import type { BundleContext } from "../types";
import type { GoalService } from "../../core/goal/GoalService";
import type { PlanModeService } from "../../core/plan/PlanModeService";
import type { PermissionPresetService } from "../../core/interaction/PermissionPresetService";
import type { CompactionService } from "../../core/session/CompactionService";
import type { AttachmentService } from "../../core/attachment/AttachmentService";
import { createGoalCommandHandler } from "../commands/handlers/goal.command";
import {
  createCompactCommandHandler,
  createExportCommandHandler,
  createFeedbackCommandHandler,
  createModelCommandHandler,
  createPermissionCommandHandler,
  createPlanCommandHandler,
} from "../commands/handlers/session.commands";

function optionalService<T>(key: string): T | undefined {
  try {
    return Service.get(key) as T;
  } catch {
    return undefined;
  }
}

interface BuiltinCommandSpec {
  id: string;
  name: string;
  definitionId: string;
  title: string;
  description: string;
  input?: { hint: string; attachments?: boolean };
  recordInput?: boolean;
  timeoutMs?: number;
  handler: CommandHandler;
}

/**
 * @description Built-in bundle registering the first-party slash commands
 * @summary Registers the seven first-party `command` contributions and their
 * handlers over the live core services: goal (`GoalService`), plan
 * (`PlanModeService`), feedback (`feedback/record`), compact
 * (`CompactionService`, 120 s bound), permission (`PermissionPresetService`),
 * model (model selector catalogue plus session update) and export (download
 * reference). Every registration goes through `ctx.effect` so the bundle unwinds
 * cleanly. Mounted by the profiles whose app has a chat (`web`, `desktop`).
 * @const commandsBundle
 * @category Plugins
 */
export const commandsBundle: HarnessBundle = {
  name: "commands",
  register(ctx: BundleContext): void {
    ctx.effect(registerCommandEventTypes());
    const goals = Service.get<GoalService>("harness-goals");
    const planMode = Service.get<PlanModeService>("harness-plan-mode");
    const permissionPresets = Service.get<PermissionPresetService>(
      "harness-permissions"
    );
    const compaction = Service.get<CompactionService>(
      "harness-compaction-basic"
    );
    const attachments = optionalService<AttachmentService>(
      "harness-attachments"
    );
    const context = ctx.context;
    const specs: BuiltinCommandSpec[] = [
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.goal,
        name: "goal",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.goal,
        title: "Goal",
        description: "Set or view the goal for a long-running task",
        input: {
          hint: "[<objective>|clear|edit <objective>|pause|resume]",
          attachments: true,
        },
        handler: createGoalCommandHandler({
          goals,
          sessions: ctx.sessions,
          ...(attachments ? { attachments } : {}),
          context,
        }) as CommandHandler,
      },
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.plan,
        name: "plan",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.plan,
        title: "Plan",
        description: "Enter or leave plan mode",
        input: { hint: "[on|off]" },
        handler: createPlanCommandHandler({
          planMode,
          context,
        }) as CommandHandler,
      },
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.feedback,
        name: "feedback",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.feedback,
        title: "Feedback",
        description: "Record feedback about this session",
        input: { hint: "<text>" },
        recordInput: false,
        handler: createFeedbackCommandHandler({
          sessions: ctx.sessions,
          context,
        }) as CommandHandler,
      },
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.compact,
        name: "compact",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.compact,
        title: "Compact",
        description: "Compact older conversation history",
        timeoutMs: 120_000,
        handler: createCompactCommandHandler({
          compaction,
          sessions: ctx.sessions,
          context,
        }) as CommandHandler,
      },
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.permission,
        name: "permission",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.permission,
        title: "Permission",
        description:
          "Switch the permission preset (sandbox mode + approval policy)",
        input: { hint: "<preset>" },
        handler: createPermissionCommandHandler({
          permissionPresets,
          context,
        }) as CommandHandler,
      },
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.model,
        name: "model",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.model,
        title: "Model",
        description: "Select the model for this conversation",
        input: { hint: "<model>" },
        handler: createModelCommandHandler({
          llm: ctx.llm,
          sessions: ctx.sessions,
          context,
        }) as CommandHandler,
      },
      {
        id: BUILTIN_COMMAND_DEFINITION_IDS.export,
        name: "export",
        definitionId: BUILTIN_COMMAND_DEFINITION_IDS.export,
        title: "Export",
        description: "Download this Session log as a ZIP archive",
        handler: createExportCommandHandler() as CommandHandler,
      },
    ];
    for (const spec of specs) {
      const contribution = defineCommand({
        id: spec.id,
        title: spec.title,
        description: spec.description,
        name: spec.name,
        definitionId: spec.definitionId,
        ...(spec.input ? { input: spec.input } : {}),
      } as Parameters<typeof defineCommand>[0]);
      if (ctx.contributions) {
        ctx.effect(
          ctx.contributions.register(
            contribution as any,
            ctx.pluginId ? { pluginId: ctx.pluginId } : {}
          )
        );
      }
      if (ctx.commands) {
        ctx.effect(
          ctx.commands.register(
            {
              id: spec.id,
              run: spec.handler,
              ...(spec.recordInput !== undefined
                ? { recordInput: spec.recordInput }
                : {}),
              ...(spec.timeoutMs !== undefined
                ? { timeoutMs: spec.timeoutMs }
                : {}),
            },
            ctx.pluginId ? { pluginId: ctx.pluginId } : {}
          )
        );
      }
    }
  },
};
