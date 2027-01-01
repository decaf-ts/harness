---
version: alpha
name: Harness
description: Client-server AI harness built on decaf-ts. Dark by default, with a class-based light/dark palette.
colors:
  background: "oklch(0.985 0 0)"
  surface: "oklch(1 0 0)"
  surface-muted: "oklch(0.955 0 0)"
  sidebar: "oklch(0.968 0 0)"
  ink: "oklch(0.18 0 0)"
  muted: "oklch(0.48 0 0)"
  border: "oklch(0 0 0 / 8%)"
  border-subtle: "oklch(0 0 0 / 4%)"
  primary: "oklch(0.24 0 0)"
  on-primary: "oklch(0.97 0 0)"
  primary-tint: "color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)"
  on-accent: "oklch(0.18 0 0)"
  hover: "color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)"
  active: "color-mix(in oklch, oklch(0.18 0 0) 7%, transparent)"
  focus: "oklch(0.64 0 0)"
  link: "#2f6da4"
  success: "#16a34a"
  warning: "#c2412d"
  danger: "#9d0006"
  info: "#2563eb"
  brand-primary: "#9c67d2"
  brand-secondary: "#338ad3"
  brand-tertiary: "#2f6da4"
  code-bg: "oklch(0.955 0 0)"
  scrim: "color-mix(in oklch, oklch(0.18 0 0) 45%, transparent)"
  background-dark: "oklch(0.21 0.002 250)"
  surface-dark: "oklch(0.25 0.002 250)"
  surface-muted-dark: "oklch(0.295 0.002 250)"
  sidebar-dark: "oklch(0.18 0.002 250)"
  ink-dark: "oklch(0.97 0.002 250)"
  muted-dark: "oklch(0.72 0.002 250)"
  border-dark: "oklch(1 0 0 / 7%)"
  border-subtle-dark: "oklch(1 0 0 / 4%)"
  primary-dark: "oklch(0.9 0.002 250)"
  on-primary-dark: "oklch(0.21 0.002 250)"
  primary-tint-dark: "color-mix(in oklch, oklch(0.9 0.002 250) 16%, transparent)"
  accent-dark: "oklch(0.295 0.002 250)"
  on-accent-dark: "oklch(0.97 0.002 250)"
  hover-dark: "color-mix(in oklch, oklch(0.97 0.002 250) 4%, transparent)"
  active-dark: "color-mix(in oklch, oklch(0.97 0.002 250) 7%, transparent)"
  focus-dark: "oklch(0.62 0.002 250)"
  link-dark: "#66a4de"
  success-dark: "#4ade80"
  warning-dark: "#f06445"
  danger-dark: "#fb4934"
  info-dark: "#60a5fa"
  code-bg-dark: "oklch(0.295 0.002 250)"
  scrim-dark: "color-mix(in oklch, oklch(0.21 0.002 250) 85%, transparent)"
typography:
  page-title:
    fontFamily: Montserrat
    fontSize: 21px
    fontWeight: 600
    lineHeight: 1.25
  heading:
    fontFamily: Montserrat
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: Montserrat
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.55
  body-lg:
    fontFamily: Montserrat
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: Montserrat
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.25rem
  control:
    fontFamily: Montserrat
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.43
  caption:
    fontFamily: Montserrat
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.5
  mono:
    fontFamily: "Geist Mono Variable"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: 0.375rem
  md: 0.625rem
  lg: 0.875rem
  full: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
  4xl: 40px
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  sidebar:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.ink}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
  menu-item:
    backgroundColor: transparent
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    rounded: "0.5rem"
    height: 32px
  menu-item-active:
    backgroundColor: "{colors.active}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "0.5rem"
    height: 32px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 36px
  button-ghost:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 36px
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: 36px
  chat-message:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
  chat-message-user:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
  badge:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
  table:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  page-dark:
    backgroundColor: "{colors.background-dark}"
    textColor: "{colors.ink-dark}"
  sidebar-dark:
    backgroundColor: "{colors.sidebar-dark}"
    textColor: "{colors.ink-dark}"
  card-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.lg}"
  menu-item-active-dark:
    backgroundColor: "{colors.active-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "0.5rem"
    height: 32px
  button-primary-dark:
    backgroundColor: "{colors.primary-dark}"
    textColor: "{colors.on-primary-dark}"
    rounded: "{rounded.md}"
    height: 36px
  input-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.md}"
    height: 36px
  dialog-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.lg}"
---

# Harness - Design System

## Overview

Harness is a technical tool for running and inspecting AI agent sessions. The interface is quiet, compact and dense: neutral surfaces, a single dark primary colour, thin hairline borders and restrained motion. The application shell is the frame; chat, workspace, project and settings surfaces sit inside it.

The values above mirror the running app. Their source is `plugins/core/src/ui/styles/tokens.css` (the `--dcf-harness-*` value catalogue), `plugins/core/src/ui/styles/variables.css` (the mapping onto the for-angular and Tailwind tokens) and `src/frontend/src/theme/variables.scss` (brand font override). Change those files and this document together.

## Colors

Palette presets: `plugins/core/src/ui/theme/` holds 21 named palettes. A preset sets `data-dcf-palette` on `<html>`, and one injected stylesheet overrides, in both modes, the `--dcf-harness-*` surface, text, border, interaction, scrim, brand, primary, state (danger, success, warning, info), status and code tokens, plus the Tailwind `--color-gray-*` scale. `for-angular` has the colours of the installed `@decaf-ts/for-angular` and keeps its grays (`libraryGrays`). State and code colours move towards black or white until they are readable on the surfaces of the preset. `paletteTokens` in `theme-palette.service.ts` is the only map, and the picker swatches read it. The default `harness` preset adds no override, so the values below are the default look. The terminals follow the preset too; there is no terminal theme of its own. Settings > General > Theme picks the preset (kept in `localStorage`) and, on the same line, the light / dark / system mode with the button group of the sidebar footer (`ngx-decaf-harness-theme-mode`); choosing system returns to the default preset. The default mode is dark (`DEFAULT_THEME_MODE` of `plugins/core/src/ui/theme/theme-mode.service.ts`, the one owner, passed to `provideDecafDarkMode` and painted by `index.html` before the page boots, which reads the stored choice): a person who never chose gets dark and the menu shows dark as chosen, and dark holds while the system changes and the app runs; a stored light, dark or system choice keeps its scheme (`system` stores `system` in `dcf-color-scheme` and follows the OS; before it was stored as no key, so an old system choice reads as the dark default). `color-scheme` follows the palette class on the root, never body. The onboarding window is always dark, whatever the system or the stored theme, and has no theme selector. `--dcf-harness-bg` and `--dcf-harness-fg` are hex because the terminal emulator parses computed colours and cannot read `oklch()`. The library page colour `--dcf-background-color` (read by Ionic and the charts) is bridged to `--dcf-harness-bg` on `:root`, `.dcf-palette-dark` and every preset rule, so the harness page colour wins in light and dark.

