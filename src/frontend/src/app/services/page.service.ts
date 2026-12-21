/**
 * @module app/services/page.service
 * @description Holds arbitrary properties per page name for the shell components.
 * @summary `PageService` is a signal store keyed by page name. A page publishes properties
 * through {@link PageService.set} and consumers read them through {@link PageService.select}.
 * The settings page publishes its `state` (`loading` | `notFound` | `error`), `error` message
 * and `retry` closure here alongside the model, title, plugin, save and reload callbacks (and
 * the `component`/`componentInputs` pair for component-backed sections).
 */
import { Injectable, computed, signal } from '@angular/core';
import type { Signal } from '@angular/core';

/**
 * @description Shared signal store of page-scoped properties.
 * @class PageService
 * @memberOf module:app/services/page.service
 */
@Injectable({ providedIn: 'root' })
export class PageService {
  /** Properties per page name. */
  private readonly pages = signal<Record<string, Record<string, unknown>>>({});

  /**
   * @description Merges the given properties into the record of a page.
   * @param {string} page - Page name.
   * @param {Record<string, unknown>} props - Properties to publish.
   * @returns {void}
   */
  set(page: string, props: Record<string, unknown>): void {
    this.pages.update((pages) => ({
      ...pages,
      [page]: { ...(pages[page] ?? {}), ...props },
    }));
  }

  /**
   * @description Selects a single property of a page.
   * @param {string} page - Page name.
   * @param {string} prop - Property name.
   * @returns {Signal<T | undefined>} Signal resolving to the property value.
   */
  select<T = unknown>(page: string, prop: string): Signal<T | undefined> {
    return computed(() => this.pages()[page]?.[prop] as T | undefined);
  }

  /**
   * @description Clears the named properties of a page, or the whole page when none are named.
   * @param {string} page - Page name.
   * @param {string[]} props - Property names to clear.
   * @returns {void}
   */
  clear(page: string, ...props: string[]): void {
    this.pages.update((pages) => {
      if (!(page in pages)) return pages;
      if (props.length === 0) {
        const next = { ...pages };
        delete next[page];
        return next;
      }
      const record = { ...pages[page] };
      for (const prop of props) delete record[prop];
      return { ...pages, [page]: record };
    });
  }
}
