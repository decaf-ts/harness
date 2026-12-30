import { Metadata, type Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";

const dateColumnsCache = new WeakMap<object, string[]>();

function coerceDateValue(value: unknown): unknown {
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return value;
}

function dateColumnsForModel<M extends Model>(
  clazz: Constructor<M>
): string[] {
  const cached = dateColumnsCache.get(clazz);
  if (cached) return cached;
  const columns: string[] = [];
  for (const property of Model.getAttributes(clazz)) {
    const designTypes = (Metadata as any).getPropDesignTypes?.(clazz, property);
    if (designTypes?.designType !== Date) continue;
    let column: string;
    try {
      column = Model.columnName(clazz, property as keyof M);
    } catch {
      column = property as string;
    }
    if (!columns.includes(column)) columns.push(column);
  }
  dateColumnsCache.set(clazz, columns);
  return columns;
}

/**
 * @description Coerce persisted date columns back to Date instances
 * @summary JSON serialization turns Date properties into ISO strings. This
 * restores them using the model's reflected property types so persisted rows
 * can be validated and updated after a reload.
 * @template M The persisted model type.
 * @param {Constructor<M>} clazz - the persisted model constructor.
 * @param {Record<string, any>} record - the raw persisted record.
 * @returns {Record<string, any>} the record with date columns coerced; the
 * original reference is returned when nothing changes, otherwise a shallow copy
 * carrying the coerced values.
 * @function rehydrateModelDates
 * @category Persistence
 * @memberOf module:harness
 */
export function rehydrateModelDates<M extends Model>(
  clazz: Constructor<M>,
  record: Record<string, any>
): Record<string, any> {
  if (!record || typeof record !== "object") return record;
  let rehydrated: Record<string, any> | undefined;
  for (const column of dateColumnsForModel(clazz)) {
    if (!Object.prototype.hasOwnProperty.call(record, column)) continue;
    const value = record[column];
    const coerced = coerceDateValue(value);
    if (coerced === value) continue;
    if (!rehydrated) rehydrated = { ...record };
    rehydrated[column] = coerced;
  }
  return rehydrated ?? record;
}

/**
 * @description Wrap an adapter so reverted records get Date fields rehydrated
 * @summary Overrides the instance's `revert` hook once, coercing persisted date
 * columns before the adapter builds a model instance. Idempotent.
 * @template A The persistence adapter type exposing a `revert` hook.
 * @param {A} adapter - the persistence adapter instance to wrap.
 * @returns {A} the same adapter instance with date rehydration applied.
 * @function rehydrateAdapterDates
 * @category Persistence
 * @memberOf module:harness
 */
export function rehydrateAdapterDates<
  A extends { revert: (...args: any[]) => any },
>(adapter: A): A {
  const marker = "__harnessDateHydration";
  if ((adapter as any)[marker]) return adapter;
  const original = adapter.revert;
  adapter.revert = function (
    this: A,
    obj: Record<string, any>,
    clazz: Constructor<any>,
    id: any,
    transient?: Record<string, any>,
    ...args: any[]
  ) {
    return original.call(
      this,
      rehydrateModelDates(clazz, obj),
      clazz,
      id,
      transient,
      ...args
    );
  } as A["revert"];
  Object.defineProperty(adapter, marker, {
    value: true,
    enumerable: false,
    configurable: false,
  });
  return adapter;
}
