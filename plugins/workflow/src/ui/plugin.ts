/**
 * @module harness-workflow/ui/plugin
 * @description The workflow plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { WorkflowPreferences } from "../shared/models/WorkflowPreferences";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/** The Workflow settings section. */
export class WorkflowPlugin extends HarnessPlugin {
  readonly id = "workflow";
  override readonly settingsGroup = "agents";
  override readonly settings = WorkflowPreferences;
  override readonly texts = { en, pt };

  /** The form holds the checkpoint cadence of the answer as three fields of its own. */
  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    const stored = await super.loadSettings(api);
    const checkpoint = stored["checkpoint"] as Record<string, unknown> | undefined;
    return {
      id: "workflow",
      potetoDefault: stored["potetoDefault"],
      budget: stored["budget"],
      restrictSubagentModels: stored["restrictSubagentModels"] === true,
      checkpointContextPercent: checkpoint?.["contextPercent"],
      checkpointTriggerTurns: checkpoint?.["triggerTurns"],
      checkpointRepeatTurns: checkpoint?.["repeatTurns"],
      updatedAt: stored["updatedAt"],
    };
  }

  /** A blank budget clears the stored one. */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const budget = typeof values["budget"] === "string" ? values["budget"].trim() : "";
    return this.request(api, "PUT", {
      potetoDefault: values["potetoDefault"] === true,
      budget: budget || null,
      restrictSubagentModels: values["restrictSubagentModels"] === true,
      checkpoint: {
        contextPercent: Number(values["checkpointContextPercent"]),
        triggerTurns: Number(values["checkpointTriggerTurns"]),
        repeatTurns: Number(values["checkpointRepeatTurns"]),
      },
    });
  }
}
