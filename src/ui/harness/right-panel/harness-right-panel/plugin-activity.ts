/**
 * @module ui/harness/right-panel/harness-right-panel/plugin-activity
 * @description Which harness plugins are active right now.
 * @summary One application-wide signal, fed from `GET /plugins` by the shell, that the right panel and
 * other plugin seats read to know whether an entry may open. `null` means the list has not been read
 * yet and counts as active, so a first render never hides a panel before the status arrives.
 */
import { signal } from '@angular/core';

const active = signal<ReadonlySet<string> | null>(null);

/**
 * @description Replace the set of active plugin ids
 * @summary Pass `null` while the list is not known yet (every plugin counts as active then) and the
 * ids of the enabled plugins once it is known.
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