Light values live on `:root`; dark values live on `.dcf-palette-dark` and override only the tokens whose value differs. Dark mode is class-based and never uses `prefers-color-scheme`. The application starts dark (`index.html` carries `dcf-palette-dark` and paints the body dark before the stylesheets and Angular boot), so nothing flashes white.

| Role | Light token value | Dark token value | Use |
| --- | --- | --- | --- |
| `background` | `oklch(0.985 0 0)` | `oklch(0.21 0.002 250)` | Page canvas (`--dcf-harness-content-background`). |
| `surface` | `oklch(1 0 0)` | `oklch(0.25 0.002 250)` | Cards, dialogs, popovers (`--dcf-harness-card-background`). |
| `surface-muted` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | Inset wells, toolbars, muted rows (`--dcf-harness-bg-2`). |
| `sidebar` | `oklch(0.968 0 0)` | `oklch(0.18 0.002 250)` | Sidebar and rail chrome (`--dcf-harness-color-bg-sidebar`). |
| `ink` | `oklch(0.18 0 0)` | `oklch(0.97 0.002 250)` | Primary text (`--dcf-harness-alias-text-primary`). |
| `muted` | `oklch(0.48 0 0)` | `oklch(0.72 0.002 250)` | Secondary text and metadata (`--dcf-harness-fg-muted`). |
| `border` | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | Hairline borders and dividers (`--dcf-harness-color-border`). |
| `border-subtle` | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | Soft borders (`--dcf-harness-border-1`). |
| `primary` | `oklch(0.24 0 0)` | `oklch(0.9 0.002 250)` | Primary actions and brand accent (`--dcf-harness-color-primary`). |
| `on-primary` | `oklch(0.97 0 0)` | `oklch(0.21 0.002 250)` | Text/icons on the primary colour. |
| `primary-tint` | `color-mix(in oklch, oklch(0.24 0 0) 12%, transparent)` | `color-mix(in oklch, oklch(0.9 0.002 250) 16%, transparent)` | Selected rows, soft brand fills, user bubbles (`--dcf-harness-color-primary-tint`). |
| `hover` | `color-mix(in oklch, oklch(0.18 0 0) 4%, transparent)` | `color-mix(in oklch, oklch(0.97 0.002 250) 4%, transparent)` | Hover wash (`--dcf-harness-interactive-hover`). |
| `active` | `color-mix(in oklch, oklch(0.18 0 0) 7%, transparent)` | `color-mix(in oklch, oklch(0.97 0.002 250) 7%, transparent)` | Active/pressed wash (`--dcf-harness-interactive-active`). |
| `focus` | `oklch(0.64 0 0)` | `oklch(0.62 0.002 250)` | Focus outline (`--dcf-harness-alias-border-focus`). |
| `link` | `#2f6da4` | `#66a4de` | Markdown links and inline code text (`--dcf-harness-color-brand-tertiary`). |
| `success` | `#16a34a` | `#4ade80` | Ready/completed states (`--dcf-harness-color-success`). |
| `success-text` | `#166534` | `#4ade80` | Success-coloured text and glyphs, the success counterpart of `danger-text` (`--dcf-harness-color-text-success`); contrast >= 4.5:1 on the harness text surfaces in both palettes. |
| `on-success` | `#041a0c` | `#041a0c` | Ink on the success fill, such as the composer success background (`--dcf-harness-color-text-on-success`); contrast >= 4.5:1 against the success colour in both palettes. |
| `warning` | `#c2412d` | `#f06445` | Attention/needs-you states (`--dcf-harness-color-warning`). |
| `danger` | `#9d0006` | `#fb4934` | Errors, destructive actions (`--dcf-harness-color-danger`). |
| `danger-text` | `#9d0006` | `#ff8a80` | Text and glyphs of a dangerous action, such as the Bypass permissions mode (`--dcf-harness-color-text-danger`); contrast >= 4.5:1 on the elevated panel, its hover and active rows and the composer in both palettes. |
| `info` | `#2563eb` | `#60a5fa` | Working/info states (`--dcf-harness-color-info`). |
| `brand-primary` | `#9c67d2` | `#9c67d2` | The brand purple: focus outlines and the chat context-window ring (`--dcf-harness-color-brand-primary`); the composer area of the Workspace page draws its focus with `--dcf-harness-alias-border-focus` instead; every theme replaces all three brand colours from its own palette. |
| `brand-primary-shade` | `color-mix(in oklch, var(--dcf-harness-color-brand-primary) 87%, black)` | `color-mix(in oklch, var(--dcf-harness-color-brand-primary) 84%, white)` | Readable `@` mention links in the composer draft, sent message and user bubble (`--dcf-harness-color-brand-primary-shade`): one step darker in light, lighter in dark, derived from brand-primary; >=4.5:1 on the composer, sent-message and user-bubble (composited `interactive-active` over `bg`) surfaces. The context meter keeps `brand-primary`. |
| `brand-secondary` | `#338ad3` | `#338ad3` | The brand blue, kept legible on every focus surface (`--dcf-harness-color-brand-secondary`). |
| `brand-tertiary` | `#2f6da4` | `#66a4de` | The readable blue of links and text (`--dcf-harness-color-brand-tertiary`). |
| `code-bg` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | Inline code and code surfaces (`--dcf-harness-alias-code-bg`). |
| `scrim` | `color-mix(in oklch, oklch(0.18 0 0) 45%, transparent)` | `color-mix(in oklch, oklch(0.21 0.002 250) 85%, transparent)` | Modal/backdrop scrim (`--dcf-harness-alias-surface-scrim`). |

Status hues mark session/workflow states only and come from the palette service (in-review yellow, merged purple, validating pink, exited red, needs-you orange); a dangerous action uses `danger-text`. The full token catalogue is `plugins/core/src/ui/styles/tokens.css`.

## Typography

The app brand override sets `--dcf-default-dynamic-font` to `Montserrat` (300, 400 and 500 faces loaded by `src/frontend/src/theme/variables.scss`). Mono uses `--dcf-harness-font-mono`: `"Geist Mono Variable", "Geist Mono"`, Nerd Font mono fallbacks, then system monospace.

The base text size is fixed, never fluid: `14px`, and `16px` in windows of `2400px` or more or used with a finger. Both sizes are changed by the user in Settings > General. A component writes its sizes as a fraction of `--dcf-font-size`, never as a size of its own that grows with the window.


Weights: medium `500`, semibold `600`, bold `700`, extrabold `800`. Line heights: `1.25` tight, `1.42` snug, `1.5` normal, `1.55` body-md, `1.6` relaxed, `1.7` loose; menu row line height `1.25rem`. Tracking: tight `-0.01em`, tight-lg `-0.015em`, tight-xl `-0.025em`, wide `0.06em`, wide-md `0.08em`, wider `0.09em`, widest `0.12em`; small uppercase labels use `0.04em` (`wide-xs`) or `0.05em` (`wide-sm`).

