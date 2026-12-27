/**
 * @module harness-ui/shell/harness-rail/harness-inner-aria.directive
 * @description Mirrors ARIA role and state attributes onto the focusable native control
 * inside a `@decaf-ts/for-angular` button or input host.
 * @summary `ngx-decaf-button` and `ngx-decaf-input` render their inner `<button>`/`<input>`
 * themselves and do not forward `role`, `aria-selected`, `aria-current`, combobox attributes
 * or `aria-label` from the host. This directive writes the caller-supplied attributes onto
 * the inner native control after each render, so screen readers announce the state on the
 * focused element. `null`/`undefined` values remove the attribute.
 */
import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';

/** ARIA attributes mirrored onto the focusable inner control. */
export type HarnessInnerAriaAttributes = Readonly<
  Record<string, string | boolean | null | undefined>
>;

/**
 * @description Writes ARIA role and state attributes onto the focusable native control
 * rendered inside a library button or input host.
 * @summary Attach to an `ngx-decaf-button` or `ngx-decaf-input` host and bind the
 * attributes that the library does not forward. The directive resolves the inner
 * `<button>`/`<input>` and applies the attributes after render; a `null` or `undefined`
 * value removes the attribute.
 *
 * @example
 * ```html
 * <ngx-decaf-button
 *   [harnessInnerAria]="{ 'aria-current': active ? 'page' : null }"
 * >Home</ngx-decaf-button>
 * ```
 *
 * @class HarnessInnerAriaDirective
 * @category HarnessUI
 */
@Directive({
  selector: '[harnessInnerAria]',
  standalone: true,
})
export class HarnessInnerAriaDirective {
  /** Attributes to write onto the inner control; `null` or `undefined` removes them. */
  readonly attributes = input<HarnessInnerAriaAttributes>({}, { alias: 'harnessInnerAria' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      const attributes = this.attributes();
      const control = this.host.nativeElement.querySelector<HTMLElement>('button, input, a');
      if (!control) {
        return;
      }
      for (const [name, value] of Object.entries(attributes)) {
        if (value === null || value === undefined) {
          control.removeAttribute(name);
        } else {
          control.setAttribute(name, String(value));
        }
      }
    });
  }
}
