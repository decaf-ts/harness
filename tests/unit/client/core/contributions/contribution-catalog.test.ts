import {
  CONTRIBUTION_ROOT,
  ContributionCatalog,
  contributionThemeAttributes,
  type ContributionSnapshot,
} from "../../../../../src/client/app/core/contributions";
import { HarnessError } from "../../../../../src/core/errors";

function disposeAll(disposers: Array<() => void>): void {
  for (const dispose of disposers) dispose();
}

describe("ContributionCatalog declarations", () => {
  it("pre-declares the reserved root anchor", () => {
    const catalog = new ContributionCatalog();

    expect(catalog.spec(CONTRIBUTION_ROOT)).toEqual({
      kind: "single",
      scope: "root",
    });
    expect(catalog.getVersion(CONTRIBUTION_ROOT)).toBe(0);
    expect(catalog.declarationEpoch(CONTRIBUTION_ROOT)).toBe(0);
  });

  it("declares an anchor and rejects a duplicate declaration", () => {
    const catalog = new ContributionCatalog();
    const dispose = catalog.declare("panel.actions", {
      kind: "list",
      scope: "session",
    });

    expect(catalog.spec("panel.actions")).toEqual({
      kind: "list",
      scope: "session",
    });
    expect(() =>
      catalog.declare("panel.actions", { kind: "single" }),
    ).toThrow(HarnessError);

    dispose();
    expect(catalog.spec("panel.actions")).toBeUndefined();
    // Re-declaring after collapse is allowed and advances the lifetime epoch.
    const epoch = catalog.declarationEpoch("panel.actions");
    catalog.declare("panel.actions", { kind: "single" });
    expect(catalog.declarationEpoch("panel.actions")).toBe(epoch + 1);
  });

  it("refuses an empty anchor key", () => {
    const catalog = new ContributionCatalog();
    expect(() => catalog.declare("", { kind: "single" })).toThrow(HarnessError);
  });

  it("refuses to contribute into an undeclared anchor", () => {
    const catalog = new ContributionCatalog();
    expect(() =>
      catalog.contribute({ anchor: "missing", payload: "x" }),
    ).toThrow(HarnessError);
  });
});

describe("ContributionCatalog ordering", () => {
  it("orders list contributions by priority, then order, then registration", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });

    // Register deliberately out of render order.
    const disposers = [
      catalog.contribute({ anchor: "feed", id: "late", order: 20, payload: "a" }),
      catalog.contribute({ anchor: "feed", id: "first", order: 10, payload: "b" }),
      catalog.contribute({
        anchor: "feed",
        id: "shadow",
        order: 5,
        priority: 1,
        payload: "c",
      }),
      catalog.contribute({ anchor: "feed", id: "tie", order: 10, payload: "d" }),
    ];

    expect(catalog.resolve("feed").map((entry) => entry.id)).toEqual([
      "first",
      "tie",
      "late",
      "shadow",
    ]);

    disposeAll(disposers);
  });

  it("orders single contributions by priority then registration", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("banner", { kind: "single" });

    const first = catalog.contribute({ anchor: "banner", payload: "later" });
    const second = catalog.contribute({
      anchor: "banner",
      payload: "earlier",
      priority: -1,
    });

    expect(catalog.resolve("banner").map((entry) => entry.payload)).toEqual([
      "earlier",
    ]);

    first();
    expect(catalog.resolve("banner").map((entry) => entry.payload)).toEqual([
      "earlier",
    ]);
    second();
    expect(catalog.resolve("banner")).toEqual([]);
  });
});

describe("ContributionCatalog dedupe", () => {
  it("rejects a same-cell registration at the same priority", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });
    catalog.contribute({ anchor: "feed", id: "row", payload: "first" });

    expect(() =>
      catalog.contribute({ anchor: "feed", id: "row", payload: "second" }),
    ).toThrow(HarnessError);
    expect(catalog.resolve("feed").map((entry) => entry.payload)).toEqual([
      "first",
    ]);
  });

  it("rejects a same-cell single registration at the same priority", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("banner", { kind: "single" });
    catalog.contribute({ anchor: "banner", payload: "first" });

    expect(() =>
      catalog.contribute({ anchor: "banner", payload: "second" }),
    ).toThrow(HarnessError);
  });

  it("shadows a higher priority with the lowest live entry", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });

    const high = catalog.contribute({
      anchor: "feed",
      id: "row",
      payload: "high",
      priority: 5,
    });
    const low = catalog.contribute({
      anchor: "feed",
      id: "row",
      payload: "low",
      priority: 1,
    });

    expect(catalog.resolve("feed").map((entry) => entry.payload)).toEqual([
      "low",
    ]);

    low();
    expect(catalog.resolve("feed").map((entry) => entry.payload)).toEqual([
      "high",
    ]);

    high();
    expect(catalog.resolve("feed")).toEqual([]);
  });
});

describe("ContributionCatalog nesting", () => {
  it("resolves a contribution-declared child anchor", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("panel", { kind: "single" });

    const disposeParent = catalog.contribute({
      anchor: "panel",
      payload: "panel",
      children: { "panel.body": { kind: "list", scope: "session" } },
    });
    const disposeChild = catalog.contribute({
      anchor: "panel.body",
      id: "row",
      payload: "child",
    });

    expect(catalog.spec("panel.body")).toEqual({
      kind: "list",
      scope: "session",
    });
    expect(catalog.resolve("panel.body").map((entry) => entry.payload)).toEqual([
      "child",
    ]);
    expect(catalog.tree("panel")[0].children.map((node) => node.anchor)).toEqual(
      ["panel.body"],
    );

    // Disposing the parent collapses the child spec and its contributions.
    disposeParent();
    expect(catalog.spec("panel.body")).toBeUndefined();
    expect(catalog.resolve("panel.body")).toEqual([]);

    // The stale child disposer is a no-op.
    expect(() => disposeChild()).not.toThrow();
    expect(catalog.contributions("panel.body")).toEqual([]);
    expect(catalog.resolve("panel.body")).toEqual([]);
  });
});