## Layout

### Application shell

- Grid: rail `64px`, sidebar `264px`, fluid main column, inspector `336px`; topbar row `52px`; dock row up to `40vh`. The geometry is read from `--dcf-harness-shell-rail-width`, `--dcf-harness-shell-sidebar-width`, `--dcf-harness-shell-inspector-width` and `--dcf-harness-shell-topbar-height`, with `var()` fallbacks.
- Above `1280px`: four columns; the rail spans all rows and the topbar/dock span the remaining columns.
- At `1280px` and below: three columns; the inspector becomes a fixed end-side overlay (`min(336px, 92vw)`) with its own backdrop; the sidebar track reads `minmax(220px, 248px)`.
- At `1024px` and below: the rail becomes `56px`; at `768px` and below the shell is a single column (topbar, main, rail) with sidebar, inspector and dock hidden and an inspector toggle visible.
- Workspace bottom part (shell `footer` region, holds the terminal): hidden at first; the `layout-bottombar` button between Open with and the right sidebar button shows it, with the same `32px` box, colours and focus ring as that one. It shortens only the main column: `260px` at first, resizable from `120px` to half the window; height and visibility are remembered. Not available at `768px` and below.
- Workspace top bar, at the end: bottom part, **session info** (`info-circle`), side panel. The session info opens a floating box (`320px`, look of the menu) with groups separated by a thin line: Environment, Connectors, Changes, Background tasks, Conversation, Cost, Account. It is no longer a tab of the right panel.
- Breakpoints are expressed by the shell as inclusive `1280px`, `1024px` and `768px` boundaries; the Tailwind max-variants carry one extra pixel (`max-[1281px]:`, `max-[1025px]:`, `max-[769px]:`) because the variant is strict.

### Sidebar menu (library `ngx-decaf-imenu`)

The look of the sidebar is the library's; the harness sets only three colour tokens (`variables.css`) and no rule on it.

