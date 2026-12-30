---
author: claude-code
date: 2026-12-18
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Library `ngx-decaf-searchbar` cannot render the sessions-list 28 px search box

## Context

The harness workspace sessions list (`harness-workspace-sessions-list`) needs the engine-page search
box geometry: 28 px shell height, 28 px input text 13 px, 6 px radius, 0.5 px border,
`padding: 0 8px`, no left icon, and a 28×28 clear button with a 14 px icon
(`Rows.module.css:531-573` in the reference engine page).

## Library gap

`DcfSearchbarComponent` (`@decaf-ts/for-angular`, `lib/components/searchbar`) fixes its internal
classes in `searchbarTheme`:

- shell heights come only from `size: 'small' | 'default' | 'large'` → `h-9` (36 px), `h-11`
  (44 px), `h-14` (56 px); there is no 28 px option;
- shell border is 1 px `border-gray-300` (`border`), radius `rounded-lg`, `px-3`, plus
  `shadow-theme-xs`; the border width/radius/padding cannot be changed through an input;
- the left `ngx-decaf-icon` is hardcoded at 18 px with `pl-10` on the input; there is no input to
  hide the icon or adjust the input padding;
- the clear button is hardcoded at `size-6` with an 18 px icon (`right-1.5`);
- `className` applies only to the outer `dcf-searchbar-component` wrapper (`elementClass`), not to
  the shell or input, so a consumer cannot override the internal classes from the component API;
- the placeholder/aria-label come from the translated `component.searchbar.search` fallback when
  no `placeholder` is bound; the list passes its own placeholder and aria-label anyway;
- `searchEvent` is debounced (`debounce` input). The reference search box does not debounce local
  metadata filtering.

## Workaround in use

`harness-workspace-sessions-list` keeps a native `<input type="text">` plus clear button styled
with the component's own Tailwind theme slots (`searchBox`, `searchInput`, `searchClear`) so the
28 px / 0.5 px geometry matches the print exactly. No library component was forked or edited.

## Suggested library change

Add a compact size (or per-slot class inputs for shell/input/icon/clear) to `DcfSearchbarComponent`
so a 28 px shell with 0.5 px border, optional leading icon, and 14 px clear glyph can be expressed
without Ionic/global overrides. Then swap the native input in the sessions list.
