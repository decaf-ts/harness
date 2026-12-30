/**
 * @module harness-remote/ui/helpers/switch
 * @description One shared position rule for the remote control switches.
 */
import { linkedSignal, type WritableSignal } from "@angular/core";

/** What a switch follows: the saved value and whether an attempt is running. */
export interface SwitchReading {
  readonly value: boolean;
  readonly busy: boolean;
}

/**
 * @description Position of a switch: the clicked one while its attempt runs, then the saved value
 * @param {function(): SwitchReading} reading - reads the saved value and whether an attempt is busy.
 * @return {WritableSignal<boolean>} the switch position signal.
 * @function switchPosition
 * @category Plugins
 */
export function switchPosition(reading: () => SwitchReading): WritableSignal<boolean> {
  return linkedSignal<SwitchReading, boolean>({
    source: reading,
    computation: ({ value, busy }, previous) => (busy && previous ? previous.value : value),
  });
}
