/**
 * @module app/services/control-ui.runtime
 * @description Browser runtime behind the control UI operations.
 * @summary Enumerates live UI targets (panels, Angular routes, registered and DOM forms and actions)
 * and fills, validates, submits or triggers them through the real registered component targets or
 * through the DOM controls of the page. Registered targets are preferred over DOM elements with the
 * same id.
 */
import {
  controlActionDescriptor,
  controlActionEntries,
  controlFormDescriptor,
  controlFormEntries,
  type ControlUiFieldDescriptor,
  type ControlUiFormDescriptor,
  type ControlUiFormFillResult,
} from "@decaf-ts/harness-core/ui/common";
import {
  isProtectedSettingKey,
  protectedSettingKeyPaths,
  stripProtectedSettings,
} from "@decaf-ts/harness/shared";
import { uiError } from "./control-ui.handlers";

/** HTML control elements that can hold a form field value. */
type FieldControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Right-panel entry shape exposed to the target listing. */
interface PanelEntryLike {
  readonly id: string;
  readonly labelKey?: string;
  readonly descriptionKey?: string;
  readonly icon?: string;
  readonly order?: number;
  readonly pluginId?: string;
}

/** Angular route shape read by the route target collector. */
interface RouteLike {
  readonly path?: string;
  readonly title?: unknown;
  readonly data?: Record<string, unknown>;
  readonly children?: readonly unknown[];
}

/** Input types that are buttons rather than form fields. */
const NON_FIELD_INPUT_TYPES = new Set(["submit", "button", "reset", "image"]);

/** Field types whose values are never returned to the control UI bridge. */
const SECRET_FIELD_TYPES = new Set(["password", "hidden"]);

/** Whether a field descriptor carries a secret value. */
function isSecretField(field: ControlUiFieldDescriptor): boolean {
  return SECRET_FIELD_TYPES.has(String(field.type).toLowerCase());
}

/** Fail closed when a control payload or target id names a protected setting field or key. */
function rejectProtectedPayload(
  target: "form" | "action",
  id: string,
  payload?: Record<string, unknown>
): void {
  const paths = [
    ...(isProtectedSettingKey(id) ? [id] : []),
    ...(payload ? protectedSettingKeyPaths(payload) : []),
  ];
  if (paths.length === 0) return;
  const keys = [...new Set(paths)].slice(0, 20);
  throw uiError(
    "POLICY_DENIED",
    `protected setting fields cannot be changed through control: ${keys.join(", ")}`,
    {
      ...(target === "form" ? { form: id } : { action: id }),
      reasonCode: "PROTECTED_SETTING",
      protectedKeys: keys,
    }
  );
}

/** Names of the non-protected secret fields of a registered target. */
function secretFieldNames(fields: readonly ControlUiFieldDescriptor[]): Set<string> {
  return new Set(
    fields
      .filter((field) => !isProtectedSettingKey(field.name) && isSecretField(field))
      .map((field) => field.name)
  );
}

/** Copy of form values without protected keys or values of secret fields. */
function sanitizeValues(
  values: Readonly<Record<string, unknown>>,
  secretNames: ReadonlySet<string> = new Set()
): Record<string, unknown> {
  const clean = stripProtectedSettings(values) as Record<string, unknown>;
  for (const name of secretNames) delete clean[name];
  return clean;
}

/** Copy of a registered form descriptor without protected fields or secret values. */
function sanitizeFormDescriptor(
  descriptor: ControlUiFormDescriptor
): ControlUiFormDescriptor {
  const fields: ControlUiFieldDescriptor[] = [];
  for (const field of descriptor.fields) {
    if (isProtectedSettingKey(field.name)) continue;
    if (isSecretField(field)) {
      const safe = { ...field } as Record<string, unknown>;
      delete safe["value"];
      fields.push(safe as unknown as ControlUiFieldDescriptor);
      continue;
    }
    fields.push({ ...field });
  }
  const secretNames = new Set(fields.filter(isSecretField).map((field) => field.name));
  if (descriptor.values === undefined) {
    return { ...descriptor, fields };
  }
  return { ...descriptor, fields, values: sanitizeValues(descriptor.values, secretNames) };
}

