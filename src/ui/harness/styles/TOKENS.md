# Harness design tokens (agent-orchestrator)

`harness-tokens.css` holds every design token of the reference project
(`/home/demerson/development/_ai/agent-orchestrator`) renamed to the
`--dcfh-` prefix. Values are copied verbatim; nothing was rounded, derived or
wired into the app.

## Theme mechanism and Tailwind answer

The reference is **plain CSS custom properties plus a Tailwind 4 `@theme inline` bridge**, not a `tailwind.config.*` and not a TS-only palette. Its source of truth is `frontend/src/styles/tokens.css`, where dark is the default on `:root`, light is `:root[data-theme="light"]` (toggled by `applyDocumentTheme` in `frontend/src/renderer/lib/theme.ts`), and named themes are selected with `:root[data-style-theme="<id>"]` — `theme-tokens.ts` derives hex tokens for each catalog palette and injects one stylesheet. Tailwind 4 (`tailwindcss ^4.3.0`, `@tailwindcss/vite`) is imported in `frontend/src/renderer/styles.css`; its `@theme inline` block maps the tokens onto Tailwind theme keys (`--color-*`, `--text-*`, `--radius-*`, `--spacing-*`, `--shadow-*`, `--animate-*`).

In `harness-tokens.css` the selector roles are swapped: light values are on `:root` and dark values on `.dcf-palette-dark` (the harness dark-mode class; never `prefers-color-scheme`). Tokens whose reference light block does not override the dark declaration are emitted once on `:root`. Only the `--ao-code-*` tokens changed name beyond the prefix (stripped to `--dcfh-code-*`, annotated inline); all others are `--dcfh-<original name>`.

## Counts

- Tokens found in the reference (selected token sources: `tokens.css`, `code-theme.css` `--ao-code-*`, `styles.css` motion tokens in `@theme inline`): **491**
- Tokens written to `harness-tokens.css`: **491** (of which 81 have a `.dcf-palette-dark` override)
- Tokens skipped: **227** `@theme inline` bridge entries (237 in the block, 10 motion entries kept), 39 component-local/third-party variables plus scoped overrides in `styles.css`, the docs-site palette (70) and the browser-extension palette (details below)

## Token table

