/**
 * @module harness-webhook/ui/plugin
 * @description The webhook plugin in the browser.
 * @summary It has no section of its own: its form is a tab of the Git page (`WEBHOOK_SECTION`), so the class gives no
 * `settings`, which would add one.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/** The texts of the webhook plugin. */
export class WebhookPlugin extends HarnessPlugin {
  readonly id = "webhook";
  override readonly texts = { en, pt };
}
