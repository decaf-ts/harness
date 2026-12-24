# Contract of the positions of a settings layout

- Date: 2026-12-23
- Status: analysis and proposal. No product code was changed.
- Question of the owner: how may a settings layout declare its positions, and what happens in each combination: does something draw
  twice, vanish, lose its props or stop behaving?
- Method: a section as complex as General (title, tabs, cards of fields of one real model, a list, the card of another plugin, a form)
  and one small layout for each case, drawn by the real engine in specs and opened in the running client with Playwright. The wiring in
  the client was temporary and is not in the repository.
- Versions: `@decaf-ts/for-angular` 1.7.2, `@decaf-ts/ui-decorators` 1.8.2.

The specs say what happens **today**. A test marked `QUIRK` proves something wrong; when it is fixed, that test is the one to change.

| Name here | File |
|:--|:--|
| **D** | `src/ui/slots/layout-contract.spec.ts` (what may be declared) |
| **B** | `plugins/core/src/ui/components/settings/layout-contract.spec.ts` (how a section behaves) |
| **P** | `src/frontend/src/app/services/page-slots.contract.spec.ts` (regions of a routed page) |
| **browser** | measured in the client only, window of 1400px; no test keeps it |

## 1. Conclusion

1. **What draws twice** in a layout is one thing, and it is not `@uislot` with `@uielement`: on one property of a layout that pair draws one
   and loses the other in silence. Only in a routed page the pair draws twice, in the region and in the body.
   In a layout it is a renderer with a `model` inside an inner model. The engine writes the inner model over any prop
   named `model` of its parts, so the renderer draws the whole inner model again, with every part before and after it. The skill says
   "the parts declared after it": that is not exact. Alone in its section it looks right, and the section is still there twice.
   `ProviderFormModel` of the providers page is declared this way (read in the source; that plugin was off, so it was not opened).
2. **What vanishes**: a position emptied with `@hidden()` and filled again below; every position but `main` of a page model put in a
   layout; the second decorator of a property; the whole section, with no message on the page, when two kinds meet on one property.
3. **What loses its props**: the child of a base class loses the row and the width; `@uichild` of a layout loses its `@uilayout`.
4. A base class works today only while the child keeps the kind (component or model) the base used. Every layout with buttons in its heading
   has a **model** in `top`, so a base that puts the title component there breaks them.
5. The cause of 1, and of the change of kind, is that `@uislot` writes two kinds of decoration. If it always writes one, both disappear
   (section 4, change 1).

## 2. What happens today

### What fills a position

| Case | What is drawn | | Proof |
|:--|:--|:--|:--|
| `@uislot(Component)` | the component, once | right | D `what fills a position` |
| `@uislot(LayoutModel)` | its parts, once, with the options of its `@uilayout` | right | D same |
| `@uislot(FormModel)` | throws when the file is read; in the client the page shows "Could not load the installed plugins" and the text of the error | **wrong** | D `QUIRK: @uislot(FormModel) throws`; browser |
| `@uielement` | the component, once; no row and no width of its own | right | D same |
| `@uichild(LayoutModel)` | its parts, once, without the columns, gap and frame of its `@uilayout` | **wrong** | D `QUIRK: @uichild(LayoutModel) loses` |
| `@uichild(FormModel)` | the form with no card, with the button of a new record; it reads nothing and saves nothing | **wrong** | B `a form model straight in a position` |
| `@uionclick` with `@uislot(Component)` | the handler is called once for each click; same place and size as `@uielement` with `@uilayoutprop` | right | D `a click handler works`; browser |

### Two decorators on one property, in both orders

| Case | What is drawn | | Proof |
|:--|:--|:--|:--|
| component with model (`@uislot(Component)` or `@uielement`, with `@uislot(Model)` or `@uichild`) | throws "Only one type of decoration is allowed"; the section is blank, the error is only in the console | refusal right, blank page **wrong** | D `two decorators on one property`; browser |
| component with component, model with model | the one written first; the other is lost in silence | **wrong** | D `QUIRK: ... draws only the one written first` |

In a layout no pair draws twice. In a routed page `@uislot` with `@uielement` does (below).

