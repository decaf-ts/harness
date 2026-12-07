import { Logging } from "@decaf-ts/logging";
import type {
  ActionsDecl,
  BakedActions,
  ObservableSnapshot,
  StoreHandle,
  StoreInstance,
  StoreSpec,
} from "./contract";

const log = Logging.for("HarnessClientStore");

export interface SnapshotStore<T> extends ObservableSnapshot<T> {
  update(mutator: (draft: T) => void): void;
  set(next: T): void;
  clearPersisted(): void;
}

export interface EngineStoreInstance<T, A extends ActionsDecl<T>>
  extends StoreInstance<T, A> {
  readonly store: SnapshotStore<T>;
}

export interface EngineStoreHandle<T, A extends ActionsDecl<T>>
  extends StoreHandle<T, A> {
  create(scopeKey?: string): EngineStoreInstance<T, A>;
}

export function notifySubscribers<Args extends readonly unknown[]>(
  listeners: Iterable<(...args: Args) => void>,
  label: string,
  ...args: Args
): void {
  for (const listener of [...listeners]) {
    try {
      listener(...args);
    } catch (error) {
      log.error(`${label} subscriber failed`, error as Error);
    }
  }
}

export function shallowEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (
    typeof left !== "object" ||
    left === null ||
    typeof right !== "object" ||
    right === null
  ) {
    return false;
  }
  const leftTag = Object.prototype.toString.call(left);
  if (leftTag !== Object.prototype.toString.call(right)) return false;
  if (leftTag === "[object Map]") {
    return mapsEqual(
      left as ReadonlyMap<unknown, unknown>,
      right as ReadonlyMap<unknown, unknown>,
    );
  }
  if (leftTag === "[object Set]") {
    return setsEqual(
      left as ReadonlySet<unknown>,
      right as ReadonlySet<unknown>,
    );
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const keys = Object.keys(leftRecord);
  if (keys.length !== Object.keys(rightRecord).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(rightRecord, key) &&
      Object.is(leftRecord[key], rightRecord[key]),
  );
}

function mapsEqual(
  left: ReadonlyMap<unknown, unknown>,
  right: ReadonlyMap<unknown, unknown>,
): boolean {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (!right.has(key) || !Object.is(value, right.get(key))) return false;
  }
  return true;
}

function setsEqual(left: ReadonlySet<unknown>, right: ReadonlySet<unknown>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

interface PersistOptions {
  name: string;
}

export function createSnapshotStore<T>(
  init: T,
  opts?: { flush?: "raf" | "sync"; persist?: PersistOptions },
): SnapshotStore<T> {
  const listeners = new Set<() => void>();
  let state = cloneDraft(init);
  let scheduleFlush: (() => void) | null = null;

  if (opts?.flush === "raf") {
    let scheduled = false;
    const schedule = (fn: () => void): void => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => fn());
      } else {
        queueMicrotask(fn);
      }
    };
    scheduleFlush = () => {
      if (scheduled) return;
      scheduled = true;
      schedule(() => {
        scheduled = false;
        notifySubscribers(listeners, "[harness-store]");
      });
    };
  }

  const notify = (): void => {
    if (scheduleFlush) scheduleFlush();
    else notifySubscribers(listeners, "[harness-store]");
  };

  const persist = opts?.persist;
  if (persist) {
    const stored = readPersisted<T>(persist.name);
    if (stored !== undefined) state = stored;
  }

  const commit = (next: T): void => {
    state = next;
    if (persist) writePersisted(persist.name, state);
    notify();
  };

  return {
    getSnapshot: () => state,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    update: (mutator) => {
      const draft = cloneDraft(state);
      mutator(draft);
      commit(draft);
    },
    set: (next) => {
      commit(cloneDraft(next));
    },
    clearPersisted: () => {
      if (!persist) return;
      removePersisted(persist.name);
    },
  };
}

export function defineStore<T, A extends ActionsDecl<T>>(
  decl: StoreSpec<T, A> & { actions: A & ActionsDecl<T> },
): EngineStoreHandle<T, A> {
  return {
    spec: decl,
    create(scopeKey?: string): EngineStoreInstance<T, A> {
      const persistName =
        decl.persist === undefined
          ? undefined
          : scopeKey === undefined
            ? decl.persist
            : `${decl.persist}.${scopeKey}`;
      const store = createSnapshotStore<T>(
        decl.init(),
        persistName === undefined ? undefined : { persist: { name: persistName } },
      );
      const actions: Record<string, (...params: unknown[]) => void> = {};
      for (const key of Object.keys(decl.actions)) {
        const mutate = decl.actions[key] as (
          draft: T,
          ...params: unknown[]
        ) => void;
        actions[key] = (...params: unknown[]) => {
          store.update((draft) => {
            mutate(draft, ...params);
          });
        };
      }
      return {
        actions: actions as BakedActions<T, A>,
        getSnapshot: () => store.getSnapshot(),
        subscribe: (fn) => store.subscribe(fn),
        store,
        clearPersisted: () => store.clearPersisted(),
      };
    },
  };
}

function cloneDraft<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof Map) {
    return new Map(
      [...value.entries()].map(([key, entry]) => [key, cloneDraft(entry)]),
    ) as unknown as T;
  }
  if (value instanceof Set) {
    return new Set([...value].map((entry) => cloneDraft(entry))) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => cloneDraft(entry)) as unknown as T;
  }
  const output: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    output[key] = cloneDraft((value as Record<string, unknown>)[key]);
  }
  return output as T;
}

function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function readPersisted<T>(name: string): T | undefined {
  const store = storage();
  if (!store) return undefined;
  try {
    const raw = store.getItem(name);
    if (raw === null) return undefined;
    return JSON.parse(raw) as T;
  } catch (error) {
    log.warn(`snapshot store "${name}" rehydration failed`, error as Error);
    return undefined;
  }
}

function writePersisted<T>(name: string, value: T): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(name, JSON.stringify(value));
  } catch (error) {
    log.warn(`snapshot store "${name}" persistence failed`, error as Error);
  }
}

function removePersisted(name: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(name);
  } catch (error) {
    log.warn(`snapshot store "${name}" cleanup failed`, error as Error);
  }
}