describe("ContributionCatalog chain", () => {
  it("elects the first non-null entry in render order", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("renderer", { kind: "chain" });

    catalog.contribute({
      anchor: "renderer",
      payload: "null",
      select: () => null,
    });
    catalog.contribute({
      anchor: "renderer",
      payload: "hit",
      select: () => ({ kind: "hit" }),
    });
    catalog.contribute({
      anchor: "renderer",
      payload: "later",
      select: () => ({ kind: "later" }),
    });
    const winner = catalog
      .contributions("renderer")
      .find((entry) => entry.payload === "hit");

    const election = catalog.electChain("renderer");
    expect(election?.contribution).toBe(winner);
    expect(election?.matched).toEqual({ kind: "hit" });
    // Chain slots keep the raw ledger; election consumes every entry.
    expect(catalog.resolve("renderer")).toHaveLength(3);
  });

  it("returns undefined when every selector abstains", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("renderer", { kind: "chain" });

    catalog.contribute({
      anchor: "renderer",
      payload: "a",
      select: () => null,
    });
    catalog.contribute({
      anchor: "renderer",
      payload: "b",
      select: () => undefined,
    });

    expect(catalog.electChain("renderer")).toBeUndefined();
  });

  it("returns undefined for non-chain anchors", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });
    catalog.contribute({ anchor: "feed", id: "row", payload: "x" });

    expect(catalog.electChain("feed")).toBeUndefined();
  });
});

describe("ContributionCatalog theme isolation", () => {
  it("defaults scope to root and theme to default", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });
    catalog.contribute({ anchor: "feed", id: "row", payload: "x" });

    const [entry] = catalog.resolve("feed");
    expect(contributionThemeAttributes(entry)).toEqual({
      "data-decaf-slot-scope": "root",
      "data-decaf-slot-theme": "default",
    });
  });

  it("keeps contributions with a different scope or theme style-isolated", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });
    catalog.contribute({
      anchor: "feed",
      id: "dark",
      payload: "a",
      scope: "root",
      theme: "dark",
    });
    catalog.contribute({
      anchor: "feed",
      id: "light",
      payload: "b",
      scope: "root",
      theme: "light",
    });
    catalog.contribute({
      anchor: "feed",
      id: "session",
      payload: "c",
      scope: "session",
      theme: "dark",
    });

    const [dark, light, session] = catalog.resolve("feed");
    const darkAttributes = contributionThemeAttributes(dark);
    const lightAttributes = contributionThemeAttributes(light);
    const sessionAttributes = contributionThemeAttributes(session);

    expect(darkAttributes).toEqual({
      "data-decaf-slot-scope": "root",
      "data-decaf-slot-theme": "dark",
    });
    expect(lightAttributes).toEqual({
      "data-decaf-slot-scope": "root",
      "data-decaf-slot-theme": "light",
    });
    expect(sessionAttributes).toEqual({
      "data-decaf-slot-scope": "session",
      "data-decaf-slot-theme": "dark",
    });
    // Style equivalence requires BOTH scope and theme to match.
    expect(JSON.stringify(darkAttributes)).not.toEqual(
      JSON.stringify(lightAttributes),
    );
    expect(JSON.stringify(darkAttributes)).not.toEqual(
      JSON.stringify(sessionAttributes),
    );
  });
});

describe("ContributionCatalog observation", () => {
  it("exposes source snapshots, subscriptions, versions and live state", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });

    const source = catalog.source("feed");
    const listener = jest.fn();
    const unsubscribe = source.subscribe(listener);

    expect(source.getSnapshot()).toEqual([]);

    const versionBefore = catalog.getVersion("feed");
    const epochBefore = catalog.declarationEpoch("feed");
    const dispose = catalog.contribute({
      anchor: "feed",
      id: "row",
      payload: "x",
    });

    const snapshot = source.getSnapshot();
    expect(snapshot).toHaveLength(1);
    expect(listener).toHaveBeenCalled();
    expect(catalog.getVersion("feed")).toBeGreaterThan(versionBefore);
    expect(catalog.declarationEpoch("feed")).toBe(epochBefore);
    expect(catalog.isLive(snapshot[0])).toBe(true);

    dispose();
    expect(source.getSnapshot()).toEqual([]);
    expect(catalog.isLive(snapshot[0])).toBe(false);
    expect(catalog.declarationEpoch("feed")).toBe(epochBefore);

    const callsBeforeUnsubscribe = listener.mock.calls.length;
    unsubscribe();
    const extra = catalog.contribute({ anchor: "feed", id: "other", payload: "y" });
    expect(listener).toHaveBeenCalledTimes(callsBeforeUnsubscribe);
    extra();
  });

  it("does not report an unrelated snapshot as live", () => {
    const catalog = new ContributionCatalog();
    catalog.declare("feed", { kind: "list" });
    catalog.contribute({ anchor: "feed", id: "row", payload: "x" });
    const [entry] = catalog.resolve("feed");

    const foreign: ContributionSnapshot = { ...entry, payload: "copy" };
    expect(catalog.isLive(foreign)).toBe(false);
  });
});
