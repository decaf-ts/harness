# Which decorators each file of a plugin takes

| File | Class | Property |
|:--|:--|:--|
| `src/shared/models/`: data a screen shows | `@table`, `@panel` (form page), `@uimodel`, `@model` | any data decorator (`@pk`, `@prop`, `@required`, `@list`, `@column`, `@transient`, validators, own ones); of the screen, `@readonly`, `@hideOn`, `@hidden`, `@uielement`. Never `@uislot`: the server imports the file and `@uislot` takes an Angular class |
| `src/backend/models/`: data no screen sees | `@table`, `@model`, `@expose("never")` (or `expose("never")(Row)` in the bundle), so that no generated CRUD route writes the row around the checks of the service | `@pk`, `@prop`, `@required`; nothing of the screen |
| `src/ui/layout/`, class that extends `HarnessLayoutModel` | `@uilayout`, `@model` | only `@uislot` |
| `src/ui/layout/`, inner class that extends `Model` | `@uilayout`, `@model` | `@uielement`, `@uislot` or `@uichild`; `@uionclick` and `@uionrender` may go with it, and `@uilayoutprop` with `@uielement` |
| `src/ui/plugin.ts` | `@panel`, only when the page is a layout (a form page has it on the model) | none |
| `src/ui/panels.ts` | `@panel` | none |
| `src/ui/components/` | `@Dynamic`, `@Component` | nothing of Decaf |
| `src/ui/handlers/` | none; extends the base class | none |

- **`@uimodel` or `@uilayout` on a class, never both**: they write the same place, one erases the other.
- **Class names of models are unique in the application and start with the plugin's name**: two with the same name and body
  become one, with the parts of both. Older names stay.
- **`@uislot` in the main layout is a convention**, not a need of the engine: one way to write what agents copy, and it brings
  the `@uilayout` of the model.
- **A part named like the position over it loses `@uilayoutprop`, `@uionclick` and `@uionrender`**: under `@uislot(HeadingModel)
  main`, the `main` of `HeadingModel` gets none; the engine gives them to the first part of that model. Put the width in the
  props of the part, and give a part with a handler another name (`plugins/commands/src/ui/layout/CommandsLayoutModel.ts`).
- **Routed pages of the application** (`src/frontend`, `HarnessPageModel`) are outside that rule: there `@uislot` names a
  region, and `@uielement` draws in the body.

## One position, one decorator

One of `@uislot`, `@uielement`, `@uichild` per position, counting what the base class declares. Otherwise:

| Together | Result |
|:--|:--|
| two of the same kind, or `@uislot(Model)` with `@uichild` | the upper one is drawn, the lower is ignored whole, with no message |
| `@uislot(Component)` with `@uichild`; or base and child class, one giving a component and the other a model | blank page; the error is only in the console: "Only one type of decoration is allowed" |
| `@uislot` with `@uielement` on a region of a routed page | drawn twice, in the region and in the body |

```ts
// Wrong: the lower one is ignored, the filter never shows | Right: one position each
@uislot(HooksHeadingModel)
@uichild(HooksFilterModel.name, "ngx-decaf-section") top!: string;
// ->
@uislot(HooksHeadingModel) top!: string;
@uislot(HooksFilterModel) main!: string;

// Wrong: blank page | Right: the component goes inside the model, or in a position of its own
@uislot(DcfHarnessHooksSettingsComponent)
@uichild(HooksFilterModel.name, "ngx-decaf-section") main!: string;
// ->
@uislot(HooksFilterModel) top!: string;
@uislot(DcfHarnessHooksSettingsComponent) main!: string;

// Wrong: the width is not read, the list takes the whole row | Right: the width in the options
@uislot(DcfHarnessProvidersListComponent)
@uilayoutprop(1) left!: string;
// ->
@uislot(DcfHarnessProvidersListComponent, {}, { layout: 1 }) left!: string;
```

## Who wins in the properties

