/**
 * @module harness-voice/ui/helpers/focus
 * @description Keeps the keyboard where it was when an action replaces the button that was used.
 */

/** Once drawn again, focuses the first button of `root` if the focus was left on nothing. */
export function keepFocus(root: HTMLElement | null | undefined): void {
  setTimeout(() => {
    const document = root?.ownerDocument;
    if (document && document.activeElement === document.body) {
      root.querySelector<HTMLElement>("button:not([disabled])")?.focus();
    }
  });
}
