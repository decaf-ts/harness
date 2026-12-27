/**
 * @namespace files
 * @description Codex-style `@path` workspace reference UI for the agent composer
 * @summary Public entry point of `@harness/files`. It groups the
 * workspace-index types, the ranking and paste helpers, the `at.file.*`
 * translation dictionaries, {@link AtFileService}, and the standalone
 * `ngx-decaf-at-file-*` components: the path picker, the reference dock, and the
 * settings panel. The UI only ever receives path metadata from the server; file
 * content is never sent to the model.
 * The composer wrapper is not exported here: it draws the composer of the chat
 * plugin, which imports this entry, and in that cycle whichever file loads
 * second reads the other class as `undefined`. Import it by its path.
 * @memberOf module:harness-ui
 */
export * from '@decaf-ts/harness-core/ui/common';
export * from '@decaf-ts/harness-core/ui/common';
export * from './locales.js';
export * from './services/AtFileService.js';
export * from './components/at-file-picker/at-file-picker.component.js';
export * from './components/at-file-dock/at-file-dock.component.js';
export * from './components/at-file-settings/at-file-settings.component.js';