| dcfh token | reference token | light | dark | reference file:line |
| --- | --- | --- | --- | --- |
| `--dcfh-accent` | `--accent` | `oklch(0.945 0 0)` | `oklch(0.295 0.002 250)` | frontend/src/styles/tokens.css:705 (light), frontend/src/styles/tokens.css:35 (dark) |
| `--dcfh-accent-foreground` | `--accent-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:706 (light), frontend/src/styles/tokens.css:36 (dark) |
| `--dcfh-accent-weak` | `--accent-weak` | `var(--dcfh-color-accent-weak)` | `var(--dcfh-color-accent-weak)` | frontend/src/styles/tokens.css:667 |
| `--dcfh-agent-tone-chroma` | `--agent-tone-chroma` | `0.15` | `0.15` | frontend/src/styles/tokens.css:781 |
| `--dcfh-agent-tone-lightness` | `--agent-tone-lightness` | `0.6` | `0.65` | frontend/src/styles/tokens.css:780 (light), frontend/src/styles/tokens.css:141 (dark) |
| `--dcfh-amber` | `--amber` | `var(--dcfh-color-warning)` | `var(--dcfh-color-warning)` | frontend/src/styles/tokens.css:672 |
| `--dcfh-code-comment` | `--ao-code-comment` | `var(--dcfh-color-text-muted)` | `var(--dcfh-color-text-muted)` | frontend/src/renderer/components/chat/code-theme.css:40 |
| `--dcfh-code-keyword` | `--ao-code-keyword` | `var(--dcfh-color-term-magenta)` | `var(--dcfh-color-term-magenta)` | frontend/src/renderer/components/chat/code-theme.css:34 |
| `--dcfh-code-number` | `--ao-code-number` | `var(--dcfh-color-term-yellow)` | `var(--dcfh-color-term-yellow)` | frontend/src/renderer/components/chat/code-theme.css:36 |
| `--dcfh-code-string` | `--ao-code-string` | `var(--dcfh-color-term-green)` | `var(--dcfh-color-term-green)` | frontend/src/renderer/components/chat/code-theme.css:35 |
| `--dcfh-code-title` | `--ao-code-title` | `var(--dcfh-color-term-blue)` | `var(--dcfh-color-term-blue)` | frontend/src/renderer/components/chat/code-theme.css:37 |
| `--dcfh-code-type` | `--ao-code-type` | `var(--dcfh-color-term-cyan)` | `var(--dcfh-color-term-cyan)` | frontend/src/renderer/components/chat/code-theme.css:38 |
| `--dcfh-code-variable` | `--ao-code-variable` | `var(--dcfh-color-term-red)` | `var(--dcfh-color-term-red)` | frontend/src/renderer/components/chat/code-theme.css:39 |
| `--dcfh-background` | `--background` | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` | frontend/src/styles/tokens.css:693 (light), frontend/src/styles/tokens.css:23 (dark) |
| `--dcfh-bg` | `--bg` | `var(--dcfh-color-bg-primary)` | `var(--dcfh-color-bg-primary)` | frontend/src/styles/tokens.css:656 |
| `--dcfh-bg-0` | `--bg-0` | `var(--dcfh-color-bg-primary)` | `var(--dcfh-color-bg-primary)` | frontend/src/styles/tokens.css:657 |
| `--dcfh-bg-1` | `--bg-1` | `var(--dcfh-color-bg-secondary)` | `var(--dcfh-color-bg-secondary)` | frontend/src/styles/tokens.css:658 |
| `--dcfh-bg-2` | `--bg-2` | `var(--dcfh-color-bg-tertiary)` | `var(--dcfh-color-bg-tertiary)` | frontend/src/styles/tokens.css:659 |
| `--dcfh-border` | `--border` | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` | frontend/src/styles/tokens.css:710 (light), frontend/src/styles/tokens.css:40 (dark) |
| `--dcfh-border-1` | `--border-1` | `var(--dcfh-color-border-strong)` | `var(--dcfh-color-border-strong)` | frontend/src/styles/tokens.css:664 |
| `--dcfh-bridge-accent` | `--bridge-accent` | `var(--dcfh-color-accent)` | `var(--dcfh-color-accent)` | frontend/src/styles/tokens.css:617 |
| `--dcfh-bridge-accent-dim` | `--bridge-accent-dim` | `var(--dcfh-color-accent-dim)` | `var(--dcfh-color-accent-dim)` | frontend/src/styles/tokens.css:620 |
| `--dcfh-bridge-accent-fg` | `--bridge-accent-fg` | `var(--dcfh-color-accent-foreground)` | `var(--dcfh-color-accent-foreground)` | frontend/src/styles/tokens.css:618 |
| `--dcfh-bridge-accent-strong` | `--bridge-accent-strong` | `var(--dcfh-color-accent-strong)` | `var(--dcfh-color-accent-strong)` | frontend/src/styles/tokens.css:621 |
| `--dcfh-bridge-accent-weak` | `--bridge-accent-weak` | `var(--dcfh-color-accent-weak)` | `var(--dcfh-color-accent-weak)` | frontend/src/styles/tokens.css:619 |
| `--dcfh-bridge-border` | `--bridge-border` | `var(--dcfh-color-border)` | `var(--dcfh-color-border)` | frontend/src/styles/tokens.css:615 |
| `--dcfh-bridge-border-strong` | `--bridge-border-strong` | `var(--dcfh-color-border-strong)` | `var(--dcfh-color-border-strong)` | frontend/src/styles/tokens.css:616 |
| `--dcfh-bridge-danger` | `--bridge-danger` | `var(--dcfh-color-danger)` | `var(--dcfh-color-danger)` | frontend/src/styles/tokens.css:625 |
| `--dcfh-bridge-danger-strong` | `--bridge-danger-strong` | `var(--dcfh-color-danger-strong)` | `var(--dcfh-color-danger-strong)` | frontend/src/styles/tokens.css:626 |
| `--dcfh-bridge-interactive-active` | `--bridge-interactive-active` | `var(--dcfh-color-interactive-active)` | `var(--dcfh-color-interactive-active)` | frontend/src/styles/tokens.css:639 |
| `--dcfh-bridge-interactive-hover` | `--bridge-interactive-hover` | `var(--dcfh-color-interactive-hover)` | `var(--dcfh-color-interactive-hover)` | frontend/src/styles/tokens.css:638 |
| `--dcfh-bridge-preview-body` | `--bridge-preview-body` | `var(--dcfh-color-preview-body)` | `var(--dcfh-color-preview-body)` | frontend/src/styles/tokens.css:644 |
| `--dcfh-bridge-preview-card` | `--bridge-preview-card` | `var(--dcfh-color-preview-card-border)` | `var(--dcfh-color-preview-card-border)` | frontend/src/styles/tokens.css:645 |
| `--dcfh-bridge-preview-heading` | `--bridge-preview-heading` | `var(--dcfh-color-preview-heading)` | `var(--dcfh-color-preview-heading)` | frontend/src/styles/tokens.css:643 |
| `--dcfh-bridge-preview-link` | `--bridge-preview-link` | `var(--dcfh-color-preview-link)` | `var(--dcfh-color-preview-link)` | frontend/src/styles/tokens.css:642 |
| `--dcfh-bridge-preview-muted` | `--bridge-preview-muted` | `var(--dcfh-color-preview-muted)` | `var(--dcfh-color-preview-muted)` | frontend/src/styles/tokens.css:641 |
| `--dcfh-bridge-preview-success` | `--bridge-preview-success` | `var(--dcfh-color-preview-success-bg)` | `var(--dcfh-color-preview-success-bg)` | frontend/src/styles/tokens.css:646 |
| `--dcfh-bridge-preview-terminal` | `--bridge-preview-terminal` | `var(--dcfh-color-preview-terminal-bg)` | `var(--dcfh-color-preview-terminal-bg)` | frontend/src/styles/tokens.css:649 |
| `--dcfh-bridge-preview-terminal-border` | `--bridge-preview-terminal-border` | `var(--dcfh-color-preview-terminal-border)` | `var(--dcfh-color-preview-terminal-border)` | frontend/src/styles/tokens.css:650 |
| `--dcfh-bridge-preview-terminal-fg` | `--bridge-preview-terminal-fg` | `var(--dcfh-color-preview-terminal-fg)` | `var(--dcfh-color-preview-terminal-fg)` | frontend/src/styles/tokens.css:651 |
| `--dcfh-bridge-preview-tile` | `--bridge-preview-tile` | `var(--dcfh-color-preview-tile-bg)` | `var(--dcfh-color-preview-tile-bg)` | frontend/src/styles/tokens.css:647 |
| `--dcfh-bridge-preview-tile-border` | `--bridge-preview-tile-border` | `var(--dcfh-color-preview-tile-border)` | `var(--dcfh-color-preview-tile-border)` | frontend/src/styles/tokens.css:648 |
| `--dcfh-bridge-scrim` | `--bridge-scrim` | `var(--dcfh-color-scrim)` | `var(--dcfh-color-scrim)` | frontend/src/styles/tokens.css:640 |
| `--dcfh-bridge-status-exited` | `--bridge-status-exited` | `var(--dcfh-color-status-exited)` | `var(--dcfh-color-status-exited)` | frontend/src/styles/tokens.css:634 |
| `--dcfh-bridge-status-idle` | `--bridge-status-idle` | `var(--dcfh-color-status-idle)` | `var(--dcfh-color-status-idle)` | frontend/src/styles/tokens.css:633 |
| `--dcfh-bridge-status-in-review` | `--bridge-status-in-review` | `var(--dcfh-color-status-in-review)` | `var(--dcfh-color-status-in-review)` | frontend/src/styles/tokens.css:630 |
| `--dcfh-bridge-status-merged` | `--bridge-status-merged` | `var(--dcfh-color-status-merged)` | `var(--dcfh-color-status-merged)` | frontend/src/styles/tokens.css:632 |
| `--dcfh-bridge-status-needs-you` | `--bridge-status-needs-you` | `var(--dcfh-color-status-needs-you)` | `var(--dcfh-color-status-needs-you)` | frontend/src/styles/tokens.css:628 |
| `--dcfh-bridge-status-ready` | `--bridge-status-ready` | `var(--dcfh-color-status-ready)` | `var(--dcfh-color-status-ready)` | frontend/src/styles/tokens.css:631 |
| `--dcfh-bridge-status-terminated` | `--bridge-status-terminated` | `var(--dcfh-color-status-terminated)` | `var(--dcfh-color-status-terminated)` | frontend/src/styles/tokens.css:635 |
| `--dcfh-bridge-status-terminated-foreground` | `--bridge-status-terminated-foreground` | `var(--dcfh-color-status-terminated-foreground)` | `var(--dcfh-color-status-terminated-foreground)` | frontend/src/styles/tokens.css:636 |
| `--dcfh-bridge-status-unknown` | `--bridge-status-unknown` | `var(--dcfh-color-status-unknown)` | `var(--dcfh-color-status-unknown)` | frontend/src/styles/tokens.css:637 |
| `--dcfh-bridge-status-validating` | `--bridge-status-validating` | `var(--dcfh-color-status-validating)` | `var(--dcfh-color-status-validating)` | frontend/src/styles/tokens.css:629 |
| `--dcfh-bridge-status-working` | `--bridge-status-working` | `var(--dcfh-color-status-working)` | `var(--dcfh-color-status-working)` | frontend/src/styles/tokens.css:627 |
| `--dcfh-bridge-success` | `--bridge-success` | `var(--dcfh-color-success)` | `var(--dcfh-color-success)` | frontend/src/styles/tokens.css:623 |
| `--dcfh-bridge-warning` | `--bridge-warning` | `var(--dcfh-color-warning)` | `var(--dcfh-color-warning)` | frontend/src/styles/tokens.css:624 |
| `--dcfh-bridge-working` | `--bridge-working` | `var(--dcfh-color-working)` | `var(--dcfh-color-working)` | frontend/src/styles/tokens.css:622 |
| `--dcfh-card` | `--card` | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` | frontend/src/styles/tokens.css:695 (light), frontend/src/styles/tokens.css:25 (dark) |
| `--dcfh-card-foreground` | `--card-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:696 (light), frontend/src/styles/tokens.css:26 (dark) |
| `--dcfh-chart-1` | `--chart-1` | `oklch(0.72 0 0)` | `oklch(0.84 0 0)` | frontend/src/styles/tokens.css:713 (light), frontend/src/styles/tokens.css:43 (dark) |
| `--dcfh-chart-2` | `--chart-2` | `oklch(0.52 0 0)` | `oklch(0.6 0 0)` | frontend/src/styles/tokens.css:714 (light), frontend/src/styles/tokens.css:44 (dark) |
| `--dcfh-chart-3` | `--chart-3` | `oklch(0.4 0 0)` | `oklch(0.48 0 0)` | frontend/src/styles/tokens.css:715 (light), frontend/src/styles/tokens.css:45 (dark) |
| `--dcfh-chart-4` | `--chart-4` | `oklch(0.32 0 0)` | `oklch(0.4 0 0)` | frontend/src/styles/tokens.css:716 (light), frontend/src/styles/tokens.css:46 (dark) |
| `--dcfh-chart-5` | `--chart-5` | `oklch(0.24 0 0)` | `oklch(0.29 0 0)` | frontend/src/styles/tokens.css:717 (light), frontend/src/styles/tokens.css:47 (dark) |
| `--dcfh-color-accent` | `--color-accent` | `var(--dcfh-primary)` | `var(--dcfh-primary)` | frontend/src/styles/tokens.css:765 |
| `--dcfh-color-accent-dim` | `--color-accent-dim` | `var(--dcfh-chart-1)` | `var(--dcfh-chart-4)` | frontend/src/styles/tokens.css:768 (light), frontend/src/styles/tokens.css:116 (dark) |
| `--dcfh-color-accent-foreground` | `--color-accent-foreground` | `var(--dcfh-primary-foreground)` | `var(--dcfh-primary-foreground)` | frontend/src/styles/tokens.css:766 |
| `--dcfh-color-accent-strong` | `--color-accent-strong` | `var(--dcfh-primary)` | `var(--dcfh-primary)` | frontend/src/styles/tokens.css:769 |
| `--dcfh-color-accent-weak` | `--color-accent-weak` | `color-mix(in oklch, var(--dcfh-primary) 12%, transparent)` | `color-mix(in oklch, var(--dcfh-primary) 16%, transparent)` | frontend/src/styles/tokens.css:767 (light), frontend/src/styles/tokens.css:115 (dark) |
| `--dcfh-color-bg-agents-sheet` | `--color-bg-agents-sheet` | `var(--dcfh-color-bg-settings-dialog)` | `var(--dcfh-color-bg-settings-dialog)` | frontend/src/styles/tokens.css:526 |
| `--dcfh-color-bg-agents-sheet-control` | `--color-bg-agents-sheet-control` | `var(--dcfh-input)` | `var(--dcfh-input)` | frontend/src/styles/tokens.css:844 |
| `--dcfh-color-bg-command-item-active` | `--color-bg-command-item-active` | `color-mix(in oklch, var(--dcfh-foreground) 9%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 10%, transparent)` | frontend/src/styles/tokens.css:818 (light), frontend/src/styles/tokens.css:408 (dark) |
| `--dcfh-color-bg-command-palette` | `--color-bg-command-palette` | `var(--dcfh-color-bg-overlay-glass)` | `var(--dcfh-color-bg-overlay-glass)` | frontend/src/styles/tokens.css:816 |
| `--dcfh-color-bg-composer-chip` | `--color-bg-composer-chip` | `color-mix(in oklab, var(--dcfh-input) 55%, transparent)` | `color-mix(in oklab, var(--dcfh-input) 55%, transparent)` | frontend/src/styles/tokens.css:473 |
| `--dcfh-color-bg-composer-chip-hover` | `--color-bg-composer-chip-hover` | `var(--dcfh-secondary)` | `var(--dcfh-secondary)` | frontend/src/styles/tokens.css:474 |
| `--dcfh-color-bg-elevated` | `--color-bg-elevated` | `var(--dcfh-popover)` | `var(--dcfh-popover)` | frontend/src/styles/tokens.css:730 |
| `--dcfh-color-bg-import-card` | `--color-bg-import-card` | `var(--dcfh-input)` | `var(--dcfh-popover)` | frontend/src/styles/tokens.css:836 (light), frontend/src/styles/tokens.css:461 (dark) |
| `--dcfh-color-bg-import-card-hover` | `--color-bg-import-card-hover` | `var(--dcfh-accent)` | `var(--dcfh-accent)` | frontend/src/styles/tokens.css:837 |
| `--dcfh-color-bg-import-chip` | `--color-bg-import-chip` | `var(--dcfh-secondary)` | `var(--dcfh-secondary)` | frontend/src/styles/tokens.css:839 |
| `--dcfh-color-bg-import-illustration` | `--color-bg-import-illustration` | `var(--dcfh-color-bg-import-chip)` | `var(--dcfh-color-bg-import-chip)` | frontend/src/styles/tokens.css:838 |
| `--dcfh-color-bg-import-modal` | `--color-bg-import-modal` | `var(--dcfh-popover)` | `var(--dcfh-card)` | frontend/src/styles/tokens.css:830 (light), frontend/src/styles/tokens.css:457 (dark) |
| `--dcfh-color-bg-overlay-glass` | `--color-bg-overlay-glass` | `color-mix(in oklch, var(--dcfh-popover) 68%, transparent)` | `color-mix(in oklch, var(--dcfh-popover) 60%, transparent)` | frontend/src/styles/tokens.css:813 (light), frontend/src/styles/tokens.css:402 (dark) |
| `--dcfh-color-bg-primary` | `--color-bg-primary` | `var(--dcfh-background)` | `var(--dcfh-background)` | frontend/src/styles/tokens.css:727 |
| `--dcfh-color-bg-secondary` | `--color-bg-secondary` | `var(--dcfh-card)` | `var(--dcfh-card)` | frontend/src/styles/tokens.css:728 |
| `--dcfh-color-bg-settings-dialog` | `--color-bg-settings-dialog` | `var(--dcfh-card)` | `var(--dcfh-card)` | frontend/src/styles/tokens.css:852 |
| `--dcfh-color-bg-settings-input` | `--color-bg-settings-input` | `var(--dcfh-input)` | `var(--dcfh-input)` | frontend/src/styles/tokens.css:860 |
| `--dcfh-color-bg-settings-menu` | `--color-bg-settings-menu` | `var(--dcfh-popover)` | `var(--dcfh-popover)` | frontend/src/styles/tokens.css:850 |
| `--dcfh-color-bg-settings-menu-selected` | `--color-bg-settings-menu-selected` | `color-mix(in oklch, var(--dcfh-popover) 96%, var(--dcfh-foreground) 4%)` | `color-mix(in oklch, var(--dcfh-popover) 92%, var(--dcfh-foreground) 8%)` | frontend/src/styles/tokens.css:851 (light), frontend/src/styles/tokens.css:486 (dark) |
| `--dcfh-color-bg-settings-row` | `--color-bg-settings-row` | `transparent` | `transparent` | frontend/src/styles/tokens.css:849 |
| `--dcfh-color-bg-sidebar` | `--color-bg-sidebar` | `var(--dcfh-sidebar)` | `var(--dcfh-sidebar)` | frontend/src/styles/tokens.css:731 |
| `--dcfh-color-bg-terminal` | `--color-bg-terminal` | `var(--dcfh-background)` | `var(--dcfh-background)` | frontend/src/styles/tokens.css:733 |
| `--dcfh-color-bg-terminal-opaque` | `--color-bg-terminal-opaque` | `var(--dcfh-background)` | `var(--dcfh-background)` | frontend/src/styles/tokens.css:734 |
| `--dcfh-color-bg-tertiary` | `--color-bg-tertiary` | `var(--dcfh-muted)` | `var(--dcfh-muted)` | frontend/src/styles/tokens.css:729 |
| `--dcfh-color-bg-topbar` | `--color-bg-topbar` | `var(--dcfh-background)` | `var(--dcfh-background)` | frontend/src/styles/tokens.css:757 |
| `--dcfh-color-bg-topbar-raised` | `--color-bg-topbar-raised` | `var(--dcfh-secondary)` | `var(--dcfh-secondary)` | frontend/src/styles/tokens.css:758 |
| `--dcfh-color-border` | `--color-border` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:753 |
| `--dcfh-color-border-agents-sheet` | `--color-border-agents-sheet` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:843 |
| `--dcfh-color-border-command-palette` | `--color-border-command-palette` | `var(--dcfh-color-border-overlay)` | `var(--dcfh-color-border-overlay)` | frontend/src/styles/tokens.css:817 |
| `--dcfh-color-border-import-modal` | `--color-border-import-modal` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:831 |
| `--dcfh-color-border-overlay` | `--color-border-overlay` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` | frontend/src/styles/tokens.css:823 |
| `--dcfh-color-border-settings` | `--color-border-settings` | `var(--dcfh-color-border-welcome-panel)` | `var(--dcfh-color-border-welcome-panel)` | frontend/src/styles/tokens.css:491 |
| `--dcfh-color-border-settings-dialog` | `--color-border-settings-dialog` | `var(--dcfh-color-border-overlay)` | `var(--dcfh-color-border-overlay)` | frontend/src/styles/tokens.css:857 |
| `--dcfh-color-border-settings-dialog-header` | `--color-border-settings-dialog-header` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:858 |
| `--dcfh-color-border-settings-input` | `--color-border-settings-input` | `var(--dcfh-border)` | `oklch(1 0 0 / 3%)` | frontend/src/styles/tokens.css:859 (light), frontend/src/styles/tokens.css:518 (dark) |
| `--dcfh-color-border-settings-menu` | `--color-border-settings-menu` | `var(--dcfh-color-border-overlay)` | `var(--dcfh-color-border-overlay)` | frontend/src/styles/tokens.css:856 |
| `--dcfh-color-border-strong` | `--color-border-strong` | `var(--dcfh-input)` | `var(--dcfh-input)` | frontend/src/styles/tokens.css:754 |
| `--dcfh-color-border-topbar` | `--color-border-topbar` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:759 |
| `--dcfh-color-border-topbar-strong` | `--color-border-topbar-strong` | `var(--dcfh-input)` | `var(--dcfh-input)` | frontend/src/styles/tokens.css:760 |
| `--dcfh-color-border-welcome-panel` | `--color-border-welcome-panel` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:827 |
| `--dcfh-color-brand-logo` | `--color-brand-logo` | `#338ad3` | `#338ad3` | frontend/src/styles/tokens.css:739 |
| `--dcfh-color-brand-logo-bright` | `--color-brand-logo-bright` | `#2f6da4` | `#66a4de` | frontend/src/styles/tokens.css:740 (light), frontend/src/styles/tokens.css:81 (dark) |
| `--dcfh-color-brand-logo-foreground` | `--color-brand-logo-foreground` | `#ffffff` | `#ffffff` | frontend/src/styles/tokens.css:741 |
| `--dcfh-color-brand-logo-text` | `--color-brand-logo-text` | `#2f6da4` | `#66a4de` | frontend/src/styles/tokens.css:742 (light), frontend/src/styles/tokens.css:85 (dark) |
| `--dcfh-color-chat-file-bg` | `--color-chat-file-bg` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 12%, transparent)` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 16%, transparent)` | frontend/src/styles/tokens.css:746 (light), frontend/src/styles/tokens.css:91 (dark) |
| `--dcfh-color-chat-file-bg-hover` | `--color-chat-file-bg-hover` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 18%, transparent)` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 24%, transparent)` | frontend/src/styles/tokens.css:747 (light), frontend/src/styles/tokens.css:92 (dark) |
| `--dcfh-color-chat-file-text` | `--color-chat-file-text` | `color-mix(in srgb, var(--dcfh-color-brand-logo-text) 40%, var(--dcfh-foreground))` | `color-mix(in srgb, var(--dcfh-color-brand-logo-text) 45%, var(--dcfh-foreground))` | frontend/src/styles/tokens.css:749 (light), frontend/src/styles/tokens.css:93 (dark) |
| `--dcfh-color-danger` | `--color-danger` | `var(--dcfh-destructive)` | `var(--dcfh-destructive)` | frontend/src/styles/tokens.css:792 |
| `--dcfh-color-danger-strong` | `--color-danger-strong` | `var(--dcfh-destructive)` | `var(--dcfh-destructive)` | frontend/src/styles/tokens.css:770 |
| `--dcfh-color-interactive-active` | `--color-interactive-active` | `color-mix(in oklch, var(--dcfh-foreground) 7%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 7%, transparent)` | frontend/src/styles/tokens.css:796 |
| `--dcfh-color-interactive-hover` | `--color-interactive-hover` | `color-mix(in oklch, var(--dcfh-foreground) 4%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 4%, transparent)` | frontend/src/styles/tokens.css:795 |
| `--dcfh-color-overlay-faint` | `--color-overlay-faint` | `color-mix(in oklch, var(--dcfh-foreground) 3%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` | frontend/src/styles/tokens.css:798 (light), frontend/src/styles/tokens.css:148 (dark) |
| `--dcfh-color-overlay-subtle` | `--color-overlay-subtle` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 1.8%, transparent)` | frontend/src/styles/tokens.css:797 (light), frontend/src/styles/tokens.css:147 (dark) |
| `--dcfh-color-preview-bg` | `--color-preview-bg` | `#f7f8fb` | `#f7f8fb` | frontend/src/styles/tokens.css:559 |
| `--dcfh-color-preview-body` | `--color-preview-body` | `#526070` | `#526070` | frontend/src/styles/tokens.css:565 |
| `--dcfh-color-preview-card-border` | `--color-preview-card-border` | `#d7dee8` | `#d7dee8` | frontend/src/styles/tokens.css:563 |
| `--dcfh-color-preview-fg` | `--color-preview-fg` | `#17202a` | `#17202a` | frontend/src/styles/tokens.css:560 |
| `--dcfh-color-preview-heading` | `--color-preview-heading` | `#111827` | `#111827` | frontend/src/styles/tokens.css:564 |
| `--dcfh-color-preview-link` | `--color-preview-link` | `#2f5b9d` | `#2f5b9d` | frontend/src/styles/tokens.css:562 |
| `--dcfh-color-preview-muted` | `--color-preview-muted` | `#687384` | `#687384` | frontend/src/styles/tokens.css:561 |
| `--dcfh-color-preview-success-bg` | `--color-preview-success-bg` | `#e7f8ed` | `#e7f8ed` | frontend/src/styles/tokens.css:566 |
| `--dcfh-color-preview-terminal-bg` | `--color-preview-terminal-bg` | `#0f172a` | `#0f172a` | frontend/src/styles/tokens.css:570 |
| `--dcfh-color-preview-terminal-border` | `--color-preview-terminal-border` | `#dce4ef` | `#dce4ef` | frontend/src/styles/tokens.css:569 |
| `--dcfh-color-preview-terminal-fg` | `--color-preview-terminal-fg` | `#cbd5e1` | `#cbd5e1` | frontend/src/styles/tokens.css:571 |
| `--dcfh-color-preview-tile-bg` | `--color-preview-tile-bg` | `#fbfcfe` | `#fbfcfe` | frontend/src/styles/tokens.css:568 |
| `--dcfh-color-preview-tile-border` | `--color-preview-tile-border` | `#e1e7ef` | `#e1e7ef` | frontend/src/styles/tokens.css:567 |
| `--dcfh-color-project-accent-mint` | `--color-project-accent-mint` | `var(--dcfh-chart-1)` | `var(--dcfh-chart-1)` | frontend/src/styles/tokens.css:574 |
| `--dcfh-color-project-accent-sky` | `--color-project-accent-sky` | `var(--dcfh-chart-2)` | `var(--dcfh-chart-2)` | frontend/src/styles/tokens.css:575 |
| `--dcfh-color-project-accent-violet` | `--color-project-accent-violet` | `#c4b5fd` | `#c4b5fd` | frontend/src/styles/tokens.css:576 |
| `--dcfh-color-purple` | `--color-purple` | `var(--dcfh-chart-4)` | `var(--dcfh-chart-4)` | frontend/src/styles/tokens.css:793 |
| `--dcfh-color-scrim` | `--color-scrim` | `color-mix(in oklch, var(--dcfh-foreground) 45%, transparent)` | `color-mix(in oklch, var(--dcfh-background) 85%, transparent)` | frontend/src/styles/tokens.css:802 (light), frontend/src/styles/tokens.css:152 (dark) |
| `--dcfh-color-scrollbar` | `--color-scrollbar` | `color-mix(in oklch, var(--dcfh-foreground) 12%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 12%, transparent)` | frontend/src/styles/tokens.css:799 |
| `--dcfh-color-scrollbar-board` | `--color-scrollbar-board` | `color-mix(in oklch, var(--dcfh-foreground) 26%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 26%, transparent)` | frontend/src/styles/tokens.css:800 |
| `--dcfh-color-scrollbar-board-hover` | `--color-scrollbar-board-hover` | `color-mix(in oklch, var(--dcfh-foreground) 45%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 45%, transparent)` | frontend/src/styles/tokens.css:801 |
| `--dcfh-color-settings-accent` | `--color-settings-accent` | `var(--dcfh-primary)` | `var(--dcfh-primary)` | frontend/src/styles/tokens.css:863 |
| `--dcfh-color-settings-switch-on` | `--color-settings-switch-on` | `var(--dcfh-primary)` | `var(--dcfh-primary)` | frontend/src/styles/tokens.css:864 |
| `--dcfh-color-status-exited` | `--color-status-exited` | `var(--dcfh-destructive)` | `var(--dcfh-destructive)` | frontend/src/styles/tokens.css:783 |
| `--dcfh-color-status-idle` | `--color-status-idle` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:782 |
| `--dcfh-color-status-in-review` | `--color-status-in-review` | `#d97706` | `#f59e0b` | frontend/src/styles/tokens.css:776 (light), frontend/src/styles/tokens.css:124 (dark) |
| `--dcfh-color-status-merged` | `--color-status-merged` | `#9333ea` | `#c084fc` | frontend/src/styles/tokens.css:778 (light), frontend/src/styles/tokens.css:126 (dark) |
| `--dcfh-color-status-needs-you` | `--color-status-needs-you` | `#c2412d` | `#f06445` | frontend/src/styles/tokens.css:774 (light), frontend/src/styles/tokens.css:122 (dark) |
| `--dcfh-color-status-ready` | `--color-status-ready` | `#16a34a` | `#4ade80` | frontend/src/styles/tokens.css:777 (light), frontend/src/styles/tokens.css:125 (dark) |
| `--dcfh-color-status-terminated` | `--color-status-terminated` | `var(--dcfh-color-text-passive)` | `var(--dcfh-chart-3)` | frontend/src/styles/tokens.css:784 (light), frontend/src/styles/tokens.css:129 (dark) |
| `--dcfh-color-status-terminated-foreground` | `--color-status-terminated-foreground` | `var(--dcfh-color-text-passive)` | `var(--dcfh-chart-3)` | frontend/src/styles/tokens.css:785 (light), frontend/src/styles/tokens.css:130 (dark) |
| `--dcfh-color-status-unknown` | `--color-status-unknown` | `var(--dcfh-chart-4)` | `var(--dcfh-chart-4)` | frontend/src/styles/tokens.css:786 |
| `--dcfh-color-status-validating` | `--color-status-validating` | `#9b4871` | `#e58bb5` | frontend/src/styles/tokens.css:775 (light), frontend/src/styles/tokens.css:123 (dark) |
| `--dcfh-color-status-working` | `--color-status-working` | `#2563eb` | `#60a5fa` | frontend/src/styles/tokens.css:773 (light), frontend/src/styles/tokens.css:121 (dark) |
| `--dcfh-color-success` | `--color-success` | `var(--dcfh-color-status-ready)` | `var(--dcfh-color-status-ready)` | frontend/src/styles/tokens.css:790 |
| `--dcfh-color-success-bright` | `--color-success-bright` | `var(--dcfh-chart-1)` | `var(--dcfh-chart-1)` | frontend/src/styles/tokens.css:791 |
| `--dcfh-color-term-black` | `--color-term-black` | `#24292f` | `#1f2329` | frontend/src/styles/tokens.css:866 (light), frontend/src/styles/tokens.css:580 (dark) |
| `--dcfh-color-term-blue` | `--color-term-blue` | `#3b5aa6` | `#5b9cff` | frontend/src/styles/tokens.css:870 (light), frontend/src/styles/tokens.css:584 (dark) |
| `--dcfh-color-term-bright-black` | `--color-term-bright-black` | `#4c535b` | `#7f8792` | frontend/src/styles/tokens.css:874 (light), frontend/src/styles/tokens.css:592 (dark) |
| `--dcfh-color-term-bright-blue` | `--color-term-bright-blue` | `#31487f` | `#79b1ff` | frontend/src/styles/tokens.css:878 (light), frontend/src/styles/tokens.css:596 (dark) |
| `--dcfh-color-term-bright-cyan` | `--color-term-bright-cyan` | `#316061` | `#79d4df` | frontend/src/styles/tokens.css:880 (light), frontend/src/styles/tokens.css:598 (dark) |
| `--dcfh-color-term-bright-green` | `--color-term-bright-green` | `#265231` | `#62df91` | frontend/src/styles/tokens.css:876 (light), frontend/src/styles/tokens.css:594 (dark) |
| `--dcfh-color-term-bright-magenta` | `--color-term-bright-magenta` | `#5f4476` | `#d99aee` | frontend/src/styles/tokens.css:879 (light), frontend/src/styles/tokens.css:597 (dark) |
| `--dcfh-color-term-bright-red` | `--color-term-bright-red` | `#7e3330` | `#ff7b7c` | frontend/src/styles/tokens.css:875 (light), frontend/src/styles/tokens.css:593 (dark) |
| `--dcfh-color-term-bright-white` | `--color-term-bright-white` | `#24292f` | `#f4f5f7` | frontend/src/styles/tokens.css:881 (light), frontend/src/styles/tokens.css:599 (dark) |
| `--dcfh-color-term-bright-yellow` | `--color-term-bright-yellow` | `#6b5108` | `#f2d66d` | frontend/src/styles/tokens.css:877 (light), frontend/src/styles/tokens.css:595 (dark) |
| `--dcfh-color-term-cyan` | `--color-term-cyan` | `#3d7a7a` | `#56b6c2` | frontend/src/styles/tokens.css:872 (light), frontend/src/styles/tokens.css:586 (dark) |
| `--dcfh-color-term-green` | `--color-term-green` | `#2e6b3e` | `#44c97a` | frontend/src/styles/tokens.css:868 (light), frontend/src/styles/tokens.css:582 (dark) |
| `--dcfh-color-term-magenta` | `--color-term-magenta` | `#7b5799` | `#c678dd` | frontend/src/styles/tokens.css:871 (light), frontend/src/styles/tokens.css:585 (dark) |
| `--dcfh-color-term-red` | `--color-term-red` | `#a13c37` | `#f05d5e` | frontend/src/styles/tokens.css:867 (light), frontend/src/styles/tokens.css:581 (dark) |
| `--dcfh-color-term-selection-dark` | `--color-term-selection-dark` | `rgb(77 141 255 / 0.3)` | `rgb(77 141 255 / 0.3)` | frontend/src/styles/tokens.css:588 |
| `--dcfh-color-term-selection-inactive` | `--color-term-selection-inactive` | `rgb(128 128 128 / 0.2)` | `rgb(128 128 128 / 0.2)` | frontend/src/styles/tokens.css:590 |
| `--dcfh-color-term-selection-inactive-light` | `--color-term-selection-inactive-light` | `rgb(128 128 128 / 0.15)` | `rgb(128 128 128 / 0.15)` | frontend/src/styles/tokens.css:591 |
| `--dcfh-color-term-selection-light` | `--color-term-selection-light` | `rgb(37 99 235 / 0.25)` | `rgb(37 99 235 / 0.25)` | frontend/src/styles/tokens.css:589 |
| `--dcfh-color-term-white` | `--color-term-white` | `#666d75` | `#d7dae0` | frontend/src/styles/tokens.css:873 (light), frontend/src/styles/tokens.css:587 (dark) |
| `--dcfh-color-term-yellow` | `--color-term-yellow` | `#87660f` | `#e5c34b` | frontend/src/styles/tokens.css:869 (light), frontend/src/styles/tokens.css:583 (dark) |
| `--dcfh-color-text-agents-sheet-description` | `--color-text-agents-sheet-description` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:846 |
| `--dcfh-color-text-agents-sheet-label` | `--color-text-agents-sheet-label` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:847 |
| `--dcfh-color-text-agents-sheet-title` | `--color-text-agents-sheet-title` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:845 |
| `--dcfh-color-text-command-item` | `--color-text-command-item` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:819 |
| `--dcfh-color-text-command-muted` | `--color-text-command-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:821 |
| `--dcfh-color-text-command-placeholder` | `--color-text-command-placeholder` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:820 |
| `--dcfh-color-text-import-muted` | `--color-text-import-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:833 |
| `--dcfh-color-text-import-sep` | `--color-text-import-sep` | `var(--dcfh-color-text-import-muted)` | `var(--dcfh-color-text-import-muted)` | frontend/src/styles/tokens.css:521 |
| `--dcfh-color-text-import-title` | `--color-text-import-title` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:832 |
| `--dcfh-color-text-markdown-code` | `--color-text-markdown-code` | `var(--dcfh-color-brand-logo-text)` | `var(--dcfh-color-brand-logo-text)` | frontend/src/styles/tokens.css:743 |
| `--dcfh-color-text-markdown-link` | `--color-text-markdown-link` | `var(--dcfh-color-brand-logo-text)` | `var(--dcfh-color-brand-logo-text)` | frontend/src/styles/tokens.css:744 |
| `--dcfh-color-text-markdown-link-hover` | `--color-text-markdown-link-hover` | `#295984` | `#88b8e5` | frontend/src/styles/tokens.css:745 (light), frontend/src/styles/tokens.css:88 (dark) |
| `--dcfh-color-text-muted` | `--color-text-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:737 |
| `--dcfh-color-text-passive` | `--color-text-passive` | `oklch(0.62 0 0)` | `var(--dcfh-chart-3)` | frontend/src/styles/tokens.css:738 (light), frontend/src/styles/tokens.css:79 (dark) |
| `--dcfh-color-text-primary` | `--color-text-primary` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:736 |
| `--dcfh-color-text-settings-input` | `--color-text-settings-input` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:861 |
| `--dcfh-color-text-settings-muted` | `--color-text-settings-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:854 |
| `--dcfh-color-text-settings-placeholder` | `--color-text-settings-placeholder` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:862 |
| `--dcfh-color-text-settings-row` | `--color-text-settings-row` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:855 |
| `--dcfh-color-text-settings-title` | `--color-text-settings-title` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:853 |
| `--dcfh-color-text-terminal` | `--color-text-terminal` | `#3d3d3d` | `#d6d6d6` | frontend/src/styles/tokens.css:750 (light), frontend/src/styles/tokens.css:94 (dark) |
| `--dcfh-color-text-terminal-dim` | `--color-text-terminal-dim` | `#757575` | `#8e8e8e` | frontend/src/styles/tokens.css:751 (light), frontend/src/styles/tokens.css:95 (dark) |
| `--dcfh-color-text-topbar` | `--color-text-topbar` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` | frontend/src/styles/tokens.css:761 |
| `--dcfh-color-text-topbar-muted` | `--color-text-topbar-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` | frontend/src/styles/tokens.css:762 |
| `--dcfh-color-text-topbar-passive` | `--color-text-topbar-passive` | `var(--dcfh-color-text-passive)` | `var(--dcfh-chart-3)` | frontend/src/styles/tokens.css:763 (light), frontend/src/styles/tokens.css:110 (dark) |
| `--dcfh-color-warning` | `--color-warning` | `var(--dcfh-color-status-needs-you)` | `var(--dcfh-color-status-needs-you)` | frontend/src/styles/tokens.css:789 |
| `--dcfh-color-working` | `--color-working` | `var(--dcfh-color-status-working)` | `var(--dcfh-color-status-working)` | frontend/src/styles/tokens.css:788 |
| `--dcfh-destructive` | `--destructive` | `#9d0006` | `#fb4934` | frontend/src/styles/tokens.css:707 (light), frontend/src/styles/tokens.css:37 (dark) |
| `--dcfh-fg` | `--fg` | `var(--dcfh-color-text-primary)` | `var(--dcfh-color-text-primary)` | frontend/src/styles/tokens.css:661 |
| `--dcfh-fg-muted` | `--fg-muted` | `var(--dcfh-color-text-muted)` | `var(--dcfh-color-text-muted)` | frontend/src/styles/tokens.css:662 |
| `--dcfh-fg-passive` | `--fg-passive` | `var(--dcfh-color-text-passive)` | `var(--dcfh-color-text-passive)` | frontend/src/styles/tokens.css:663 |
| `--dcfh-foreground` | `--foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:694 (light), frontend/src/styles/tokens.css:24 (dark) |
| `--dcfh-green` | `--green` | `var(--dcfh-color-success)` | `var(--dcfh-color-success)` | frontend/src/styles/tokens.css:669 |
| `--dcfh-input` | `--input` | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` | frontend/src/styles/tokens.css:711 (light), frontend/src/styles/tokens.css:41 (dark) |
| `--dcfh-interactive-active` | `--interactive-active` | `var(--dcfh-color-interactive-active)` | `var(--dcfh-color-interactive-active)` | frontend/src/styles/tokens.css:666 |
| `--dcfh-interactive-hover` | `--interactive-hover` | `var(--dcfh-color-interactive-hover)` | `var(--dcfh-color-interactive-hover)` | frontend/src/styles/tokens.css:665 |
| `--dcfh-muted` | `--muted` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | frontend/src/styles/tokens.css:703 (light), frontend/src/styles/tokens.css:33 (dark) |
| `--dcfh-muted-foreground` | `--muted-foreground` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` | frontend/src/styles/tokens.css:704 (light), frontend/src/styles/tokens.css:34 (dark) |
| `--dcfh-orange` | `--orange` | `var(--dcfh-color-working)` | `var(--dcfh-color-working)` | frontend/src/styles/tokens.css:671 |
| `--dcfh-popover` | `--popover` | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` | frontend/src/styles/tokens.css:697 (light), frontend/src/styles/tokens.css:27 (dark) |
| `--dcfh-popover-foreground` | `--popover-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:698 (light), frontend/src/styles/tokens.css:28 (dark) |
| `--dcfh-primary` | `--primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | frontend/src/styles/tokens.css:699 (light), frontend/src/styles/tokens.css:29 (dark) |
| `--dcfh-primary-foreground` | `--primary-foreground` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | frontend/src/styles/tokens.css:700 (light), frontend/src/styles/tokens.css:30 (dark) |
| `--dcfh-red` | `--red` | `var(--dcfh-color-danger)` | `var(--dcfh-color-danger)` | frontend/src/styles/tokens.css:670 |
| `--dcfh-ring` | `--ring` | `oklch(0.64 0 0)` | `oklch(0.620 0.002 250)` | frontend/src/styles/tokens.css:712 (light), frontend/src/styles/tokens.css:42 (dark) |
| `--dcfh-secondary` | `--secondary` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` | frontend/src/styles/tokens.css:701 (light), frontend/src/styles/tokens.css:31 (dark) |
| `--dcfh-secondary-foreground` | `--secondary-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:702 (light), frontend/src/styles/tokens.css:32 (dark) |
| `--dcfh-sidebar` | `--sidebar` | `oklch(0.968 0 0)` | `oklch(0.180 0.002 250)` | frontend/src/styles/tokens.css:718 (light), frontend/src/styles/tokens.css:49 (dark) |
| `--dcfh-sidebar-accent` | `--sidebar-accent` | `oklch(0.94 0 0)` | `oklch(0.295 0.002 250)` | frontend/src/styles/tokens.css:722 (light), frontend/src/styles/tokens.css:53 (dark) |
| `--dcfh-sidebar-accent-foreground` | `--sidebar-accent-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:723 (light), frontend/src/styles/tokens.css:54 (dark) |
| `--dcfh-sidebar-border` | `--sidebar-border` | `var(--dcfh-border)` | `var(--dcfh-border)` | frontend/src/styles/tokens.css:724 |
| `--dcfh-sidebar-foreground` | `--sidebar-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` | frontend/src/styles/tokens.css:719 (light), frontend/src/styles/tokens.css:50 (dark) |
| `--dcfh-sidebar-primary` | `--sidebar-primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` | frontend/src/styles/tokens.css:720 (light), frontend/src/styles/tokens.css:51 (dark) |
| `--dcfh-sidebar-primary-foreground` | `--sidebar-primary-foreground` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` | frontend/src/styles/tokens.css:721 (light), frontend/src/styles/tokens.css:52 (dark) |
| `--dcfh-sidebar-ring` | `--sidebar-ring` | `oklch(0.64 0 0)` | `oklch(0.62 0 0)` | frontend/src/styles/tokens.css:725 (light), frontend/src/styles/tokens.css:56 (dark) |
| `--dcfh-surface` | `--surface` | `var(--dcfh-color-bg-secondary)` | `var(--dcfh-color-bg-secondary)` | frontend/src/styles/tokens.css:660 |
| `--dcfh-term-bg` | `--term-bg` | `var(--dcfh-color-bg-terminal)` | `var(--dcfh-color-bg-terminal)` | frontend/src/styles/tokens.css:668 |
| `--dcfh-radius` | `--radius` | `0.625rem` | `0.625rem` | frontend/src/styles/tokens.css:48 |
| `--dcfh-radius-agents-sheet` | `--radius-agents-sheet` | `var(--dcfh-radius-center-panel)` | `var(--dcfh-radius-center-panel)` | frontend/src/styles/tokens.css:532 |
| `--dcfh-radius-center-panel` | `--radius-center-panel` | `calc(var(--dcfh-radius-window) - var(--dcfh-size-center-panel-inset-mac))` | `calc(var(--dcfh-radius-window) - var(--dcfh-size-center-panel-inset-mac))` | frontend/src/styles/tokens.css:450 |
| `--dcfh-radius-chat-composer` | `--radius-chat-composer` | `20px` | `20px` | frontend/src/styles/tokens.css:470 |
| `--dcfh-radius-command-item` | `--radius-command-item` | `6px` | `6px` | frontend/src/styles/tokens.css:413 |
| `--dcfh-radius-command-palette` | `--radius-command-palette` | `var(--dcfh-radius-panel)` | `var(--dcfh-radius-panel)` | frontend/src/styles/tokens.css:412 |
| `--dcfh-radius-full` | `--radius-full` | `999px` | `999px` | frontend/src/styles/tokens.css:257 |
| `--dcfh-radius-lg` | `--radius-lg` | `var(--dcfh-radius)` | `var(--dcfh-radius)` | frontend/src/styles/tokens.css:255 |
| `--dcfh-radius-md` | `--radius-md` | `calc(var(--dcfh-radius) * 0.8)` | `calc(var(--dcfh-radius) * 0.8)` | frontend/src/styles/tokens.css:254 |
| `--dcfh-radius-panel` | `--radius-panel` | `calc(var(--dcfh-radius) * 1.4)` | `calc(var(--dcfh-radius) * 1.4)` | frontend/src/styles/tokens.css:256 |
| `--dcfh-radius-settings-action` | `--radius-settings-action` | `16px` | `16px` | frontend/src/styles/tokens.css:551 |
| `--dcfh-radius-settings-dialog-lg` | `--radius-settings-dialog-lg` | `24px` | `24px` | frontend/src/styles/tokens.css:552 |
| `--dcfh-radius-settings-panel` | `--radius-settings-panel` | `var(--dcfh-radius-lg)` | `var(--dcfh-radius-lg)` | frontend/src/styles/tokens.css:497 |
| `--dcfh-radius-settings-row` | `--radius-settings-row` | `16px` | `16px` | frontend/src/styles/tokens.css:498 |
| `--dcfh-radius-sm` | `--radius-sm` | `calc(var(--dcfh-radius) * 0.6)` | `calc(var(--dcfh-radius) * 0.6)` | frontend/src/styles/tokens.css:253 |
| `--dcfh-radius-swatch` | `--radius-swatch` | `2px` | `2px` | frontend/src/styles/tokens.css:258 |
| `--dcfh-radius-topbar-control` | `--radius-topbar-control` | `7px` | `7px` | frontend/src/styles/tokens.css:311 |
| `--dcfh-radius-welcome-panel` | `--radius-welcome-panel` | `var(--dcfh-radius-center-panel)` | `var(--dcfh-radius-center-panel)` | frontend/src/styles/tokens.css:454 |
| `--dcfh-radius-window` | `--radius-window` | `18px` | `18px` | frontend/src/styles/tokens.css:449 |
| `--dcfh-radius-xs` | `--radius-xs` | `calc(var(--dcfh-radius) * 0.4)` | `calc(var(--dcfh-radius) * 0.4)` | frontend/src/styles/tokens.css:252 |
| `--dcfh-space-0_5` | `--space-0_5` | `2px` | `2px` | frontend/src/styles/tokens.css:214 |
| `--dcfh-space-0_75` | `--space-0_75` | `3px` | `3px` | frontend/src/styles/tokens.css:215 |
| `--dcfh-space-1` | `--space-1` | `4px` | `4px` | frontend/src/styles/tokens.css:216 |
| `--dcfh-space-1_25` | `--space-1_25` | `5px` | `5px` | frontend/src/styles/tokens.css:217 |
| `--dcfh-space-1_5` | `--space-1_5` | `6px` | `6px` | frontend/src/styles/tokens.css:218 |
| `--dcfh-space-1_75` | `--space-1_75` | `7px` | `7px` | frontend/src/styles/tokens.css:219 |
| `--dcfh-space-10` | `--space-10` | `40px` | `40px` | frontend/src/styles/tokens.css:234 |
| `--dcfh-space-2` | `--space-2` | `8px` | `8px` | frontend/src/styles/tokens.css:220 |
| `--dcfh-space-2_25` | `--space-2_25` | `9px` | `9px` | frontend/src/styles/tokens.css:221 |
| `--dcfh-space-2_5` | `--space-2_5` | `10px` | `10px` | frontend/src/styles/tokens.css:222 |
| `--dcfh-space-2_75` | `--space-2_75` | `11px` | `11px` | frontend/src/styles/tokens.css:223 |
| `--dcfh-space-3` | `--space-3` | `12px` | `12px` | frontend/src/styles/tokens.css:224 |
| `--dcfh-space-3_25` | `--space-3_25` | `13px` | `13px` | frontend/src/styles/tokens.css:225 |
| `--dcfh-space-3_5` | `--space-3_5` | `14px` | `14px` | frontend/src/styles/tokens.css:226 |
| `--dcfh-space-3_75` | `--space-3_75` | `15px` | `15px` | frontend/src/styles/tokens.css:227 |
| `--dcfh-space-4` | `--space-4` | `16px` | `16px` | frontend/src/styles/tokens.css:228 |
| `--dcfh-space-4_5` | `--space-4_5` | `18px` | `18px` | frontend/src/styles/tokens.css:229 |
| `--dcfh-space-5` | `--space-5` | `20px` | `20px` | frontend/src/styles/tokens.css:230 |
| `--dcfh-space-5_5` | `--space-5_5` | `22px` | `22px` | frontend/src/styles/tokens.css:231 |
| `--dcfh-space-6` | `--space-6` | `24px` | `24px` | frontend/src/styles/tokens.css:232 |
| `--dcfh-space-8` | `--space-8` | `32px` | `32px` | frontend/src/styles/tokens.css:233 |
| `--dcfh-font-family-base` | `--font-family-base` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | frontend/src/styles/tokens.css:159 |
| `--dcfh-font-family-mono` | `--font-family-mono` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | frontend/src/styles/tokens.css:160 |
| `--dcfh-font-mono` | `--font-mono` | `var(--dcfh-font-family-mono)` | `var(--dcfh-font-family-mono)` | frontend/src/styles/tokens.css:675 |
| `--dcfh-font-sans` | `--font-sans` | `var(--dcfh-font-family-base)` | `var(--dcfh-font-family-base)` | frontend/src/styles/tokens.css:674 |
| `--dcfh-font-size-2xs` | `--font-size-2xs` | `10.5px` | `10.5px` | frontend/src/styles/tokens.css:166 |
| `--dcfh-font-size-base` | `--font-size-base` | `13px` | `13px` | frontend/src/styles/tokens.css:173 |
| `--dcfh-font-size-brand` | `--font-size-brand` | `16px` | `16px` | frontend/src/styles/tokens.css:174 |
| `--dcfh-font-size-caption` | `--font-size-caption` | `11px` | `11px` | frontend/src/styles/tokens.css:169 |
| `--dcfh-font-size-command-input` | `--font-size-command-input` | `16px` | `16px` | frontend/src/styles/tokens.css:430 |
| `--dcfh-font-size-heading` | `--font-size-heading` | `21px` | `21px` | frontend/src/styles/tokens.css:178 |
| `--dcfh-font-size-heading-lg` | `--font-size-heading-lg` | `22px` | `22px` | frontend/src/styles/tokens.css:179 |
| `--dcfh-font-size-heading-sm` | `--font-size-heading-sm` | `17px` | `17px` | frontend/src/styles/tokens.css:177 |
| `--dcfh-font-size-md` | `--font-size-md` | `14px` | `14px` | frontend/src/styles/tokens.css:175 |
| `--dcfh-font-size-md-sm` | `--font-size-md-sm` | `12.5px` | `12.5px` | frontend/src/styles/tokens.css:172 |
| `--dcfh-font-size-nano` | `--font-size-nano` | `8px` | `8px` | frontend/src/styles/tokens.css:168 |
| `--dcfh-font-size-settings-title` | `--font-size-settings-title` | `28px` | `28px` | frontend/src/styles/tokens.css:493 |
| `--dcfh-font-size-sm` | `--font-size-sm` | `12px` | `12px` | frontend/src/styles/tokens.css:171 |
| `--dcfh-font-size-sm-md` | `--font-size-sm-md` | `11.5px` | `11.5px` | frontend/src/styles/tokens.css:170 |
| `--dcfh-font-size-subtitle` | `--font-size-subtitle` | `15px` | `15px` | frontend/src/styles/tokens.css:176 |
| `--dcfh-font-size-xs` | `--font-size-xs` | `10px` | `10px` | frontend/src/styles/tokens.css:167 |
| `--dcfh-font-weight-medium` | `--font-weight-medium` | `500` | `500` | frontend/src/styles/tokens.css:181 |
| `--dcfh-font-weight-semibold` | `--font-weight-semibold` | `600` | `600` | frontend/src/styles/tokens.css:182 |
| `--dcfh-leading-command-item` | `--leading-command-item` | `22px` | `22px` | frontend/src/styles/tokens.css:431 |
| `--dcfh-leading-settings-mobile-hint` | `--leading-settings-mobile-hint` | `14px` | `14px` | frontend/src/styles/tokens.css:547 |
| `--dcfh-leading-settings-mobile-title` | `--leading-settings-mobile-title` | `22px` | `22px` | frontend/src/styles/tokens.css:546 |
| `--dcfh-leading-settings-mobile-warning` | `--leading-settings-mobile-warning` | `15px` | `15px` | frontend/src/styles/tokens.css:548 |
| `--dcfh-line-height-body-md` | `--line-height-body-md` | `1.55` | `1.55` | frontend/src/styles/tokens.css:187 |
| `--dcfh-line-height-loose` | `--line-height-loose` | `1.7` | `1.7` | frontend/src/styles/tokens.css:189 |
| `--dcfh-line-height-normal` | `--line-height-normal` | `1.5` | `1.5` | frontend/src/styles/tokens.css:184 |
| `--dcfh-line-height-relaxed` | `--line-height-relaxed` | `1.6` | `1.6` | frontend/src/styles/tokens.css:188 |
| `--dcfh-line-height-row` | `--line-height-row` | `1.25rem` | `1.25rem` | frontend/src/styles/tokens.css:186 |
| `--dcfh-line-height-snug` | `--line-height-snug` | `1.42` | `1.42` | frontend/src/styles/tokens.css:185 |
| `--dcfh-tracking-settings-mono` | `--tracking-settings-mono` | `0.08em` | `0.08em` | frontend/src/styles/tokens.css:496 |
| `--dcfh-tracking-settings-section` | `--tracking-settings-section` | `0.06em` | `0.06em` | frontend/src/styles/tokens.css:495 |
| `--dcfh-tracking-settings-title` | `--tracking-settings-title` | `-0.015em` | `-0.015em` | frontend/src/styles/tokens.css:494 |
| `--dcfh-tracking-tight` | `--tracking-tight` | `-0.01em` | `-0.01em` | frontend/src/styles/tokens.css:194 |
| `--dcfh-tracking-tight-lg` | `--tracking-tight-lg` | `-0.015em` | `-0.015em` | frontend/src/styles/tokens.css:193 |
| `--dcfh-tracking-tight-xl` | `--tracking-tight-xl` | `-0.025em` | `-0.025em` | frontend/src/styles/tokens.css:192 |
| `--dcfh-tracking-wide` | `--tracking-wide` | `0.06em` | `0.06em` | frontend/src/styles/tokens.css:197 |
| `--dcfh-tracking-wide-lg` | `--tracking-wide-lg` | `0.09em` | `0.09em` | frontend/src/styles/tokens.css:199 |
| `--dcfh-tracking-wide-md` | `--tracking-wide-md` | `0.08em` | `0.08em` | frontend/src/styles/tokens.css:198 |
| `--dcfh-tracking-wide-sm` | `--tracking-wide-sm` | `0.05em` | `0.05em` | frontend/src/styles/tokens.css:196 |
| `--dcfh-tracking-wide-xl` | `--tracking-wide-xl` | `0.12em` | `0.12em` | frontend/src/styles/tokens.css:200 |
| `--dcfh-tracking-wide-xs` | `--tracking-wide-xs` | `0.04em` | `0.04em` | frontend/src/styles/tokens.css:195 |
| `--dcfh-blur-overlay` | `--blur-overlay` | `1px` | `1px` | frontend/src/styles/tokens.css:153 |
| `--dcfh-blur-overlay-glass` | `--blur-overlay-glass` | `28px` | `28px` | frontend/src/styles/tokens.css:403 |
| `--dcfh-elevation-lg` | `--elevation-lg` | `0 16px 48px color-mix(in oklch, var(--dcfh-foreground) 16%, transparent)` | `0 8px 40px color-mix(in oklch, var(--dcfh-background) 55%, transparent)` | frontend/src/styles/tokens.css:808 (light), frontend/src/styles/tokens.css:609 (dark) |
| `--dcfh-elevation-md` | `--elevation-md` | `0 1px 0 color-mix(in oklch, var(--dcfh-foreground) 3%, transparent), 0 12px 30px color-mix(in oklch, var(--dcfh-foreground) 10%, transparent)` | `0 1px 0 color-mix(in oklch, var(--dcfh-background) 40%, transparent), 0 12px 32px color-mix(in oklch, var(--dcfh-background) 50%, transparent)` | frontend/src/styles/tokens.css:805 (light), frontend/src/styles/tokens.css:606 (dark) |
| `--dcfh-elevation-sm` | `--elevation-sm` | `0 1px 0 color-mix(in oklch, var(--dcfh-foreground) 6%, transparent)` | `0 1px 0 color-mix(in oklch, var(--dcfh-background) 35%, transparent)` | frontend/src/styles/tokens.css:804 (light), frontend/src/styles/tokens.css:605 (dark) |
| `--dcfh-elevation-xl` | `--elevation-xl` | `0 1px 0 color-mix(in oklch, var(--dcfh-foreground) 3%, transparent), 0 20px 50px color-mix(in oklch, var(--dcfh-foreground) 14%, transparent)` | `0 1px 0 color-mix(in oklch, var(--dcfh-background) 40%, transparent), 0 20px 50px color-mix(in oklch, var(--dcfh-background) 55%, transparent)` | frontend/src/styles/tokens.css:809 (light), frontend/src/styles/tokens.css:610 (dark) |
| `--dcfh-shadow-command-palette` | `--shadow-command-palette` | `var(--dcfh-shadow-popover)` | `var(--dcfh-shadow-popover)` | frontend/src/styles/tokens.css:822 |
| `--dcfh-shadow-control-inset` | `--shadow-control-inset` | `inset 0 1px 0 oklch(100% 0 0 / 12%), inset 0 -1px 0 oklch(0% 0 0 / 8%), 0 1px 3px oklch(0% 0 0 / 1%)` | `inset 0 1px 0 oklch(100% 0 0 / 12%), inset 0 -1px 0 oklch(0% 0 0 / 8%), 0 1px 3px oklch(0% 0 0 / 1%)` | frontend/src/styles/tokens.css:420 |
| `--dcfh-shadow-import-modal` | `--shadow-import-modal` | `var(--dcfh-shadow-popover)` | `var(--dcfh-shadow-popover)` | frontend/src/styles/tokens.css:840 |
| `--dcfh-shadow-popover` | `--shadow-popover` | `0 4px 12px -4px color-mix(in oklch, var(--dcfh-foreground) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` | frontend/src/styles/tokens.css:824 (light), frontend/src/styles/tokens.css:421 (dark) |
| `--dcfh-shadow-settings-dialog` | `--shadow-settings-dialog` | `var(--dcfh-shadow-popover)` | `var(--dcfh-shadow-popover)` | frontend/src/styles/tokens.css:553 |
| `--dcfh-shadow-settings-qr` | `--shadow-settings-qr` | `var(--dcfh-elevation-md)` | `var(--dcfh-elevation-md)` | frontend/src/styles/tokens.css:554 |
| `--dcfh-animate-modal-in` | `--animate-modal-in` | `modal-in 120ms var(--dcfh-ease-out)` | `modal-in 120ms var(--dcfh-ease-out)` | frontend/src/renderer/styles.css:340 |
| `--dcfh-animate-modal-out` | `--animate-modal-out` | `modal-out 70ms cubic-bezier(0.4, 0, 1, 1)` | `modal-out 70ms cubic-bezier(0.4, 0, 1, 1)` | frontend/src/renderer/styles.css:344 |
| `--dcfh-animate-overlay-in` | `--animate-overlay-in` | `overlay-in 80ms var(--dcfh-ease-out)` | `overlay-in 80ms var(--dcfh-ease-out)` | frontend/src/renderer/styles.css:339 |
| `--dcfh-animate-overlay-out` | `--animate-overlay-out` | `overlay-out 60ms ease-in` | `overlay-out 60ms ease-in` | frontend/src/renderer/styles.css:343 |
| `--dcfh-animate-popover-in` | `--animate-popover-in` | `popover-in 150ms var(--dcfh-ease-out)` | `popover-in 150ms var(--dcfh-ease-out)` | frontend/src/renderer/styles.css:341 |
| `--dcfh-animate-popover-out` | `--animate-popover-out` | `popover-out 100ms cubic-bezier(0.4, 0, 1, 1)` | `popover-out 100ms cubic-bezier(0.4, 0, 1, 1)` | frontend/src/renderer/styles.css:345 |
| `--dcfh-animate-status-pulse` | `--animate-status-pulse` | `status-pulse 1.8s ease-in-out infinite` | `status-pulse 1.8s ease-in-out infinite` | frontend/src/renderer/styles.css:338 |
| `--dcfh-duration-fast` | `--duration-fast` | `120ms` | `120ms` | frontend/src/styles/tokens.css:203 |
| `--dcfh-duration-normal` | `--duration-normal` | `150ms` | `150ms` | frontend/src/styles/tokens.css:204 |
| `--dcfh-ease-in-out` | `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | `cubic-bezier(0.77, 0, 0.175, 1)` | frontend/src/renderer/styles.css:336 |
| `--dcfh-ease-out` | `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | `cubic-bezier(0.23, 1, 0.32, 1)` | frontend/src/renderer/styles.css:335 |
| `--dcfh-scale-press` | `--scale-press` | `0.97` | `0.97` | frontend/src/renderer/styles.css:226 |
| `--dcfh-breakpoint-inspector-compact` | `--breakpoint-inspector-compact` | `300px` | `300px` | frontend/src/styles/tokens.css:265 |
| `--dcfh-breakpoint-layout-narrow` | `--breakpoint-layout-narrow` | `680px` | `680px` | frontend/src/styles/tokens.css:264 |
| `--dcfh-gap-topbar-control` | `--gap-topbar-control` | `var(--dcfh-space-1)` | `var(--dcfh-space-1)` | frontend/src/styles/tokens.css:297 |
| `--dcfh-opacity-control-disabled` | `--opacity-control-disabled` | `0.35` | `0.35` | frontend/src/styles/tokens.css:207 |
| `--dcfh-ring-width-focus` | `--ring-width-focus` | `3px` | `3px` | frontend/src/styles/tokens.css:271 |
| `--dcfh-size-agent-shell-tab-max` | `--size-agent-shell-tab-max` | `192px` | `192px` | frontend/src/styles/tokens.css:391 |
| `--dcfh-size-board-empty` | `--size-board-empty` | `460px` | `460px` | frontend/src/styles/tokens.css:373 |
| `--dcfh-size-branch-chip` | `--size-branch-chip` | `13rem` | `13rem` | frontend/src/styles/tokens.css:432 |
| `--dcfh-size-browser-min` | `--size-browser-min` | `320px` | `320px` | frontend/src/styles/tokens.css:314 |
| `--dcfh-size-browser-url` | `--size-browser-url` | `29px` | `29px` | frontend/src/styles/tokens.css:313 |
| `--dcfh-size-center-panel-bottom-inset` | `--size-center-panel-bottom-inset` | `14px` | `14px` | frontend/src/styles/tokens.css:443 |
| `--dcfh-size-center-panel-inline-inset` | `--size-center-panel-inline-inset` | `16px` | `16px` | frontend/src/styles/tokens.css:442 |
| `--dcfh-size-center-panel-inset` | `--size-center-panel-inset` | `24px` | `24px` | frontend/src/styles/tokens.css:441 |
| `--dcfh-size-center-panel-inset-mac` | `--size-center-panel-inset-mac` | `6px` | `6px` | frontend/src/styles/tokens.css:446 |
| `--dcfh-size-command-item-inset` | `--size-command-item-inset` | `6px` | `6px` | frontend/src/styles/tokens.css:428 |
| `--dcfh-size-command-item-pad-l` | `--size-command-item-pad-l` | `14px` | `14px` | frontend/src/styles/tokens.css:429 |
| `--dcfh-size-command-pad-x` | `--size-command-pad-x` | `16px` | `16px` | frontend/src/styles/tokens.css:427 |
| `--dcfh-size-command-palette` | `--size-command-palette` | `720px` | `720px` | frontend/src/styles/tokens.css:422 |
| `--dcfh-size-command-palette-list-max` | `--size-command-palette-list-max` | `420px` | `420px` | frontend/src/styles/tokens.css:424 |
| `--dcfh-size-command-palette-list-vh` | `--size-command-palette-list-vh` | `50vh` | `50vh` | frontend/src/styles/tokens.css:425 |
| `--dcfh-size-command-palette-top` | `--size-command-palette-top` | `14vh` | `14vh` | frontend/src/styles/tokens.css:423 |
| `--dcfh-size-command-subtitle-max` | `--size-command-subtitle-max` | `45%` | `45%` | frontend/src/styles/tokens.css:426 |
| `--dcfh-size-composer-prompt-min` | `--size-composer-prompt-min` | `112px` | `112px` | frontend/src/styles/tokens.css:468 |
| `--dcfh-size-composer-start-button` | `--size-composer-start-button` | `7.25rem` | `7.25rem` | frontend/src/styles/tokens.css:469 |
| `--dcfh-size-composer-toolbar-height` | `--size-composer-toolbar-height` | `var(--dcfh-size-control-form)` | `var(--dcfh-size-control-form)` | frontend/src/styles/tokens.css:550 |
| `--dcfh-size-content-max` | `--size-content-max` | `320px` | `320px` | frontend/src/styles/tokens.css:379 |
| `--dcfh-size-control-board` | `--size-control-board` | `36px` | `36px` | frontend/src/styles/tokens.css:290 |
| `--dcfh-size-control-board-sm` | `--size-control-board-sm` | `30px` | `30px` | frontend/src/styles/tokens.css:289 |
| `--dcfh-size-control-form` | `--size-control-form` | `32px` | `32px` | frontend/src/styles/tokens.css:283 |
| `--dcfh-size-control-lg` | `--size-control-lg` | `34px` | `34px` | frontend/src/styles/tokens.css:287 |
| `--dcfh-size-control-md` | `--size-control-md` | `28px` | `28px` | frontend/src/styles/tokens.css:286 |
| `--dcfh-size-control-sm` | `--size-control-sm` | `24px` | `24px` | frontend/src/styles/tokens.css:285 |
| `--dcfh-size-control-xl` | `--size-control-xl` | `38px` | `38px` | frontend/src/styles/tokens.css:288 |
| `--dcfh-size-control-xs` | `--size-control-xs` | `20px` | `20px` | frontend/src/styles/tokens.css:284 |
| `--dcfh-size-daemon-failure-details-max` | `--size-daemon-failure-details-max` | `10rem` | `10rem` | frontend/src/styles/tokens.css:370 |
| `--dcfh-size-daemon-failure-toast` | `--size-daemon-failure-toast` | `22rem` | `22rem` | frontend/src/styles/tokens.css:369 |
| `--dcfh-size-dialog-lg` | `--size-dialog-lg` | `440px` | `440px` | frontend/src/styles/tokens.css:395 |
| `--dcfh-size-dialog-md` | `--size-dialog-md` | `420px` | `420px` | frontend/src/styles/tokens.css:394 |
| `--dcfh-size-dialog-orchestrator` | `--size-dialog-orchestrator` | `460px` | `460px` | frontend/src/styles/tokens.css:396 |
| `--dcfh-size-dialog-xl` | `--size-dialog-xl` | `560px` | `560px` | frontend/src/styles/tokens.css:397 |
| `--dcfh-size-dot-sm` | `--size-dot-sm` | `7px` | `7px` | frontend/src/styles/tokens.css:281 |
| `--dcfh-size-empty-offset-y` | `--size-empty-offset-y` | `5vh` | `5vh` | frontend/src/styles/tokens.css:556 |
| `--dcfh-size-flex-min` | `--size-flex-min` | `0px` | `0px` | frontend/src/styles/tokens.css:381 |
| `--dcfh-size-font-size-label` | `--size-font-size-label` | `44px` | `44px` | frontend/src/styles/tokens.css:371 |
| `--dcfh-size-hairline` | `--size-hairline` | `1px` | `1px` | frontend/src/styles/tokens.css:273 |
| `--dcfh-size-icon-2xs` | `--size-icon-2xs` | `12px` | `12px` | frontend/src/styles/tokens.css:274 |
| `--dcfh-size-icon-base` | `--size-icon-base` | `16px` | `16px` | frontend/src/styles/tokens.css:278 |
| `--dcfh-size-icon-lg` | `--size-icon-lg` | `15px` | `15px` | frontend/src/styles/tokens.css:279 |
| `--dcfh-size-icon-md` | `--size-icon-md` | `14px` | `14px` | frontend/src/styles/tokens.css:277 |
| `--dcfh-size-icon-sm` | `--size-icon-sm` | `13px` | `13px` | frontend/src/styles/tokens.css:276 |
| `--dcfh-size-icon-xl` | `--size-icon-xl` | `18px` | `18px` | frontend/src/styles/tokens.css:280 |
| `--dcfh-size-icon-xs` | `--size-icon-xs` | `9px` | `9px` | frontend/src/styles/tokens.css:275 |
| `--dcfh-size-import-dialog-padding` | `--size-import-dialog-padding` | `var(--dcfh-size-modal-padding)` | `var(--dcfh-size-modal-padding)` | frontend/src/styles/tokens.css:478 |
| `--dcfh-size-import-folder-dialog` | `--size-import-folder-dialog` | `640px` | `640px` | frontend/src/styles/tokens.css:467 |
| `--dcfh-size-import-modal-max` | `--size-import-modal-max` | `896px` | `896px` | frontend/src/styles/tokens.css:466 |
| `--dcfh-size-import-modal-padding` | `--size-import-modal-padding` | `var(--dcfh-space-8)` | `var(--dcfh-space-8)` | frontend/src/styles/tokens.css:477 |
| `--dcfh-size-import-mode-card-min` | `--size-import-mode-card-min` | `252px` | `252px` | frontend/src/styles/tokens.css:479 |
| `--dcfh-size-import-mode-card-min-sm` | `--size-import-mode-card-min-sm` | `292px` | `292px` | frontend/src/styles/tokens.css:480 |
| `--dcfh-size-import-mode-illustration` | `--size-import-mode-illustration` | `178px` | `178px` | frontend/src/styles/tokens.css:481 |
| `--dcfh-size-inspector-min` | `--size-inspector-min` | `280px` | `280px` | frontend/src/styles/tokens.css:433 |
| `--dcfh-size-inspector-status-chip-max` | `--size-inspector-status-chip-max` | `58%` | `58%` | frontend/src/styles/tokens.css:372 |
| `--dcfh-size-inspector-tabs` | `--size-inspector-tabs` | `var(--dcfh-size-topbar-secondary)` | `var(--dcfh-size-topbar-secondary)` | frontend/src/styles/tokens.css:306 |
| `--dcfh-size-kanban-glow` | `--size-kanban-glow` | `130px` | `130px` | frontend/src/styles/tokens.css:359 |
| `--dcfh-size-kv-label` | `--size-kv-label` | `74px` | `74px` | frontend/src/styles/tokens.css:360 |
| `--dcfh-size-mac-panel-header-bottom` | `--size-mac-panel-header-bottom` | `calc(var(--dcfh-size-traffic-light-clearance) - var(--dcfh-size-center-panel-inset-mac) - 1px)` | `calc(var(--dcfh-size-traffic-light-clearance) - var(--dcfh-size-center-panel-inset-mac) - 1px)` | frontend/src/styles/tokens.css:349 |
| `--dcfh-size-modal-padding` | `--size-modal-padding` | `var(--dcfh-space-6)` | `var(--dcfh-space-6)` | frontend/src/styles/tokens.css:476 |
| `--dcfh-size-notification-icon` | `--size-notification-icon` | `26px` | `26px` | frontend/src/styles/tokens.css:366 |
| `--dcfh-size-notification-max-height` | `--size-notification-max-height` | `420px` | `420px` | frontend/src/styles/tokens.css:362 |
| `--dcfh-size-notification-width` | `--size-notification-width` | `460px` | `460px` | frontend/src/styles/tokens.css:361 |
| `--dcfh-size-pr-col-number` | `--size-pr-col-number` | `64px` | `64px` | frontend/src/styles/tokens.css:377 |
| `--dcfh-size-pr-col-state` | `--size-pr-col-state` | `96px` | `96px` | frontend/src/styles/tokens.css:378 |
| `--dcfh-size-pr-table-actions` | `--size-pr-table-actions` | `220px` | `220px` | frontend/src/styles/tokens.css:376 |
| `--dcfh-size-preview-content` | `--size-preview-content` | `400px` | `400px` | frontend/src/styles/tokens.css:375 |
| `--dcfh-size-preview-max` | `--size-preview-max` | `760px` | `760px` | frontend/src/styles/tokens.css:374 |
| `--dcfh-size-resize-handle` | `--size-resize-handle` | `12px` | `12px` | frontend/src/styles/tokens.css:357 |
| `--dcfh-size-resize-handle-offset` | `--size-resize-handle-offset` | `6px` | `6px` | frontend/src/styles/tokens.css:358 |
| `--dcfh-size-row-md` | `--size-row-md` | `52px` | `52px` | frontend/src/styles/tokens.css:312 |
| `--dcfh-size-select-menu-max` | `--size-select-menu-max` | `320px` | `320px` | frontend/src/styles/tokens.css:363 |
| `--dcfh-size-session-pane-tab-max` | `--size-session-pane-tab-max` | `112px` | `112px` | frontend/src/styles/tokens.css:386 |
| `--dcfh-size-session-tab-max` | `--size-session-tab-max` | `260px` | `260px` | frontend/src/styles/tokens.css:393 |
| `--dcfh-size-session-topbar` | `--size-session-topbar` | `calc(var(--dcfh-size-inspector-tabs) + (2 * var(--dcfh-space-1)))` | `calc(var(--dcfh-size-inspector-tabs) + (2 * var(--dcfh-space-1)))` | frontend/src/styles/tokens.css:367 |
| `--dcfh-size-settings-action-height` | `--size-settings-action-height` | `38px` | `38px` | frontend/src/styles/tokens.css:549 |
| `--dcfh-size-settings-agent-menu-min-width` | `--size-settings-agent-menu-min-width` | `20rem` | `20rem` | frontend/src/styles/tokens.css:365 |
| `--dcfh-size-settings-dialog` | `--size-settings-dialog` | `575px` | `575px` | frontend/src/styles/tokens.css:511 |
| `--dcfh-size-settings-dialog-height` | `--size-settings-dialog-height` | `680px` | `680px` | frontend/src/styles/tokens.css:513 |
| `--dcfh-size-settings-dialog-max-h` | `--size-settings-dialog-max-h` | `680px` | `680px` | frontend/src/styles/tokens.css:514 |
| `--dcfh-size-settings-dialog-wide` | `--size-settings-dialog-wide` | `920px` | `920px` | frontend/src/styles/tokens.css:512 |
| `--dcfh-size-settings-inline-input-height` | `--size-settings-inline-input-height` | `28px` | `28px` | frontend/src/styles/tokens.css:508 |
| `--dcfh-size-settings-inline-input-max` | `--size-settings-inline-input-max` | `12rem` | `12rem` | frontend/src/styles/tokens.css:506 |
| `--dcfh-size-settings-inline-input-max-percent` | `--size-settings-inline-input-max-percent` | `42%` | `42%` | frontend/src/styles/tokens.css:507 |
| `--dcfh-size-settings-inline-input-min` | `--size-settings-inline-input-min` | `3.5rem` | `3.5rem` | frontend/src/styles/tokens.css:505 |
| `--dcfh-size-settings-menu-min-width` | `--size-settings-menu-min-width` | `9rem` | `9rem` | frontend/src/styles/tokens.css:504 |
| `--dcfh-size-settings-menu-width` | `--size-settings-menu-width` | `20rem` | `20rem` | frontend/src/styles/tokens.css:364 |
| `--dcfh-size-settings-mobile-desc` | `--size-settings-mobile-desc` | `420px` | `420px` | frontend/src/styles/tokens.css:536 |
| `--dcfh-size-settings-mobile-details-pad-x` | `--size-settings-mobile-details-pad-x` | `19px` | `19px` | frontend/src/styles/tokens.css:544 |
| `--dcfh-size-settings-mobile-dialog` | `--size-settings-mobile-dialog` | `550px` | `550px` | frontend/src/styles/tokens.css:534 |
| `--dcfh-size-settings-mobile-dialog-pad-x` | `--size-settings-mobile-dialog-pad-x` | `24px` | `24px` | frontend/src/styles/tokens.css:535 |
| `--dcfh-size-settings-mobile-label` | `--size-settings-mobile-label` | `55px` | `55px` | frontend/src/styles/tokens.css:540 |
| `--dcfh-size-settings-mobile-qr` | `--size-settings-mobile-qr` | `220px` | `220px` | frontend/src/styles/tokens.css:537 |
| `--dcfh-size-settings-mobile-qr-code` | `--size-settings-mobile-qr-code` | `204px` | `204px` | frontend/src/styles/tokens.css:538 |
| `--dcfh-size-settings-mobile-regen-width` | `--size-settings-mobile-regen-width` | `179px` | `179px` | frontend/src/styles/tokens.css:541 |
| `--dcfh-size-settings-mobile-switch-h` | `--size-settings-mobile-switch-h` | `26px` | `26px` | frontend/src/styles/tokens.css:543 |
| `--dcfh-size-settings-mobile-switch-travel` | `--size-settings-mobile-switch-travel` | `18px` | `18px` | frontend/src/styles/tokens.css:545 |
| `--dcfh-size-settings-mobile-switch-w` | `--size-settings-mobile-switch-w` | `42px` | `42px` | frontend/src/styles/tokens.css:542 |
| `--dcfh-size-settings-mobile-warning` | `--size-settings-mobile-warning` | `400px` | `400px` | frontend/src/styles/tokens.css:539 |
| `--dcfh-size-settings-row` | `--size-settings-row` | `52px` | `52px` | frontend/src/styles/tokens.css:499 |
| `--dcfh-size-settings-row-icon-gap` | `--size-settings-row-icon-gap` | `12px` | `12px` | frontend/src/styles/tokens.css:503 |
| `--dcfh-size-settings-row-padding` | `--size-settings-row-padding` | `16px` | `16px` | frontend/src/styles/tokens.css:502 |
| `--dcfh-size-settings-row-value-max` | `--size-settings-row-value-max` | `20rem` | `20rem` | frontend/src/styles/tokens.css:509 |
| `--dcfh-size-settings-row-value-max-percent` | `--size-settings-row-value-max-percent` | `55%` | `55%` | frontend/src/styles/tokens.css:510 |
| `--dcfh-size-settings-section-gap` | `--size-settings-section-gap` | `40px` | `40px` | frontend/src/styles/tokens.css:500 |
| `--dcfh-size-settings-section-inner-gap` | `--size-settings-section-inner-gap` | `12px` | `12px` | frontend/src/styles/tokens.css:501 |
| `--dcfh-size-shell-tab-max` | `--size-shell-tab-max` | `180px` | `180px` | frontend/src/styles/tokens.css:389 |
| `--dcfh-size-shell-tab-min` | `--size-shell-tab-min` | `144px` | `144px` | frontend/src/styles/tokens.css:384 |
| `--dcfh-size-shell-topbar` | `--size-shell-topbar` | `56px` | `56px` | frontend/src/styles/tokens.css:303 |
| `--dcfh-size-sidebar-default` | `--size-sidebar-default` | `240px` | `240px` | frontend/src/styles/tokens.css:316 |
| `--dcfh-size-sidebar-icon` | `--size-sidebar-icon` | `48px` | `48px` | frontend/src/styles/tokens.css:315 |
| `--dcfh-size-sidebar-mobile` | `--size-sidebar-mobile` | `288px` | `288px` | frontend/src/styles/tokens.css:317 |
| `--dcfh-size-sidebar-project-actions` | `--size-sidebar-project-actions` | `58px` | `58px` | frontend/src/styles/tokens.css:436 |
| `--dcfh-size-sidebar-project-actions-pinned` | `--size-sidebar-project-actions-pinned` | `84px` | `84px` | frontend/src/styles/tokens.css:438 |
| `--dcfh-size-swatch` | `--size-swatch` | `8px` | `8px` | frontend/src/styles/tokens.css:282 |
| `--dcfh-size-table-head` | `--size-table-head` | `var(--dcfh-space-10)` | `var(--dcfh-space-10)` | frontend/src/styles/tokens.css:291 |
| `--dcfh-size-textarea-min` | `--size-textarea-min` | `112px` | `112px` | frontend/src/styles/tokens.css:434 |
| `--dcfh-size-titlebar-cluster-left` | `--size-titlebar-cluster-left` | `calc(84px / var(--ao-window-zoom, 1))` | `calc(84px / var(--ao-window-zoom, 1))` | frontend/src/styles/tokens.css:318 |
| `--dcfh-size-titlebar-cluster-left-linux` | `--size-titlebar-cluster-left-linux` | `6px` | `6px` | frontend/src/styles/tokens.css:321 |
| `--dcfh-size-titlebar-cluster-left-linux-panel` | `--size-titlebar-cluster-left-linux-panel` | `calc(var(--dcfh-size-center-panel-inline-inset) + 10px)` | `calc(var(--dcfh-size-center-panel-inline-inset) + 10px)` | frontend/src/styles/tokens.css:325 |
| `--dcfh-size-titlebar-cluster-width` | `--size-titlebar-cluster-width` | `calc(3 * var(--dcfh-size-control-md) + 2 * 4px)` | `calc(3 * var(--dcfh-size-control-md) + 2 * 4px)` | frontend/src/styles/tokens.css:327 |
| `--dcfh-size-titlebar-content-gap` | `--size-titlebar-content-gap` | `12px` | `12px` | frontend/src/styles/tokens.css:329 |
| `--dcfh-size-titlebar-content-offset` | `--size-titlebar-content-offset` | `calc( var(--dcfh-size-titlebar-cluster-left) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` | `calc( var(--dcfh-size-titlebar-cluster-left) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` | frontend/src/styles/tokens.css:331 |
| `--dcfh-size-titlebar-content-offset-linux` | `--size-titlebar-content-offset-linux` | `calc( var(--dcfh-size-titlebar-cluster-left-linux-panel) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` | `calc( var(--dcfh-size-titlebar-cluster-left-linux-panel) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` | frontend/src/styles/tokens.css:335 |
| `--dcfh-size-titlebar-content-offset-mac-panel` | `--size-titlebar-content-offset-mac-panel` | `calc( var(--dcfh-size-titlebar-content-offset) - var(--dcfh-size-center-panel-inset-mac) - 1px )` | `calc( var(--dcfh-size-titlebar-content-offset) - var(--dcfh-size-center-panel-inset-mac) - 1px )` | frontend/src/styles/tokens.css:351 |
| `--dcfh-size-toolbar` | `--size-toolbar` | `var(--dcfh-size-topbar-primary)` | `var(--dcfh-size-topbar-primary)` | frontend/src/styles/tokens.css:298 |
| `--dcfh-size-topbar-content` | `--size-topbar-content` | `calc(var(--dcfh-size-toolbar) - 1px)` | `calc(var(--dcfh-size-toolbar) - 1px)` | frontend/src/styles/tokens.css:300 |
| `--dcfh-size-topbar-context-max` | `--size-topbar-context-max` | `32rem` | `32rem` | frontend/src/styles/tokens.css:307 |
| `--dcfh-size-topbar-control` | `--size-topbar-control` | `28px` | `28px` | frontend/src/styles/tokens.css:296 |
| `--dcfh-size-topbar-primary` | `--size-topbar-primary` | `36px` | `36px` | frontend/src/styles/tokens.css:294 |
| `--dcfh-size-topbar-secondary` | `--size-topbar-secondary` | `36px` | `36px` | frontend/src/styles/tokens.css:295 |
| `--dcfh-size-traffic-light-clearance` | `--size-traffic-light-clearance` | `calc(var(--dcfh-size-toolbar) + 2 * (var(--dcfh-size-center-panel-inset-mac) + 1px))` | `calc(var(--dcfh-size-toolbar) + 2 * (var(--dcfh-size-center-panel-inset-mac) + 1px))` | frontend/src/styles/tokens.css:344 |
| `--dcfh-size-traffic-light-clearance-fullscreen` | `--size-traffic-light-clearance-fullscreen` | `var(--dcfh-size-toolbar)` | `var(--dcfh-size-toolbar)` | frontend/src/styles/tokens.css:346 |
| `--dcfh-size-window-titlebar` | `--size-window-titlebar` | `36px` | `36px` | frontend/src/styles/tokens.css:305 |
| `--dcfh-space-topbar-group` | `--space-topbar-group` | `4px` | `4px` | frontend/src/styles/tokens.css:310 |
| `--dcfh-space-topbar-x` | `--space-topbar-x` | `10px` | `10px` | frontend/src/styles/tokens.css:308 |
| `--dcfh-space-topbar-zone` | `--space-topbar-zone` | `10px` | `10px` | frontend/src/styles/tokens.css:309 |
| `--dcfh-z-chrome` | `--z-chrome` | `10` | `10` | frontend/src/styles/tokens.css:243 |
| `--dcfh-z-overlay` | `--z-overlay` | `50` | `50` | frontend/src/styles/tokens.css:246 |
| `--dcfh-z-sidebar-preview` | `--z-sidebar-preview` | `15` | `15` | frontend/src/styles/tokens.css:244 |
| `--dcfh-z-titlebar` | `--z-titlebar` | `20` | `20` | frontend/src/styles/tokens.css:245 |

