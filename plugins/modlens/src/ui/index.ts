/**
 * @module harness-modlens/ui
 * @description Client-facing contribution surface for the modlens plugin.
 * @summary The Angular widgets remain in `@decaf-ts/for-angular`; this entry
 * exposes the shared decorated settings model so the harness client
 * contribution plane can resolve the modlens plugin by its manifest id without
 * importing the backend services or any Node-only module.
 */
export {
  MODLENS_SETTINGS_PANEL_ID,
  ModlensSettings,
} from "../shared/models/modlens-settings.model.js";
