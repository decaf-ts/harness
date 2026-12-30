/**
 * @module harness-core/ui/plugin/plugin-activity
 * @description What the application knows about its plugins: which ones are active and the texts they bring.
 * @summary One application-wide signal, fed from `GET /plugins` by the shell, that the right panel and
 * other plugin seats read to know whether an entry may open. `null` means the list has not been read
 * yet and counts as active, so a first render never hides a panel before the status arrives.
 */
import { inject, signal } from '@angular/core';
import { TranslateService, TranslateStore, type TranslationObject } from '@ngx-translate/core';

/** Every read of the statuses publishes a set of its own: only another content is a change. */
const sameIds = (a: ReadonlySet<string> | null, b: ReadonlySet<string> | null): boolean =>
  a === b || (!!a && !!b && a.size === b.size && [...a].every((id) => b.has(id)));

const active = signal<ReadonlySet<string> | null>(null, { equal: sameIds });

/**
 * @description Replace the set of active plugin ids
 * @summary Pass `null` while the list is not known yet (every plugin counts as active then) and the
 * ids of the enabled plugins once it is known. The same ids again are no change: a reader that reads the
 * statuses when the set changes would otherwise never stop.
 * @param {Iterable<string> | null} ids - enabled plugin ids and package names, or `null`.
 * @returns {void}
 * @function setActivePlugins
 */
export function setActivePlugins(ids: Iterable<string> | null): void {
  if (ids === null) {
    active.set(null);
    return;
  }
  const next = new Set<string>();
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0) next.add(id);
  }
  active.set(next);
}

/**
 * @description Whether a plugin owns an active surface
 * @summary An entry without a plugin id, or any entry while the active list has not been read yet,
 * counts as active.
 * @param {string | null | undefined} id - plugin id of the entry.
 * @returns {boolean} true when the plugin is active (or not known to be off).
 * @function isPluginActive
 */
export function isPluginActive(id: string | null | undefined): boolean {
  if (id === null || id === undefined || id === '') return true;
  const current = active();
  if (current === null) return true;
  return current.has(id);
}

/**
 * @description Whether the plugin statuses have been read
 * @summary False until the first status list arrives (or every plugin is marked active again); while
 * false {@link isPluginActive} counts every plugin as active.
 * @returns {boolean} true once the statuses are known.
 * @function activePluginsKnown
 */
export function activePluginsKnown(): boolean {
  return active() !== null;
}

const isGroup = (value: unknown): value is TranslationObject => !!value && typeof value === 'object';

/**
 * The texts of a plugin under the loaded ones, which win. A group of the plugin also wins over a loaded string: the
 * library has a string where a plugin has a group (`harness.workspaces.files`).
 */
function under(texts: TranslationObject, loaded: TranslationObject): TranslationObject {
  const result: Record<string, unknown> = { ...loaded };
  for (const [key, text] of Object.entries(texts)) {
    const own = result[key];
    if (isGroup(text)) result[key] = isGroup(own) ? under(text, own) : text;
    else if (own === undefined) result[key] = text;
  }
  return result as TranslationObject;
}

/**
 * True while a plugin writes. One for all of them: with one per plugin each write makes every other plugin write
 * again, and the number of writes grows as a factorial.
 */
let adding = false;

/**
 * @description Adds the texts of a plugin under those of the application, which win, except a string where the plugin has
 * a group
 * @summary Called from an app initializer of the plugin. Only a language that is loaded gets them:
 * writing one before that would make the translate service believe it has the catalogue of the
 * application, and never ask for it.
 * @param {Readonly<Record<string, TranslationObject>>} texts - texts of the plugin by language.
 * @returns {void}
 * @function addPluginTexts
 */
export function addPluginTexts(texts: Readonly<Record<string, TranslationObject>>): void {
  const translate = inject(TranslateService);
  const store = inject(TranslateStore);
  const add = (lang: string): void => {
    // The store and not the announced catalogue: another plugin may have added its texts since.
    const loaded = store.getTranslations(lang) as TranslationObject | undefined;
    // Writing the merged catalogue announces a change too.
    if (adding || !loaded || !texts[lang]) return;
    adding = true;
    try {
      translate.setTranslation(lang, under(texts[lang], loaded));
    } finally {
      adding = false;
    }
  };
  // Each load replaces the catalogue of the language.
  translate.onTranslationChange.subscribe(({ lang }) => add(lang));
  Object.keys(texts).forEach(add);
}