- Expanded panel `240px`, collapsed rail `48px`, mobile drawer `288px` below `1200px` (library tokens); panel background `--dcf-menu-background` = `--dcf-harness-color-bg-sidebar`, right border `--dcf-harness-color-border`, which `global.scss` gives to every gray border; text `--dcf-menu-text` = the palette's `--dcf-harness-color-menu-text` (legible at 4.5:1 at rest), else `--dcf-harness-fg`, resting rows `72%` of it over the background, hover `5%`, active `9%`; muted text of the sessions list `--dcf-menu-muted` = the palette's `--dcf-harness-color-menu-muted` (4.6:1 over the menu), else `--dcf-harness-fg-muted`.
- Side-menu width (Workspace only): its right edge carries the shell resize handle while the menu is open and fixed (not in the rail, not in the pointer-opened hover menu, not in a narrow drawer); dragging or the arrow keys change `--dcf-sidebar-width-expanded` from `200px` to `480px` (default `240px`), never past what leaves the center column its minimum, with no width transition during the drag; a double click returns to `240px`. The width is kept in this browser (`dcf-harness-sidebar-width.v1`, clamped on read). Every other page keeps the library width and no handle.
- Header: one shell, the library's (`ngx-decaf-shell`), for every page. The logo row and the collapse button are the library's, on Home, Settings and Workspace alike; below `1200px` the header (menu button, search) is the library's too. No line under the logo and one above the footer (`borders: 'bottom'`).
- Nav and footer: rows are fractions of `--dcf-control-height` (`32px` rows with `14px` icons, `36px` footer controls), `8px` corners, inset `2px` focus ring in the menu text colour, the library's scrollbar shown on hover; no guide line in nested lists. Group titles in the menu (`separatorHeading` and `separatorButton`) are the library's: `text-xs` (one text step below `text-sm` = `--dcf-font-size`) and `mt-3` (12px) above the next groups, none on the first entry of the list; Home and Workspace follow the same library rule.
- Workspace page-left part (`menuMain`): in the middle of the menu, not in its header: the actions first, then the workspace selector and the sessions list, which alone scrolls: the last 10, Show more, and then the endless list; archived conversations are only in the settings; the footer stays at the bottom. In `icons` mode the actions are Home, Search, Refresh and New session (up to four inline) as icon buttons with translated `aria-label` and tooltip; in `list` mode a vertical list of labelled rows with right-aligned shortcut keys only when a bound lookup returns them and no overflow button. The collapsed rail keeps Home and draws no list; `list` mode falls back to icons. The area is inset `8px` in the open menu and the drawer; its list rows are `32px` with `14px` icons, its icon buttons `36px` with `16px` icons. A conversation row's unread mark is a 6 px dot in the place of the running/waiting state with the title `font-semibold` (the running state stays when a turn runs; its hidden text says “Unread”); its shared menu draws each row's one-letter key at the end of the row in a bordered muted `key` slot (`10/14` px, capital, `fg-muted`, `aria-hidden`) before the chevron and names it with `aria-keyshortcuts`. Delete is last, after a separator, in the danger colour; the rename and delete questions use the archive question's modal layout, activity lines and danger footer button with Cancel first.
- Side menu entries: Home, Orchestration, Projects, Studio Workflows (`/studio/workflows`), Prompt Studio (`/studio/prompts`, label `menu.promptStudio`, icon `ti-prompt`; the entry hides while the plugin is off through `PLUGIN_PATHS`), Usage and Settings. The Prompt Studio page draws the workspace of the prompt-studio plugin in `main`: side menu (project select, search and prompt/dataset lists), model bar (model picker with context window, input and output price per 1M tokens or "Price unknown", cost estimate range and parameters), prompt editor with the Details tab and the completion cards. Unknown prices and context sizes never show `0`.
- Collapsed sidebar modes (Workspace only): `icons` keeps the 48px rail; `hidden` draws no menu while it is collapsed, gives its width to the content and shows a 36px icon-only “Expand sidebar” button, first in the top bar (top-left corner on a page without one; `aria-label` translated, library tooltip), that opens the menu and stores it open. It has no effect while “Side menu” is `open`. Switching the setting while collapsed updates without a reload.
- Settings menu: a search box (“Search settings”, filters the sections by label), Home, then the sections grouped by owner (Basics, AI and agents, Tools, Data and statistics) under a heading for each group that has results, headings never being links; General first, then Keyboard shortcuts, Side panel, Voice and Remote control. In the collapsed rail the box is a magnifier button that opens the menu. Every page is a column of cards: the tabs, when there are any, are at the top and outside the cards; each group of fields is one card, with its title above it (`14px`, medium, muted) and a line between rows, none after the last; `24px` between groups. A section without groups has its heading above one card; with tabs that heading is only for screen readers. General has two tabs: Generals (Preferences, Workspace, File mentions and Extras) and Theme (Appearance: palette and mode on one row and the font size; Branding: harness name, logo and favicon; Application texts: hero headline, hero badge and application title); `/settings/workspace` and `/settings/files` open the first, `/settings/appearance` and `/settings/branding` the second (`/settings/general#theme`). General saves each change on its own, with no Update button: switches and lists at once, text and numbers when the field is left or on Enter; an invalid value is not saved and shows its error, and a failed save stays on screen with Retry. The other sections keep the Update button (Providers renders the read-only `GET /ai/providers` catalogue through the existing providers page with `providerManagement` off). The Data and statistics group holds Usage (the same layout as `/usage`, the sums of the server by `GET /ai/cost/groups` and the calls read one page of 50 at a time by `GET /ai/cost/page`, the most recent first, with Show more), Projects (the registered workspaces with counts, branch, menu and the New workspace dialog), Worktrees (one list of the worktrees of the registered workspaces with a workspace filter, a row menu, Remove with a second question for losses, Remove the unused ones) and Archived conversations (a card with the settings of the subject (Delete conversations for good, Auto-archive old sessions and Archive retention, disabled while the auto-archive is off), one filter line, and one card for each workspace, closed at first, whose first row is a button with the name and "N archived"; open, 10 conversations, Show more and then the scroll, with a row menu: Open, Restore and, while `deleteConversations` is on, Delete; Delete all of the chosen workspace in the title line, not drawn while it is off). Keyboard shortcuts lists the shortcuts the plugins declare in `HarnessPlugin.shortcuts` through `HARNESS_SHORTCUTS`, one card per owner, search by name or by keys, Change (Escape cancels, a conflict names the other action and is not saved), Restore, Restore all, fixed rows without buttons, and a line that changes stay in this browser while the store is the browser. Each settings page renders the decorated crud form with row labels and helper descriptions; unknown sections show the translated not-found state, failed loads show the translated error state with a Retry button, and server validation errors render as an alert inside the card / row. Agents (order 10) has three tabs: Agents (list one column, pane three columns: Identity, Model, Instructions, Use and Behaviour, with the windows Reserves, Notes, Tools, Skills, Versions and Test over it), Team (the teams list with metadata, create and delete, the editable hierarchy graph and the resolved preview, and "Run this team" to `/studio/team-run`) and Limits (cards "Team run" and "Test"); `/studio/team-run` is the team-run screen with workspace choice and waiting approvals.
- Commands settings (`/settings/commands`): one toolbar row (scope select, `Commands n`, search), a heading row (`Installed n`, Import, refresh, New), rows with `/name`, argument hint, description, origin badge, switch (or `Overridden by`) and edit pencil; the form and the import dialog use the shared harness modal.
- Side panel settings (`/settings/side-panel`, section "Painel lateral" / "Side panel", order 55, just before Terminal): `closedTabs` (whole number, 0 to 50, default 8) — how many "New tab" offers again, a smaller number holding at once for what is already remembered too; `openInNewConversation` (switch, default off) — an empty conversation of a workspace starts with the panel open on one "New tab" and stays open with its first message, never the drawer of a narrow window; `closeWithLastTab` (switch, default on) — off keeps the panel open with one "New tab" when its last tab closes. The Update button submits the three fields; a value out of the table shows its error and saves nothing. The plugin is locked and shows no switch.
- Preferences: the general settings (`plugins/core`) carry the approval mode of new conversations (applied with their first message; a mode wider than the one of the server still asks for the approval token), the language, the text size of the whole application (10 to 24 px; one size for windows under 2400 px, default 14, and one for 2400 px or more, default 16; a touch screen never goes under 16; `variables.css` picks the size of the window for `--dcf-font-size`, which the whole interface follows, the conversation text, Markdown and code included), the work details (Standard folds settled tool groups, Detailed lists their rows, Verbose opens each row) and the send behaviour while busy. “Side menu” says how the menu of every page opens, and a change applies at once: `button` (default; open or collapsed by the button of the library, and the choice is stored), `hover` (starts collapsed, opens over the page with the pointer, with the glass, only here; the button pins it until the next load) and `open` (always open, no button). The onboarding window is always dark with the same brand in its three steps; the global folder row (`ngx-decaf-harness-home-row`) is the first row of the General preferences card and of step 3, closed by default with “Change”, opens a full path field with Save/Cancel, and after a saved change says that it takes effect on restart; only in the desktop app (`HARNESS_DESKTOP`) the saved state also offers “Restart now”, and the General tab adds the Desktop app card (`closeToTray`, `startWithComputer`).
- Branding: the general settings (`plugins/core`) carry hero headline (max 80 characters), hero badge, harness name and application title; the logo/favicon versions are owned by the server. Branding readers: the greeting title/badge (non-empty headline/badge; badge is a pill beside the title, primary tint in both palettes), the route-menu logo title and every shell logo `alt` (harness name when non-empty), `document.title` (application title or `Decaf Harness`), the `<link rel="icon">` (`/branding/favicon?v=<version>` while set; removed at 0) and the shell logo sources (`/branding/logo?v=<version>` while set; default assets at 0). They are the Branding and Application texts groups of the Theme tab; the asset rows show the current preview and a Remove logo/Remove favicon button only while the version is greater than 0. Server caps: logo PNG/SVG/WebP up to 512 KB, favicon PNG/SVG/WebP/ICO up to 256 KB; uploads travel as JSON base64 behind the host guard.
- Workspace sessions list header: the workspace selector owns the row (`folder` icon, name, chevron); the dropdown spans the selector row, starts with a search field that filters the workspaces by name or path, and the trigger carries the full name in `title`. Workspace card "Start Session" uses the harness primary pair (`--dcf-harness-color-primary` / `--dcf-harness-color-primary-contrast`) so it stays readable in both palettes.

### Content widths

- Workspace chat transcript column: `max-w-3xl` (768 px) centred with transcript padding `20px 16px 0` and `18px` between turn items; the composer card stays capped at `768px` and centred. The workspace chat fills the shell main region with the transcript as the only vertical scroller; the footer row sits under the composer (24 px high, 12 px top margin) and the navigation rail sits in the trailing gutter. A handle on each side of the column (the shell resize handle with `glow`: a 2px primary gradient 72px long, centred in the 8px hit area, shown on hover, drag and keyboard focus, at the pointer height on hover and drag, at mid height without a pointer) drags transcript, composer and footer together from `640px` up to the region minus `96px` (never under `768px`); the width is remembered in the browser and there are no handles in a region under `832px`.
- Project page: three-column layout `minmax(180px, 220px) minmax(0, 1fr) minmax(220px, 280px)`, collapsing to two columns at `1280px` and one at `1024px`; the project list is 3 cards per row, 2 at `1024px`, 1 at `640px`.
- Workspace session page: `minmax(180px, 240px) minmax(0, 1fr) minmax(240px, 320px)`, two columns at `1100px`, one at `640px`.
- Providers page: main + `minmax(18rem, 22rem)` routing column, one column at `960px`.

## Spacing

