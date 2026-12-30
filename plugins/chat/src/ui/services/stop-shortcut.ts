/**
 * @module harness-chat/ui/services/stop-shortcut
 * @description Escape twice stops the turn of the conversation that has the focus.
 */
import { DestroyRef, inject } from "@angular/core";

/** Longest time between the two presses. */
export const STOP_SHORTCUT_MS = 500;

/** Places where Escape has another meaning. */
const OWN_ESCAPE = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [inert], iframe, .xterm';

/**
 * @description Listens for the two presses inside one chat
 * @summary Both have to come from inside the chat, with the same turn running. A press that closed something
 * else, or that repeats, composes text or has a modifier, does not count. Call it in an injection context.
 * @param {HTMLElement} root - element of the chat.
 * @param {Function} turn - what names the running turn, `null` while there is nothing to stop.
 * @param {Function} stop - stops it.
 * @return {void}
 * @function stopOnDoubleEscape
 */
export function stopOnDoubleEscape(root: HTMLElement, turn: () => string | null, stop: () => void): void {
  let first: { turn: string; at: number } | null = null;
  const onKeydown = (event: KeyboardEvent): void => {
    const pressed = first;
    first = null;
    const running = turn();
    if (
      event.key !== "Escape" ||
      event.repeat ||
      event.isComposing ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      event.metaKey ||
      running === null ||
      (event.target as Element | null)?.closest?.(OWN_ESCAPE)
    ) {
      return;
    }
    if (pressed?.turn === running && event.timeStamp - pressed.at <= STOP_SHORTCUT_MS) {
      event.preventDefault();
      stop();
      return;
    }
    first = { turn: running, at: event.timeStamp };
  };
  root.addEventListener("keydown", onKeydown);
  inject(DestroyRef).onDestroy(() => root.removeEventListener("keydown", onKeydown));
}
