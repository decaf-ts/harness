/**
 * v2 plugin fixture with no `bundles`: the loader scans this entry module for
 * decorated classes and `definePlugin` definitions, then registers the
 * contributions through the shared server catalog.
 */
import {
  definePlugin,
  page,
  panel,
} from "@decaf-ts/ui-decorators/plugin";

class FixtureSidebarPanel {}
class FixtureReportPage {}

panel({
  id: "fixture-panel",
  slot: "sidebar",
  title: "Fixture Sidebar",
  order: 10,
})(FixtureSidebarPanel);

page({
  id: "fixture-page",
  path: "/fixture-page",
  title: "Fixture Page",
  order: 20,
})(FixtureReportPage);

export { FixtureSidebarPanel, FixtureReportPage };

export const fixtureDefinition = definePlugin({
  id: "harness-catalog-definition",
  setup(ctx) {
    ctx.effect(
      ctx.registry.registerFlowStep({
        kind: "flow",
        id: "fixture-definition-flow",
        phase: "boot-after",
        component: "FixtureBootStep",
        order: 30,
      })
    );
  },
});