Base unit is `4px` (`--dcf-harness-spacing`). The token scale is `3px` (`0_75`), `4px` (`space-1`), `8px` (`space-2`), `12px` (`space-3`, `margin-small`, `padding-small`), `16px` (`space-4`, `padding`), `18px` (`4_5`), `20px` (`5`), `24px` (`6`), `32px` (`8`), `40px` (`10`). Common component padding is `8px`–`16px`; page roots use `12px`–`16px`.

## Elevation & Depth

Elevation is token-driven and restrained:

- `--dcf-harness-shadow-theme-xs`: `0 1px 0 color-mix(in oklch, oklch(0.18 0 0) 6%, transparent)` in light; dark uses `35%` of `oklch(0.21 0.002 250)`. Switch knobs and the jump-to-latest button read it.
- `--dcf-harness-shadow-theme-sm`: `0 1px 0` (`3%`) plus `0 12px 30px` (`10%`) in light; dark uses `40%` and `50%` of the dark base.
- Elevated surfaces beyond the theme shadows (dialogs, popovers) take the library's own elevation shadows.
- `--dcf-harness-shadow-chat-composer`: chat composer card (light): `0 0 0 1px` foreground 8%, `0 1px 2px` foreground 4%, `0 8px 24px -10px` foreground 10%; dark `none`.
- Popovers, command palette, dialogs and import modal use `0 4px 12px -4px` at `5%` light / `14%` black dark.

## Shapes

- Core radius `0.625rem` (10px); `sm` `calc(0.625rem * 0.6)` (`6px`), `md`/`lg` `calc(0.625rem * 0.8)` (`8px`), `xl` `calc(0.625rem * 1.4)` (`14px`), full `999px`. A checkbox box keeps the `6px` of the library: `8px` rounds its `20px` box too much (`global.scss`).
- Component radii: cards/dialogs/panels `0.875rem` (`rounded-[0.875rem]`) or `0.625rem` for workspace regions; buttons/inputs `0.625rem`; side menu items `8px` (the library); command-item/menu rows `6px`; user chat bubbles `10px`; code blocks `10px`; settings rows/actions `16px`; settings dialog `24px`; window `18px`; chat composer `20px`; topbar control `7px`.
- In the chat every radius is a token (`rounded-sm|md|lg|xl`, `--dcf-harness-radius`, `--dcf-harness-radius-chat-composer`). Chips, tags, counters and status labels that hold text take `lg`; `full` is only for circles and bars (round icon buttons, avatars, rings, switches, rail marks).

## Motion

