/**
 * @module harness-open-in-app/ui/plugin
 * @description The open-in-app plugin in the browser.
 */
import { inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_READS, HarnessPlugin, type WarmRead } from "@decaf-ts/harness-core/ui/shell";
import { OpenInAppClient } from "./transport/open-in-app.client";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { OpenInAppButtonPanel } from "./panels";

/** The split button of the Workspace top bar. */
export class OpenInAppPlugin extends HarnessPlugin {
  readonly id = "open-in-app";
  override readonly panels = [OpenInAppButtonPanel];
  override readonly texts = { en, pt };

  /** The applications found on this computer warm in the background; they never hold the splash. */
  override warm(): readonly WarmRead[] {
    const baseUrl = inject(HARNESS_UI_API_BASE, { optional: true });
    if (!baseUrl) return [];
    const token = inject(HARNESS_UI_API_TOKEN, { optional: true });
    const reads = inject(HARNESS_READS);
    return [
      {
        background: true,
        load: async () => {
          await new OpenInAppClient(baseUrl, { ...(token ? { token: token() } : {}), reads }).apps();
        },
      },
    ];
  }
}
