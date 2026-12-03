/**
 * @module harness-files/ui
 * @description Client-facing contribution surface for the files plugin.
 * @summary The Angular widgets remain in `@decaf-ts/for-angular/files`; this
 * entry exposes the shared decorated models so the harness client contribution
 * plane can resolve the files plugin by its manifest id without importing the
 * backend services.
 */
export { FilesSettings } from "../shared/models/files-settings.model.js";
