/**
 * @description Translation namespace of the files UI
 * @summary Every key in {@link AT_FILE_EN} and {@link AT_FILE_PT} starts with
 * `at.file.`; the namespace is used when registering the dictionaries with the
 * translation loader.
 * @const AT_FILE_NAMESPACE
 * @type {string}
 * @memberOf module:harness-ui/files
 */
export const AT_FILE_NAMESPACE = 'at-file';

/**
 * @description English copy for the files UI
 * @summary Source dictionary of the `at.file.*` keys consumed by the picker,
 * dock and composer error. The labels state the
 * path-only privacy contract: only the path is sent, never file content.
 * @typedef {object} AtFileTranslations
 * @property {string} at.file.picker.aria - accessible label of the path picker.
 * @property {string} at.file.picker.empty - shown when no path matches.
 * @property {string} at.file.picker.loading - shown while the index loads.
 * @property {string} at.file.picker.truncated - shown when the index hit its cap.
 * @property {string} at.file.dock.aria - accessible label of the reference dock.
 * @property {string} at.file.dock.remove - remove-button label; `{name}` is the path.
 * @property {string} at.file.composer.error - shown when the files API is unavailable.
 * @memberOf module:harness-ui/files
 */
export const AT_FILE_EN = {
  'at.file.picker.aria': 'Workspace paths',
  'at.file.picker.empty': 'No matching workspace paths',
  'at.file.picker.loading': 'Indexing workspace paths…',
  'at.file.picker.truncated': 'The workspace index is truncated; refine the query.',
  'at.file.dock.aria': 'Referenced workspace paths',
  'at.file.dock.remove': 'Remove {name}',
  'at.file.composer.error': 'Workspace paths are unavailable.',
} as const;

/**
 * @description Key of the files UI translation dictionary
 * @summary Union of every `at.file.*` key in {@link AT_FILE_EN}; the
 * Portuguese dictionary must implement all of them.
 * @typedef {keyof typeof AT_FILE_EN} AtFileKey
 * @memberOf module:harness-ui/files
 */
export type AtFileKey = keyof typeof AT_FILE_EN;

/**
 * @description Portuguese copy for the files UI
 * @summary Complete translation of {@link AT_FILE_EN}; every {@link AtFileKey}
 * must be present.
 * @const AT_FILE_PT
 * @type {Record<AtFileKey, string>}
 * @memberOf module:harness-ui/files
 */
export const AT_FILE_PT: Record<AtFileKey, string> = {
  'at.file.picker.aria': 'Caminhos do espaço de trabalho',
  'at.file.picker.empty': 'Nenhum caminho correspondente',
  'at.file.picker.loading': 'A indexar caminhos do espaço de trabalho…',
  'at.file.picker.truncated': 'O índice do espaço de trabalho está truncado; refine a pesquisa.',
  'at.file.dock.aria': 'Caminhos referenciados',
  'at.file.dock.remove': 'Remover {name}',
  'at.file.composer.error': 'Os caminhos do espaço de trabalho não estão disponíveis.',
};
