import "@angular/compiler";
import {
  SLOT_ROOT,
  SlotRegistry,
  normalizeSlotTheme,
} from "@decaf-ts/harness-core/ui/slots";
import {
  SLOT_SCOPE_ATTRIBUTE,
  SLOT_THEME_ATTRIBUTE,
  slotThemeAttributes,
  slotThemesMatch,
  slotThemeScope,
  slotThemeToken,
} from "@decaf-ts/harness-core/ui/slots";
import { describe, it, expect, vi } from "vitest";

function disposeAll(disposers: Array<() => void>): void {
  for (const dispose of disposers) dispose();
}

describe("SlotRegistry declarations", () => {
  it("pre-declares the reserved root slot", () => {
    const registry = new SlotRegistry();

    expect(registry.spec(SLOT_ROOT)).toEqual({ kind: "single", scope: "root" });
    expect(registry.getVersion(SLOT_ROOT)).toBe(0);
    expect(registry.declarationEpoch(SLOT_ROOT)).toBe(0);
  });

  it("declares a slot and rejects a duplicate declaration", () => {
    const registry = new SlotRegistry();
    const dispose = registry.declare("toolbar.actions", {
      kind: "list",
      scope: "session",
    });

    expect(registry.spec("toolbar.actions")).toEqual({
      kind: "list",
      scope: "session",
    });
    expect(() =>
      registry.declare("toolbar.actions", { kind: "single" }),
    ).toThrow();

    dispose();
    expect(registry.spec("toolbar.actions")).toBeUndefined();
  });

  it("refuses an empty slot key and undeclared registration", () => {
    const registry = new SlotRegistry();
    expect(() => registry.declare("", { kind: "single" })).toThrow();
    expect(() =>
      registry.register({ name: "missing", component: "x" }),
    ).toThrow();
  });
});

describe("SlotRegistry ordering", () => {
  it("orders list entries by priority, then order, then registration", () => {
    const registry = new SlotRegistry();
    registry.declare("feed", { kind: "list" });

    const disposers = [
      registry.register({
        name: "feed",
        component: "late",
        id: "late",
        order: 20,
      }),
      registry.register({
        name: "feed",
        component: "first",
        id: "first",
        order: 10,
      }),
      registry.register({
        name: "feed",
        component: "shadow",
        id: "shadow",
        order: 5,
        priority: 1,
      }),
      registry.register({
        name: "feed",
        component: "tie",
        id: "tie",
        order: 10,
      }),
    ];

    expect(registry.entries("feed").map((entry) => entry.component)).toEqual([
      "first",
      "tie",
      "late",
      "shadow",
    ]);
    expect(
      registry.entriesOfSlot("feed").map((entry) => entry.component),
    ).toEqual(["first", "tie", "late", "shadow"]);

    disposeAll(disposers);
  });

  it("orders single entries by priority then registration", () => {
    const registry = new SlotRegistry();
    registry.declare("banner", { kind: "single" });

    const first = registry.register({ name: "banner", component: "later" });
    const second = registry.register({
      name: "banner",
      component: "earlier",
      priority: -1,
    });

    expect(
      registry.entriesOfSlot("banner").map((entry) => entry.component),
    ).toEqual(["earlier"]);

    second();
    expect(
      registry.entriesOfSlot("banner").map((entry) => entry.component),
    ).toEqual(["later"]);

    first();
    expect(registry.entriesOfSlot("banner")).toEqual([]);
  });
});

describe("SlotRegistry dedupe", () => {
  it("rejects a same-cell registration at the same priority", () => {
    const registry = new SlotRegistry();
    registry.declare("feed", { kind: "list" });
    registry.register({ name: "feed", component: "first", id: "row" });

    expect(() =>
      registry.register({ name: "feed", component: "second", id: "row" }),
    ).toThrow();
    expect(registry.entriesOfSlot("feed").map((entry) => entry.component)).toEqual(
      ["first"],
    );
  });

  it("shadows a higher priority with the lowest live entry", () => {
    const registry = new SlotRegistry();
    registry.declare("feed", { kind: "list" });

    const high = registry.register({
      name: "feed",
      component: "high",
      id: "row",
      priority: 5,
    });
    const low = registry.register({
      name: "feed",
      component: "low",
      id: "row",
      priority: 1,
    });

    expect(registry.entriesOfSlot("feed").map((entry) => entry.component)).toEqual(
      ["low"],
    );

    low();
    expect(registry.entriesOfSlot("feed").map((entry) => entry.component)).toEqual(
      ["high"],
    );

    high();
    expect(registry.entriesOfSlot("feed")).toEqual([]);
  });
});

describe("SlotRegistry nesting", () => {
  it("resolves a registration-declared child slot and cascades disposal", () => {
    const registry = new SlotRegistry();
    registry.declare("panel", { kind: "single" });

    const disposeParent = registry.register({
      name: "panel",
      component: "panel",
      children: { "panel.body": { kind: "list", scope: "session" } },
    });
    const disposeChild = registry.register({
      name: "panel.body",
      component: "child",
      id: "row",
    });

    expect(registry.spec("panel.body")).toEqual({
      kind: "list",
      scope: "session",
    });
    expect(
      registry.entriesOfSlot("panel.body").map((entry) => entry.component),
    ).toEqual(["child"]);
    expect(registry.tree("panel")[0].children.map((node) => node.name)).toEqual([
      "panel.body",
    ]);

    disposeParent();
    expect(registry.spec("panel.body")).toBeUndefined();
    expect(registry.entriesOfSlot("panel.body")).toEqual([]);

    // The stale child disposer is a no-op.
    expect(() => disposeChild()).not.toThrow();
    expect(registry.entries("panel.body")).toEqual([]);
  });
});