## Other palettes

Named palettes in `packages/shared/theme/palettes.ts` (re-exported by `frontend/src/renderer/lib/theme-palettes.ts`; each has dark and light roles derived by `frontend/src/renderer/lib/theme-tokens.ts`): `orchestrate` (default — owns the values in this file), `vercel`, `github`, `one`, `catppuccin`, `tokyo-night`, `dracula`, `nord`, `gruvbox`, `rose-pine`, `solarized`, `kanagawa`, `vscode`, `monokai`, `material`, `ayu`, `night-owl`, `everforest`, `vitesse`, `flexoki`. Separate palettes, not part of the app theme catalog: docs site (`frontend/src/docs/src/styles/tokens.css`, dark-only green-tinted system) and browser-extension pages (`frontend/src/browser-extension/pages/pages.css`).

## Tokens skipped

- **`@theme inline` bridge aliases** in `frontend/src/renderer/styles.css` (227 entries: `--color-*` utility bridges, `--text-*`, `--radius-*`, `--spacing-*`, `--shadow-*`, `--font-*`, `--tracking-*`, `--leading-*`, `--size-*`, `--breakpoint-*`, `--z-index-*`, `--ring-width-focus` and `--font-sans`/`--font-mono`) — Tailwind theme mapping, not independent tokens; the tokens they point to are included. The 10 motion entries whose values are defined there (`--ease-out`, `--ease-in-out`, `--scale-press`, `--animate-*`) are included.
- **Component-local state variables** — `--button-face`, `--button-edge` (`components/ui/button.css`); `--switch-color`, `--switch-face`, `--switch-thumb` (`components/ui/switch.css`); `--document-canvas`, `--ao-file-canvas` (`components/artifact-document.css`); scoped layout/onboarding/PDF/floating-topbar overrides in `styles.css` — not visual design tokens.
- **Third-party integration variables** — `--diffs-*` (`.ao-pierre-surface`, Pierre diffs) and `--fontStack-*`, `--fgColor-*`, `--bgColor-*`, `--borderColor-*`, `--focus-outlineColor` (`components/markdown/markdown-file.css`, GitHub markdown renderer); they only map external library names onto the tokens included here.
- **Hardcoded highlight colours** in `components/chat/chat-find.css` — literals on `::highlight()` pseudo-elements, no custom property.
- **Platform-specific overrides** — `:root[data-ao-platform="darwin"]` font family swap (macOS desktop only); `--ao-window-zoom` stays referenced inside `--dcfh-size-titlebar-cluster-left` as an external runtime variable set by the Electron window, not a token.
- **Other palettes** — docs site (`frontend/src/docs/src/styles/tokens.css`, 70 tokens) and browser extension (`frontend/src/browser-extension/pages/pages.css`); `--tw-prose-*` in `frontend/src/docs/src/styles/prose.css` is Tailwind Typography docs-site configuration.

