/**
 * @module harness-browser/backend/screencast/page-scripts
 * @description Expressions the view evaluates in the page for what a screencast does not draw: a
 * native select list, the cursor shape and the element selection.
 */

const MARK = "data-dcf-screencast-select";
const DESIGN = "window.__dcfDesign";

/** The single-select element at a point, marked for the answer, or null. */
export function selectAtExpression(x: number, y: number): string {
  return `(() => {
    const el = document.elementFromPoint(${JSON.stringify(x)}, ${JSON.stringify(y)});
    const select = el && el.closest ? el.closest('select') : null;
    if (!select || select.multiple || select.disabled) return null;
    document.querySelectorAll('[${MARK}]').forEach(other => other.removeAttribute('${MARK}'));
    select.setAttribute('${MARK}', '');
    const box = select.getBoundingClientRect();
    return {
      options: Array.from(select.options).map(o => ({ label: o.label, value: o.value, disabled: o.disabled })),
      selected: select.value,
      rect: { x: box.left, y: box.top, width: box.width, height: box.height },
    };
  })()`;
}

/** Set the marked select to `value` (only when it is one of its enabled options) and fire `input` then `change`. */
export function selectAnswerExpression(value: string): string {
  return `(() => {
    const select = document.querySelector('[${MARK}]');
    if (!select) return false;
    select.removeAttribute('${MARK}');
    const wanted = ${JSON.stringify(value)};
    if (!Array.from(select.options).some(o => o.value === wanted && !o.disabled)) return false;
    select.value = wanted;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`;
}

/** The CSS cursor of the element at a point. */
export function cursorAtExpression(x: number, y: number): string {
  return `(() => {
    const el = document.elementFromPoint(${JSON.stringify(x)}, ${JSON.stringify(y)});
    return el ? getComputedStyle(el).cursor : 'default';
  })()`;
}

/** Turns the page's design runtime to select mode; a page without the runtime stays as it is. */
export function inspectOnExpression(): string {
  return `${DESIGN}&&${DESIGN}.setMode('select')`;
}

/** Turns the runtime off and forgets its selection. */
export function inspectOffExpression(): string {
  return `${DESIGN}&&(${DESIGN}.setMode('off'),${DESIGN}.clearSelection())`;
}

/** The runtime's queued events as JSON text; a page without the runtime has none. */
export function inspectDrainExpression(): string {
  return `${DESIGN}?${DESIGN}.drain():'[]'`;
}

/**
 * Keeps an owned view on one page: what would open a window navigates the page instead. Runs in
 * every new document, before the page's own scripts.
 */
export const SINGLE_PAGE_SCRIPT = `(() => {
  window.open = (url) => { if (url !== undefined) window.location.href = String(url); return null; };
  const stay = (event) => {
    const anchor = event.target && event.target.closest ? event.target.closest('a[href],area[href]') : null;
    if (!anchor) return;
    anchor.setAttribute('target', '_self');
    if (!(event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1)) return;
    event.preventDefault();
    window.location.href = anchor.href;
  };
  document.addEventListener('click', stay, true);
  document.addEventListener('auxclick', stay, true);
})()`;
