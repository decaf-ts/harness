/**
 * @module harness-agents/ui/helpers/actions
 * @description Small pieces shared by the actions of the agents windows.
 */
import type { TranslateService } from "@ngx-translate/core";

/**
 * @description Buttons of a failed-request alert: Retry at the end of the line
 * @param {TranslateService} translate - translator of the page.
 * @param {function(): void} retry - runs when Retry is pressed.
 * @return {Array<{text: string, fill: "outline", handler: function(): boolean}>} the alert buttons.
 * @function retryAlertButtons
 */
export function retryAlertButtons(translate: TranslateService, retry: () => void) {
  return [
    {
      text: translate.instant("settings.retry"),
      fill: "outline" as const,
      handler: (): boolean => {
        retry();
        return false;
      },
    },
  ];
}
