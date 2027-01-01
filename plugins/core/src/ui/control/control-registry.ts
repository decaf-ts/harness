/**
 * @module harness-core/ui/control/control-registry
 * @description Browser registry of control UI form and action targets.
 * @summary A UI component registers its form or action once when it mounts and disposes the returned
 * registration when it unmounts. The control UI runtime enumerates these targets and fills, validates
 * and submits the registered forms and runs the registered actions through the real component and
 * service paths. Registering an id that already exists replaces that entry in place.
 */
/** Kind of a control UI form field; known values are suggested and custom widget names stay valid. */
export type ControlUiFieldType =
  | "text"
  | "number"
  | "boolean"
  | "select"
  | "textarea"
  | "date"
  | "email"
  | "password"
  | "hidden"
  | "checkbox"
  | "radio"
  | "file"
  | (string & {});

/** One selectable option of a control UI form field. */
export interface ControlUiFieldOption {
  readonly value: string;
  readonly label?: string;
  readonly disabled?: boolean;
}

/** Descriptor of one field exposed by a registered control UI form. */
export interface ControlUiFieldDescriptor {
  readonly name: string;
  readonly type: ControlUiFieldType;
  readonly label?: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly value?: unknown;
  readonly options?: readonly ControlUiFieldOption[];
  readonly placeholder?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly schema?: Readonly<Record<string, unknown>>;
}

/** Result of filling a registered control UI form: field names written, field errors and current values. */
export interface ControlUiFormFillResult {
  readonly filled?: readonly string[];
  readonly errors?: Readonly<Record<string, string>>;
  readonly values?: Readonly<Record<string, unknown>>;
}

/** A UI form registered for control enumeration, fill, validation and submit. */
export interface ControlUiFormTarget {
  readonly id: string;
  readonly title?: string;
  readonly description?: string;
  readonly pluginId?: string;
  readonly kind?: string;
  fields(): readonly ControlUiFieldDescriptor[];
  values?(): Record<string, unknown>;
  fill(
    values: Record<string, unknown>
  ): ControlUiFormFillResult | void | Promise<ControlUiFormFillResult | void>;
  validate?():
    | Record<string, string>
    | void
    | Promise<Record<string, string> | void>;
  submit?(values?: Record<string, unknown>): unknown | Promise<unknown>;
}

/** A UI action registered for control enumeration and triggering. */
export interface ControlUiActionTarget {
  readonly id: string;
  readonly title?: string;
  readonly description?: string;
  readonly pluginId?: string;
  readonly kind?: string;
  disabled?(): boolean;
  run(args?: Record<string, unknown>): unknown | Promise<unknown>;
}

/** Serializable snapshot of a registered control UI form target. */
export interface ControlUiFormDescriptor {
  readonly id: string;
  readonly title?: string;
  readonly description?: string;
  readonly pluginId?: string;
  readonly kind?: string;
  readonly fields: readonly ControlUiFieldDescriptor[];
  readonly values?: Record<string, unknown>;
}

/** Serializable snapshot of a registered control UI action target. */
export interface ControlUiActionDescriptor {
  readonly id: string;
  readonly title?: string;
  readonly description?: string;
  readonly pluginId?: string;
  readonly kind?: string;
  readonly disabled?: boolean;
}

/** Registered form targets in registration order. */
const forms: ControlUiFormTarget[] = [];
/** Registered action targets in registration order. */
const actions: ControlUiActionTarget[] = [];

/**
 * @description Register a form target under its id, replacing any existing target with that id.
 * @param {ControlUiFormTarget} target - form target to register.
 * @returns {function(): void} disposer that removes the target when it is still registered.
 */
export function registerControlForm(target: ControlUiFormTarget): () => void {
  const existing = forms.findIndex((entry) => entry.id === target.id);
  if (existing >= 0) forms.splice(existing, 1, target);
  else forms.push(target);
  return () => {
    const index = forms.indexOf(target);
    if (index >= 0) forms.splice(index, 1);
  };
}

/**
 * @description Register an action target under its id, replacing any existing target with that id.
 * @param {ControlUiActionTarget} target - action target to register.
 * @returns {function(): void} disposer that removes the target when it is still registered.
 */
export function registerControlAction(target: ControlUiActionTarget): () => void {
  const existing = actions.findIndex((entry) => entry.id === target.id);
  if (existing >= 0) actions.splice(existing, 1, target);
  else actions.push(target);
  return () => {
    const index = actions.indexOf(target);
    if (index >= 0) actions.splice(index, 1);
  };
}

/**
 * @description Snapshot the currently registered form targets.
 * @returns {readonly ControlUiFormTarget[]} copy of the registered form targets.
 */
export function controlFormEntries(): readonly ControlUiFormTarget[] {
  return [...forms];
}

/**
 * @description Snapshot the currently registered action targets.
 * @returns {readonly ControlUiActionTarget[]} copy of the registered action targets.
 */
export function controlActionEntries(): readonly ControlUiActionTarget[] {
  return [...actions];
}

/**
 * @description Build a serializable descriptor from a registered form target.
 * @param {ControlUiFormTarget} target - form target to describe.
 * @returns {ControlUiFormDescriptor} descriptor including its current fields and values.
 */
export function controlFormDescriptor(target: ControlUiFormTarget): ControlUiFormDescriptor {
  return {
    id: target.id,
    ...(target.title !== undefined ? { title: target.title } : {}),
    ...(target.description !== undefined ? { description: target.description } : {}),
    ...(target.pluginId !== undefined ? { pluginId: target.pluginId } : {}),
    ...(target.kind !== undefined ? { kind: target.kind } : {}),
    fields: target.fields(),
    ...(target.values ? { values: target.values() } : {}),
  };
}

/**
 * @description Build a serializable descriptor from a registered action target.
 * @param {ControlUiActionTarget} target - action target to describe.
 * @returns {ControlUiActionDescriptor} descriptor including its current disabled state.
 */
export function controlActionDescriptor(target: ControlUiActionTarget): ControlUiActionDescriptor {
  return {
    id: target.id,
    ...(target.title !== undefined ? { title: target.title } : {}),
    ...(target.description !== undefined ? { description: target.description } : {}),
    ...(target.pluginId !== undefined ? { pluginId: target.pluginId } : {}),
    ...(target.kind !== undefined ? { kind: target.kind } : {}),
    ...(target.disabled ? { disabled: target.disabled() } : {}),
  };
}
