/**
 * @module app/utils/confirm-modal
 * @description Keyboard behaviour of every confirmation modal of the application.
 */

/** Class the library puts on its confirmation modals (`presentModalConfirm`). */
const CONFIRM = 'dcf-modal-confirm';

/** How many focused elements are remembered: the asker may be a menu row that is gone. */
const HISTORY = 8;

/**
 * Makes a confirmation modal close with Escape, with the role `cancel`, and, once it is closed,
 * gives the focus back to the element that asked. Neither the library nor Ionic does either on the
 * web: the modal has no option for Escape and the focus is left on the body.
 *
 * @param {Document} document - Document the modals are presented in.
 * @returns {() => void} Removes the listeners.
 */
export function installConfirmModalFocus(document: Document): () => void {
  const focused: HTMLElement[] = [];
  const askers = new WeakMap<EventTarget, HTMLElement[]>();
  const confirmation = (event: Event): HTMLElement | undefined => {
    const element = event.target as HTMLElement | null;
    return element?.classList?.contains(CONFIRM) ? element : undefined;
  };
  const remember = (event: Event): void => {
    const target = event.target as HTMLElement;
    if (target.closest?.('ion-modal')) return;
    focused.push(target);
    if (focused.length > HISTORY) focused.shift();
  };
  const present = (event: Event): void => {
    const modal = confirmation(event);
    if (!modal) return;
    askers.set(modal, [...focused]);
  };
  const escape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const open = document.querySelectorAll<HTMLElement & { dismiss?: (data: unknown, role: string) => unknown }>(
      `ion-modal.${CONFIRM}:not(.overlay-hidden)`
    );
    const top = open[open.length - 1];
    if (!top?.dismiss) return;
    // The question is on top: nothing under it closes with the same key.
    event.preventDefault();
    event.stopPropagation();
    void top.dismiss(undefined, 'cancel');
  };
  const dismissed = (event: Event): void => {
    const modal = confirmation(event);
    const history = modal && askers.get(modal);
    if (!modal || !history) return;
    const active = document.activeElement;
    // Somewhere else on the page means the user, or the caller, already moved it.
    if (active && active !== document.body && !modal.contains(active)) return;
    [...history].reverse().find((element) => element.isConnected)?.focus();
  };
  document.addEventListener('keydown', escape, true);
  document.addEventListener('focusin', remember);
  document.addEventListener('ionModalWillPresent', present);
  document.addEventListener('ionModalDidDismiss', dismissed);
  return () => {
    document.removeEventListener('keydown', escape, true);
    document.removeEventListener('focusin', remember);
    document.removeEventListener('ionModalWillPresent', present);
    document.removeEventListener('ionModalDidDismiss', dismissed);
  };
}
