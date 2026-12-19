# Proposals - where the composer restyle and new pieces live

Facts from `SURVEY.md`. Shared `src/ui/agent` components (`chat-composer`, `chat-attachment-preview`,
`chat-attachment-input`, `chat-model-selector`) are also consumed by `agent-chat` and (composer only)
`agent-composer-shell`. Each `src/ui/agent` component holds a fixed `theme` const
(`chat-composer.component.ts:75-76`); a caller can only append root classes via `className`.
No proposal is chosen here.

## P1 - minimal and local (at the symptom)

- **Where:** only `src/ui/harness/workspaces/harness-workspace-chat/*` (template + `theme.ts`) and the
  approval selector. Move `ngx-decaf-chat-attachment-preview` inside `ngx-decaf-chat-composer` through the
  default `<ng-content />` slot and reorder it visually with `order-first` / flex order on the card; restyle
  the card, `+`, send and the pill with descendant/arbitrary-variant utilities in `composerCard`
  (`[&_[data-action=send]]:...`, `[&_[data-slot=chip]]:hidden`); add context ring, model trigger label, mic,
  Auto-compact row and the 4-mode permission menu as new harness-local components in `chatComposerStart`.
- **Blast radius:** workspace chat only; `agent-chat` and `agent-composer-shell` unchanged. Approval mode
  type change also reaches `workspace.service.ts:39,42,179`, the inspector (`:87,134`) and `public-api.ts:313`.
- **Pros:** no shared-component edit; fastest; zero regression risk for the other two consumers.
- **Cons:** pixel values live as fragile descendant selectors keyed on internal markup and `data-*` hooks of
  another component; `order-first` puts the pill visually above the textarea while DOM/tab order stays after
  the actions row (a11y order mismatch, WCAG 1.3.2 / 2.4.3); model dropdown panes cannot gain a provider tray
  or Auto-compact row from outside, so the selector is forked or wrapped locally.
- **Risk:** high drift. Any internal markup change in `src/ui/agent` silently breaks the print match; the
  forked selector diverges from the shared one.

## P2 - at the boundary (where the caller's intent enters the shared components)

- **Where:** the input contract of the `src/ui/agent` components. Add a `chatComposerTop` content slot
  before the textarea in `chat-composer.component.html`, and adopt the library theme-input contract
  (`theme = input<Partial<IXTheme>>()` + `resolvedTheme = computed(() => mergeTheme(defaultTheme, theme()))`,
  as in `for-angular/.../dropdown.component.ts:30-33`) on `chat-composer`, `chat-attachment-preview`,
  `chat-attachment-input` and `chat-model-selector`. Add opt-in inputs where markup must change: compact
  pill mode on the preview (hide size/mime chips), a labelled trigger variant and optional provider tray /
  extra-row slot on the model selector. The workspace chat passes a `theme` override built from
  `tokens.css` variables and projects preview, ring, mic and permission selector into the slots.
- **Blast radius:** four shared components gain inputs/slots with defaults equal to today's output, so
  `agent-chat` and `agent-composer-shell` render unchanged; their specs must still pass. Approval-mode
  widening as in P1.
- **Pros:** the pill sits inside the `<form>` in DOM order (fixes the root cause, not the look); styling
  goes through the same `mergeTheme` contract the library uses; no descendant-selector hacks; other
  consumers can opt into the same look later.
- **Cons:** edits shared components, so each needs spec updates for slot and theme merge; the model selector
  gets the largest change (single panel with search + tray + Effort + Auto-compact versus today's panes),
  which may need its own variant input; JSDoc must mark the components as diverging from the library copy.
- **Risk:** medium. Default-path regressions in `agent-chat` are caught by existing specs only if they
  assert classes/structure; Auto-compact persistence has no client method yet (`sessions.controller.ts:141`),
  so the row ships UI-only plus a ticket.

## P3 - structural (removes the class of failure)

- **Where:** split presentation from composition. Make the shared composer a layout shell with named regions
  (`top`, `input`, `toolbar-start`, `toolbar-end`, `action`) and no hard-coded look; the look becomes a
  token-driven theme preset (`harness` preset backed by `--dcf-harness-*` tokens, `default` preset equal to
  today). Every `src/ui/agent` component adopts the `theme` input + `mergeTheme` contract uniformly, and a
  structure test fails when a component exposes a fixed `theme` const or a caller styles another
  component's internals by descendant selector. The workspace chat selects the `harness` preset; the
  permission and model menus become `ngx-decaf-dropdown` compositions with one shared panel theme.
- **Blast radius:** every `src/ui/agent` component and all three consumers; `agent-chat` and
  `agent-composer-shell` move to the explicit `default` preset; new structure test under
  `tests/unit/structure/`; `DESIGN.md` and `PARITY.md` updates.
- **Pros:** "content outside the card" and "caller cannot restyle internals" stop being possible by
  construction; future pixel work is a preset/token edit, not a template edit; aligns `src/ui/agent` with
  the library theme contract everywhere.
- **Cons:** largest diff by far for a single-screen request; touches components outside the asked surface;
  needs visual re-verification of both other consumers; preset abstraction has two products today.
- **Risk:** high delivery risk (scope, review size, regressions in screens the owner did not ask about);
  low long-term drift risk.