### Base class and child

| The child | What is drawn | | Proof |
|:--|:--|:--|:--|
| says nothing, only `@model()` | what the base has, with its `@uilayout` | right | D `gives it to a child that says nothing` |
| changes props, same component | the props merge: an object by key, a list (`tabs`, `fields`) as a whole; a class stays | right | D `merges the props`; B `lets a child change one prop` |
| the same, and gives no `row` | the row and the width go back to `1` and `full`; the space between the cards went from 24px to 12px | **wrong** | D `QUIRK: loses its row`; browser |
| puts another component | the new one, with the props of the old: the old title showed in it | **wrong** | D `QUIRK: leaves the props`; browser |
| puts a model over a component, or the reverse | throws when drawn; blank section | **wrong** | D `QUIRK: cannot change`; browser |
| declares the property again, with no decorator | what the base has | right, and not a way to empty | D `is emptied by @hidden()` |
| `@hidden()` | nothing there; the row of the plugin goes to the next card | right | D same; B `with its first card emptied` |
| `@hidden()`, then a class below fills it | nothing | **wrong** | D `QUIRK: emptied by @hidden()` |
| fills a position the base left empty | after all those of the base, even a `top` | **wrong** | D `QUIRK: draws its positions before` |

A child changes neither the base nor another child (D `is not changed by a child`). Statics are inherited too: one `static ownCard` on a
base was read for every child in the client.

### `@uilayout`

| Case | Result | | Proof |
|:--|:--|:--|:--|
| base only | inherited whole | right | D `gives it to a child` |
| child only | as today | right | every layout today |
| both | merged; the child wins | right | D `merges the options` |
| both, the child writes no columns, rows or breakpoint | back to 1, 1 and `large`; the other options stay | **wrong** | D `QUIRK: puts the columns` |
| neither | throws when drawn | right | D `on neither` |

### Place, rows, columns, distance

| Case | Result | | Proof |
|:--|:--|:--|:--|
| lines `footer`, `main`, `top` | drawn in that order | **wrong** | D `QUIRK: is the order of the lines` |
| `order` in the props | followed | right | D `follows order` |
| no `row`, 3 rows and `gap: "medium"` | all in the first row: **12px** between cards | **wrong** | D `QUIRK: is the first row`; browser |
| one row each, `medium` / default / `none` | **24px** / 12px / 0px | right | D `is its own row`; browser |
| `row` over the rows of `@uilayout` | the last row there is, 12px | **wrong** | D `QUIRK: is the last row`; browser |
| `left`, `main`, `right` in 3 columns, no width | one over the other, each with the whole width | **wrong** | D `QUIRK: takes the whole width`; browser |
| the same with `{ layout: 1 }` | side by side; the tops were 30px apart with cards of unequal height, since a section centres its columns (`centered: false` stops it) | trap | browser |
| `@uilayoutprop` with `@uislot(Component)` | ignored | **wrong** | D `QUIRK: ignores @uilayoutprop` |

### Models inside models

| Case | Result | | Proof |
|:--|:--|:--|:--|
| `main` in `main` in `main`; a layout in a layout | once | right | D `may repeat the name` |
| the same component, or layout model, in two positions | one of its own in each | right | D `may repeat a component` |
| the same form model in two positions | two forms; what is typed in one is not in the other | right | D `do not share the values` |
| the same **fields** in two cards of the core | saves once each; the other card keeps the old value | **wrong** | B `QUIRK: save once each`; browser |
| a prop named `model`, in an inner model | replaced by the inner model | **wrong** | D `QUIRK: replace a prop named model` |
| renderer with a `model`, in an inner model with other parts | every part of that model twice, the form once | **wrong** | D `QUIRK: are drawn twice`; browser |
| the same renderer, in a position of the layout itself | once | right | D `may hold a renderer` |
| a renderer whose `model` was made in the decorator, left and opened again | what was typed is not there; the instance is still one for the whole application | right | browser |
| two models with the same class name, and the same body once the decorators are compiled away (an empty one, or only the constructor) | one model with the parts of both | **wrong** | D `QUIRK: are known by the name` |

