/**
 * @module harness-chat/ui/plugin
 * @description The chat plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { SkillSourcePanel } from "./panels";

/** The chat: the skill source preview of the right panel, its texts, and no settings. */
export class ChatPlugin extends HarnessPlugin {
  readonly id = "chat";
  override readonly panels = [SkillSourcePanel];
  override readonly texts = { en, pt };
}
