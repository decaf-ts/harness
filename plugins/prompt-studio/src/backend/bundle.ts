import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { expose } from "@decaf-ts/for-nest";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { PromptStudioCompletion } from "../shared/models/PromptStudioCompletion.js";
import { PromptStudioDataset } from "../shared/models/PromptStudioDataset.js";
import { PromptStudioEvaluator } from "../shared/models/PromptStudioEvaluator.js";
import { PromptStudioItem } from "../shared/models/PromptStudioItem.js";
import { PromptStudioProject } from "../shared/models/PromptStudioProject.js";
import { PromptStudioPrompt } from "../shared/models/PromptStudioPrompt.js";
import { PromptStudioVersion } from "../shared/models/PromptStudioVersion.js";
import { PromptStudioController } from "./prompt-studio.controller.js";
import { PROMPT_STUDIO_CODE_RUNNER_SERVICE } from "../shared/constants.js";
import type { PromptStudioInstaller } from "./install/installer.js";
import { CodeEvaluatorRunner } from "./services/CodeEvaluatorRunner.js";
import { PromptRunService } from "./services/PromptRunService.js";
import { PromptStudioService } from "./services/PromptStudioService.js";
import { PromptStudioSource } from "./updates/PromptStudioSource.js";

// Only the services check the values: no generated CRUD route may reach a row.
expose("never")(PromptStudioProject);
expose("never")(PromptStudioPrompt);
expose("never")(PromptStudioDataset);
expose("never")(PromptStudioItem);
expose("never")(PromptStudioVersion);
expose("never")(PromptStudioCompletion);
expose("never")(PromptStudioEvaluator);

const MODELS = [
  PromptStudioProject,
  PromptStudioPrompt,
  PromptStudioDataset,
  PromptStudioItem,
  PromptStudioVersion,
  PromptStudioCompletion,
  PromptStudioEvaluator,
];

interface PromptStudioContext extends PluginContext {
  readonly installer?: PromptStudioInstaller;
  registerModel?(model: unknown, options?: { always?: boolean }): () => void;
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
}

void PromptStudioService;
void PromptRunService;
void CodeEvaluatorRunner;

/**
 * @description Registers the seven tables, the prompt-studio controller and the update source
 * @summary Also sets every queued or running completion to `interrupted` before the server listens.
 */
export const promptStudioBundle = defineBundle({
  name: "prompt-studio",
  async register(context: PluginContext): Promise<void> {
    const ctx = context as PromptStudioContext;
    if (typeof ctx.registerModel === "function") {
      for (const model of MODELS) ctx.effect(ctx.registerModel(model));
    }
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(PromptStudioController));
    }
    const studio = Service.get<PromptStudioService>("harness-prompt-studio");
    const runs = Service.get<PromptRunService>("harness-prompt-studio-runs");
    const codeRunner = Service.get<CodeEvaluatorRunner>(PROMPT_STUDIO_CODE_RUNNER_SERVICE);
    runs.activate();
    codeRunner.activate();
    ctx.effect(codeRunner.attach(ctx.installer));
    const updates = Service.get<any>("harness-update-sources") as {
      register(source: unknown): () => void;
    };
    ctx.effect(updates.register(new PromptStudioSource(studio)));
    ctx.effect(() => runs.stop());
    ctx.effect(() => codeRunner.stop());
    await runs.recoverInterrupted();
  },
});

export default promptStudioBundle;
