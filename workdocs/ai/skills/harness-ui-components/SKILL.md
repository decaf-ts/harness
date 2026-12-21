---
name: harness-ui-components
description: Where harness UI components live and how to lay them out (src/ui, @harness/*), including plugin screens and panels. Use when creating, placing or changing a UI component, screen or panel - "create a component", "plugin screen", "add a panel", "criar componente", "tela do plugin", "novo painel", "onde fica o componente". Do NOT use for component internals of the decaf library (decaf-angular-component), styling details (decaf-angular-styling), or plugin backend and registration (harness-plugin).
---

# Harness UI components

Owner rule (`workdocs/ai/project/instructions.md`, Decisions): every UI component
lives in `src/ui`, so it can be reused, plugin screens and panels included.
`src/frontend` is only the app shell. It wins over page or plugin skills that say
otherwise. Move an existing component from elsewhere only when a task asks.

## Choose the folder

| The component | Folder | Alias |
|:--|:--|:--|
| Is used across the whole product (today: terminal, files, agent, gen-ui, slots) | `src/ui/<name>/` | `@harness/<name>` |
| Belongs to a harness screen or panel (default) | `src/ui/harness/<area>/<name>/` | `@harness/ui` |

A new root folder needs the owner's word.

## What stays outside `src/ui`

| File | Place |
|:--|:--|
| Routes, menu, registrations, boot wiring, i18n | `src/frontend` |
| Plugin backend, shared models, registration metadata | `plugins/<id>/src/` |

Code in `src/ui` never imports from `src/frontend`: take API base, token and ids
as inputs or injection tokens.

## Folder shape

Copy `src/ui/harness/chat/harness-rewind-confirm`:

- `<name>.component.ts`: `@Dynamic()`, standalone, `OnPush`, selector
  `ngx-decaf-harness-...`, `templateUrl`, `styleUrl`.
- `<name>.component.html`, `<name>.component.scss`.
- `theme.ts`: `I...Theme` interface plus a `const ... as const satisfies I...Theme` class map.
- `<name>.component.spec.ts`: see `decaf-angular-testing`.
- `README.md`.
- One `export { ... } from` line in the folder's `public-api.ts`.

## Styling

- Tailwind utilities only, in `theme.ts` or the template. No BEM or semantic class
  names, no `styles:` metadata, no `style` attributes, no hex/rgb.
- Colours: `var(--dcf-harness-*)` tokens from `src/ui/harness/styles/tokens.css`
  (they flip under `.dcf-palette-dark`), or Tailwind palette tokens with the
  `dark:` pair. Never `prefers-color-scheme`.
- New classes and hooks use the `dcf-` prefix. Library components before native elements.

## Before reporting done

- Component is under `src/ui`, exported, and `src/frontend` imports it by its `@harness/*` alias.
- The spec actually ran: check its name in the runner output
  (`npm run test:frontend`). `src/frontend/tsconfig.spec.json` does not include
  every `src/ui/harness` spec.
- Frontend typecheck and `npm run lint` pass; UI checked with a screenshot.
