/**
 * @module harness-open-in-app/ui/plugin
 * @description The open-in-app plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { OpenInAppButtonPanel } from "./panels";

/** The split button of the Workspace top bar. */
export class OpenInAppPlugin extends HarnessPlugin {
  readonly id = "open-in-app";
  override readonly panels = [OpenInAppButtonPanel];
  override readonly texts = { en, pt };
}
