import {
  ShortcutRegistry,
  type ShortcutCommand,
  type ShortcutContext,
  type ShortcutFixedCommand,
  type ShortcutGesture,
} from "../../../../../src/client/app/core/shortcuts";
import { HarnessError } from "../../../../../src/core/errors";

type Defaults = ShortcutCommand["defaults"];

function key(code: string, modifiers: readonly string[] = ["primary"]): any {
  return { code, modifiers };
}

function command(
  id: string,
  defaults: Defaults,
  options: {
    regions?: ShortcutCommand["regions"];
    modals?: readonly string[];
    run?: () => void;
  } = {},
): ShortcutCommand {
  return {
    id,
    label: () => id,
    aliases: [],
    defaults,
    regions: options.regions ?? ["page"],
    modals: options.modals ?? ["dialog"],
    resolve: (context) => {
      if (options.regions && !options.regions.includes(context.region)) {
        return { status: "pass" };
      }
      return { status: "handled", run: options.run ?? (() => undefined) };
    },
  };
}

function gesture(overrides: Partial<ShortcutGesture> = {}): ShortcutGesture {
  return {
    code: "KeyK",
    control: true,
    alt: false,
    shift: false,
    meta: false,
    repeat: false,
    composing: false,
    defaultPrevented: false,
    ...overrides,
  };
}

function context(overrides: Partial<ShortcutContext> = {}): ShortcutContext {
  return { region: "page", modal: null, target: null, ...overrides };
}

function desktopLinux(): ShortcutRegistry {
  return new ShortcutRegistry("desktop", "linux");
}