/** Whether the element is a form field control rather than a button input. */
function isFieldControl(element: Element): element is FieldControl {
  const tag = element.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag !== "input") return false;
  const type = (element as HTMLInputElement).type.toLowerCase();
  return !NON_FIELD_INPUT_TYPES.has(type);
}

/** Normalized field type of an HTML form control. */
function fieldKind(element: FieldControl): string {
  const tag = element.tagName.toLowerCase();
  if (tag === "select") return "select";
  if (tag === "textarea") return "textarea";
  const type = (element as HTMLInputElement).type.toLowerCase();
  return type || "text";
}

/** Best available label of a DOM field: aria-label, label text, placeholder or the field name. */
function fieldLabel(form: HTMLFormElement, element: FieldControl, name: string): string | undefined {
  const aria = element.getAttribute("aria-label");
  if (aria && aria.trim()) return aria.trim();
  if (element.id) {
    const labels = Array.from(form.querySelectorAll("label"));
    const match = labels.find((label) => label.getAttribute("for") === element.id);
    const text = match?.textContent?.trim();
    if (text) return text;
  }
  const wrapping = element.closest("label")?.textContent?.trim();
  if (wrapping) return wrapping;
  const placeholder = element.getAttribute("placeholder")?.trim();
  return placeholder || name;
}

/** Minimal JSON schema of a DOM field, including number bounds when present. */
function fieldSchema(element: FieldControl, kind: string, required: boolean): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    type:
      kind === "number"
        ? "number"
        : kind === "checkbox" || kind === "radio"
          ? "boolean"
          : kind === "select"
            ? "string"
            : "string",
  };
  if (required) schema["required"] = true;
  if (kind === "number") {
    const min = element.getAttribute("min");
    const max = element.getAttribute("max");
    if (min !== null && Number.isFinite(Number(min))) schema["minimum"] = Number(min);
    if (max !== null && Number.isFinite(Number(max))) schema["maximum"] = Number(max);
  }
  return schema;
}

/** Build a control UI field descriptor from one DOM form control. */
function domFieldDescriptor(
  form: HTMLFormElement,
  element: FieldControl
): ControlUiFieldDescriptor | undefined {
  const name = element.getAttribute("name") || element.id;
  if (!name || isProtectedSettingKey(name)) return undefined;
  const kind = fieldKind(element);
  const required = element.required || element.getAttribute("aria-required") === "true";
  const label = fieldLabel(form, element, name);
  const base = {
    name,
    type: kind,
    ...(label ? { label } : {}),
    ...(required ? { required: true } : {}),
    ...(element.disabled ? { disabled: true } : {}),
    ...("readOnly" in element && element.readOnly ? { readOnly: true } : {}),
    ...(element.getAttribute("placeholder")
      ? { placeholder: element.getAttribute("placeholder") ?? undefined }
      : {}),
    schema: fieldSchema(element, kind, required),
  };
  if (kind === "password" || kind === "hidden") return base;
  if (kind === "checkbox" || kind === "radio") {
    const input = element as HTMLInputElement;
    return {
      ...base,
      value: kind === "radio" ? input.value : input.checked,
    };
  }
  if (kind === "select") {
    const select = element as HTMLSelectElement;
    return {
      ...base,
      value: select.value,
      options: Array.from(select.options).map((option) => ({
        value: option.value,
        ...(option.textContent?.trim() ? { label: option.textContent.trim() } : {}),
        ...(option.disabled ? { disabled: true } : {}),
      })),
    };
  }
  const input = element as HTMLInputElement;
  return {
    ...base,
    value: element.value,
    ...(kind === "number"
      ? {
          ...(input.min && Number.isFinite(Number(input.min)) ? { min: Number(input.min) } : {}),
          ...(input.max && Number.isFinite(Number(input.max)) ? { max: Number(input.max) } : {}),
          ...(input.step && Number.isFinite(Number(input.step)) ? { step: Number(input.step) } : {}),
        }
      : {}),
  };
}

/** Enumerate the field descriptors of a DOM form, one per distinct field name. */
function domFormFields(form: HTMLFormElement): ControlUiFieldDescriptor[] {
  const fields: ControlUiFieldDescriptor[] = [];
  const seen = new Set<string>();
  for (const element of Array.from(form.elements)) {
    if (!isFieldControl(element)) continue;
    const descriptor = domFieldDescriptor(form, element);
    if (!descriptor || seen.has(descriptor.name)) continue;
    seen.add(descriptor.name);
    fields.push(descriptor);
  }
  return fields;
}

