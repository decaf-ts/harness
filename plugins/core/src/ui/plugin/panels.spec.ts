import type { EnvironmentInjector } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { afterEach, describe, expect, it } from "vitest";
import { type PluginPanel, registerPanelSlots, registerPluginPanels } from "./panels";

const load = async () => class {};

@panel({ id: "x.one", pluginId: "x", slot: "test.slot", component: "One" })
class OnePanel {
  static readonly components = { One: load };
  static readonly hooks = { closed: () => undefined };
}

@panel({ id: "x.two", pluginId: "x", slot: "test.slot", component: "Missing" })
class TwoPanel {
  static readonly components = {};
}

@panel({ id: "x.nowhere", pluginId: "x", slot: "test.nowhere", component: "One" })
class NowherePanel {
  static readonly components = OnePanel.components;
}

describe("panels and the owners of their slots", () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((clean) => clean()));
  const kept = (dispose: () => void) => (cleanups.push(dispose), dispose);

  /** An owner that notes what it draws. */
  function owner(slot = "test.slot") {
    const drawn: PluginPanel[] = [];
    const dispose = kept(
      registerPanelSlots({
        [slot]: (entry) => {
          drawn.push(entry);
          return () => void drawn.splice(drawn.indexOf(entry), 1);
        },
      })
    );
    return { drawn, dispose, ids: () => drawn.map((entry) => entry.panel.id) };
  }

  it("gives a panel to the owner that is already there, with all it needs", () => {
    const { drawn, ids } = owner();
    const injector = {} as EnvironmentInjector;
    const dispose = kept(registerPluginPanels([OnePanel, TwoPanel, NowherePanel], injector));
    expect(ids()).toEqual(["x.one", "x.two"]);
    expect(drawn[0]).toMatchObject({ load, hooks: OnePanel.hooks });
    expect(drawn[0].injector).toBe(injector);
    expect(drawn[0].siblings.map((entry) => entry.panel.id)).toEqual(["x.one", "x.two", "x.nowhere"]);
    expect(drawn[1].load).toBeUndefined();
    dispose();
    dispose();
    expect(ids()).toEqual([]);
  });

  it("gives the waiting panels to an owner that arrives later, in their order", () => {
    const first = kept(registerPluginPanels([OnePanel]));
    kept(registerPluginPanels([TwoPanel]));
    const { ids } = owner();
    expect(ids()).toEqual(["x.one", "x.two"]);
    first();
    expect(ids()).toEqual(["x.two"]);
  });

  it("says that the plugin is off", () => {
    kept(registerPluginPanels([OnePanel], null));
    expect(owner().drawn[0].injector).toBeNull();
  });

  it("forgets a panel removed before the owner arrives", () => {
    kept(registerPluginPanels([OnePanel]))();
    expect(owner().ids()).toEqual([]);
  });

  it("takes the panels from an owner that leaves and gives them to the next one", () => {
    const old = owner();
    kept(registerPluginPanels([OnePanel]));
    old.dispose();
    expect(old.ids()).toEqual([]);
    const next = owner();
    expect(next.ids()).toEqual(["x.one"]);
  });

  it("has one owner for each slot: the last one, also when the older one leaves after it", () => {
    kept(registerPluginPanels([OnePanel]));
    const old = owner();
    const last = owner();
    expect([old.ids(), last.ids()]).toEqual([[], ["x.one"]]);
    old.dispose();
    expect(last.ids()).toEqual(["x.one"]);
  });

  it("ignores a panel whose slot has no owner", () => {
    const { ids } = owner();
    kept(registerPluginPanels([NowherePanel]))();
    expect(ids()).toEqual([]);
  });
});
