/**
 * @module harness-agents/ui/handlers/settings.handler
 * @description How the cards of the Limits tab read and save `AgentsSettings`.
 */
import { inject } from "@angular/core";
import { HarnessSettingsHandler } from "@decaf-ts/harness-core/ui";
import type { HarnessPluginApi, HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import {
  AGENTS_QUESTION_CARD_FIELD,
  AGENTS_SETTINGS_CHOICES,
  AGENTS_SETTINGS_FIELDS,
  type AgentsSettingChoice,
} from "@decaf-ts/harness/shared";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";

/**
 * @description Handler of the Limits cards
 * @summary Reads `GET /agents/settings` and saves the fields that changed through
 * `PUT /agents/settings`. The form gives text for each number: a blank one is left out, and the
 * rest become numbers. A switch becomes `true` or `false` (the form may give `"true"`) and the
 * other choices are sent as text. A refusal of the server (bounds, the ceiling of the operator or
 * a wrong choice) names the field and the base shows it under it. Turning `taskNotices` on asks
 * the browser for the notice permission before anything waits; with no `Notification`, or an
 * answer that is not `granted`, a toast names `agents.settings.taskNotices.refused` and the
 * switch stays on, since another browser may allow it. Nothing else ever asks for that permission.
 * @class AgentsSettingsHandler
 * @extends HarnessSettingsHandler
 */
export class AgentsSettingsHandler extends HarnessSettingsHandler {
  private readonly transport = inject(AGENTS_TRANSPORT);
  /** Whether the stored settings had the task notices on when they were last read or saved. */
  private noticesOn = false;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given by the base
  override load(_api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    return this.transport.settings().then((values) => {
      this.noticesOn = values.taskNotices === true;
      return { ...values };
    });
  }

  override async save(_api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const patch: Record<string, number | boolean | string> = {};
    for (const [field, value] of Object.entries(values)) {
      if (field === "id" || value === null || value === undefined) continue;
      if ((AGENTS_SETTINGS_FIELDS as string[]).includes(field)) {
        if (String(value).trim() === "") continue;
        patch[field] = Number(value);
        continue;
      }
      if (field === AGENTS_QUESTION_CARD_FIELD) {
        patch[field] = value === true || value === "true";
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(AGENTS_SETTINGS_CHOICES, field)) {
        const kind = AGENTS_SETTINGS_CHOICES[field as AgentsSettingChoice].kind;
        patch[field] = kind === "switch" ? value === true || value === "true" : String(value);
      }
    }
    if (patch["taskNotices"] === true && !this.noticesOn) {
      await this.askForNotices();
    }
    const saved = await this.transport.saveSettings(patch);
    this.noticesOn = saved.taskNotices === true;
    return { ...saved };
  }

  /** Asks the browser for the notice permission; a refusal or no Notification gives the toast. */
  private async askForNotices(): Promise<void> {
    if (typeof Notification === "undefined") {
      this.notify({ kind: "failed", text: "agents.settings.taskNotices.refused" });
      return;
    }
    let answer: NotificationPermission;
    try {
      answer = await Notification.requestPermission();
    } catch {
      answer = "denied";
    }
    if (answer !== "granted") {
      this.notify({ kind: "failed", text: "agents.settings.taskNotices.refused" });
    }
  }
}
