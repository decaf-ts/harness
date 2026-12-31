/**
 * @module harness-slack/ui/plugin
 * @description The slack plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { SlackSettings } from "../shared/models/SlackSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/** The settings section of Slack, drawn from its model. */
export class SlackPlugin extends HarnessPlugin {
  readonly id = "slack";
  override readonly settingsGroup = "agents";
  override readonly settings = SlackSettings;
  override readonly texts = { en, pt };
}
