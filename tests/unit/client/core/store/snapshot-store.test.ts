import {
  createSnapshotStore,
  defineStore,
  shallowEqual,
} from "../../../../../src/client/app/core/store";

interface CounterState {
  count: number;
  label: string;
  nested: { flag: boolean };
}

function counter(): CounterState {
  return { count: 0, label: "counter", nested: { flag: false } };
}

interface MemoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function installLocalStorage(seed: Record<string, string> = {}): {
  store: MemoryStorage;
  restore(): void;
} {
  const data = new Map<string, string>(Object.entries(seed));
  const store: MemoryStorage = {
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  const scope = globalThis as unknown as Record<string, unknown>;
  const previous = scope["localStorage"];
  scope["localStorage"] = store;
  return {
    store,
    restore: () => {
      if (previous === undefined) delete scope["localStorage"];
      else scope["localStorage"] = previous;
    },
  };
}

describe("createSnapshotStore", () => {
  it("clones the initial state instead of leaking the caller object", () => {
    const init = counter();
    const store = createSnapshotStore(init);

    const snapshot = store.getSnapshot();
    expect(snapshot).toEqual(init);
    expect(snapshot).not.toBe(init);
    expect(snapshot.nested).not.toBe(init.nested);
  });

  it("applies every mutation in one draft update and notifies subscribers exactly once", () => {
    const store = createSnapshotStore(counter());
    const listener = jest.fn();
    store.subscribe(listener);

    const before = store.getSnapshot();
    store.update((draft) => {
      draft.count += 2;
      draft.label = "updated";
      draft.nested.flag = true;
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toEqual({
      count: 2,
      label: "updated",
      nested: { flag: true },
    });
    // The previous snapshot is immutable from the store's point of view.
    expect(before).toEqual(counter());
  });

  it("notifies once per call for both update and set and stops after unsubscribe", () => {
    const store = createSnapshotStore(counter());
    const listener = jest.fn();
    const unsubscribe = store.subscribe(listener);

    store.update((draft) => {
      draft.count = 1;
    });
    store.set({ ...counter(), count: 5 });
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    store.update((draft) => {
      draft.count = 9;
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().count).toBe(9);
  });

  it("isolates a throwing subscriber from the remaining subscribers", () => {
    const store = createSnapshotStore(counter());
    const healthy = jest.fn();
    store.subscribe(() => {
      throw new Error("subscriber exploded");
    });
    store.subscribe(healthy);

    expect(() =>
      store.update((draft) => {
        draft.count = 1;
      }),
    ).not.toThrow();
    expect(healthy).toHaveBeenCalledTimes(1);
  });

  it("rehydrates from localStorage and clears the persisted value", () => {
    const storage = installLocalStorage();
    try {
      const first = createSnapshotStore(counter(), {
        persist: { name: "harness.store.test" },
      });
      first.update((draft) => {
        draft.count = 42;
        draft.label = "persisted";
      });

      const second = createSnapshotStore(counter(), {
        persist: { name: "harness.store.test" },
      });
      expect(second.getSnapshot()).toEqual({
        count: 42,
        label: "persisted",
        nested: { flag: false },
      });

      second.clearPersisted();
      const third = createSnapshotStore({ ...counter(), count: 7 }, {
        persist: { name: "harness.store.test" },
      });
      expect(third.getSnapshot().count).toBe(7);
    } finally {
      storage.restore();
    }
  });

  it("ignores malformed persisted JSON and keeps the initial state", () => {
    const storage = installLocalStorage({ "harness.store.bad": "{not-json" });
    try {
      const store = createSnapshotStore(counter(), {
        persist: { name: "harness.store.bad" },
      });
      expect(store.getSnapshot()).toEqual(counter());
    } finally {
      storage.restore();
    }
  });
});

describe("defineStore", () => {
  const handle = defineStore<CounterState, {
    increment: (draft: CounterState, by: number) => void;
    rename: (draft: CounterState, name: string) => void;
  }>({
    init: counter,
    actions: {
      increment: (draft, by) => {
        draft.count += by;
      },
      rename: (draft, name) => {
        draft.label = name;
      },
    },
  });

  it("exposes actions that write through the declared state and notify once", () => {
    const instance = handle.create();
    const listener = jest.fn();
    instance.subscribe(listener);

    instance.actions.increment(3);
    instance.actions.rename("renamed");

    expect(listener).toHaveBeenCalledTimes(2);
    expect(instance.getSnapshot()).toEqual({
      count: 3,
      label: "renamed",
      nested: { flag: false },
    });
  });

  it("binds the store handle to a factory with independent instances", () => {
    const a = handle.create();
    const b = handle.create();
    a.actions.increment(1);

    expect(a.getSnapshot().count).toBe(1);
    expect(b.getSnapshot().count).toBe(0);
  });

  it("scopes persistence by the optional scope key", () => {
    const storage = installLocalStorage();
    const persisted = defineStore<CounterState, {
      increment: (draft: CounterState, by: number) => void;
    }>({
      init: counter,
      persist: "harness.store.scoped",
      actions: {
        increment: (draft, by) => {
          draft.count += by;
        },
      },
    });
    try {
      const alpha = persisted.create("alpha");
      const beta = persisted.create("beta");
      alpha.actions.increment(11);
      beta.actions.increment(22);

      const reloadedAlpha = persisted.create("alpha");
      const reloadedBeta = persisted.create("beta");
      expect(reloadedAlpha.getSnapshot().count).toBe(11);
      expect(reloadedBeta.getSnapshot().count).toBe(22);
    } finally {
      storage.restore();
    }
  });
});

describe("shallowEqual", () => {
  it("compares referential identity first", () => {
    const shared = { value: 1 };
    expect(shallowEqual(shared, shared)).toBe(true);
    expect(shallowEqual(1, 1)).toBe(true);
    expect(shallowEqual("x", "x")).toBe(true);
    expect(shallowEqual(1, 2)).toBe(false);
  });

  it("compares plain records one level deep", () => {
    expect(shallowEqual({ a: 1, b: "two" }, { a: 1, b: "two" })).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(shallowEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(shallowEqual({ a: NaN }, { a: NaN })).toBe(true);
    expect(shallowEqual({ a: { nested: 1 } }, { a: { nested: 1 } })).toBe(false);
  });

  it("treats different container types as unequal", () => {
    expect(shallowEqual([], {})).toBe(false);
    expect(shallowEqual({}, null)).toBe(false);
    expect(shallowEqual([1, 2], [1, 2])).toBe(true);
  });

  it("compares Map entries and Set members by identity", () => {
    const object = { value: 1 };
    expect(
      shallowEqual(new Map([["k", object]]), new Map([["k", object]])),
    ).toBe(true);
    expect(
      shallowEqual(new Map([["k", object]]), new Map([["k", { value: 1 }]])),
    ).toBe(false);
    expect(shallowEqual(new Set([1, 2]), new Set([1, 2]))).toBe(true);
    expect(shallowEqual(new Set([1, 2]), new Set([1, 3]))).toBe(false);
  });
});
