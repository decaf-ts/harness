/**
 * @module components/root-shell/slot
 * @description Slot marker directive of the root shell.
 */
import { Directive, ElementRef } from '@angular/core';

/** Attribute selectors accepted as root shell region slots. */
export const SHELL_SLOTS = ['top', 'actions', 'main', 'bottom', 'footer', 'right', 'absolute'] as const;

/** Slot name accepted by the root shell. */
export type ShellSlot = (typeof SHELL_SLOTS)[number];

/**
 * @description Marks a direct child of `app-root-shell` as content projected into one region.
 * @summary Matches the region attribute selectors; the slot name is read from the host
 * element's attributes so the shell can gate its region wrappers on projected content.
 * @class ShellSlotDirective
 * @memberOf module:components/root-shell/slot
 */
@Directive({
  selector: '[top],[actions],[main],[bottom],[footer],[right],[absolute]',
  standalone: true,
})
export class ShellSlotDirective {
  /** Slot attribute carried by the host element. */
  readonly slot: ShellSlot;

  constructor(element: ElementRef<HTMLElement>) {
    const host = element.nativeElement;
    this.slot = SHELL_SLOTS.find((slot) => host.hasAttribute(slot)) as ShellSlot;
  }
}
