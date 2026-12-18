/**
 * @module app/slots/slot.decorator
 * @description `@slot` property decorator of page models.
 * @summary Marks a page model property as the content of a shell region. With no argument the slot
 * name is the property name (`left` -> slot `left`); an explicit name overrides it. The decorator only
 * records `property -> slot`; registering the entries in the slot registry is done when the page mounts.
 */

/** Slot names recorded per model constructor: `{ property: slotName }`. */
const MODEL_SLOTS = new WeakMap<object, Record<string, string>>();

/**
 * @description Binds a page model property to a shell slot.
 * @param {string} [name] - Slot name; defaults to the decorated property name.
 * @returns {PropertyDecorator} The property decorator.
 */
export function slot(name?: string): PropertyDecorator {
  return (target, propertyKey) => {
    const key = String(propertyKey);
    const owner = (target as { constructor: object }).constructor;
    MODEL_SLOTS.set(owner, { ...(MODEL_SLOTS.get(owner) ?? {}), [key]: name ?? key });
  };
}

/**
 * @description Reads the slot names recorded on a page model class, including its base classes.
 * @summary A subclass inherits the slots of its bases; a slot redeclared on the subclass wins.
 * @param {object} model - Model constructor.
 * @returns {Record<string, string>} `property -> slot` map; empty when none.
 */
export function getModelSlots(model: object): Readonly<Record<string, string>> {
  const chain: object[] = [];
  for (let current: object | null = model; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    chain.unshift(current);
  }
  return chain.reduce<Record<string, string>>((all, ctor) => ({ ...all, ...(MODEL_SLOTS.get(ctor) ?? {}) }), {});
}
