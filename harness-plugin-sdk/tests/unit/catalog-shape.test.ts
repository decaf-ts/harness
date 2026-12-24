/**
 * @module harness-plugin-sdk/tests/unit/catalog-shape.test
 * @summary Unit coverage for the endpoint-shaped `ContributionCatalog`:
 * exactly the `GET /plugins/ui-contributions` keys, per-kind grouping, and
 * deterministic ordering across repeated builds.
 */

import { describe, expect } from "vitest";
import type {
  FlowStepContribution,
  LocaleNamespaceContribution,
  OpenContribution,
  PageContribution,
  PanelContribution,
  PluginContribution,
  ThemeContribution,
} from "../../src/index";
import {
  catalogFromContributions,
  type ContributionCatalog,
} from "../../src/shared/catalog";

const panelLate: PanelContribution = {
  kind: "panel",
  id: "zeta",
  slot: "sidebar",
  order: 30,
};
const panelEarly: PanelContribution = {
  kind: "panel",
  id: "alpha",
  slot: "sidebar",
  order: 10,
};
const pageSecond: PageContribution = {
  kind: "page",
  id: "second",
  path: "second",
};
const pageFirst: PageContribution = {
  kind: "page",
  id: "first",
  path: "first",
};
const flowLate: FlowStepContribution = {
  kind: "flow",
  id: "boot-after:Zeta",
  phase: "boot-after",
};
const flowEarly: FlowStepContribution = {
  kind: "flow",
  id: "boot-after:Alpha",
  phase: "boot-after",
};
const themeLate: ThemeContribution = {
  kind: "theme",
  id: "zulu",
  name: "zulu",
  stylesheets: ["./zulu.css"],
};
const themeEarly: ThemeContribution = {
  kind: "theme",
  id: "bravo",
  name: "bravo",
  stylesheets: ["./bravo.css"],
};
const localeLate: LocaleNamespaceContribution = {
  kind: "locale",
  id: "zz",
  namespace: "zz",
  files: ["./zz.json"],
};
const localeEarly: LocaleNamespaceContribution = {
  kind: "locale",
  id: "aa",
  namespace: "aa",
  files: ["./aa.json"],
};
const commandRun: OpenContribution = {
  kind: "command",
  id: "run",
  order: 5,
  data: { label: "Run" },
};

const unordered: PluginContribution[] = [
  panelLate,
  pageSecond,
  flowLate,
  themeLate,
  localeLate,
  panelEarly,
  pageFirst,
  flowEarly,
  themeEarly,
  localeEarly,
];

const ENDPOINT_KEYS = [
  "byKind",
  "catalogRevision",
  "flow",
  "generators",
  "locales",
  "pages",
  "panels",
  "theme",
];

describe("ContributionCatalog endpoint shape", () => {
  it("has exactly the GET /plugins/ui-contributions keys", () => {
    const catalog: ContributionCatalog = catalogFromContributions(
      unordered,
      11
    );

    expect(Object.keys(catalog).sort()).toEqual(ENDPOINT_KEYS);
    expect(catalog.catalogRevision).toBe(11);
    expect(Array.isArray(catalog.panels)).toBe(true);
    expect(Array.isArray(catalog.pages)).toBe(true);
    expect(Array.isArray(catalog.flow)).toBe(true);
    expect(Array.isArray(catalog.theme)).toBe(true);
    expect(Array.isArray(catalog.locales)).toBe(true);
    expect(Array.isArray(catalog.generators)).toBe(true);
    expect(catalog.byKind).toEqual({});
  });

  it("round-trips through JSON without changing the wire shape", () => {
    const catalog = catalogFromContributions(unordered, 4);
    const decoded = JSON.parse(JSON.stringify(catalog)) as ContributionCatalog;

    expect(decoded).toEqual(catalog);
    expect(Object.keys(decoded).sort()).toEqual(ENDPOINT_KEYS);
  });

  it("carries open contributions in byKind without changing the wire keys", () => {
    const catalog = catalogFromContributions([...unordered, commandRun], 4);
    const decoded = JSON.parse(JSON.stringify(catalog)) as ContributionCatalog;

    expect(Object.keys(catalog).sort()).toEqual(ENDPOINT_KEYS);
    expect(Object.keys(catalog.byKind)).toEqual(["command"]);
    expect(catalog.byKind.command.map((entry) => entry.id)).toEqual(["run"]);
    expect(decoded).toEqual(catalog);
  });

  it("groups every contribution into its kind bucket", () => {
    const catalog = catalogFromContributions(unordered);

    expect(catalog.panels).toHaveLength(2);
    expect(catalog.pages).toHaveLength(2);
    expect(catalog.flow).toHaveLength(2);
    expect(catalog.theme).toHaveLength(2);
    expect(catalog.locales).toHaveLength(2);
  });

  it("orders each kind deterministically by order then id", () => {
    const catalog = catalogFromContributions(unordered);

    expect(catalog.panels.map((entry) => entry.id)).toEqual([
      "alpha",
      "zeta",
    ]);
    expect(catalog.pages.map((entry) => entry.id)).toEqual([
      "first",
      "second",
    ]);
    expect(catalog.flow.map((entry) => entry.id)).toEqual([
      "boot-after:Alpha",
      "boot-after:Zeta",
    ]);
    expect(catalog.theme.map((entry) => entry.id)).toEqual(["bravo", "zulu"]);
    expect(catalog.locales.map((entry) => entry.id)).toEqual(["aa", "zz"]);
  });

  it("produces the same catalog on repeated builds", () => {
    const first = catalogFromContributions(unordered, 2);
    const second = catalogFromContributions([...unordered].reverse(), 2);

    expect(second).toEqual(first);
  });
});