/** Resolve a DOM form id from `data-control-form`, `id`, `name` or its index. */
function domFormId(form: HTMLFormElement, index: number): string {
  return (
    form.getAttribute("data-control-form") ||
    form.id ||
    form.getAttribute("name") ||
    `form-${index}`
  );
}

/** All DOM forms currently in the document. */
function domForms(): HTMLFormElement[] {
  if (typeof document === "undefined") return [];
  return Array.from(document.querySelectorAll("form"));
}

/** Find a DOM form by its resolved control id. */
function findDomForm(id: string): HTMLFormElement | undefined {
  return domForms().find((form, index) => domFormId(form, index) === id);
}

/** Find a field control inside a DOM form by `name` or `id`. */
function findControl(form: HTMLFormElement, name: string): FieldControl | undefined {
  const matches = Array.from(form.elements)
    .filter(isFieldControl)
    .filter((element) => element.getAttribute("name") === name || element.id === name);
  return matches[0];
}

/** Set a DOM property through its native prototype setter when one exists. */
function nativeSet(element: HTMLElement, property: string, value: unknown): void {
  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), property);
  if (descriptor?.set) descriptor.set.call(element, value);
  else (element as unknown as Record<string, unknown>)[property] = value;
}

/** Dispatch a bubbling `input` or `change` event on an element. */
function dispatch(element: HTMLElement, type: "input" | "change"): void {
  element.dispatchEvent(new Event(type, { bubbles: true }));
}

/** Write a value into a DOM field, including checkbox, radio, select and multi-select handling. */
function setControlValue(form: HTMLFormElement, element: FieldControl, value: unknown): void {
  const kind = fieldKind(element);
  if (kind === "checkbox") {
    const input = element as HTMLInputElement;
    const desired =
      typeof value === "boolean"
        ? value
        : value === 1 || value === "1" || value === "true" || value === "on";
    nativeSet(input, "checked", desired);
    dispatch(input, "input");
    dispatch(input, "change");
    return;
  }
  if (kind === "radio") {
    const input = element as HTMLInputElement;
    const name = input.getAttribute("name");
    if (name) {
      const group = Array.from(form.elements)
        .filter(
          (candidate): candidate is HTMLInputElement =>
            candidate instanceof HTMLInputElement &&
            candidate.type === "radio" &&
            candidate.getAttribute("name") === name
        );
      const desired = typeof value === "boolean" ? (value ? input.value : "") : String(value);
      for (const radio of group) {
        const checked = radio.value === desired;
        nativeSet(radio, "checked", checked);
        if (checked) {
          dispatch(radio, "input");
          dispatch(radio, "change");
        }
      }
    } else {
      const checked = typeof value === "boolean" ? value : value === input.value;
      nativeSet(input, "checked", checked);
      dispatch(input, "input");
      dispatch(input, "change");
    }
    return;
  }
  if (kind === "select") {
    const select = element as HTMLSelectElement;
    if (select.multiple && Array.isArray(value)) {
      const wanted = new Set(value.map((entry) => String(entry)));
      for (const option of Array.from(select.options)) {
        option.selected = wanted.has(option.value);
      }
    } else {
      nativeSet(select, "value", value === null || value === undefined ? "" : String(value));
    }
    dispatch(select, "input");
    dispatch(select, "change");
    return;
  }
  nativeSet(element, "value", value === null || value === undefined ? "" : String(value));
  dispatch(element, "input");
  dispatch(element, "change");
}

/** Collect the HTML constraint-validation errors of enabled DOM fields. */
function domValidationErrors(form: HTMLFormElement): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const element of Array.from(form.elements)) {
    if (!isFieldControl(element) || element.disabled) continue;
    if (element.checkValidity()) continue;
    const name = element.getAttribute("name") || element.id || "field";
    errors[name] = element.validationMessage || "invalid value";
  }
  return errors;
}

