import { Component, Input } from "@angular/core";
import { DecafTranslatePipe, Dynamic } from "@decaf-ts/for-angular";

type UionFactory = (...args: unknown[]) => unknown;

/**
 * @description Clickable field surface used by the build-time plugin samples.
 * @summary The decaf form pipeline attaches the `@uion("handleClick", …)` factory
 * to each rendered field through its `events` input, but the stock CRUD field
 * never dispatches `handleClick` on a DOM click. This harness surface accepts
 * the same decorated `events` input and invokes the factory's handler on click,
 * so the sample exercises the existing decaf decorator event path end to end.
 * It is registered with `NgxRenderingEngine` via `@Dynamic`, which lets the
 * sample models select it with `@uielement("harness-sample-event-field", …)`.
 * @class SampleEventFieldComponent
 * @category Client
 */
@Dynamic()
@Component({
  selector: "harness-sample-event-field",
  standalone: true,
  imports: [DecafTranslatePipe],
  template: `
    <button
      type="button"
      class="harness-sample-event-field"
      [attr.aria-label]="label | translate"
      [attr.data-field]="name"
      (click)="handleClick($event)"
    >
      <span class="harness-sample-event-field__label">{{ label | translate }}</span>
      <span class="harness-sample-event-field__value">{{ value }}</span>
    </button>
  `,
  styles: [
    `
      .harness-sample-event-field {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
        width: 100%;
        padding: 0.5rem 0.75rem;
        border: 1px solid var(--dsw-alias-border-subtle, #d1d5db);
        border-radius: var(--dsw-alias-radius-sm, 0.375rem);
        background: var(--dsw-alias-surface-raised, #ffffff);
        color: var(--dsw-alias-label-primary, #111827);
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      .harness-sample-event-field:hover {
        border-color: var(--dsw-alias-border-primary, #2563eb);
      }
      .harness-sample-event-field:focus-visible {
        outline: 2px solid var(--dsw-alias-border-primary, #2563eb);
        outline-offset: 2px;
      }
      .harness-sample-event-field__label {
        font-size: 0.8125rem;
      }
      .harness-sample-event-field__value {
        font-size: 0.75rem;
        color: var(--dsw-alias-label-secondary, #6b7280);
      }
    `,
  ],
})
export class SampleEventFieldComponent {
  /** Field name assigned by the rendering engine. */
  @Input() name = "";

  /** Translatable label assigned by the `@uielement` metadata. */
  @Input() label = "";

  /** Current field value assigned by the rendering engine. */
  @Input() value: unknown = "";

  /** Decorated `@uion` event factories attached by the rendering engine. */
  @Input() events: Record<string, UionFactory | undefined> = {};

  /**
   * @description Dispatches the decorated `handleClick` handler for this field.
   * @summary `parseEvents` stores the `@uion` factory rather than its returned
   * handler, so calling the factory yields the concrete handler that updates the
   * sample trace. Event propagation is stopped so the click does not submit the
   * surrounding CRUD form.
   * @param {Event} event - the DOM click that triggered the handler.
   * @return {void}
   * @method
   */
  handleClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const factory = this.events?.["handleClick"];
    if (typeof factory !== "function") return;
    const produced = factory();
    const handler = typeof produced === "function" ? produced : factory;
    (handler as (instance: unknown) => void)(this);
  }
}
