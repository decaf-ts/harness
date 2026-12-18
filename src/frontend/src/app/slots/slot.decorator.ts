/**
 * @module app/slots/slot.decorator
 * @description `@uislot` property decorator of page models.
 * @summary One decorator binds a page model property to the component that a shell region mounts while
 * the page is active: `@uislot(Component, slot?, props?, options?)`. The slot defaults to the property name
 * (`top`, `left`, `right`, `bottom`, `footer`); `props` are forwarded to the component as inputs; `options`
 * carry the registry entry fields a list slot needs (`id`, `order`, `label`, `registrant`). The decorator
 * only records metadata: it never touches the engine's ui metadata, so the page renderer ignores these
 * parts and `PageSlotsService` is the only reader. Stack several on one property to fill a list slot.
 */

/** Registry entry fields that a list slot may need. */
export interface UiSlotOptions {
  id?: string;
  order?: number;
  label?: string;
  registrant?: string;
}

/** One recorded `@uislot` declaration. */
export interface UiSlotEntry extends UiSlotOptions {
  /** Decorated model property. */
  property: string;
  /** Slot name (defaults to the property name). */
  slot: string;
  /** Standalone Angular component class mounted into the slot. */
  component: unknown;
  /** Inputs forwarded to the component. */
  props?: Readonly<Record<string, unknown>>;
}

/** Declarations recorded per model constructor, in declaration order. */
const MODEL_UI_SLOTS = new WeakMap<object, UiSlotEntry[]>();

/**
 * @description Binds a page model property to the component mounted into a shell slot.
 * @param {unknown} component - Standalone Angular component class for the slot.
 * @param {string} [slot] - Slot name; defaults to the decorated property name.
 * @param {Record<string, unknown>} [props] - Inputs forwarded to the component.
 * @param {UiSlotOptions} [options] - Registry entry id, order, label and registrant.
 * @returns {PropertyDecorator} The property decorator.
 */
export function uislot(
  component: unknown,
  slot?: string,
  props?: Readonly<Record<string, unknown>>,
  options?: UiSlotOptions
): PropertyDecorator {
  return (target, propertyKey) => {
    const property = String(propertyKey);
    const owner = (target as { constructor: object }).constructor;
    const entry: UiSlotEntry = {
      property,
      slot: slot ?? property,
      component,
      ...(props ? { props } : {}),
      ...(options ?? {}),
    };
    MODEL_UI_SLOTS.set(owner, [...(MODEL_UI_SLOTS.get(owner) ?? []), entry]);
  };
}

/**
 * @description Reads the `@uislot` declarations of a page model class, including its base classes.
 * @param {object} model - Model constructor.
 * @returns {readonly UiSlotEntry[]} Entries in declaration order; empty when none.
 */
export function getModelUiSlots(model: object): readonly UiSlotEntry[] {
  const chain: object[] = [];
  for (let current: object | null = model; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    chain.unshift(current);
  }
  return chain.reduce<UiSlotEntry[]>((all, ctor) => [...all, ...(MODEL_UI_SLOTS.get(ctor) ?? [])], []);
}