/** Normalize a registered or DOM fill outcome into the `ui.form.fill` result shape. */
function normalizeFillResult(
  form: string,
  values: Record<string, unknown>,
  outcome?: ControlUiFormFillResult
): Record<string, unknown> {
  const errors = Object.fromEntries(
    Object.entries(outcome?.errors ?? {}).filter(([key]) => !isProtectedSettingKey(key))
  );
  const valid = Object.keys(errors).length === 0;
  const filled = [...(outcome?.filled ?? Object.keys(values))].filter(
    (name) => !isProtectedSettingKey(String(name))
  );
  return {
    form,
    filled,
    valid,
    ...(valid ? {} : { errors }),
    ...(outcome?.values !== undefined ? { values: outcome.values } : {}),
  };
}

/** Recursively collect Angular route targets from a route configuration. */
function collectRouteTargets(
  config: readonly unknown[] | undefined,
  parent = "/",
  out: Record<string, unknown>[] = [],
  seen = new Set<string>()
): Record<string, unknown>[] {
  if (!Array.isArray(config)) return out;
  for (const raw of config) {
    if (!raw || typeof raw !== "object") continue;
    const route = raw as RouteLike;
    const segment = typeof route.path === "string" ? route.path.trim() : "";
    if (segment === "**") continue;
    const base = parent === "/" ? "" : parent.replace(/\/+$/u, "");
    const full =
      segment === ""
        ? parent || "/"
        : segment.startsWith("/")
          ? segment.replace(/\/+$/u, "") || "/"
          : `${base}/${segment}`.replace(/\/+/gu, "/");
    if (!seen.has(full)) {
      seen.add(full);
      const data = route.data ?? {};
      const title =
        typeof route.title === "string"
          ? route.title
          : typeof data["title"] === "string"
            ? (data["title"] as string)
            : typeof data["breadcrumb"] === "string"
              ? (data["breadcrumb"] as string)
              : undefined;
      out.push({
        route: full,
        path: full === "/" ? "" : full.replace(/^\//u, ""),
        kind: "route",
        ...(title ? { title } : {}),
      });
    }
    if (Array.isArray(route.children)) {
      collectRouteTargets(route.children, full, out, seen);
    }
  }
  return out;
}

/** Collect DOM form targets not already supplied by the form registry. */
function collectDomFormTargets(excludeIds: Set<string>): Record<string, unknown>[] {
  const forms: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  domForms().forEach((form, index) => {
    const id = domFormId(form, index);
    if (!id || excludeIds.has(id) || seen.has(id)) return;
    seen.add(id);
    const title =
      form.getAttribute("aria-label") ||
      form.getAttribute("data-control-title") ||
      form.getAttribute("title") ||
      undefined;
    const pluginId = form.getAttribute("data-control-plugin") || undefined;
    forms.push({
      id,
      ...(title ? { title } : {}),
      ...(pluginId ? { pluginId } : {}),
      kind: "form",
      source: "dom",
      fields: domFormFields(form),
    });
  });
  return forms;
}

/** Collect DOM elements that expose a control action id. */
function domActionElements(): HTMLElement[] {
  if (typeof document === "undefined") return [];
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-control-action], button[data-testid], [role="button"][data-testid], a[data-control-action]'
    )
  );
}

/** Read the control action id of a DOM element from `data-control-action` or `data-testid`. */
function actionElementId(element: HTMLElement): string {
  return (
    element.getAttribute("data-control-action") ||
    element.getAttribute("data-testid") ||
    ""
  ).trim();
}

/** Whether a DOM action element is disabled by attribute or ARIA state. */
function actionElementDisabled(element: HTMLElement): boolean {
  return (
    (element as HTMLButtonElement).disabled === true ||
    element.getAttribute("aria-disabled") === "true"
  );
}

/** Collect DOM action targets not already supplied by the action registry. */
function collectDomActionTargets(excludeIds: Set<string>): Record<string, unknown>[] {
  const actions: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const element of domActionElements()) {
    const id = actionElementId(element);
    if (!id || excludeIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    const title =
      element.getAttribute("aria-label") ||
      element.getAttribute("title") ||
      element.textContent?.trim() ||
      undefined;
    actions.push({
      id,
      kind: "button",
      source: "dom",
      ...(title ? { title } : {}),
      ...(actionElementDisabled(element) ? { disabled: true } : {}),
    });
  }
  return actions;
}

