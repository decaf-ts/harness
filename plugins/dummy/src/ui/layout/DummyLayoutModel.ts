/**
 * @module harness-dummy/ui/layout/DummyLayoutModel
 * @description Form B of the settings page: tabs over cards, as the General page.
 * @summary A layout is a model: each property is a position (`top`, `left`, `main`, `right`, `bottom`, `footer`) and `@uislot`
 * says what is drawn there, a component or a model with more positions. There is no logic, class or spacing here.
 *
 * To add a card: one component that draws `ngx-decaf-harness-settings-card`, in the next free position of the model of its tab and
 * in the next `row`; raise the number of rows of that model. To add a tab: one model as the ones below, and a line in `tabs`.
 * A page with only one group of fields needs none of this: form A, in `DummyPlugin`.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfCardTitleComponent, DcfSectionComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsTabsComponent, harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessDummyGroupComponent } from "../components/group/group.component";
import { DcfHarnessDummyGuestComponent } from "../components/guest/guest.component";
import { DcfHarnessDummyNotesComponent } from "../components/notes/notes.component";

// The space between the cards: one row of the layout for each card, with the `medium` gap of the library, 24px at any width. In
// the same row they would be 12px apart. The gap goes here, since a tab is drawn from its model alone.
/**
 * @description First tab: `top` the fields of the settings, `main` the card another plugin adds
 * @class DummyGeneralModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1, 2, { gap: "medium" })
@model()
export class DummyGeneralModel extends Model {
  constructor(args: ModelArg<DummyGeneralModel> = {}) {
    super(args);
  }

  // One card for each group: a second group is another line as this one, with its title and its `fields` of the same model.
  @uislot(DcfHarnessDummyGroupComponent, { title: "dummy.groups.answer", fields: ["reply", "repeat", "letters", "lines"], row: 1 })
  top!: string;

  // The last one of the tab: it draws nothing while no plugin brings a card.
  @uislot(DcfHarnessDummyGuestComponent, { row: 2 })
  main!: string;
}

/**
 * @description Second tab: `main` the list of records
 * @class DummyNotesModel
 * @extends Model
 */
@uilayout("ngx-decaf-section", 1)
@model()
export class DummyNotesModel extends Model {
  constructor(args: ModelArg<DummyNotesModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessDummyNotesComponent)
  main!: string;
}

/**
 * @description Settings section of the dummy plugin: `top` the title, `main` the tabs
 * @class DummyLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 2, { body: "blank", gap: "none" })
@model()
export class DummyLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfCardTitleComponent,
    DcfHarnessSettingsTabsComponent,
    DcfHarnessDummyGroupComponent,
    DcfHarnessDummyGuestComponent,
    DcfHarnessDummyNotesComponent,
  ];

  constructor(args: ModelArg<DummyLayoutModel> = {}) {
    super(args);
  }

  // As in General, the tabs are the title one sees, and only screen readers get this one. Without tabs, leave `className` out.
  @uielement("ngx-decaf-card-title", {
    ...harnessSettingsHeading.title,
    content: "dummy.settings.title",
    className: "sr-only",
    col: "full",
    row: 1,
  })
  override top!: string;

  @uislot(DcfHarnessSettingsTabsComponent, {
    tabs: [
      { title: "dummy.tabs.general", layout: DummyGeneralModel },
      { title: "dummy.tabs.notes", layout: DummyNotesModel },
    ],
    row: 2,
  })
  override main!: string;
}
