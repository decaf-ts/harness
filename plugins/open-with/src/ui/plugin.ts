/**
 * @module harness-open-with/ui/plugin
 * @description The open-with plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { OpenWithButtonPanel } from "./panels";

/** The split button of the Workspace top bar. */
export class OpenWithPlugin extends HarnessPlugin {
  readonly id = "open-with";
  override readonly panels = [OpenWithButtonPanel];
  override readonly texts = { en, pt };
}