## Overlaps with `harness-variables.css`

No exact `--dcfh-*` name overlaps exist (0 matches); the files are never merged. Related concepts with different names:

| `harness-tokens.css` | `harness-variables.css` (referenced/declared) | note |
| --- | --- | --- |
| `--dcfh-background` / `--dcfh-color-bg-primary` | `--dcfh-alias-bg-base` / `--dcfh-alias-bg-layer-*` | surface canvas roles, separate naming schemes |
| `--dcfh-sidebar` | `--dcfh-specific-sidebar-fill` | sidebar surface |
| `--dcfh-size-sidebar-default` / `--dcfh-size-sidebar-icon` | `--dcfh-sidebar-width` / `--dcfh-sidebar-rail-width` | sidebar dimensions (240px/48px vs 260px/56px) |
| `--dcfh-font-family-base` / `--dcfh-font-family-mono` | `--dcfh-static-font-text` / `--dcfh-static-font-mono` | font families |
| `--dcfh-color-border` | `--dcfh-alias-border-l2` | hairline border |
| `--dcfh-duration-fast` | `--dcfh-alias-motion-fast` | both 120ms |
| `--dcfh-color-brand-logo` | `--dcfh-alias-brand-primary-new-colorprimary-new-color` | brand accent |

## Consuming them from Tailwind later (options only, not applied)

1. **`@theme inline` mapping** (closest to the reference): in the harness Tailwind entry CSS, declare `@theme inline { --color-background: var(--dcfh-color-bg-primary); --text-control: var(--dcfh-font-size-base); --radius-md: var(--dcfh-radius-md); --shadow-md: var(--dcfh-elevation-md); --font-sans: var(--dcfh-font-family-base); ... }` so utilities like `bg-background`, `rounded-md`, `text-control` read the `--dcfh-*` variables at runtime and keep theme switching in plain CSS.
2. **`@theme` with literal values**: copy the same tokens directly into an `@theme` block; Tailwind emits runtime variables, but `:root` overrides are then the only way to theme them (no alias indirection).
3. **Import and map**: `@import` this file before the Tailwind entry and map names in `@theme inline`; because the file defines every `--dcfh-*` on `:root`/`.dcf-palette-dark`, a single bridge block is enough and `dark:` variants keep using `.dcf-palette-dark`.
