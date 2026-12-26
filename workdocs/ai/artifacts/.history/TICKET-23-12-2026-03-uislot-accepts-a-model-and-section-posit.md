---
author: claude-code/claude-opus-5-6
session: 5fb55c04-aa97-41a1-94a5-b1443821d8ba
date: 2026-12-23
priority: high
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "fixed"
resolution_note: "@uislot accepts a model and fills every position of a layout; layouts use only @uislot and the skill docs show it (commit 5a75c327, plugins/core/src/ui/slots/layout-model.spec.ts)."
---

# `@uislot` accepts a model, and its positions work inside a section

Asked by the owner on 2026-12-23, with priority, while looking at the providers settings layout. Not started: other work
comes first.

## What is missing

`@uislot(component, slot?, props?, options?)` (`src/ui/slots/layout-model.ts`) takes only an Angular component. It has two
limits that show in every layout with more than one part:

1. **It does not take a model.** `selectorOf(component)` reads the selector of a component class, and a model throws
   `@uislot: no selector found`. A position that holds another model has to use `@uichild`, so a layout mixes the two
   decorators.
2. **Inside a settings section only `main` is drawn.** Any other slot name is recorded in `MODEL_UI_SLOTS` for the shell
   regions of a routed page (`PageSlotsService`). To draw a component in the `top` or `left` of a section, the code writes
   `@uislot(X, "main")` over a property named `top`, which reads as a contradiction.

## What stands in its place

`plugins/providers/src/ui/layout/ProvidersLayoutModel.ts`: `@uichild` for the positions that hold a model and
`@uislot(X, "main")` for the components in `top`, `left`, `bottom` and `footer`.

## Wanted

Every position of a layout is declared with `@uislot`, whatever it holds:

```ts
@uislot(ProvidersHeadingModel) override top!: string;                 // a model
@uislot(DcfHarnessProvidersListComponent) override left!: string;     // a component
```

- A model gives the same result as `@uichild(Model.name, tag, props)`.
- In a section, the six names are positions of the section. In a routed page they stay the regions of the application:
  Workspace, Settings and Home must not change.

## Where to start, and traps already found

- `@uichild` replaces the class props of the linked model: `cols`, `gap`, `breakpoint`, `framed` and `className` declared on
  the child's `@uilayout` are lost. Decide here whether `@uislot` merges them, so that the trap ends.
- A `@uilayoutprop` on the `main` of a model that is itself drawn under a `main` goes to its first part. Today the
  width of that column is given as `col` in the `@uichild` props.
- A slot declared on a subclass of `HarnessLayoutModel` can show in its other subclasses.
- How to tell a section from a routed page is the open decision (a flag of the class, or who draws it).
- The engine is in the library (`@decaf-ts/for-angular`), which is not changed from here; the decorator is ours.

## Done when

- The providers layout and the other settings layouts use only `@uislot`, with no `"main"` over another name.
- Tests cover a model and a component in each position of a section, and that the three routed pages kept their regions.
- The skill `harness-settings` (`SKILL.md` and `references/layout.md`) shows the new form.

The agent that resolves this MUST move this file to
`<bugs-history-dir>` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.
