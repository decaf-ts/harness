---
name: harness-ui
description: 'Choose and bind the shared UI components of the harness before writing a plugin screen, layout model or template: `ngx-decaf-harness-settings-item`, `-menu`, `-settings-empty`, `-settings-card`, `-settings-rows`, `-resize-handle`, `-approval-question` and `-pin`. Use when picking a component, deciding whether a harness or a library component fits, checking which inputs and outputs exist, or when a template or layout model binds them: "qual componente uso", "which component", "how do I bind", "entrada que não existe", "check my component bindings". This skill decides which harness component goes in and how to bind it; the README of each component is its guide. Do NOT use for ownership, folder, names, styles or creating a component (harness-ui-components), for settings pages and models (harness-settings), or for how a plugin declares itself (harness-plugin).'
---

# harness-ui

The shared components of the harness and their guides. Every component's guide is its own
`README.md` next to the component, with a generated table of inputs and outputs between
`<!-- api:start -->` and `<!-- api:end -->`.

## Flow

1. **Match the request against the index** in `INDEX.md`: the eight shared harness
   components, grouped by package, each linked to its README guide. When two look alike, read the
   "Not for" section of the guides.
2. **Open the README guide** linked from the row. Read "When to use it", "Words", "Not for",
   "Example", "Common mistakes", "Accessibility" and the generated input/output tables. An input
   that is not in the table does not exist.
3. **Library components live in `../decaf-angular-ui/`** (`../decaf-angular-ui/INDEX.md`): the
   exact copy of the `decaf-angular-ui` skill of the library. Use its index for anything the harness
   index does not list, and remember the harness exceptions: the empty state of a settings card is
   `ngx-decaf-harness-settings-empty`, not the library one. The dialog frame and its content block are
   library components (`ngx-decaf-dialog`, `ngx-decaf-dialog-section`): bind them from `@decaf-ts/for-angular`.
4. **Check the bindings you wrote** before saying the work is done:

   ```bash
   node workdocs/ai/skills/harness-ui/scripts/check.mjs <files or directories>
   ```

   It reads the generated `api.json` of the harness and of the library and exits 1 on an unknown
   `ngx-decaf-*` tag, input or output, and on an unknown input of a decorator tag (`@uielement`,
   `@uilayout`, `@uichild`, ...), with file and line. It knows the harness directives
   (`harnessInnerAria`), the tooltip (`ngx-decaf-tooltip`) and the position marks (`itemText`,
   `dcfDialogFooter`, ...) found in the sources, so they are not reported.
5. The component's owner, folder, names, styles and the wiring of a new plugin stay in
   `harness-ui-components`; settings page and model flow in `harness-settings`; the decorators per
   kind of file in `harness-plugin`, `references/decorators.md`.

## Index and guides

- `INDEX.md` — generated: the eight shared components grouped by package, each linked to its README.
- `api.json` — generated from the `public-api.ts` of every plugin: selector, class, package,
  source file, inputs (type, default, required), outputs (type) and `internal`. Components outside
  `undrawn/`, `src/ui/agent` and `plugins/dummy` that are not one of the eight are `internal`: they
  are known to the checker, not offered as shared.
- `config.json` — the configuration that reads the `public-api.ts` of each plugin, the tsconfig,
  the excluded paths, the eight guide selectors, the directives the checker learns and the short list
  of DOM host attributes accepted on any component, each with its reason; any other name must be a
  declared input.
- A component README's guide is hand-written (intention, words in Portuguese and English, "not
  for", example, common mistakes, accessibility) plus the generated table between the markers.

## What the check does not see

- Decorator props given by a constant identifier (`@uielement("ngx-decaf-input", props)`), an
  object spread (`{ ...p }`) or an options object of `@uislot` are not checked; only
  inline object literals in `@uielement`, `@uimodel`, `@uilistmodel`, `@uisteppedmodel`,
  `@uilayout` and `@uichild` are.
- A position mark (`select="[attr]"`) is accepted only as a static attribute, never as a
  `[binding]`; a DOM host attribute counts only when `config.json#hostAttributes` names it.

## Maintain it

```bash
npm run ui-skill                                      # rewrites api.json, INDEX.md and each README API table
node workdocs/ai/skills/harness-ui/scripts/check.mjs  # workspace and generated artifacts check
npx vitest run tests/unit/structure/ui-skill.test.ts  # the structure test with the pending table
```

Edit only the hand-written parts of a README and `config.json`; the generator overwrites the table
between the markers. A new shared component is added to `config.json` (`guides.selectors`) and to
the `SHARED` list of `tests/unit/structure/ui-skill.test.ts`. The pending table is
`workdocs/ai/skills/harness-ui/pending.json`, read by both the check command and the test; each rule
has a ceiling in the test that may only go down. It lists the cases kept today (native form
controls in plugin templates and the two components of `plugins/core/src/ui/undrawn` used by the
projects screens); when a fixed case is resolved, remove its row and lower the ceiling.

The generator lives in `@decaf-ts/for-angular`; `bin/ui-skill.mjs` resolves it from
`config.json#generator` (`$DECAF_FOR_ANGULAR_DIR/bin/build-ui-skill.mjs`) with the fallback to
`node_modules/@decaf-ts/for-angular/tools/ui-skill/build-ui-skill.mjs`. When the library ships its
`tools/` folder in the installed package, the fallback is used with no local variable. With no
generator, `npm run ui-skill` says so and exits 0 without writing, and the structure test skips only
the generated-file comparison (guides, marks and the pending table still run). A generator that
does not export `loadConfig` (an older checkout) is refused before anything is written.
