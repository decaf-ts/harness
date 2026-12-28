/**
 * @module harness-core/ui/layout/ShortcutsLayoutModel
 * @description Layout of the Keyboard shortcuts section of the settings.
 * @summary `top` the title with Restore all; `main` the search and one card for each owner.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout, uilayoutprop, uionclick } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessShortcutsComponent } from "../components/shortcuts/shortcuts.component";
import { ShortcutsHeadingHandler } from "../handlers/shortcuts-heading.handler";

/**
 * @description Title and Restore all button over the shortcuts
 * @class ShortcutsHeadingModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", true)
@model()
export class ShortcutsHeadingModel extends Model {
  constructor(args: ModelArg<ShortcutsHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { content: "settings.menu.shortcuts", translatable: true, ariaLevel: "1" })
  @uilayoutprop("expand", 1)
  left!: string;

  @uielement("ngx-decaf-button", {
    label: "shortcuts.restoreAll",
    type: "button",
    fill: "outline",
    size: "small",
  })
  @uionclick(() => ShortcutsHeadingHandler)
  @uilayoutprop("auto", 1)
  right!: string;
}

/**
 * @description Keyboard shortcuts section of the settings
 * @class ShortcutsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class ShortcutsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  static ngxProviders = [DcfSectionComponent, DcfHarnessShortcutsComponent];

  constructor(args: ModelArg<ShortcutsLayoutModel> = {}) {
    super(args);
  }

  @uislot(ShortcutsHeadingModel, { flexMode: true, breakpoint: "medium" })
  override top!: string;

  @uislot(DcfHarnessShortcutsComponent)
  override main!: string;
}
