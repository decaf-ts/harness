/**
 * @module harness-plugin-sdk/tests/unit/contributions.test
 * @summary Unit coverage for decorator contribution scanning: namespace
 * scanning, `kind:id` de-duplication, plugin-id stamping, kind filtering, and
 * deterministic ordering.
 */

import { describe, expect } from "vitest";
import {
  locale,
  page,
  panel,
  type PluginContribution,
} from "../../src/index";
import {
  collectContributions,
  collectContributionsOfKind,
  contributionKey,
  dedupeContributions,
  orderContributions,
  withPluginId,
} from "../../src/shared/contributions";

@panel({ id: "panel.one", slot: "sidebar", title: "one", order: 20 })
class PanelOne {}

@page({ path: "page-one", title: "Page one" })
class PageOne {}

@locale({ namespace: "one", files: ["./en.json"] })
class LocaleOne {}

@panel({ id: "panel.duplicate", slot: "first", title: "first" })
class DuplicateFirst {}

@panel({ id: "panel.duplicate", slot: "second", title: "second" })
class DuplicateSecond {}

function make(
  id: string,
  order?: number,
  kind: PluginContribution["kind"] = "panel"
): PluginContribution {
  return {
    kind,
    id,
    ...(kind === "panel" ? { slot: "sidebar" } : {}),
    ...(typeof order === "number" ? { order } : {}),
  } as PluginContribution;
}

describe("contributionKey", () => {
  it("combines kind and id", () => {
    expect(contributionKey(make("alpha"))).toBe("panel:alpha");
    expect(contributionKey(make("home", undefined, "page"))).toBe("page:home");
  });
});

describe("collectContributions", () => {
  it("reads decorator metadata from class constructors", () => {
    const contributions = collectContributions([PanelOne, PageOne, LocaleOne]);

    expect(contributions.map((entry) => entry.kind)).toEqual([
      "panel",
      "page",
      "locale",
    ]);
    expect(contributions.map((entry) => entry.id)).toEqual([
      "panel.one",
      "page-one",
      "one",
    ]);
  });

  it("reads decorator metadata from instances", () => {
    const contributions = collectContributions(new PanelOne());
    expect(contributions).toHaveLength(1);
    expect(contributions[0].id).toBe("panel.one");
  });

  it("scans a module-namespace-like object's exported classes", () => {
    const namespace = { PanelOne, PageOne, LocaleOne };
    const contributions = collectContributions(namespace);

    expect(contributions).toHaveLength(3);
    expect(contributions.map((entry) => entry.id).sort()).toEqual([
      "one",
      "page-one",
      "panel.one",
    ]);
  });

  it("de-duplicates by kind:id keeping the last definition", () => {
    const contributions = collectContributions([
      DuplicateFirst,
      DuplicateSecond,
    ]);

    expect(contributions).toHaveLength(1);
    expect(contributions[0]).toMatchObject({
      kind: "panel",
      id: "panel.duplicate",
      slot: "second",
      title: "second",
    });
  });

  it("de-duplicates an explicit list with a later same-key entry", () => {
    const deduped = dedupeContributions([
      make("alpha"),
      make("beta"),
      { ...make("alpha"), order: 5 } as PluginContribution,
    ]);

    expect(deduped.map((entry) => entry.id)).toEqual(["alpha", "beta"]);
    expect(deduped[0]).toMatchObject({ id: "alpha", order: 5 });
  });

  it("returns an empty list for no sources, empty arrays, and undecorated values", () => {
    expect(collectContributions()).toEqual([]);
    expect(collectContributions([])).toEqual([]);
    expect(collectContributions({})).toEqual([]);
    expect(collectContributions([{} as object])).toEqual([]);
  });
});

describe("collectContributionsOfKind", () => {
  it("narrows to the requested kind", () => {
    const panels = collectContributionsOfKind([PanelOne, PageOne], "panel");
    expect(panels).toHaveLength(1);
    expect(panels[0].kind).toBe("panel");
    expect(panels[0].id).toBe("panel.one");
  });
});

describe("withPluginId", () => {
  it("stamps only contributions that lack a plugin id", () => {
    const stamped = withPluginId(
      [
        make("alpha"),
        { ...make("beta"), pluginId: "owner" } as PluginContribution,
      ],
      "notes"
    );

    expect(stamped[0].pluginId).toBe("notes");
    expect(stamped[1].pluginId).toBe("owner");
  });

  it("does not mutate the input records", () => {
    const input = [make("alpha")];
    const stamped = withPluginId(input, "notes");

    expect(input[0].pluginId).toBeUndefined();
    expect(stamped[0].pluginId).toBe("notes");
  });
});

describe("orderContributions", () => {
  it("sorts by order (omitted last) then id", () => {
    const ordered = orderContributions([
      make("zulu"),
      make("beta", 5),
      make("alpha", 5),
      make("middle", 1),
    ]);

    expect(ordered.map((entry) => entry.id)).toEqual([
      "middle",
      "alpha",
      "beta",
      "zulu",
    ]);
  });

  it("returns a new array and leaves the input untouched", () => {
    const input = [make("b", 2), make("a", 1)];
    const ordered = orderContributions(input);

    expect(ordered).not.toBe(input);
    expect(input.map((entry) => entry.id)).toEqual(["b", "a"]);
    expect(ordered.map((entry) => entry.id)).toEqual(["a", "b"]);
  });
});
