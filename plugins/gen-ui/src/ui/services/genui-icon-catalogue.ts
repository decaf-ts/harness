import { Injectable, signal } from '@angular/core';
import type { IBundledIcon } from '../components/icon/data/icon-data';
import { ICONS } from '../components/icon/data/icon-data';
import { ICON_NAMES } from '../components/icon/data/icon-names';

type Catalogue = Readonly<Record<string, IBundledIcon>>;

const fold = (name: string): string => name.toLowerCase().replace(/[-_\s]/g, '');
/** The names without case, `-`, `_` and spaces, and `close`, which saved conversations use for `X`. */
const FOLDED: ReadonlyMap<string, string> = new Map([...[...ICON_NAMES].map((name) => [fold(name), name] as const), ['close', 'X']]);

/**
 * @description The icons of the `icon` node: the inline ones, and the whole set once it is loaded
 * @summary One for the page, so the set is loaded once. After a failure the next icon that asks tries again.
 * @class GenuiIconCatalogue
 */
@Injectable({ providedIn: 'root' })
export class GenuiIconCatalogue {
  private readonly full = signal<Catalogue | null>(null);
  private loading: Promise<void> | null = null;

  /**
   * @description The name of the set for a written name
   * @param {unknown} name - The name as the model wrote it.
   * @return {string|null} The exact name, else the one that differs only in case and separators; `null` for no icon.
   */
  resolve(name: unknown): string | null {
    if (typeof name !== 'string') return null;
    return ICON_NAMES.has(name) ? name : (FOLDED.get(fold(name)) ?? null);
  }

  /**
   * @description The icon of a name of the set, read as a signal
   * @param {string} name - A name given by {@link resolve}.
   * @return {IBundledIcon|undefined} The icon, `undefined` while it is not loaded.
   */
  find(name: string): IBundledIcon | undefined {
    return ICONS[name] ?? this.full()?.[name];
  }

  /**
   * @description Loads the whole set once
   * @return {Promise<void>} Resolves when the set arrived, or failed to.
   */
  load(): Promise<void> {
    this.loading ??= this.read().then(
      (icons) => this.full.set(icons),
      () => {
        this.loading = null;
      }
    );
    return this.loading;
  }

  /** The only place that may name the file: about 1 MB. */
  protected read(): Promise<Catalogue> {
    return import('../components/icon/data/icon-data-full').then((data) => data.ICONS_FULL);
  }
}
