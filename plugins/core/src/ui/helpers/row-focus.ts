/**
 * @module harness-core/ui/helpers/row-focus
 * @description Where the focus goes when the confirmation of a row delete closes.
 */
import { afterNextRender, type Injector } from "@angular/core";

/**
 * @description Puts the focus back on the list once it is drawn again
 * @summary The trash at the place of the row: the same one after a cancel, the one of the next row after a delete,
 * else the nearest before it that can be pressed, and the search field when no row is left.
 * @param {Injector} injector - injector of the list.
 * @param {HTMLElement} list - element that holds the rows.
 * @param {string} testId - `data-testid` of the delete buttons.
 * @param {number} index - place of the row the dialog was opened from.
 * @param {function(): (HTMLElement | null)} search - the search field of the list.
 * @function focusAfterDelete
 */
export function focusAfterDelete(
  injector: Injector,
  list: HTMLElement,
  testId: string,
  index: number,
  search: () => HTMLElement | null
): void {
  afterNextRender(
    () => {
      const buttons = [...list.querySelectorAll<HTMLButtonElement>(`[data-testid="${testId}"] button`)];
      const nearest = [...buttons.slice(index), ...buttons.slice(0, index).reverse()].find((button) => !button.disabled);
      (nearest ?? search())?.focus();
    },
    { injector }
  );
}
