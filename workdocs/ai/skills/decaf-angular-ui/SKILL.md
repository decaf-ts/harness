---
name: decaf-angular-ui
description: 'Ready blocks and component guides for every Angular screen built with @decaf-ts/for-angular. Load it WITH decaf-angular-pages, BEFORE writing any page, screen or template that shows a list, filter, search, form, modal, side panel, tabs, dashboard, card, chart, empty state or delete confirmation, even when the request names no component: "cria uma página de X", "cria uma tela com lista e filtro", "botão que abre um formulário", "confirmar antes de excluir", "painel lateral", "create a page with a list", "which component for X", "qual componente uso", "check my component bindings". decaf-angular-pages decides the page type, model and route; this skill decides which block or component goes inside and how to bind it. Do NOT use to create or edit a library component (decaf-angular-component) or for pure styling (decaf-angular-styling).'
---

# decaf-angular-ui

Choose and compose `@decaf-ts/for-angular` UI components. This skill answers "which component
for this request and how do I use it". It does not replace the page model flow, the component
README contract or the library development rules.

## Flow

1. **Look for a block first** in `INDEX.md` (`blocks/`), then open a component guide in
   `components/`. Blocks cover whole compositions (list with filters, form in a modal,
   wizard that saves each step, dashboard, detail with tabs, empty and loading states,
   confirmation of a destructive action). Use one before hand-composing the same pattern.
2. Match the request's words (Portuguese or English) against the triggers in `INDEX.md`. When
   two components look alike, read the "Not for" column and the `notFor` entries in their
   guides to pick the right one.
3. Open the guide file linked from the index row. Read its Example, Common mistakes,
   Accessibility and the generated API tables (inputs, outputs, types, defaults). Then open the
   component README linked under More when you need the full behaviour contract and gotchas.
4. Follow the IDs for the screen itself:
   - Pages, models, forms, routes, menus, guards and handlers belong to the `decaf-angular`
     skill (and `decaf-angular-pages` / `decaf-angular-renderer` for page models and handler
     state). Do not hand-write a page class for a request that fits a page model.
   - Creating or editing a library component, directive or secondary entry point belongs to
     `decaf-angular-component`. Never edit library source to work around a component's API.
   - Styling rules live in `decaf-angular-styling`; stories in `decaf-angular-storybook`;
     tests in `decaf-angular-testing`.
5. Compose following `guidelines.md` for headings, translated text, contrast, focus, state
   beyond colour, control size tokens and spacing.
6. Check the bindings you wrote with the bundled checker before saying it is done:

   ```bash
   node skills/decaf-angular-ui/scripts/check.mjs <files or directories>
   ```

   It reads `api.json` (generated from the library source) and exits 1 on an unknown
   `ngx-decaf-*` tag or unknown input/output (with file and line), and on an icon-only
   `ngx-decaf-button` without `ariaLabel`.

## Index and guides

- `INDEX.md` — generated: blocks first, then placed components grouped by entry point
  (`@decaf-ts/for-angular` and each `@decaf-ts/for-angular/<entry>`), with triggers, "Not for"
  alternatives and the guide link. Internal parts rendered only by a parent are not listed.
- `components/<name>.md` — one guide per component or family: hand-written intent, triggers,
  example, common mistakes, accessibility, and generated API tables between `api:start` and
  `api:end`.
- `blocks/<name>/block.md` — metadata and wiring notes; `block.component.ts` / `template.html`
  is the strict-compiled composition.
- `api.json` — generated from the library source: selector, class, entry, source file, inputs
  (type, default, required), outputs (type) and `internal`.

## Maintain it

The skill folder is git-ignored by owner decision. Do not commit it. Regenerate and validate:

```bash
npm run build:ui-skill     # rewrites api.json, INDEX.md and each guide's api section
npm run check:ui-skill     # validates coverage, front matter, generated files, blocks, READMEs, prompts
npm run check:ui-blocks    # strict Angular template compile of the blocks
npm run test:ui-skill      # generator/checker specs
```

Edit only the hand-written parts of a guide (front matter and the sections outside the API
markers) and the block metadata. The generator overwrites everything else. A new exported
component needs a guide entry; the checker fails until every exported component appears in
exactly one guide.