describe("SlotRegistry chain", () => {
  it("elects the first non-null entry in render order", () => {
    const registry = new SlotRegistry();
    registry.declare("renderer", { kind: "chain" });

    registry.register({
      name: "renderer",
      component: "null",
      select: () => null,
    });
    registry.register({
      name: "renderer",
      component: "hit",
      select: () => ({ kind: "hit" }),
    });
    registry.register({
      name: "renderer",
      component: "later",
      select: () => ({ kind: "later" }),
    });
    const winner = registry
      .entries("renderer")
      .find((entry) => entry.component === "hit");

    const election = registry.electChain("renderer");
    expect(election?.entry).toBe(winner);
    expect(election?.matched).toEqual({ kind: "hit" });
    // Chain slots keep the raw ledger; election consumes every entry.
    expect(registry.entriesOfSlot("renderer")).toHaveLength(3);
  });

  it("returns undefined when every selector abstains or the slot is not a chain", () => {
    const registry = new SlotRegistry();
    registry.declare("renderer", { kind: "chain" });
    registry.register({
      name: "renderer",
      component: "a",
      select: () => null,
    });
    registry.register({
      name: "renderer",
      component: "b",
      select: () => undefined,
    });
    expect(registry.electChain("renderer")).toBeUndefined();

    registry.declare("feed", { kind: "list" });
    registry.register({ name: "feed", component: "x", id: "row" });
    expect(registry.electChain("feed")).toBeUndefined();
  });
});

describe("slot theme helpers", () => {
  it("normalizes missing scope and theme", () => {
    expect(slotThemeScope()).toEqual({ scope: "root", theme: "default" });
    expect(slotThemeScope("session")).toEqual({
      scope: "session",
      theme: "default",
    });
    expect(slotThemeScope("root", "")).toEqual({
      scope: "root",
      theme: "default",
    });
    expect(normalizeSlotTheme("tenant", "dark")).toEqual({
      scope: "tenant",
      theme: "dark",
    });
  });

  it("builds the isolation attributes and token", () => {
    expect(slotThemeAttributes()).toEqual({
      [SLOT_SCOPE_ATTRIBUTE]: "root",
      [SLOT_THEME_ATTRIBUTE]: "default",
    });
    expect(slotThemeAttributes("session", "dark")).toEqual({
      "data-decaf-slot-scope": "session",
      "data-decaf-slot-theme": "dark",
    });
    expect(slotThemeToken("session", "dark")).toBe("session:dark");
    expect(SLOT_SCOPE_ATTRIBUTE).toBe("data-decaf-slot-scope");
    expect(SLOT_THEME_ATTRIBUTE).toBe("data-decaf-slot-theme");
  });

  it("treats entries as style-equivalent only when scope and theme match", () => {
    expect(slotThemesMatch("root", "dark", "root", "dark")).toBe(true);
    expect(slotThemesMatch("root", "dark", "root")).toBe(false);
    expect(slotThemesMatch("root", "dark", "session", "dark")).toBe(false);
    expect(slotThemesMatch("root", "dark", "root", "light")).toBe(false);
  });

  it("isolates registered entries supplied through the registry", () => {
    const registry = new SlotRegistry();
    registry.declare("feed", { kind: "list" });
    registry.register({
      name: "feed",
      component: "dark",
      id: "dark",
      scope: "root",
      theme: "dark",
    });
    registry.register({
      name: "feed",
      component: "session",
      id: "session",
      scope: "session",
      theme: "dark",
    });

    const [dark, session] = registry.entriesOfSlot("feed");
    const darkAttributes = slotThemeAttributes(dark.scope, dark.theme);
    const sessionAttributes = slotThemeAttributes(session.scope, session.theme);

    expect(darkAttributes).toEqual({
      "data-decaf-slot-scope": "root",
      "data-decaf-slot-theme": "dark",
    });
    expect(sessionAttributes).toEqual({
      "data-decaf-slot-scope": "session",
      "data-decaf-slot-theme": "dark",
    });
    expect(slotThemesMatch(dark.scope, dark.theme, session.scope, session.theme)).toBe(
      false,
    );
  });
});

describe("SlotRegistry observation", () => {
  it("exposes subscriptions, versions, live state and epochs", () => {
    const registry = new SlotRegistry();
    registry.declare("feed", { kind: "list" });

    const listener = vi.fn();
    const unsubscribe = registry.subscribe("feed", listener);
    const versionBefore = registry.getVersion("feed");
    const epochBefore = registry.declarationEpoch("feed");

    const dispose = registry.register({
      name: "feed",
      component: "x",
      id: "row",
    });

    const [snapshot] = registry.entriesOfSlot("feed");
    expect(listener).toHaveBeenCalled();
    expect(registry.getVersion("feed")).toBeGreaterThan(versionBefore);
    expect(registry.declarationEpoch("feed")).toBe(epochBefore);
    expect(registry.isLive(snapshot)).toBe(true);

    dispose();
    expect(registry.entriesOfSlot("feed")).toEqual([]);
    expect(registry.isLive(snapshot)).toBe(false);
    expect(registry.declarationEpoch("feed")).toBe(epochBefore);

    const callsBeforeUnsubscribe = listener.mock.calls.length;
    unsubscribe();
    const extra = registry.register({
      name: "feed",
      component: "y",
      id: "other",
    });
    expect(listener).toHaveBeenCalledTimes(callsBeforeUnsubscribe);
    extra();
  });
});
