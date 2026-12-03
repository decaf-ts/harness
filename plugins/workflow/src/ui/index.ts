/**
 * @module harness-workflow/ui
 * @description Client-facing contribution surface for the workflow plugin.
 * @summary The Angular widgets remain in `@decaf-ts/for-angular`; this entry
 * exposes the shared decorated models so the harness client contribution plane
 * can resolve the workflow plugin by its manifest id without importing the
 * backend services.
 */
export {
  WORKFLOW_SETTINGS_PANEL_ID,
  WorkflowSettings,
} from "../shared/models/workflow-settings.model.js";
export {
  WORKFLOW_PREFERENCES_ID,
  WorkflowPreferences,
} from "../shared/models/workflow-preferences.model.js";
export { WorkflowRoleConfiguration } from "../shared/models/workflow-role.model.js";
export type { WorkflowRoute } from "../shared/roles/route.js";