/** Field names declared by a registered form target. */
function fieldNames(target: {
  fields(): readonly ControlUiFieldDescriptor[];
}): Set<string> {
  return new Set(
    target
      .fields()
      .filter((field) => !isProtectedSettingKey(field.name))
      .map((field) => field.name)
  );
}

/** Split submitted values into accepted fields and errors for unknown field names. */
function validateRegisteredValues(
  allowed: Set<string>,
  values: Record<string, unknown>
): { accepted: Record<string, unknown>; errors: Record<string, string> } {
  const accepted: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (allowed.size > 0 && !allowed.has(key)) errors[key] = "field was not found";
    else accepted[key] = value;
  }
  return { accepted, errors };
}

/**
 * @description Enumerate the live browser UI targets.
 * @param {{ panelEntries?: readonly PanelEntryLike[], routerConfig?: readonly unknown[], routerUrl?: string }} [options] - panel entries and Angular router configuration.
 * @returns {object} grouped target descriptors: `panels`, `routes`, `forms` and `actions`.
 */
export function listBrowserTargets(options: {
  panelEntries?: readonly PanelEntryLike[];
  routerConfig?: readonly unknown[];
  routerUrl?: string;
} = {}): {
  panels: Record<string, unknown>[];
  routes: Record<string, unknown>[];
  forms: Record<string, unknown>[];
  actions: Record<string, unknown>[];
} {
  const panels = (options.panelEntries ?? []).map((entry) => ({
    id: entry.id,
    kind: "panel",
    ...(entry.labelKey ? { labelKey: entry.labelKey } : {}),
    ...(entry.descriptionKey ? { descriptionKey: entry.descriptionKey } : {}),
    ...(entry.icon ? { icon: entry.icon } : {}),
    ...(entry.order !== undefined ? { order: entry.order } : {}),
    ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
  }));
  const routes = collectRouteTargets(options.routerConfig);
  const registeredForms = controlFormEntries();
  const registeredFormIds = new Set(registeredForms.map((target) => target.id));
  const forms = [
    ...registeredForms.map((target) => ({
      ...sanitizeFormDescriptor(controlFormDescriptor(target)),
      source: "registry",
    })),
    ...collectDomFormTargets(registeredFormIds),
  ];
  const registeredActions = controlActionEntries();
  const registeredActionIds = new Set(registeredActions.map((target) => target.id));
  const actions = [
    ...registeredActions.map((target) => ({
      ...controlActionDescriptor(target),
      source: "registry",
    })),
    ...collectDomActionTargets(registeredActionIds),
  ];
  return { panels, routes, forms, actions };
}

/**
 * @description Fill a registered or DOM form with the supplied values.
 * @summary A registered target receives only its known fields through its `fill` method; a DOM form
 * sets field values with native input/change events and adds HTML constraint-validation errors.
 * @param {string} formId - id of the registered form or DOM form.
 * @param {Record<string, unknown>} values - field values keyed by field name.
 * @returns {Promise<Record<string, unknown>>} normalized result with `form`, `filled`, `valid`, optional `errors` and `values`.
 */
export async function fillBrowserForm(
  formId: string,
  values: Record<string, unknown>
): Promise<Record<string, unknown>> {
  rejectProtectedPayload("form", formId, values);
  const target = controlFormEntries().find((entry) => entry.id === formId);
  if (target) {
    const visibleFields = target
      .fields()
      .filter((field) => !isProtectedSettingKey(field.name));
    const { accepted, errors } = validateRegisteredValues(fieldNames(target), values);
    let outcome: ControlUiFormFillResult | void = undefined;
    if (Object.keys(accepted).length > 0) {
      outcome = await target.fill(accepted);
    }
    const result = outcome && typeof outcome === "object" ? outcome : undefined;
    const mergedErrors = { ...errors, ...(result?.errors ?? {}) };
    const mergedValuesRaw = result?.values ?? target.values?.();
    const mergedValues =
      mergedValuesRaw !== undefined
        ? sanitizeValues(mergedValuesRaw, secretFieldNames(visibleFields))
        : undefined;
    return normalizeFillResult(formId, accepted, {
      filled: result?.filled ?? Object.keys(accepted),
      errors: mergedErrors,
      ...(mergedValues !== undefined ? { values: mergedValues } : {}),
    });
  }
  const form = findDomForm(formId);
  if (!form) throw uiError("NOT_FOUND", "form was not found", { form: formId });
  const filled: string[] = [];
  const errors: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const control = findControl(form, key);
    if (!control) {
      errors[key] = "field was not found";
      continue;
    }
    try {
      setControlValue(form, control, value);
      filled.push(key);
    } catch (error) {
      errors[key] = error instanceof Error ? error.message : String(error);
    }
  }
  Object.assign(errors, domValidationErrors(form));
  return normalizeFillResult(formId, values, { filled, errors });
}

