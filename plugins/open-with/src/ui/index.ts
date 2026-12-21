/**
 * @module harness-open-with/ui
 * @description Client entry of the open-with plugin: topbar split button,
 * pure model helper and Tailwind class map.
 */
export { OpenWithButtonComponent } from "./open-with-button.component.js";
export {
  OPEN_WITH_KIND_ICONS,
  formatLaunchFailure,
  kindFallbackIcon,
  orderMenuApps,
  resolveMainTarget,
} from "./open-with-model.js";
export { openWithButtonTheme } from "./theme.js";
export type { IOpenWithButtonTheme } from "./theme.js";
