import "reflect-metadata";
import {
  GENERIC_CONTRIBUTION_KINDS,
  catalogFromContributions,
  catalogSize,
  createGenericKindRegistry,
  defineBoardColumn,
  defineBoardSource,
  defineChatCard,
  defineCommand,
  defineInspectorTab,
  defineSettingsSection,
  defineStatusItem,
  defineToolbarAction,
  isBaseContributionKind,
  openContributionsOfKind,
  type AnyPluginContribution,
} from "@decaf-ts/integrations/plugins/sdk";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { describe, it, expect } from "vitest";

const PLUGIN = "reconciliation-plugin";

const baseContributions: AnyPluginContribution[] = [
  { kind: "panel", id: "panel.sidebar", slot: "sidebar", order: 1, pluginId: PLUGIN },
  { kind: "page", id: "/notes", path: "/notes", pluginId: PLUGIN },
  { kind: "flow", id: "boot:init", phase: "boot-before", order: 2, pluginId: PLUGIN },
  {
    kind: "theme",
    id: "dark",
    name: "dark",
    stylesheets: ["dark.css"],
    pluginId: PLUGIN,
  },
  {
    kind: "locale",
    id: "en",
    namespace: "en",
    files: ["en.json"],
    pluginId: PLUGIN,
  },
  {
    kind: "generator",
    id: "gen:docs",
    phase: "before-parse",
    handler: "docs",
    pluginId: PLUGIN,
  },
];

const genericContributions: AnyPluginContribution[] = [
  defineCommand({ id: "cmd.late", title: "Late", order: 5, pluginId: PLUGIN }),
  defineCommand({ id: "cmd.early", title: "Early", order: 1, pluginId: PLUGIN }),
  defineSettingsSection({
    id: "settings.general",
    title: "General",
    pluginId: PLUGIN,
  }),
  defineInspectorTab({
    id: "inspector.props",
    title: "Properties",
    component: "PropsTab",
    pluginId: PLUGIN,
  }),
  defineBoardSource({
    id: "board.git",
    title: "Git",
    provider: "git",
    pluginId: PLUGIN,
  }),
  defineBoardColumn({
    id: "col.todo",
    title: "Todo",
    sourceId: "board.git",
    pluginId: PLUGIN,
  }),
  defineToolbarAction({ id: "toolbar.save", title: "Save", pluginId: PLUGIN }),
  defineStatusItem({ id: "status.branch", title: "Branch", pluginId: PLUGIN }),
  defineChatCard({
    id: "card.diff",
    title: "Diff",
    renderer: "diff",
    pluginId: PLUGIN,
  }),
];

const allContributions = [...baseContributions, ...genericContributions];

function buildRegistry(): ContributionRegistry {
  const registry = new ContributionRegistry(new EventBus());
  for (const contribution of allContributions) {
    registry.register(contribution, { pluginId: PLUGIN });
  }
  return registry;
}

describe("authoring catalog vs harness runtime catalog reconciliation", () => {
  const authoring = catalogFromContributions(allContributions, 4);
  const host = buildRegistry().catalog();

  it("agrees on every base-kind bucket", () => {
    expect(host.panels.map((entry) => entry.id)).toEqual(
      authoring.panels.map((entry) => entry.id)
    );
    expect(host.pages.map((entry) => entry.id)).toEqual(
      authoring.pages.map((entry) => entry.id)
    );
    expect(host.flow.map((entry) => entry.id)).toEqual(
      authoring.flow.map((entry) => entry.id)
    );
    expect(host.theme.map((entry) => entry.id)).toEqual(
      authoring.theme.map((entry) => entry.id)
    );
    expect(host.locales.map((entry) => entry.id)).toEqual(
      authoring.locales.map((entry) => entry.id)
    );
    expect(host.generators.map((entry) => entry.id)).toEqual(
      authoring.generators.map((entry) => entry.id)
    );
  });

  it("agrees on all eight generic kind buckets", () => {
    expect(Object.keys(host.byKind).sort()).toEqual(
      [...GENERIC_CONTRIBUTION_KINDS].sort()
    );

    for (const kind of GENERIC_CONTRIBUTION_KINDS) {
      expect(openContributionsOfKind(host, kind)).toEqual(
        openContributionsOfKind(authoring, kind)
      );
    }
  });

  it("agrees on the total contribution set", () => {
    const hostIds = [
      ...host.panels,
      ...host.pages,
      ...host.flow,
      ...host.theme,
      ...host.locales,
      ...host.generators,
      ...Object.values(host.byKind).flat(),
    ]
      .map((entry) => entry.id)
      .sort();

    const authoringIds = [
      ...authoring.panels,
      ...authoring.pages,
      ...authoring.flow,
      ...authoring.theme,
      ...authoring.locales,
      ...authoring.generators,
      ...Object.values(authoring.byKind).flat(),
    ]
      .map((entry) => entry.id)
      .sort();

    expect(hostIds).toEqual(authoringIds);
    expect(catalogSize(authoring)).toBe(allContributions.length);
  });
});

describe("unregistered kinds in the harness runtime catalog", () => {
  it("stores an unregistered kind as inert instead of throwing", () => {
    const registry = new ContributionRegistry(new EventBus());

    expect(() =>
      registry.register(
        {
          kind: "unregistered-kind",
          id: "inert.one",
          data: { note: "stored, never fatal" },
        },
        { pluginId: PLUGIN }
      )
    ).not.toThrow();

    const catalog = registry.catalog();
    expect(catalog.byKind["unregistered-kind"]).toHaveLength(1);
    expect(catalog.byKind["unregistered-kind"][0]).toMatchObject({
      kind: "unregistered-kind",
      id: "inert.one",
      pluginId: PLUGIN,
    });
    expect(registry.catalogOfKind(catalog, "unregistered-kind")).toHaveLength(1);
    expect(registry.contributions()).toHaveLength(1);
  });

  it("reports an unregistered kind as inert in the generic kind registry", () => {
    const kinds = createGenericKindRegistry();

    expect(isBaseContributionKind("unregistered-kind")).toBe(false);
    expect(kinds.isInert("unregistered-kind")).toBe(true);
    for (const kind of GENERIC_CONTRIBUTION_KINDS) {
      expect(kinds.isInert(kind)).toBe(false);
    }
  });
});