### Layout against page

| Case | Result | | Proof |
|:--|:--|:--|:--|
| page: `main`, and the others by `@uislot` | body, and regions of the application | right | D `in a page only main` |
| page: `@uislot` with `@uielement` on a position that is not `main` | **twice**: in the region and in the body | **wrong** | D `QUIRK: in a page`; browser |
| page: base and child fill the same list region (`right`) | both | **wrong** | P first test |
| page: base and child fill the same single region (`top`, `footer`) | that of the base; opening the page throws and the regions after it are not mounted | **wrong** | P second test; browser |
| a page model inside a layout | only `main`; the rest vanishes in silence | **wrong** | D `QUIRK: a page model`; browser |

### A section as complex as General

| Behaviour | Result | | Proof |
|:--|:--|:--|:--|
| each card once, in its tab; a change sent once, with that field only | yes | right | B; browser |
| reads | one for **each card** of fields: 2 cards, 2 equal `GET` | **wrong** | B `QUIRK: reads the same settings`; browser |
| plugin off | fields disabled, 0 requests, one row of the plugin in the first card | right | B; browser |
| plugin off, parts that do not go through the card and the handler of the core | a button of the heading and the buttons of a bare form stay **enabled** | **wrong** | browser |
| layout without `static drawnWhileOff` | while the plugin is off the page shows only its switch | right | `main.component.spec.ts`, `providers settings` |
| failure | one alert over the page, gone after Retry | right | B; browser |
| left and opened again | same cards once, what was saved, the same number of reads | right | B; browser |
| layout without `ownCard` | cards inside a card, and a second title | trap | browser |

## 3. Proposed contract

What a plugin writes:

```ts
@model()
export class XLayoutModel extends HarnessSettingsLayoutModel {
  @uislot(XHeadingModel) override top!: string;
  @uislot(DcfHarnessSettingsTabsComponent, { tabs: [{ title: "x.general", layout: XGeneralModel }] }) override main!: string;
}
```

It holds with the changes of section 4. **Until then** a plugin also writes `static ownCard`, its own `@uilayout` and the `row` of each part.

`static drawnWhileOff` stays a line of the plugin, never of the base: it says that every part of this layout respects a plugin that is
off, and only the plugin knows. A button in the heading does not, by itself.

| Rule | Why: the proven failure |
|:--|:--|
| 1. A position has one decorator, `@uislot` | two lose one in silence, or leave the section blank |
| 2. In `ui/layout/`, no `@uielement` and no `@uichild` on a position, in the layout and in the models inside it. They stay on the fields of the models of `shared/models` | `@uichild` loses the `@uilayout`. `@uielement` has no failure of its own in a layout: `@uislot(Component)` writes one, clicks and widths included. The reason is one way to write it, which change 1 needs to hold for every position |
| 3. A form is a card of the core, `@uislot(DcfHarnessSettingsGroupComponent, { settings, handler, title, fields })`; never `@uichild(FormModel)` | without it there is no card, no read and no save |
| 4. Until change 1: no prop named `model` in a model inside a layout, and no `DcfRendererComponent` there with other parts. The form of a new record, as the one of providers, is the exception: alone in its model, or in a position of the layout itself | drawn twice, or the wrong model |
| 5. A field is in one card only | the other card keeps the old value |
| 6. A child of a base writes `@uilayout` only to change it, and then writes columns, rows and breakpoint | they go back to the defaults |
| 7. `@hidden()` empties a position, only in the last class | it cannot be filled again |
| 8. The class name of every model of a layout is unique in the application: it starts with the name of the plugin | two of one name become one |
| 9. A settings layout never extends or holds a `HarnessPageModel` | its positions vanish |
| 10. The width of columns is `{ layout: n }`, never `@uilayoutprop` | ignored |

Rules 1, 2, 4, 8 and 9 can be checked by `tests/unit/structure/settings-layouts.test.ts`, which already reads these files.

## 4. What must change

S: under a day, one file and its spec. M: some days, or every layout has to be looked at again.