- On one class the upper decorator wins; nothing is merged.
- Between base and child class they are merged and the child wins, nested objects too. A child that changes the component inherits
  the props of the old one: write each. One that changes a prop with `@uislot(Component)` gets the default row and width again.
- `@uislot(Model, props)` merges with the `@uilayout` of the model and the position wins. `@uichild` does not read that
  `@uilayout`: repeat its options by hand.

## The test

`tests/unit/structure/plugin-structure.test.ts` (rules in `plugin-rules.ts`) checks this contract and the structure of every plugin: files,
entries, wiring, and the template, spec, README, `@Dynamic` and selector of each component. Each failure says what to correct. Only it:

```bash
NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="structure/plugin-structure"
```

The rules read only the direct form: a decorator, a base or a part imported by its name from where it is declared, on a
class declaration with a name. Another form is refused, not skipped; a call as the base of a model or layout
(`extends mix(HarnessLayoutModel)`) too. The `expose("never")(Row)` of a bundle must name the class: a loop over a list is
not read.

Its `PENDING` table names each thing older plugins still owe: it only goes down, and a new plugin starts at zero, with no row
there. `settings-layouts.test.ts` checks the names of the positions.

**Not checked, so read it yourself:**

- a part with `@uilayoutprop` or `@uion*` named like the position over it;
- a class name that does not start with the plugin's name (only that no two are equal);
- the values of a width, and the sum of a row;
- a decorator applied by a call (`uielement(...)(Model.prototype, "x")`), except `expose("never")(Row)`;
- the decorators of the application (`src/`), read only for the names of its models;
- `require()` in `shared/`;
- `@uion*` on a property that draws nothing.

## Width of a part

Optional: only to change or force the size of a column. Without it a part takes the whole row in a grid (`@uilayout(tag, 4)`) and
an equal share in flex (`@uilayout(tag, true)`). `@uilayoutprop(col, row)`, `col` in the props and `layout` in the options take:

| Value | The part takes |
|:--|:--|
| a number | in a grid, that many of its columns (`1` of 4 is 25%); in flex, its share of the sum of the row |
| `"half"`, `"full"` | half of the row; the whole row |
| `"auto"`, `"expand"` | the size of its content; what the others leave |

```ts
// ProvidersHeadingModel, flex: @uilayoutprop with @uielement (`col` in its props would win)
@uielement("ngx-decaf-card-title", { content: "harness.ai.providers.heading" })
@uilayoutprop("expand", 1) left!: string; // row 1, what the buttons leave
@uielement("ngx-decaf-button", { label: "harness.ai.providers.addProvider" })
@uilayoutprop("auto", 1) right!: string; // row 1, the size of the button
@uielement("ngx-decaf-card-description", { content: "harness.ai.providers.intro" })
@uilayoutprop("full", 2) bottom!: string; // row 2, all of it

// CommandsFilterModel, @uilayout("ngx-decaf-section", 4): `col` in the props
@uielement("ngx-decaf-input", { type: "search", col: 2 }) right!: string; // 2 of 4: half

// ProvidersBodyModel, 4 columns: the options of @uislot
@uislot(DcfHarnessProvidersListComponent, {}, { layout: 1 }) left!: string; // 1 of 4: a quarter
```

- `@uilayoutprop` is ignored on `@uislot(Component)`. The engine does read it on `@uislot(Model)` and `@uichild`, but with `@uislot`
  the test refuses it: the width goes in the options.
- Under the `breakpoint` of the layout (`medium` 640px, `large` 992px, the default of `@uilayout`) every part takes the whole row.
- In a grid, 2, 3 or 4 of 6 columns, and any part of more than 6, take the whole row: the library has no class for them. Use up to 5.
- In flex, keep the sum of a row up to 5, and no number beside a word. A new row opens only in flex; a grid of one row ignores the row number.

One real example per kind of file, with the imports: [decorators-examples](./decorators-examples.md).
