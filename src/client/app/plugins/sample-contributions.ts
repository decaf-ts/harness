import "reflect-metadata";
import {
  Model,
  type ModelArg,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import {
  uielement,
  uimodel,
  uion,
} from "@decaf-ts/ui-decorators";
import {
  collectPluginContributions,
  locale,
  page,
  panel,
  theme,
  type PluginContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type { PluginComponentConstructor } from "./plugin-module-loader";

/**
 * @description Observable evidence that the `@uion` event path fired.
 * @summary Each sample contribution exposes a click field wired through the
 * existing `@uion("handleClick", …)` decorator and rendered by the
 * `harness-sample-event-field` surface, which dispatches the parsed handler on
 * click; the handler increments this counter and mirrors it to
 * `<html data-harness-uion-clicks>` so a visual or automated check can see the
 * decorator-driven path working.
 * @type {{ clicks: number }}
 * @const SAMPLE_UION_TRACE
 * @category Client
 */
export const SAMPLE_UION_TRACE = { clicks: 0 };

const sampleClickHandler = () => (): void => {
  SAMPLE_UION_TRACE.clicks += 1;
  const documentRef = (globalThis as unknown as { document?: Document }).document;
  documentRef?.documentElement?.setAttribute(
    "data-harness-uion-clicks",
    String(SAMPLE_UION_TRACE.clicks),
  );
};

/**
 * @description Build-time sidebar sample contribution.
 * @class SampleSidebarPanel
 * @extends Model
 * @category Client
 */
@panel({
  id: "sample.sidebar",
  slot: "sidebar",
  title: "harness.plugins.samples.sidebar.title",
  order: 10,
  weight: 1,
  width: "auto",
  collapsible: true,
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-sample-panel" })
@model()
export class SampleSidebarPanel extends Model {
  constructor(data?: ModelArg<SampleSidebarPanel>) {
    super(data);
  }

  @prop()
  @uielement("harness-sample-event-field", {
    label: "harness.plugins.samples.sidebar.field",
  })
  @uion("handleClick", sampleClickHandler)
  message = "sidebar";
}

/**
 * @description Build-time dock sample contribution.
 * @class SampleDockPanel
 * @extends Model
 * @category Client
 */
@panel({
  id: "sample.dock",
  slot: "dock",
  title: "harness.plugins.samples.dock.title",
  order: 10,
  weight: 1,
  width: "auto",
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-sample-panel" })
@model()
export class SampleDockPanel extends Model {
  constructor(data?: ModelArg<SampleDockPanel>) {
    super(data);
  }

  @prop()
  @uielement("harness-sample-event-field", {
    label: "harness.plugins.samples.dock.field",
  })
  @uion("handleClick", sampleClickHandler)
  message = "dock";
}

/**
 * @description Build-time chat-region sample contribution.
 * @class SampleChatRegionPanel
 * @extends Model
 * @category Client
 */
@panel({
  id: "sample.chat-region",
  slot: "chat-region",
  title: "harness.plugins.samples.chatRegion.title",
  order: 10,
  weight: 1,
  width: "auto",
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-sample-panel" })
@model()
export class SampleChatRegionPanel extends Model {
  constructor(data?: ModelArg<SampleChatRegionPanel>) {
    super(data);
  }

  @prop()
  @uielement("harness-sample-event-field", {
    label: "harness.plugins.samples.chatRegion.field",
  })
  @uion("handleClick", sampleClickHandler)
  message = "chat-region";
}

/**
 * @description Build-time desktop overlay sample contribution.
 * @class SampleOverlayPanel
 * @extends Model
 * @category Client
 */
@panel({
  id: "sample.desktop-overlay",
  slot: "desktop.overlay",
  title: "harness.plugins.samples.overlay.title",
  layer: "over",
  position: { right: 24, bottom: 24 },
  z: 40,
  order: 10,
  width: "18rem",
  pointerEvents: "auto",
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-sample-panel" })
@model()
export class SampleOverlayPanel extends Model {
  constructor(data?: ModelArg<SampleOverlayPanel>) {
    super(data);
  }

  @prop()
  @uielement("harness-sample-event-field", {
    label: "harness.plugins.samples.overlay.field",
  })
  @uion("handleClick", sampleClickHandler)
  message = "desktop.overlay";
}

/**
 * @description Build-time page sample contribution.
 * @class SamplePage
 * @extends Model
 * @category Client
 */
@page({
  id: "sample-page",
  path: "/plugin-demo/sample-page",
  title: "harness.plugins.samples.page.title",
  order: 10,
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-sample-page" })
@model()
export class SamplePage extends Model {
  constructor(data?: ModelArg<SamplePage>) {
    super(data);
  }

  @prop()
  @uielement("harness-sample-event-field", {
    label: "harness.plugins.samples.page.field",
  })
  @uion("handleClick", sampleClickHandler)
  message = "page";
}

/**
 * @description Build-time theme contribution used by the workflow demo.
 * @summary Ships a stylesheet under the client assets so the theme service can
 * attach and remove a real `<link data-plugin data-theme>` element when this
 * page mounts and unmounts.
 * @class SampleTheme
 * @category Client
 */
@theme({
  id: "sample.theme",
  name: "harness-sample",
  pluginId: "harness-samples",
  order: 20,
  stylesheets: ["/assets/plugin-samples/sample-theme.css"],
})
export class SampleTheme {}

/**
 * @description Build-time locale contribution used by the workflow demo.
 * @summary Contributes the `harnessPluginSample` namespace in both interface
 * languages through `{lang}` files resolved by the plugin asset resolver.
 * @class SampleLocale
 * @category Client
 */
@locale({
  id: "sample.locale",
  namespace: "harnessPluginSample",
  pluginId: "harness-samples",
  order: 20,
  files: ["/assets/plugin-samples/locale/{lang}.json"],
})
export class SampleLocale {}

/**
 * @description Pairs every rendered sample contribution with its model constructor.
 * @summary The demo page registers these locally; production plugins arrive
 * through the catalog instead.
 * @type {Array<{ contribution: PluginContribution; component: PluginComponentConstructor }>}
 * @const SAMPLE_CONTRIBUTIONS
 * @category Client
 */
export const SAMPLE_CONTRIBUTIONS: ReadonlyArray<{
  contribution: PluginContribution;
  component: PluginComponentConstructor;
}> = [
  { contribution: panelContribution(SampleSidebarPanel), component: SampleSidebarPanel },
  { contribution: panelContribution(SampleDockPanel), component: SampleDockPanel },
  {
    contribution: panelContribution(SampleChatRegionPanel),
    component: SampleChatRegionPanel,
  },
  {
    contribution: panelContribution(SampleOverlayPanel),
    component: SampleOverlayPanel,
  },
  { contribution: pageContribution(SamplePage), component: SamplePage },
];

/**
 * @description Theme and locale samples with no rendered component.
 * @summary Registered by the demo page alongside {@link SAMPLE_CONTRIBUTIONS};
 * the theme service attaches their stylesheets and the i18n service merges the
 * `harnessPluginSample` namespace.
 * @type {ReadonlyArray<PluginContribution>}
 * @const SAMPLE_THEME_CONTRIBUTIONS
 * @category Client
 */
export const SAMPLE_THEME_CONTRIBUTIONS: ReadonlyArray<PluginContribution> = [
  themeContribution(SampleTheme),
  localeContribution(SampleLocale),
];

function panelContribution(
  target: PluginComponentConstructor,
): PluginContribution {
  return contributionOf(target, "panel") as PluginContribution;
}

function pageContribution(
  target: PluginComponentConstructor,
): PluginContribution {
  return contributionOf(target, "page") as PluginContribution;
}

function themeContribution(
  target: PluginComponentConstructor,
): PluginContribution {
  return contributionOf(target, "theme") as PluginContribution;
}

function localeContribution(
  target: PluginComponentConstructor,
): PluginContribution {
  return contributionOf(target, "locale") as PluginContribution;
}

function contributionOf(
  target: PluginComponentConstructor,
  kind: PluginContribution["kind"],
): PluginContribution {
  const found = collectPluginContributions(target).find(
    (entry) => entry.kind === kind,
  );
  if (!found) {
    throw new Error(
      `Sample ${kind} contribution metadata is missing on ${target.name}`,
    );
  }
  return found;
}