| # | Where | Change | Ends | Size |
|:--|:--|:--|:--|:--|
| 1 | `@uislot` | always write one kind of decoration: a model goes through a small component that takes the **class** (as `tabs` does with `layout`) and draws it, with the props given over its `@uilayout` | change of kind, `model` replaced, the drawing twice | M |
| 2 | `@uislot` | write `row` and `col` only when the base has none | the row and the width lost | S |
| 3 | `@uislot` | place by the name: `top` 1, `left` `main` `right` 2, `bottom` 3, `footer` 4, for `row` and for `order`; in the row of the body, one column each when the layout has columns | order of the lines, 12px, columns one over the other | M: the layouts are to be measured again |
| 4 | `@uislot` | refuse a second one on the same class; refuse `HarnessPageModel`; say "use `DcfHarnessSettingsGroupComponent`" for a form model | silent losses | S |
| 5 | core | `HarnessSettingsLayoutModel`: `@uilayout("ngx-decaf-section", 1, 4, { body: "blank", gap: "medium", breakpoint: "medium" })`, `static ownCard`, no `drawnWhileOff`, and **no position filled**. A layout with tabs and a title only for screen readers still needs `gap: "none"`, or there is a space over the tabs: it writes the whole `@uilayout` (rule 6) | the lines each layout repeats | S, after 3 |
| 6 | settings page | show the error of a layout that cannot be drawn in the card it has for a failed load | blank section | S to M: the renderer draws in an effect, so the error has to be caught there |
| 7 | group and its handler | one read for the cards of one page with the same handler | equal `GET`s, stale card | M |
| 8 | `getModelUiSlots` | the region of a child takes the place of the one of the base | regions twice, page that throws | S; not needed for the settings |
| 9 | structure test | rules 1, 2, 4, 8, 9; then `commands` (4 `@uichild`) and the `@uielement` of the headings (28 lines in 7 files) move to `@uislot`; `ProviderFormModel` is pending for rule 4 until change 1 | | M |

Changes 1 and 2 were tried in a decorator that is not in the repository. In a throwaway spec, not committed: a component changed to a model and back, a silent child, a
prop changed with the row and the width kept, `main` in `main`, and a renderer beside other parts drawn once. In the client: a click in
the heading, two cards of fields, one alert for a failed save, and the plugin off with no request. It did **not** end the props of the
old component that stay in the new one, nor the models with the same name.

## 5. The proposals

| Proposal | Evidence |
|:--|:--|
| A base `HarnessSettingsLayoutModel` in the core | **Accept, with nothing drawn in it.** The options, the statics and the props are inherited well |
| Its positions decorated in the core, and the plugin overrides them | **Refuse today, accept after changes 1 and 2.** `top` is a model in commands, hooks, skills, voice, providers and its CLIs, and a component in the dummy: any choice for the base breaks some. The props of the old component would still stay in the new one, so the base should give few |
| It replaces `static ownCard` | **Accept.** The static is inherited, so the page needs no change |
| In `ui/` only `@uislot` | **Accept for the settings layouts.** Not for the routed pages: `SettingsPageModel.left` and `UsagePageModel.top` use `@uielement` to draw in the body, where `@uislot` means a region |
| `@uielement` and `@uichild` stay for the fields in `shared/models` | **Accept.** Nothing measured is against it |
| `@uislot(FormModel)` drawn in the card of the core | **Refuse as it is worded.** A form model has neither handler nor title, and with no handler it does not save. `src/ui/slots` would also have to name a component of the core plugin. It becomes good if the section gives the group the load and the save of its own `HarnessPlugin` (M); until then rule 3 |
| One row for each position by default | **Accept with one exception**: `left`, `main` and `right` share a row, or columns stop working. 24px against 12px |

## 6. Not tested

- Two models with the same name and different bodies: the engine looks for them by name, so the wrong one may be drawn.
- A production build: what the minifier does to equal or shortened class names.
- A window under the breakpoint, and touch.
- Changes 3 to 9: only reasoned from the cases above.
- The plugin really turned off on the server: the answer of `GET /plugins` was changed in the browser.
- The memory of long use. The application keeps the pages visited before, hidden, as it does with every section; those were not counted as
  duplicates.
