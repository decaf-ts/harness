/**
 * @module harness-plugin-sdk/tests/unit/catalog.test
 * @summary Unit coverage for the revisioned contribution catalog: grouping by
 * kind, deterministic ordering, lookups, sizing, flattening, and the empty
 * catalog default.
 */

import { describe, expect } from "vitest";
import type {
  OpenContribution,
  PluginContribution,
  ThemeContribution,
  LocaleNamespaceContribution,
  FlowStepContribution,
  PageContribution,
  PanelContribution,
} from "../../src/index";
import {
  catalogContributions,
  catalogFromContributions,
  catalogSize,
  contributionsOfKind,
  emptyCatalog,
  findContribution,
  hasContribution,
} from "../../src/shared/catalog";

const panelB: PanelContribution = {
  kind: "panel",
  id: "b",
  slot: "sidebar",
  order: 20,
};
const panelA: PanelContribution = {
  kind: "panel",
  id: "a",
  slot: "sidebar",
  order: 10,
};
const pageHome: PageContribution = { kind: "page", id: "home", path: "home" };
const flowBoot: FlowStepContribution = {
  kind: "flow",
  id: "boot-after:Warmup",
  phase: "boot-after",
};
const themeDark: ThemeContribution = {
  kind: "theme",
  id: "dark",
  name: "dark",
  stylesheets: ["./dark.css"],
};
const localeNotes: LocaleNamespaceContribution = {
  kind: "locale",
  id: "notes",
  namespace: "notes",
  files: ["./en.json"],
};
const commandRun: OpenContribution = {
  kind: "command",
  id: "run",
  order: 5,
  data: { label: "Run" },
};
const commandStop: OpenContribution = {
  kind: "command",
  id: "stop",
  order: 1,
  data: { label: "Stop" },
};

const all: PluginContribution[] = [
  panelB,
  pageHome,
  panelA,
  flowBoot,
  themeDark,
  localeNotes,
];

describe("emptyCatalog", () => {
  it("creates an empty catalog at the requested revision", () => {
    expect(emptyCatalog()).toEqual({
      catalogRevision: 0,
      panels: [],
      pages: [],
      flow: [],
      theme: [],
      locales: [],
      generators: [],
      byKind: {},
    });
    expect(emptyCatalog(9).catalogRevision).toBe(9);
  });
});

describe("catalogFromContributions", () => {
  it("groups contributions by kind and defaults the revision to 1", () => {
    const catalog = catalogFromContributions(all);

    expect(catalog.catalogRevision).toBe(1);
    expect(catalog.panels.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(catalog.pages.map((entry) => entry.id)).toEqual(["home"]);
    expect(catalog.flow.map((entry) => entry.id)).toEqual(["boot-after:Warmup"]);
    expect(catalog.theme.map((entry) => entry.id)).toEqual(["dark"]);
    expect(catalog.locales.map((entry) => entry.id)).toEqual(["notes"]);
    expect(catalogSize(catalog)).toBe(6);
  });

  it("honors an explicit catalog revision", () => {
    const catalog = catalogFromContributions([panelA], 42);
    expect(catalog.catalogRevision).toBe(42);
  });

  it("sorts panels deterministically by order", () => {
    const catalog = catalogFromContributions([panelB, panelA]);
    expect(catalog.panels.map((entry) => entry.id)).toEqual(["a", "b"]);
  });
});

describe("catalog open kinds", () => {
  const catalog = catalogFromContributions([panelA, commandRun, commandStop]);

  it("groups non-base contributions into the byKind buckets", () => {
    expect(catalog.panels.map((entry) => entry.id)).toEqual(["a"]);
    expect(catalog.byKind.command.map((entry) => entry.id)).toEqual([
      "stop",
      "run",
    ]);
  });

  it("sizes and flattens the open buckets alongside the base kinds", () => {
    expect(catalogSize(catalog)).toBe(3);
    expect(catalogContributions(catalog)).toHaveLength(3);
  });

  it("finds and reports open contributions by kind and id", () => {
    expect(hasContribution(catalog, "command", "run")).toBe(true);
    expect(hasContribution(catalog, "command", "missing")).toBe(false);
    expect(hasContribution(catalog, "unknown", "run")).toBe(false);
  });
});

describe("catalog lookups", () => {
  const catalog = catalogFromContributions(all, 3);

  it("returns every contribution of one kind", () => {
    expect(contributionsOfKind(catalog, "panel").map((entry) => entry.id)).toEqual(
      ["a", "b"]
    );
    expect(contributionsOfKind(catalog, "theme").map((entry) => entry.id)).toEqual(
      ["dark"]
    );
  });

  it("finds a contribution by kind and id", () => {
    expect(findContribution(catalog, "locale", "notes")).toBe(localeNotes);
    expect(findContribution(catalog, "page", "missing")).toBeUndefined();
  });

  it("reports whether a contribution is present", () => {
    expect(hasContribution(catalog, "flow", "boot-after:Warmup")).toBe(true);
    expect(hasContribution(catalog, "flow", "boot-before:Warmup")).toBe(false);
  });

  it("flattens the catalog back into a contribution list", () => {
    const flat = catalogContributions(catalog);

    expect(flat).toHaveLength(6);
    expect(flat.map((entry) => entry.id).sort()).toEqual(
      all.map((entry) => entry.id).sort()
    );
  });
});