describe("ShortcutRegistry registration", () => {
  it("registers a command and exposes it in the catalog", () => {
    const registry = desktopLinux();
    registry.register(command("app.search", { "desktop:linux": key("KeyK") }));

    const row = registry.catalog.getSnapshot().find((entry) => entry.id === "app.search");
    expect(row).toBeDefined();
    expect(row?.label).toBe("app.search");
    expect(row?.binding).toEqual({ code: "KeyK", modifiers: ["control"] });
    expect(row?.issue).toBeNull();
    expect(row?.conflicts).toEqual([]);
  });

  it("rejects a duplicate id atomically", () => {
    const registry = desktopLinux();
    registry.register(command("app.search", { "desktop:linux": key("KeyK") }));

    expect(() =>
      registry.register(command("app.search", { "desktop:linux": key("KeyJ") })),
    ).toThrow(HarnessError);
    expect(registry.catalog.getSnapshot().map((row) => row.id)).toEqual(["app.search"]);
  });

  it("rejects a default conflict atomically and leaves the first command usable", () => {
    const registry = desktopLinux();
    registry.register(command("app.first", { "desktop:linux": key("KeyK") }));

    expect(() =>
      registry.register(command("app.second", { "desktop:linux": key("KeyK") })),
    ).toThrow(HarnessError);
    expect(registry.catalog.getSnapshot().map((row) => row.id)).toEqual(["app.first"]);

    const consume = jest.fn();
    const run = jest.fn();
    registry.register(command("app.third", { "desktop:linux": key("KeyJ") }, { run }));
    expect(registry.dispatch(gesture({ code: "KeyJ" }), context(), consume)).toEqual({
      status: "handled",
      commandId: "app.third",
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(consume).toHaveBeenCalledTimes(1);
  });

  it("rejects a reserved default before mutating the registry", () => {
    const registry = desktopLinux();
    expect(() =>
      registry.register(command("app.copy", { "desktop:linux": key("KeyC") })),
    ).toThrow(HarnessError);
    expect(registry.catalog.getSnapshot()).toEqual([]);
  });

  it("rejects a web default the browser does not allow", () => {
    const registry = new ShortcutRegistry("web", "windows");
    expect(() =>
      registry.register(command("app.search", { "web:windows": key("KeyK") })),
    ).toThrow(HarnessError);
    expect(registry.catalog.getSnapshot()).toEqual([]);
  });

  it("removes catalog rows when the registration disposer runs", () => {
    const registry = desktopLinux();
    const dispose = registry.register(
      command("app.search", { "desktop:linux": key("KeyK") }),
    );
    expect(registry.catalog.getSnapshot()).toHaveLength(1);

    dispose();
    expect(registry.catalog.getSnapshot()).toEqual([]);

    const consume = jest.fn();
    expect(registry.dispatch(gesture(), context(), consume)).toEqual({ status: "pass" });
    expect(consume).not.toHaveBeenCalled();
  });
});

describe("ShortcutRegistry fixed commands", () => {
  const fixed: ShortcutFixedCommand = {
    id: "menu.open",
    label: () => "Open",
    keys: ["Ctrl", "K"],
    bindings: [key("KeyK")],
    group: "menus",
  };

  it("registers fixed commands and publishes them in the fixed catalog", () => {
    const registry = desktopLinux();
    registry.registerFixed(fixed);

    expect(registry.fixedCatalog.getSnapshot()).toEqual([
      {
        id: "menu.open",
        label: "Open",
        keys: ["Ctrl", "K"],
        group: "menus",
        bindings: [{ code: "KeyK", modifiers: ["control"] }],
      },
    ]);
  });

  it("rejects duplicate fixed registrations atomically", () => {
    const registry = desktopLinux();
    registry.registerFixed(fixed);

    expect(() => registry.registerFixed(fixed)).toThrow(HarnessError);
    expect(registry.fixedCatalog.getSnapshot().map((row) => row.id)).toEqual([
      "menu.open",
    ]);
  });

  it("rejects a fixed id that collides with a regular command", () => {
    const registry = desktopLinux();
    registry.register(command("menu.open", { "desktop:linux": key("KeyJ") }));

    expect(() => registry.registerFixed(fixed)).toThrow(HarnessError);
  });

  it("removes fixed rows when the registration disposer runs", () => {
    const registry = desktopLinux();
    const dispose = registry.registerFixed(fixed);
    dispose();
    expect(registry.fixedCatalog.getSnapshot()).toEqual([]);
  });
});

describe("ShortcutRegistry dispatch", () => {
  function setup(): {
    registry: ShortcutRegistry;
    consume: jest.Mock;
    run: jest.Mock;
  } {
    const registry = desktopLinux();
    const run = jest.fn();
    registry.register(
      command("app.search", { "desktop:linux": key("KeyK") }, { run }),
    );
    return { registry, consume: jest.fn(), run };
  }

  it("consumes the event before running the resolved command", () => {
    const order: string[] = [];
    const registry = desktopLinux();
    registry.register(
      command("app.search", { "desktop:linux": key("KeyK") }, {
        run: () => order.push("run"),
      }),
    );

    const result = registry.dispatch(gesture(), context(), () => order.push("consume"));

    expect(result).toEqual({ status: "handled", commandId: "app.search" });
    expect(order).toEqual(["consume", "run"]);
  });

  it("consumes but does not re-run an auto-repeated key", () => {
    const { registry, consume, run } = setup();

    const result = registry.dispatch(gesture({ repeat: true }), context(), consume);

    expect(result).toEqual({ status: "handled", commandId: "app.search" });
    expect(consume).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it("ignores composing input and already-prevented input", () => {
    const { registry, consume, run } = setup();

    expect(registry.dispatch(gesture({ composing: true }), context(), consume)).toEqual({
      status: "pass",
    });
    expect(
      registry.dispatch(gesture({ defaultPrevented: true }), context(), consume),
    ).toEqual({ status: "pass" });
    expect(consume).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("blocks a conflicting binding, consuming the event without running either command", () => {
    const registry = desktopLinux();
    const runA = jest.fn();
    const runB = jest.fn();
    registry.register(
      command("app.a", { "desktop:linux": key("KeyK") }, { run: runA }),
    );
    registry.register(
      command("app.b", { "desktop:linux": key("KeyJ") }, { run: runB }),
    );

    const before = registry.config.getSnapshot();
    registry.configure({
      ...before,
      revision: `${before.revision}-conflict`,
      document: {
        schemaVersion: 2,
        profiles: {
          "desktop:linux": {
            "app.a": key("KeyK"),
            "app.b": key("KeyK"),
          },
        },
      },
    });

    const consume = jest.fn();
    const result = registry.dispatch(gesture(), context(), consume);

    expect(result.status).toBe("blocked");
    expect(result).toMatchObject({ reason: "conflict" });
    expect(consume).toHaveBeenCalledTimes(1);
    expect(runA).not.toHaveBeenCalled();
    expect(runB).not.toHaveBeenCalled();
  });

  it("blocks a command invoked while an incompatible modal is open", () => {
    const { registry, consume, run } = setup();

    const result = registry.dispatch(
      gesture(),
      context({ modal: "other" }),
      consume,
    );

    expect(result).toEqual({
      status: "blocked",
      commandId: "app.search",
      reason: "modal",
    });
    expect(consume).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it("invokes a command directly from a menu, respecting modal scoping", () => {
    const run = jest.fn();
    const registry = desktopLinux();
    registry.register(
      command("app.search", { "desktop:linux": key("KeyK") }, { run }),
    );

    registry.invoke("app.search", context({ modal: "dialog" }));
    expect(run).toHaveBeenCalledTimes(1);

    registry.invoke("app.search", context({ modal: "other" }));
    registry.invoke("app.missing", context());
    expect(run).toHaveBeenCalledTimes(1);
  });
});
