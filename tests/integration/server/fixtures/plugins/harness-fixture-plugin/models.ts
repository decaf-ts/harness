import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  model,
  required,
  type ModelArg,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/**
 * Global key the plain-ESM bundle reads to find the Jest-transformed models.
 * The plugin loader imports bundles through raw Node ESM, which has a separate
 * module registry from the test transform; handing the decorated classes over
 * on `globalThis` keeps decoration metadata in the same registry as the server
 * under test.
 */
export const FIXTURE_MODELS_GLOBAL = "__HARNESS_FIXTURE_PLUGIN_MODELS__";

/**
 * A real decorated model shipped by the fixture plugin. The REST route for it
 * only exists when the plugin registers it before the Nest model module is
 * built.
 */
@table("harness_fixture_widgets")
@uimodel("div", { class: "fixture-widget" })
@model()
export class FixtureWidget extends Model {
  constructor(data?: ModelArg<FixtureWidget>) {
    super(data);
  }

  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "fixture.widget.id.label",
    hidden: true,
  })
  id!: string;

  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "fixture.widget.label.label",
  })
  label!: string;

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "fixture.widget.note.label",
  })
  note?: string;
}

/**
 * A UI-model extension: same persisted shape, different `@uimodel` tag and an
 * extra decorated field. Its metadata is observable through the
 * `@decaf-ts/ui-decorators` model reflection helpers.
 */
@uimodel("section", { class: "fixture-widget-panel" })
@model()
export class FixtureWidgetPanel extends FixtureWidget {
  constructor(data?: ModelArg<FixtureWidgetPanel>) {
    super(data);
  }

  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "fixture.widget.panel.banner.label",
  })
  banner?: string;
}

/**
 * Publishes the decorated classes for the plugin bundle.
 */
export function installFixtureModels(): void {
  (globalThis as Record<string, unknown>)[FIXTURE_MODELS_GLOBAL] = {
    FixtureWidget,
    FixtureWidgetPanel,
  };
}