- Durations: fast `120ms`, normal/base `150ms`; press scale `0.97`.
- Easing: `--dcf-harness-ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) and the alias easing of the same curve.
- Tokens: modal in `120ms cubic-bezier(0.23, 1, 0.32, 1)`, modal out `70ms cubic-bezier(0.4, 0, 1, 1)`, overlay in `80ms ease-out`, overlay out `60ms ease-in`, popover in `150ms ease-out`, popover out `100ms cubic-bezier(0.4, 0, 1, 1)`, status pulse `1.8s ease-in-out infinite`.
- App enter/leave keyframes: `dcfh-fade-in` (opacity), `dcfh-fade-rise` (`translateY(6px)` to `0`), `dcfh-fade-out` (`translateY(4px)`); the library sidebar animates only its width, margin and transform. Animations respect `motion-reduce` where provided (for example the chat streaming caret uses `motion-reduce:animate-none`).

## Iconography

Icons are the library `ngx-decaf-icon`/Tabler set (inline SVG, `stroke-width: 1.5`). Sizes from `tokens.css`: `9px` (`size-icon-xs`), `12px` (`2xs`), `13px` (`sm`), `15px` (`lg`), `18px` (`xl`). Menu items and chevrons use `14px`; collapsed rail and collapsed footer controls use `16px`; header controls use `16px` (fractions of `--dcf-control-height`). Icon-only controls carry accessible names and `ngx-decaf-tooltip` titles.

## Components

Use `@decaf-ts/for-angular` components first (`ngx-decaf-*`), then the plugin components (`plugins/*/src/ui`, the chat in `@decaf-ts/harness-chat/ui`) and the shared components of the core plugin (`plugins/core/src/ui`, `@decaf-ts/harness-core/ui/common` or `@decaf-ts/harness-core/ui`). Theme class strings live in each component's `theme.ts` and combine Tailwind utilities with their `dark:` counterparts.

### Conversation body

The workspace chat body (`ngx-decaf-harness-chat`) restyles the shared chat components through
their `theme` inputs (AD-003) using only `--dcf-harness-*` tokens so light and dark follow the same
palette: the user message is a right-aligned `10px` raised bubble sized to its text up to `max-width:
min(78%, 560px)` (padding `10px 12px`, 14 px / 1.55; short words never wrap per character), the
assistant message is plain 14 px / 22.12 px text over the full 768 px column, and the transcript
has no outer card, download toolbar or inline reasoning. User action rows reveal a 28×28 ghost copy button and an `HH:MM` / `Yesterday · HH:MM` / localized
timestamp by opacity only (150 ms ease-out, zero movement; reduced motion collapses the duration to
`0s`). Assistant action buttons stay visible at rest on every completed turn in the muted quiet style
(hidden while that message is streaming), while the timestamp stays hover/focus-only in every row;
the user row (copy + timestamp) is hover/focus-only. Both shared components expose visibility
inputs: `timestampMode` on `ngx-decaf-harness-chat-message` and `actionsMode` on
`ngx-decaf-harness-chat-message-actions` (`always` | `hover` | `never`, defaults `always` keep the original
output); the workspace chat passes assistant `always`, user `hover`, streaming `never` and timestamp
`hover` explicitly.

Markdown assistant text renders through `ngx-decaf-harness-markdown`, the one reader of the core plugin (no HTML
injection; strikethrough as a line through the text): paragraphs 8 px margins, h1 subtitle size with 14/6 px margins,
h2/h3 14 px semibold with 12/4 px margins, lists indented 16 px with 4 px item gaps, blockquotes
with a 12 px left padding and 1 px rule, tables at 12 px with 6×10 px cells inside a horizontal
scroll wrapper, inline code 12 px mono on the code fill with the markdown-code text token, safe
links in the markdown-link token, and fenced code as a 768 px `10px` card with language label and
hover/focus-revealed wrap and copy controls. Tool calls render as the borderless line of the skill row (icon, label, target, chevron; the
edit row keeps its `+N -M` counts) that opens an `ngx-decaf-card` with a bounded monospace block; consecutive tool calls fold into "Ran N tool calls" plus the changed-file count.
Markdown paragraphs render without template whitespace (no leading space; inline code chips sit
tight against following punctuation), and a streaming assistant answer shows its caret inline
after the last text instead of on a new line; stopping/cancelling a turn clears the caret. Tool
rows parse JSON-string arguments from durable tool calls, show each target (path/command) and a
failed label instead of edit counts when the call failed or was denied. Code block header titles
and edit diff path/counts use the mono code stack at 12 px like the other code surfaces. A running turn without
assistant text shows the compact inline `Thinking` row, an empty session shows the centred
`max-w-2xl` greeting heading, and scrolling more than 48 px above the bottom shows a centred 28×28
round "Jump to latest" button 12 px above the chat region bottom in its own stacked seat below
the transcript viewport, so it never covers text. The model selector opens the Effort choices in a box of the shared menu beside its panel, level with the row, as a submenu (hover, click or right arrow), so the models stay in sight; in its provider row a CLI shows "CLI" beside its icon, inside the same button. The model selector shows the Fast mode row only when the effective model's provider advertises a fast service tier, with its price hint under the label; the choice belongs to the open conversation in memory, resets on reload and is gated off for a model without fast support. The per-turn timer and approval dock are
separate slices and remain out of this body pass.

While a turn runs the composer stays editable: Enter and Send do what the "Send behaviour while busy" preference says and Ctrl/Cmd+Enter does the other: Queue, or Stop and send (stops the turn, and the message goes next). A queued draft shows as a dashed, transparent user bubble (`w-fit max-w-[min(78%,560px)]`) that flushes as a normal user turn when the chat goes idle; the Stop button always cancels the turn without queueing and leaves any draft in place; the queue is cleared on session/workspace switch. A failed turn renders an in-turn error block (768 px column, alert-circle title in the danger token, mono 12 px message on the raised fill, ghost 28 px Retry that resends the last user message) and the top banner stays hidden. Live tool rows settle from `tool/call`/`tool/result` with per-step reasoning/text ids; composer and sidebar controls show solid 2 px focus outlines, the hidden file input is not a tab stop, and `/files/settings` is only requested when the Files plugin is enabled. The workspace top tab strip spans the region with flush tabs capped at `--dcf-harness-size-shell-tab-max` (180 px) and ellipsis, scrolling the active tab into view on tab changes and window resize.

### Workspace chat shell, footer, turn activity and navigation

- The workspace route fills the shell main region without page scroll: the route-scoped rules in
  `src/frontend/src/global.scss` (scoped by `[data-testid="workspace-chat"]`) set `ion-content`
  `--overflow: hidden`, remove the container's `min-h-screen` and vertical padding and make the
  page/card chain height-constrained; the chat root is a parent-relative `h-full min-h-0` flex
  column (`@container`), the transcript is the only scroller, and the composer block and footer
  are `shrink-0`. The viewport subtraction `100dvh - 134px` is gone.
- New conversation: with no message rendered (and the transcript no longer loading) the chat root
  centres the greeting and the composer stack (`justify-center`), the page hides its footer row and
  shows one row above the composer: workspace selector, existing branch selector, and (git plugin
  active) the worktree checkbox at the far end. The workspace and branch menus open above the
  composer card. The row lives in the shared dock strip behind the card, same width as the card:
  own surface made from existing tokens (`color-mix` between the card surface and the page surface,
  no new hex, no border, no shadow), rounded on top, while the card sits in front with its own
  surface, border and four rounded corners, overlapping the strip by the composer radius (`20px`) so
  the strip shows behind the two top corners. The card's focus border covers only the card. Keyboard
  order is row controls then prompt. On the first message the strip disappears, the footer returns,
  the composer settles to its bottom place with a short motion (none under reduced motion) and the
  prompt keeps focus; an already-loaded conversation never shows the empty layout. A narrow page
  wraps the row to two lines, growing the strip while the card keeps the same overlap. Worktree is
  chosen per conversation, starts from `autoIsolate`, and is created only when the first message is
  sent; while creating, the notice says so and ignores another send, and a failure keeps the draft
  and shows the reason with no send. With git off the row holds only the workspace selector.
- Boxes above the composer: every box that opens above the composer (the `@` file picker, the `/`
  command menu, the command popup, the question dock, the approval dock with its escalation warning,
  the PIN or credential form and the goal bar) goes through the one dock box of the chat (`dockBox`
  and its enter/leave in `plugins/chat/src/ui/components/chat/theme.ts`): the same surface, width,
  side inset, rounded top corners, straight bottom and composer-radius overlap as the new-conversation
  strip, with no card of its own inside and no gap. Card-like boxes (question, approval with its
  escalation warning, PIN or credential form and goal bar) take 16 px side padding and 12 px top
  padding to clear the 20 px corners; list boxes (the `@` picker, `/` menu and command popup) take
  a smaller comfortable padding of 12 px at the sides and 8 px at the top. Both keep 12 px of empty
  bottom padding visible above the composer line once the 20 px radius is tucked behind the card
  (32 px bottom padding); the new-conversation strip keeps its present 12 px/4 px padding and 4 px
  above the line. Two at once stack, each overlapping the one below
  by the composer radius, so only the lowest touches the composer card and the card stays in front
  with its own corners; the overlap covers empty bottom padding only. A box rises from behind the
  composer with a 200 ms ease-out move and fade (`dcf-dock-rise`), leaves with a 100 ms fade when it
  can, plays none under reduced motion and re-animates only when it opens again, never while a list is
  filtered by typing. Boxes taller than the space scroll inside, vertically only and never
  horizontally; action buttons stay at the right and text wraps whole.
- The attach button renders the shared attachment-input fallback `ngx-decaf-harness-chat-icon name="plus"`
  (Tabler `tabler-plus`) at 14 px; the workspace no longer passes the `/assets/harness/icons/plus.svg`
  mask glyph.
- Footer row below the composer: 24 px high, 12 px top margin, muted 13 px text, 14 px Tabler
  icons (`folder`, `git-branch`), 8 px icon-to-label gap, 20 px between the folder and branch
  items. The branch name is middle-truncated keeping the leading segment and the head/tail of
  the last segment with the full name in `title` and the `Branch: <name>` accessible name; it
  comes from `GET /workspaces/:workspaceId/branch` (`WorkspaceRegistry` + lazy `GitService`),
  absent for non-repos/unreadable branches.
- Goal strip: when the open conversation has an incomplete goal, one compact box sits in the shared
  dock above the composer (the full 768 px composer column; the new-conversation strip and message box
  keep their layout). It carries a 14 px `target` glyph, the
  13 px/24 px medium phase label (`Ongoing Goal`, `Inactive Goal`, `Paused Goal`, `Blocked Goal`), the
  13 px muted objective and 28 px icon actions in order edit, clear and pause or resume
  (`pencil`, `trash`, `pause`/`play`). A blocked goal shows its blocker reason as the strip title; the
  active-unknown state keeps pause disabled; the edit form swaps the strip for a linked `sr-only` label
  and `ngx-decaf-text-area` with check and x actions; a rejected mutation shows a 12 px danger alert
  inline; a complete, absent or cleared goal renders nothing. All colours and radii are `--dcf-harness-*`
  tokens and library card/button surfaces in both palettes; 28 px actions keep the `dcf-touch-target-hit`
  hit area. The objective wraps whole so it never scrolls horizontally at 390 px.
- Turn activity (placement A): between the user message and the assistant message a 28 px header
  button (8 px padding-bottom, 1 px column divider, 14 px muted text to foreground on hover in
  100 ms, chevron) reads `Working for Ns` while live (1 s tick), `Completed in <duration>`
  (`formatTurnDuration`: `1s`, `3s`, `1m 5s`, `1h 2m`), `Stopped` or `Failed`; a visually hidden
  status region announces only the status words once each. The panel toggles a collapsible
  "Injected context" group with one row per injected entry in log order (instruction files by
  display name, runtime/plugin sections as `runtime-context`, time section as `time-context`,
  latest reminder as `latest-reminder`, skill catalog as `skill-catalog`; old logs fall back to a
  single `System prompt` row) labelled `Injected context · <producer>`; a row expands a card
  headed `<producer> · loaded` with a focusable monospace `pre` (max-height 141 px, overflow auto,
  `tabindex="0"`). A failed turn shows its error block and Retry under the divider. Tool rows
  stay in the assistant message below the injected-context group and the reply follows. Every
  timer, divider, row and body surface uses `--dcf-harness-*` tokens in both palettes.
- Chat navigation rail: a new `ngx-decaf-harness-chat-navigation` component (`DcfHarnessChatNavigationComponent`
  in `plugins/chat/src/ui/components/navigation`) renders one 20 x 2 px mark per user message at a
  10 px pitch in the trailing gutter beside the 768 px column; inactive marks scale to 60% in
  the muted token, the active mark is full width in the foreground token. The rail hides below
  two user messages, at 390 px and when the container is under 900 px (the right panel at 1440 px
  leaves no usable gutter). Hover/focus shows a 300 px preview card to the left (max-height
  100 px, padding 10x12 px, 14 px radius, elevated surface) with the user title on one 13 px
  medium truncated line and the reply preview clamped to three 12 px muted lines 4 px below;
  marks are labelled `button`s (`Jump to message N: <title>`, `aria-current="true"` on the
  active mark). Activation scrolls the matching user message to the top of the transcript
  scroller; the active mark tracks the top-area user message while scrolling and items/previews
  update live while a reply streams; motion respects `prefers-reduced-motion`.

### Git changes panel

The right panel's Changes screen holds one header, a collapsible file list and an inline diff list.
Header controls sit in one never-wrapping line: file-list toggle (pressed while shown), Git Graph,
branch dropdown (`base → branch`, `↑n ↓m` upstream counts, searchable local branches), filter dropdown
(Unstaged, Staged, All branch changes, Last turn; `branch` disabled without a base), a "Large diff" chip
above 100 files or 5000 changed lines (hidden under 390 px), Commit (icon only under 480 px) and the
`⋯` panel menu with right-aligned muted hints (`Ctrl+P`, `Ctrl+Shift+Y`, `Ctrl+F`). File position may be
Left (220 px, resizable 180–360 px), Right or Automatic (stacked above the diff list under 640 px;
under 480 px the list is an overlay drawer). The file list shows one row per file with chevron/type icon,
name and muted folder, status letter and locale counts (or "binary"), viewed toggle, Open file (hidden
outside the workspace) and more menu; below it Commits lists All changes, Uncommitted changes and branch
commits with Load more (+20). The diff list draws sticky file rows followed by embedded diffs with both
line numbers, a 3 px gutter bar on changed lines, folds labelled "n unchanged lines" with the hunk header
(first fold up arrow, last down, between hunks both; arrow reveals 20 lines, text all), side-by-side,
wrap, a find bar with "n of m" and a line comment box under the focused `+` (brand focus). The commit
dialog is a headless small modal (branch and totals, 5-row message with Generate, Include unstaged plus
file list, three action rows with Ctrl+⏎ hint); the Git Graph is an xlarge modal table (Graph, Description,
Date, Author, Commit; HEAD highlight; ref chips; row details; Load more up to 1000) shared read-only with
the footer branch selector. Colours follow the harness tokens (brand primary focus, green added, red
deleted/conflict, muted metadata, danger role delete); no product names appear in the texts.

### Menu/sidebar

The `ngx-decaf-imenu` sidebar is the library's (see Layout). Ours inside it are sized as its rows (actions, sessions list rows, footer controls); the sessions list keeps its own colours and focus. The actions and the footer controls (theme mode, language, Settings, Log out) rest in `text-menu-muted`, hover `bg-menu-hover`, show the pressed mode with `bg-menu-active` and focus with the inset `ring-menu-text`.

### Buttons

- Primary (`harnessProjectsPageTheme.button`): `min-h-9` (36px), `rounded-[0.625rem]`, `border-primary-600 bg-primary-500 px-3 text-white`, hover `bg-primary-600`, focus-visible `outline-2 outline-primary-500 outline-offset-2`, disabled `opacity-50`; dark pairs `dark:bg-primary-500 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400`.
- Ghost/secondary: transparent background, `border-gray-200`, foreground text, hover `bg-gray-50` (dark `dark:hover:bg-white/[0.06]`), same focus/disabled contract.
- Providers page action button uses the soft primary pair: `bg-primary-50 text-primary-700 border-gray-200`, dark `dark:bg-primary-500/[0.12] dark:text-primary-400`.
- Library primary solid buttons (Sign In, Update) override `bg-primary-500`/`bg-primary-600` to the harness primary pair (`--dcf-harness-color-primary` fill / `--dcf-harness-color-primary-contrast` text) in `global.scss`, including hover and disabled; Start Session binds the same pair.
- Library `ngx-decaf-button` owns its own surface where used; app-level token overrides stay in `global.scss`.

### Inputs

Inputs/selects/textareas: `min-h-9`, `rounded-[0.625rem]`, `border-gray-300 bg-white`, `px-2 py-1.5`, text `14px`; focus `border-primary-500` plus `ring-3 ring-primary-500/20` (dark `dark:border-gray-600 dark:bg-gray-900 dark:focus:border-primary-300`); disabled `opacity-50`. Search fields can use `min-h-8`, `rounded-lg`, `text-xs`. Switches are the library `ngx-decaf-checkbox` with `[switcher]="true"` and keep the library theme (track and knob colours); `global.scss` sets `--dcf-control-height: 1.5rem` on them, so every switch is `40px` by `24px`; the on track follows `--dcf-color-primary`, so it takes the primary of the active palette. Without `switcher` it is the library checkbox, used for selection and confirmation; an on/off setting always sets `switcher`. Settings layout belongs to two components of `plugins/core/src/ui`, never to `global.scss` or to a page: `ngx-decaf-harness-settings-card` (title above, edge-to-edge rows, no clipping) and `ngx-decaf-harness-settings-item` (label and helper on the left, control on the right, `1.5rem` inset, divider between rows; one column on narrow screens except for switches). Model forms draw one item per field through `ngx-decaf-harness-settings-form`.

### Cards and panels

Cards/panels use `rounded-[0.875rem]` or `rounded-[0.625rem]`, `border border-gray-200 bg-white p-3` (or `p-4`), dark `dark:border-gray-700 dark:bg-white/[0.03]`; active/selected adds `border-primary-500 ring-2 ring-primary-500/25` (dark `dark:border-primary-400 dark:ring-primary-400/25`). Metrics/wells use `rounded-lg bg-gray-50` (dark `dark:bg-white/[0.06]`).

### Chat bubbles

- Agent chat message: `rounded-lg border px-2.5 py-2` with `max-w-[min(82%,46rem)]`, default surface `border-neutral-200 bg-white text-neutral-800` (dark `dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100`); user variant aligns end and swaps surface per role; system/error variants replace the body classes completely; pending adds `border-dashed`. Text is `14px` with `leading-6`; tool JSON is a permanent dark surface (`bg-neutral-950 font-mono text-xs text-neutral-100`).
- Workspace session transcript: message surface `rounded-[0.625rem] bg-gray-50 p-2` (dark `dark:bg-white/[0.04]`), user `bg-primary-50` (dark `dark:bg-primary-500/[0.12]`), body text `0.85rem` with `leading-[1.55]`.

### Dialogs

Centered fixed surface: `rounded-xl border border-gray-200 bg-white p-5 text-gray-900 shadow-2xl` (dark `dark:border-gray-700 dark:bg-gray-900 dark:text-white`), backdrop `bg-black/40`; body `text-sm leading-6`, title `text-lg font-semibold`. Command palette: `rounded-[0.875rem]`, `min(640px, calc(100vw - 2rem))`, `max-h-[min(70vh,560px)]`, `bg-white dark:bg-gray-900`, `shadow-2xl`.

### Tables

Plan table: `rounded-[10px] border border-gray-200 bg-white`, header `bg-gray-50` with `11.5px` title, `9.5px` bold uppercase column headers at `0.03em` tracking, `11.5px` body, `1px` row dividers, `rounded-[5px]` state pills. Activity/provider tables: `text-[0.78rem]`/`text-[0.8125rem]`, headers muted uppercase `0.04em`–`0.05em` tracking, `border-b border-gray-200` (dark `dark:border-gray-700`), cells `px-2 py-[7px]`.

### Badges and pills

Pills are compact (`px-1.5`–`px-2`, `py-0.5`), `0.68rem`–`0.75rem` semibold, neutral `bg-gray-100`/`bg-gray-50` with `text-gray-700`/`text-gray-500`; status variants use the success/warning/error/primary text and soft background pairs (`text-success-700 dark:text-success-400`, `text-error-700 dark:text-error-400`, etc.). In the chat every pill and chip that holds text takes `rounded-lg` (see Shapes); `rounded-full` is only for circles and bars. The brand pill uses `bg-primary-50 text-primary-600` (dark `dark:bg-primary-500/[0.12] dark:text-primary-400`).

### Tooltips

Tooltips use the library `ngx-decaf-tooltip` directive on icon-only controls and menu/footer actions; the visible label mirrors the control's accessible name. No app-local token overrides exist for the tooltip surface.

## States

- Hover: interactive wash `--dcf-harness-interactive-hover` (`4%` ink mix) or `hover:bg-gray-100` / `dark:hover:bg-white/10` on menu-like controls.
- Active/pressed: interactive wash `--dcf-harness-interactive-active` (`7%` ink mix), primary-50/primary-500 pairs, or `aria-pressed="true"` on footer toggles.
- Focus: `focus-visible:outline-2 outline-solid outline-offset-2 outline-primary-500` (dark `outline-primary-400`) on buttons/links/rows; menu rows use the library's inset `2px` ring in the menu text colour; input focus uses border + `ring-3` primary/20. The focus ring width is 3px.
- Disabled: buttons `disabled:opacity-50`/`opacity-45`, `cursor-not-allowed`; rail controls use `opacity-35`. Disabled text uses the muted token, dimmed by opacity; not in a settings row of a plugin that is off, where the label takes the muted token and the helper keeps it, with no opacity (WCAG AA, 4.5:1).
- Selection: active cards/rows use border-primary-500 plus the soft primary/ring pair; session tabs use primary-50 with primary-500 border.

## Accessibility

- WCAG 2.2 AA is the floor. Every visual change is checked in both light and dark palettes; the muted text pairing is AA-safe (`text-gray-500 dark:text-gray-400`), and the danger/primary states use their dark counterparts.
- Focus must always be visible (`focus-visible` outline or ring); never remove it without a replacement.
- Keyboard and pointer both reach every action; hover-only actions are not allowed; icon-only controls carry accessible names and tooltips.
- Motion honors reduced-motion where present (`motion-reduce:animate-none`); no `prefers-color-scheme` styling.
- Use semantic elements and `data-testid`/role selectors in tests; the library components provide labelled controls.

## Dark mode rule

Light values live on `:root` and dark values apply under the `.dcf-palette-dark` class only (never `prefers-color-scheme`; the OS is consulted only when the stored mode is `system`). Dark is the default mode when nothing was stored: the index page starts with `dcf-palette-dark` and `ThemeModeService` keeps it unless a stored `light` or `system` choice says otherwise. `tokens.css` declares dark overrides only for tokens whose dark value differs (81 of the light declarations); components put their `dark:` counterpart in the same class string. The shell/media components toggle the palette from `NgxMediaService.isDarkModeSignal()` (`enableDarkMode` input), and the sidebar width transition is width-only so palette swaps do not fade colours.

## Do's and Don'ts

- Do use `--dcf-harness-*` tokens and Tailwind palette utilities; never raw hex, rgb, or `color-mix` literals in components or `theme.ts`.
- Do add dark values on `.dcf-palette-dark` only when they differ; never use `prefers-color-scheme`.
- Do use the library `ngx-decaf-*` components first, then `plugins/*/src/ui` and the core plugin's shared components (`plugins/core/src/ui`, `@decaf-ts/harness-core/ui/common` and `@decaf-ts/harness-core/ui`); `src/ui/*` holds only frozen agent, stories and testing through their `@harness/*` aliases. The token stylesheets live in `plugins/core/src/ui/styles`. Never import the stale `@decaf-ts/for-angular/{harness-ui,gen-ui,slots,agent}` entries.
- Do keep the `dcf-` prefix for classes/hooks; never `dsw-`, `dcfh-`, or BEM names.
- Do use `styleUrl` only: no `styles:` metadata and no inline `style` attributes.
- Do keep every colour utility paired with its `dark:` value in the same string, and check WCAG 2.2 AA contrast (focus ring included).
- Don't restyle the library menu: change a colour or a width by its `--dcf-menu-*` / `--dcf-sidebar-width*` token.
- Don't invent values: copy real values from `tokens.css`, `variables.css`, `theme.ts` files and `src/frontend/src/theme/variables.scss`. Update this file together with any token, menu or shell-geometry change.