/**
 * @description Validate and submit a registered or DOM form through its real path.
 * @summary A registered target fills optional values, runs `validate`, then calls its `submit`
 * handler; a DOM form fills optional values, checks constraint validity and submits the form
 * element. Invalid input returns `submitted: false` with its errors.
 * @param {string} formId - id of the registered form or DOM form.
 * @param {Record<string, unknown>} [values] - optional field values filled before validation.
 * @returns {Promise<Record<string, unknown>>} normalized result with `form`, `submitted`, `valid`, optional errors, values and result.
 */
export async function submitBrowserForm(
  formId: string,
  values?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  rejectProtectedPayload("form", formId, values);
  const target = controlFormEntries().find((entry) => entry.id === formId);
  if (target) {
    if (values && Object.keys(values).length > 0) {
      const filled = await fillBrowserForm(formId, values);
      if (filled["valid"] === false) {
        return { ...filled, submitted: false };
      }
    }
    if (target.validate) {
      const validation = await target.validate();
      if (validation && Object.keys(validation).length > 0) {
        return { form: formId, submitted: false, valid: false, errors: validation };
      }
    }
    if (!target.submit) {
      throw uiError("CAPABILITY_UNAVAILABLE", "form has no submit handler", {
        form: formId,
      });
    }
    const result = await target.submit(values);
    const visibleFields = target
      .fields()
      .filter((field) => !isProtectedSettingKey(field.name));
    const currentRaw = target.values?.();
    const current =
      currentRaw !== undefined
        ? sanitizeValues(currentRaw, secretFieldNames(visibleFields))
        : undefined;
    return {
      form: formId,
      submitted: true,
      valid: true,
      ...(current !== undefined ? { values: current } : {}),
      ...(result !== undefined ? { result } : {}),
    };
  }
  const form = findDomForm(formId);
  if (!form) throw uiError("NOT_FOUND", "form was not found", { form: formId });
  if (values && Object.keys(values).length > 0) {
    const filled = await fillBrowserForm(formId, values);
    if (filled["valid"] === false) {
      return { ...filled, submitted: false };
    }
  }
  const errors = domValidationErrors(form);
  if (Object.keys(errors).length > 0) {
    return { form: formId, submitted: false, valid: false, errors };
  }
  if (typeof form.requestSubmit === "function") {
    form.requestSubmit();
  } else {
    const button = form.querySelector<HTMLElement>(
      'button[type="submit"], button:not([type]), input[type="submit"]'
    );
    if (button) button.click();
    else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }
  return { form: formId, submitted: true, valid: true };
}

/**
 * @description Trigger a registered action or click a DOM action element.
 * @summary A disabled registered target or DOM element returns `triggered: false` with `disabled: true`.
 * @param {string} actionId - id of the registered action or DOM action element.
 * @param {Record<string, unknown>} [args] - optional arguments passed to a registered action.
 * @returns {Promise<Record<string, unknown>>} result with `action`, `triggered` and optional `result` or `disabled`.
 */
export async function triggerBrowserAction(
  actionId: string,
  args?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  rejectProtectedPayload("action", actionId, args);
  const target = controlActionEntries().find((entry) => entry.id === actionId);
  if (target) {
    if (target.disabled?.()) {
      return { action: actionId, triggered: false, disabled: true };
    }
    const result = await target.run(args);
    return {
      action: actionId,
      triggered: true,
      ...(result !== undefined ? { result } : {}),
    };
  }
  const element = domActionElements().find((candidate) => actionElementId(candidate) === actionId);
  if (!element) throw uiError("NOT_FOUND", "action was not found", { action: actionId });
  if (actionElementDisabled(element)) {
    return { action: actionId, triggered: false, disabled: true };
  }
  element.click();
  return { action: actionId, triggered: true };
}
