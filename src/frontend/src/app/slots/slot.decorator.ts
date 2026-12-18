/**
 * @module app/slots/slot.decorator
 * @description `@slot` property decorator of page models.
 * @summary Marks a page model property as the content of a shell region. With no argument the slot
 * name is the property name (`left` -> slot `left`); an explicit name overrides it. The decorator only
 * records `property -> slot`; register the entries in the slot registry when the page mounts.
 * `@slotComponent(Component)` binds the same property to the component mounted into that slot.
 */

/** Slot names recorded per model constructor: `{ property: slotName }`. */
const MODEL_SLOTS = new WeakMap<object, Record<string, string>>();

/** Components recorded per model constructor: `{ property: ComponentType }`. */
const MODEL_SLOT_COMPONENTS = new WeakMap<object, Record<string, unknown>>();

/** Extra slot entries recorded per model constructor. */
const MODEL_SLOT_CONTRIBUTIONS = new WeakMap<object, SlotContribution[]>();

/**
 * @description Additional entry a page model contributes to a shell region.
 * @summary Same region vocabulary as `@slot()` (`right` maps to `shell.sidebarRight`); the
 * fields mirror `SlotRegistration` so the registry receives the entry unchanged.
 */
export interface SlotContribution {
  slot: string;
  component: unknown;
  id: string;
  order?: number;
  label?: string;
  registrant?: string;
}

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

/**
 * @description Binds a page model slot property to the component mounted into that slot.
 * @summary Companion to `@slot()`: records the component class that `PageSlotsService` registers into
 * the matching shell region (or publishes through the menu for `left`). Keeps the component import
 * alive without making it a field of the rendered page.
 * @param {unknown} component - Standalone Angular component class for the slot.
 * @returns {PropertyDecorator} The property decorator.
 */
export function slotComponent(component: unknown): PropertyDecorator {
  return (target, propertyKey) => {
    const key = String(propertyKey);
    const owner = (target as { constructor: object }).constructor;
    MODEL_SLOT_COMPONENTS.set(owner, { ...(MODEL_SLOT_COMPONENTS.get(owner) ?? {}), [key]: component });
  };
}

/**
 * @description Declares extra slot entries mounted while the page is active.
 * @summary Companion to `@slot()` for contributions that do not replace a page part (for
 * example a plugin panel beside an inspector). `PageSlotsService` registers each entry and
 * disposes it when the page leaves.
 * @param {...SlotContribution} contributions - Entries to register on page mount.
 * @returns {PropertyDecorator} The property decorator.
 */
export function slotContribution(...contributions: SlotContribution[]): PropertyDecorator {
  return (target) => {
    const owner = (target as { constructor: object }).constructor;
    MODEL_SLOT_CONTRIBUTIONS.set(owner, [...(MODEL_SLOT_CONTRIBUTIONS.get(owner) ?? []), ...contributions]);
  };
}

/**
 * @description Reads the extra slot entries recorded on a page model class, including its bases.
 * @param {object} model - Model constructor.
 * @returns {readonly SlotContribution[]} Entries in declaration order; empty when none.
 */
export function getModelSlotContributions(model: object): readonly SlotContribution[] {
  const chain: object[] = [];
  for (let current: object | null = model; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    chain.unshift(current);
  }
  return chain.reduce<SlotContribution[]>((all, ctor) => [...all, ...(MODEL_SLOT_CONTRIBUTIONS.get(ctor) ?? [])], []);
}

/**
 * @description Reads the slot components recorded on a page model class, including its base classes.
 * @param {object} model - Model constructor.
 * @returns {Record<string, unknown>} `property -> component` map; empty when none.
 */
export function getModelSlotComponents(model: object): Readonly<Record<string, unknown>> {
  const chain: object[] = [];
  for (let current: object | null = model; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    chain.unshift(current);
  }
  return chain.reduce<Record<string, unknown>>(
    (all, ctor) => ({ ...all, ...(MODEL_SLOT_COMPONENTS.get(ctor) ?? {}) }),
    {}
  );
}
