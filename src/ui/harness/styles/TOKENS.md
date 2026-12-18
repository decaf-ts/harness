# Harness design tokens (user suggestion)

`tokens.css` holds every design token of the user suggestion
renamed to the `--dcfh-` prefix. Values are copied verbatim; nothing was
rounded, derived or wired into the app.
wired into the app.

## Theme mechanism and Tailwind answer

The user suggestion is **plain CSS custom properties plus a Tailwind 4 `@theme inline` bridge**, not a `tailwind.config.*` and not a TS-only palette. Its dark values are the default on `:root`, light values are on `:root[data-theme="light"]` (toggled by a document theme helper), and named themes are selected with `:root[data-style-theme="<id>"]` — the user-suggestion theme layer derives hex tokens for each catalog palette and injects one stylesheet. Tailwind 4 (`tailwindcss ^4.3.0`, `@tailwindcss/vite`) maps the tokens onto Tailwind theme keys (`--color-*`, `--text-*`, `--radius-*`, `--spacing-*`, `--shadow-*`, `--animate-*`).

In `tokens.css` the selector roles are swapped: light values are on `:root` and dark values on `.dcf-palette-dark` (the harness dark-mode class; never `prefers-color-scheme`). Tokens whose reference light block does not override the dark declaration are emitted once on `:root`. Only the `--ao-code-*` tokens changed name beyond the prefix (stripped to `--dcfh-code-*`, annotated inline); all others are `--dcfh-<original name>`.

## Counts

- Tokens found in the user suggestion (selected token sources: base palette and semantic tokens, `--ao-code-*` aliases, motion tokens in `@theme inline`): **491**
- Tokens written to `tokens.css`: **491** (of which 81 have a `.dcf-palette-dark` override)
- Tokens skipped: **227** `@theme inline` bridge entries (237 in the block, 10 motion entries kept), 39 component-local/third-party variables plus scoped overrides, the docs-site palette (70) and the browser-extension palette (details below)

## Token table

| dcfh token | user-suggestion token | light | dark |
| --- | --- | --- | --- |
| `--dcfh-accent` | `--accent` | `oklch(0.945 0 0)` | `oklch(0.295 0.002 250)` |
| `--dcfh-accent-foreground` | `--accent-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-accent-weak` | `--accent-weak` | `var(--dcfh-color-accent-weak)` | `var(--dcfh-color-accent-weak)` |
| `--dcfh-agent-tone-chroma` | `--agent-tone-chroma` | `0.15` | `0.15` |
| `--dcfh-agent-tone-lightness` | `--agent-tone-lightness` | `0.6` | `0.65` |
| `--dcfh-amber` | `--amber` | `var(--dcfh-color-warning)` | `var(--dcfh-color-warning)` |
| `--dcfh-code-comment` | `--ao-code-comment` | `var(--dcfh-color-text-muted)` | `var(--dcfh-color-text-muted)` |
| `--dcfh-code-keyword` | `--ao-code-keyword` | `var(--dcfh-color-term-magenta)` | `var(--dcfh-color-term-magenta)` |
| `--dcfh-code-number` | `--ao-code-number` | `var(--dcfh-color-term-yellow)` | `var(--dcfh-color-term-yellow)` |
| `--dcfh-code-string` | `--ao-code-string` | `var(--dcfh-color-term-green)` | `var(--dcfh-color-term-green)` |
| `--dcfh-code-title` | `--ao-code-title` | `var(--dcfh-color-term-blue)` | `var(--dcfh-color-term-blue)` |
| `--dcfh-code-type` | `--ao-code-type` | `var(--dcfh-color-term-cyan)` | `var(--dcfh-color-term-cyan)` |
| `--dcfh-code-variable` | `--ao-code-variable` | `var(--dcfh-color-term-red)` | `var(--dcfh-color-term-red)` |
| `--dcfh-background` | `--background` | `oklch(0.985 0 0)` | `oklch(0.210 0.002 250)` |
| `--dcfh-bg` | `--bg` | `var(--dcfh-color-bg-primary)` | `var(--dcfh-color-bg-primary)` |
| `--dcfh-bg-0` | `--bg-0` | `var(--dcfh-color-bg-primary)` | `var(--dcfh-color-bg-primary)` |
| `--dcfh-bg-1` | `--bg-1` | `var(--dcfh-color-bg-secondary)` | `var(--dcfh-color-bg-secondary)` |
| `--dcfh-bg-2` | `--bg-2` | `var(--dcfh-color-bg-tertiary)` | `var(--dcfh-color-bg-tertiary)` |
| `--dcfh-border` | `--border` | `oklch(0 0 0 / 8%)` | `oklch(1 0 0 / 7%)` |
| `--dcfh-border-1` | `--border-1` | `var(--dcfh-color-border-strong)` | `var(--dcfh-color-border-strong)` |
| `--dcfh-bridge-accent` | `--bridge-accent` | `var(--dcfh-color-accent)` | `var(--dcfh-color-accent)` |
| `--dcfh-bridge-accent-dim` | `--bridge-accent-dim` | `var(--dcfh-color-accent-dim)` | `var(--dcfh-color-accent-dim)` |
| `--dcfh-bridge-accent-fg` | `--bridge-accent-fg` | `var(--dcfh-color-accent-foreground)` | `var(--dcfh-color-accent-foreground)` |
| `--dcfh-bridge-accent-strong` | `--bridge-accent-strong` | `var(--dcfh-color-accent-strong)` | `var(--dcfh-color-accent-strong)` |
| `--dcfh-bridge-accent-weak` | `--bridge-accent-weak` | `var(--dcfh-color-accent-weak)` | `var(--dcfh-color-accent-weak)` |
| `--dcfh-bridge-border` | `--bridge-border` | `var(--dcfh-color-border)` | `var(--dcfh-color-border)` |
| `--dcfh-bridge-border-strong` | `--bridge-border-strong` | `var(--dcfh-color-border-strong)` | `var(--dcfh-color-border-strong)` |
| `--dcfh-bridge-danger` | `--bridge-danger` | `var(--dcfh-color-danger)` | `var(--dcfh-color-danger)` |
| `--dcfh-bridge-danger-strong` | `--bridge-danger-strong` | `var(--dcfh-color-danger-strong)` | `var(--dcfh-color-danger-strong)` |
| `--dcfh-bridge-interactive-active` | `--bridge-interactive-active` | `var(--dcfh-color-interactive-active)` | `var(--dcfh-color-interactive-active)` |
| `--dcfh-bridge-interactive-hover` | `--bridge-interactive-hover` | `var(--dcfh-color-interactive-hover)` | `var(--dcfh-color-interactive-hover)` |
| `--dcfh-bridge-preview-body` | `--bridge-preview-body` | `var(--dcfh-color-preview-body)` | `var(--dcfh-color-preview-body)` |
| `--dcfh-bridge-preview-card` | `--bridge-preview-card` | `var(--dcfh-color-preview-card-border)` | `var(--dcfh-color-preview-card-border)` |
| `--dcfh-bridge-preview-heading` | `--bridge-preview-heading` | `var(--dcfh-color-preview-heading)` | `var(--dcfh-color-preview-heading)` |
| `--dcfh-bridge-preview-link` | `--bridge-preview-link` | `var(--dcfh-color-preview-link)` | `var(--dcfh-color-preview-link)` |
| `--dcfh-bridge-preview-muted` | `--bridge-preview-muted` | `var(--dcfh-color-preview-muted)` | `var(--dcfh-color-preview-muted)` |
| `--dcfh-bridge-preview-success` | `--bridge-preview-success` | `var(--dcfh-color-preview-success-bg)` | `var(--dcfh-color-preview-success-bg)` |
| `--dcfh-bridge-preview-terminal` | `--bridge-preview-terminal` | `var(--dcfh-color-preview-terminal-bg)` | `var(--dcfh-color-preview-terminal-bg)` |
| `--dcfh-bridge-preview-terminal-border` | `--bridge-preview-terminal-border` | `var(--dcfh-color-preview-terminal-border)` | `var(--dcfh-color-preview-terminal-border)` |
| `--dcfh-bridge-preview-terminal-fg` | `--bridge-preview-terminal-fg` | `var(--dcfh-color-preview-terminal-fg)` | `var(--dcfh-color-preview-terminal-fg)` |
| `--dcfh-bridge-preview-tile` | `--bridge-preview-tile` | `var(--dcfh-color-preview-tile-bg)` | `var(--dcfh-color-preview-tile-bg)` |
| `--dcfh-bridge-preview-tile-border` | `--bridge-preview-tile-border` | `var(--dcfh-color-preview-tile-border)` | `var(--dcfh-color-preview-tile-border)` |
| `--dcfh-bridge-scrim` | `--bridge-scrim` | `var(--dcfh-color-scrim)` | `var(--dcfh-color-scrim)` |
| `--dcfh-bridge-status-exited` | `--bridge-status-exited` | `var(--dcfh-color-status-exited)` | `var(--dcfh-color-status-exited)` |
| `--dcfh-bridge-status-idle` | `--bridge-status-idle` | `var(--dcfh-color-status-idle)` | `var(--dcfh-color-status-idle)` |
| `--dcfh-bridge-status-in-review` | `--bridge-status-in-review` | `var(--dcfh-color-status-in-review)` | `var(--dcfh-color-status-in-review)` |
| `--dcfh-bridge-status-merged` | `--bridge-status-merged` | `var(--dcfh-color-status-merged)` | `var(--dcfh-color-status-merged)` |
| `--dcfh-bridge-status-needs-you` | `--bridge-status-needs-you` | `var(--dcfh-color-status-needs-you)` | `var(--dcfh-color-status-needs-you)` |
| `--dcfh-bridge-status-ready` | `--bridge-status-ready` | `var(--dcfh-color-status-ready)` | `var(--dcfh-color-status-ready)` |
| `--dcfh-bridge-status-terminated` | `--bridge-status-terminated` | `var(--dcfh-color-status-terminated)` | `var(--dcfh-color-status-terminated)` |
| `--dcfh-bridge-status-terminated-foreground` | `--bridge-status-terminated-foreground` | `var(--dcfh-color-status-terminated-foreground)` | `var(--dcfh-color-status-terminated-foreground)` |
| `--dcfh-bridge-status-unknown` | `--bridge-status-unknown` | `var(--dcfh-color-status-unknown)` | `var(--dcfh-color-status-unknown)` |
| `--dcfh-bridge-status-validating` | `--bridge-status-validating` | `var(--dcfh-color-status-validating)` | `var(--dcfh-color-status-validating)` |
| `--dcfh-bridge-status-working` | `--bridge-status-working` | `var(--dcfh-color-status-working)` | `var(--dcfh-color-status-working)` |
| `--dcfh-bridge-success` | `--bridge-success` | `var(--dcfh-color-success)` | `var(--dcfh-color-success)` |
| `--dcfh-bridge-warning` | `--bridge-warning` | `var(--dcfh-color-warning)` | `var(--dcfh-color-warning)` |
| `--dcfh-bridge-working` | `--bridge-working` | `var(--dcfh-color-working)` | `var(--dcfh-color-working)` |
| `--dcfh-card` | `--card` | `oklch(1 0 0)` | `oklch(0.250 0.002 250)` |
| `--dcfh-card-foreground` | `--card-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-chart-1` | `--chart-1` | `oklch(0.72 0 0)` | `oklch(0.84 0 0)` |
| `--dcfh-chart-2` | `--chart-2` | `oklch(0.52 0 0)` | `oklch(0.6 0 0)` |
| `--dcfh-chart-3` | `--chart-3` | `oklch(0.4 0 0)` | `oklch(0.48 0 0)` |
| `--dcfh-chart-4` | `--chart-4` | `oklch(0.32 0 0)` | `oklch(0.4 0 0)` |
| `--dcfh-chart-5` | `--chart-5` | `oklch(0.24 0 0)` | `oklch(0.29 0 0)` |
| `--dcfh-color-accent` | `--color-accent` | `var(--dcfh-primary)` | `var(--dcfh-primary)` |
| `--dcfh-color-accent-dim` | `--color-accent-dim` | `var(--dcfh-chart-1)` | `var(--dcfh-chart-4)` |
| `--dcfh-color-accent-foreground` | `--color-accent-foreground` | `var(--dcfh-primary-foreground)` | `var(--dcfh-primary-foreground)` |
| `--dcfh-color-accent-strong` | `--color-accent-strong` | `var(--dcfh-primary)` | `var(--dcfh-primary)` |
| `--dcfh-color-accent-weak` | `--color-accent-weak` | `color-mix(in oklch, var(--dcfh-primary) 12%, transparent)` | `color-mix(in oklch, var(--dcfh-primary) 16%, transparent)` |
| `--dcfh-color-bg-agents-sheet` | `--color-bg-agents-sheet` | `var(--dcfh-color-bg-settings-dialog)` | `var(--dcfh-color-bg-settings-dialog)` |
| `--dcfh-color-bg-agents-sheet-control` | `--color-bg-agents-sheet-control` | `var(--dcfh-input)` | `var(--dcfh-input)` |
| `--dcfh-color-bg-command-item-active` | `--color-bg-command-item-active` | `color-mix(in oklch, var(--dcfh-foreground) 9%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 10%, transparent)` |
| `--dcfh-color-bg-command-palette` | `--color-bg-command-palette` | `var(--dcfh-color-bg-overlay-glass)` | `var(--dcfh-color-bg-overlay-glass)` |
| `--dcfh-color-bg-composer-chip` | `--color-bg-composer-chip` | `color-mix(in oklab, var(--dcfh-input) 55%, transparent)` | `color-mix(in oklab, var(--dcfh-input) 55%, transparent)` |
| `--dcfh-color-bg-composer-chip-hover` | `--color-bg-composer-chip-hover` | `var(--dcfh-secondary)` | `var(--dcfh-secondary)` |
| `--dcfh-color-bg-elevated` | `--color-bg-elevated` | `var(--dcfh-popover)` | `var(--dcfh-popover)` |
| `--dcfh-color-bg-import-card` | `--color-bg-import-card` | `var(--dcfh-input)` | `var(--dcfh-popover)` |
| `--dcfh-color-bg-import-card-hover` | `--color-bg-import-card-hover` | `var(--dcfh-accent)` | `var(--dcfh-accent)` |
| `--dcfh-color-bg-import-chip` | `--color-bg-import-chip` | `var(--dcfh-secondary)` | `var(--dcfh-secondary)` |
| `--dcfh-color-bg-import-illustration` | `--color-bg-import-illustration` | `var(--dcfh-color-bg-import-chip)` | `var(--dcfh-color-bg-import-chip)` |
| `--dcfh-color-bg-import-modal` | `--color-bg-import-modal` | `var(--dcfh-popover)` | `var(--dcfh-card)` |
| `--dcfh-color-bg-overlay-glass` | `--color-bg-overlay-glass` | `color-mix(in oklch, var(--dcfh-popover) 68%, transparent)` | `color-mix(in oklch, var(--dcfh-popover) 60%, transparent)` |
| `--dcfh-color-bg-primary` | `--color-bg-primary` | `var(--dcfh-background)` | `var(--dcfh-background)` |
| `--dcfh-color-bg-secondary` | `--color-bg-secondary` | `var(--dcfh-card)` | `var(--dcfh-card)` |
| `--dcfh-color-bg-settings-dialog` | `--color-bg-settings-dialog` | `var(--dcfh-card)` | `var(--dcfh-card)` |
| `--dcfh-color-bg-settings-input` | `--color-bg-settings-input` | `var(--dcfh-input)` | `var(--dcfh-input)` |
| `--dcfh-color-bg-settings-menu` | `--color-bg-settings-menu` | `var(--dcfh-popover)` | `var(--dcfh-popover)` |
| `--dcfh-color-bg-settings-menu-selected` | `--color-bg-settings-menu-selected` | `color-mix(in oklch, var(--dcfh-popover) 96%, var(--dcfh-foreground) 4%)` | `color-mix(in oklch, var(--dcfh-popover) 92%, var(--dcfh-foreground) 8%)` |
| `--dcfh-color-bg-settings-row` | `--color-bg-settings-row` | `transparent` | `transparent` |
| `--dcfh-color-bg-sidebar` | `--color-bg-sidebar` | `var(--dcfh-sidebar)` | `var(--dcfh-sidebar)` |
| `--dcfh-color-bg-terminal` | `--color-bg-terminal` | `var(--dcfh-background)` | `var(--dcfh-background)` |
| `--dcfh-color-bg-terminal-opaque` | `--color-bg-terminal-opaque` | `var(--dcfh-background)` | `var(--dcfh-background)` |
| `--dcfh-color-bg-tertiary` | `--color-bg-tertiary` | `var(--dcfh-muted)` | `var(--dcfh-muted)` |
| `--dcfh-color-bg-topbar` | `--color-bg-topbar` | `var(--dcfh-background)` | `var(--dcfh-background)` |
| `--dcfh-color-bg-topbar-raised` | `--color-bg-topbar-raised` | `var(--dcfh-secondary)` | `var(--dcfh-secondary)` |
| `--dcfh-color-border` | `--color-border` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-color-border-agents-sheet` | `--color-border-agents-sheet` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-color-border-command-palette` | `--color-border-command-palette` | `var(--dcfh-color-border-overlay)` | `var(--dcfh-color-border-overlay)` |
| `--dcfh-color-border-import-modal` | `--color-border-import-modal` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-color-border-overlay` | `--color-border-overlay` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` |
| `--dcfh-color-border-settings` | `--color-border-settings` | `var(--dcfh-color-border-welcome-panel)` | `var(--dcfh-color-border-welcome-panel)` |
| `--dcfh-color-border-settings-dialog` | `--color-border-settings-dialog` | `var(--dcfh-color-border-overlay)` | `var(--dcfh-color-border-overlay)` |
| `--dcfh-color-border-settings-dialog-header` | `--color-border-settings-dialog-header` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-color-border-settings-input` | `--color-border-settings-input` | `var(--dcfh-border)` | `oklch(1 0 0 / 3%)` |
| `--dcfh-color-border-settings-menu` | `--color-border-settings-menu` | `var(--dcfh-color-border-overlay)` | `var(--dcfh-color-border-overlay)` |
| `--dcfh-color-border-strong` | `--color-border-strong` | `var(--dcfh-input)` | `var(--dcfh-input)` |
| `--dcfh-color-border-topbar` | `--color-border-topbar` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-color-border-topbar-strong` | `--color-border-topbar-strong` | `var(--dcfh-input)` | `var(--dcfh-input)` |
| `--dcfh-color-border-welcome-panel` | `--color-border-welcome-panel` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-color-brand-logo` | `--color-brand-logo` | `#338ad3` | `#338ad3` |
| `--dcfh-color-brand-logo-bright` | `--color-brand-logo-bright` | `#2f6da4` | `#66a4de` |
| `--dcfh-color-brand-logo-foreground` | `--color-brand-logo-foreground` | `#ffffff` | `#ffffff` |
| `--dcfh-color-brand-logo-text` | `--color-brand-logo-text` | `#2f6da4` | `#66a4de` |
| `--dcfh-color-chat-file-bg` | `--color-chat-file-bg` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 12%, transparent)` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 16%, transparent)` |
| `--dcfh-color-chat-file-bg-hover` | `--color-chat-file-bg-hover` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 18%, transparent)` | `color-mix(in srgb, var(--dcfh-color-brand-logo) 24%, transparent)` |
| `--dcfh-color-chat-file-text` | `--color-chat-file-text` | `color-mix(in srgb, var(--dcfh-color-brand-logo-text) 40%, var(--dcfh-foreground))` | `color-mix(in srgb, var(--dcfh-color-brand-logo-text) 45%, var(--dcfh-foreground))` |
| `--dcfh-color-danger` | `--color-danger` | `var(--dcfh-destructive)` | `var(--dcfh-destructive)` |
| `--dcfh-color-danger-strong` | `--color-danger-strong` | `var(--dcfh-destructive)` | `var(--dcfh-destructive)` |
| `--dcfh-color-interactive-active` | `--color-interactive-active` | `color-mix(in oklch, var(--dcfh-foreground) 7%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 7%, transparent)` |
| `--dcfh-color-interactive-hover` | `--color-interactive-hover` | `color-mix(in oklch, var(--dcfh-foreground) 4%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 4%, transparent)` |
| `--dcfh-color-overlay-faint` | `--color-overlay-faint` | `color-mix(in oklch, var(--dcfh-foreground) 3%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` |
| `--dcfh-color-overlay-subtle` | `--color-overlay-subtle` | `color-mix(in oklch, var(--dcfh-foreground) 2%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 1.8%, transparent)` |
| `--dcfh-color-preview-bg` | `--color-preview-bg` | `#f7f8fb` | `#f7f8fb` |
| `--dcfh-color-preview-body` | `--color-preview-body` | `#526070` | `#526070` |
| `--dcfh-color-preview-card-border` | `--color-preview-card-border` | `#d7dee8` | `#d7dee8` |
| `--dcfh-color-preview-fg` | `--color-preview-fg` | `#17202a` | `#17202a` |
| `--dcfh-color-preview-heading` | `--color-preview-heading` | `#111827` | `#111827` |
| `--dcfh-color-preview-link` | `--color-preview-link` | `#2f5b9d` | `#2f5b9d` |
| `--dcfh-color-preview-muted` | `--color-preview-muted` | `#687384` | `#687384` |
| `--dcfh-color-preview-success-bg` | `--color-preview-success-bg` | `#e7f8ed` | `#e7f8ed` |
| `--dcfh-color-preview-terminal-bg` | `--color-preview-terminal-bg` | `#0f172a` | `#0f172a` |
| `--dcfh-color-preview-terminal-border` | `--color-preview-terminal-border` | `#dce4ef` | `#dce4ef` |
| `--dcfh-color-preview-terminal-fg` | `--color-preview-terminal-fg` | `#cbd5e1` | `#cbd5e1` |
| `--dcfh-color-preview-tile-bg` | `--color-preview-tile-bg` | `#fbfcfe` | `#fbfcfe` |
| `--dcfh-color-preview-tile-border` | `--color-preview-tile-border` | `#e1e7ef` | `#e1e7ef` |
| `--dcfh-color-project-accent-mint` | `--color-project-accent-mint` | `var(--dcfh-chart-1)` | `var(--dcfh-chart-1)` |
| `--dcfh-color-project-accent-sky` | `--color-project-accent-sky` | `var(--dcfh-chart-2)` | `var(--dcfh-chart-2)` |
| `--dcfh-color-project-accent-violet` | `--color-project-accent-violet` | `#c4b5fd` | `#c4b5fd` |
| `--dcfh-color-purple` | `--color-purple` | `var(--dcfh-chart-4)` | `var(--dcfh-chart-4)` |
| `--dcfh-color-scrim` | `--color-scrim` | `color-mix(in oklch, var(--dcfh-foreground) 45%, transparent)` | `color-mix(in oklch, var(--dcfh-background) 85%, transparent)` |
| `--dcfh-color-scrollbar` | `--color-scrollbar` | `color-mix(in oklch, var(--dcfh-foreground) 12%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 12%, transparent)` |
| `--dcfh-color-scrollbar-board` | `--color-scrollbar-board` | `color-mix(in oklch, var(--dcfh-foreground) 26%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 26%, transparent)` |
| `--dcfh-color-scrollbar-board-hover` | `--color-scrollbar-board-hover` | `color-mix(in oklch, var(--dcfh-foreground) 45%, transparent)` | `color-mix(in oklch, var(--dcfh-foreground) 45%, transparent)` |
| `--dcfh-color-settings-accent` | `--color-settings-accent` | `var(--dcfh-primary)` | `var(--dcfh-primary)` |
| `--dcfh-color-settings-switch-on` | `--color-settings-switch-on` | `var(--dcfh-primary)` | `var(--dcfh-primary)` |
| `--dcfh-color-status-exited` | `--color-status-exited` | `var(--dcfh-destructive)` | `var(--dcfh-destructive)` |
| `--dcfh-color-status-idle` | `--color-status-idle` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-status-in-review` | `--color-status-in-review` | `#d97706` | `#f59e0b` |
| `--dcfh-color-status-merged` | `--color-status-merged` | `#9333ea` | `#c084fc` |
| `--dcfh-color-status-needs-you` | `--color-status-needs-you` | `#c2412d` | `#f06445` |
| `--dcfh-color-status-ready` | `--color-status-ready` | `#16a34a` | `#4ade80` |
| `--dcfh-color-status-terminated` | `--color-status-terminated` | `var(--dcfh-color-text-passive)` | `var(--dcfh-chart-3)` |
| `--dcfh-color-status-terminated-foreground` | `--color-status-terminated-foreground` | `var(--dcfh-color-text-passive)` | `var(--dcfh-chart-3)` |
| `--dcfh-color-status-unknown` | `--color-status-unknown` | `var(--dcfh-chart-4)` | `var(--dcfh-chart-4)` |
| `--dcfh-color-status-validating` | `--color-status-validating` | `#9b4871` | `#e58bb5` |
| `--dcfh-color-status-working` | `--color-status-working` | `#2563eb` | `#60a5fa` |
| `--dcfh-color-success` | `--color-success` | `var(--dcfh-color-status-ready)` | `var(--dcfh-color-status-ready)` |
| `--dcfh-color-success-bright` | `--color-success-bright` | `var(--dcfh-chart-1)` | `var(--dcfh-chart-1)` |
| `--dcfh-color-term-black` | `--color-term-black` | `#24292f` | `#1f2329` |
| `--dcfh-color-term-blue` | `--color-term-blue` | `#3b5aa6` | `#5b9cff` |
| `--dcfh-color-term-bright-black` | `--color-term-bright-black` | `#4c535b` | `#7f8792` |
| `--dcfh-color-term-bright-blue` | `--color-term-bright-blue` | `#31487f` | `#79b1ff` |
| `--dcfh-color-term-bright-cyan` | `--color-term-bright-cyan` | `#316061` | `#79d4df` |
| `--dcfh-color-term-bright-green` | `--color-term-bright-green` | `#265231` | `#62df91` |
| `--dcfh-color-term-bright-magenta` | `--color-term-bright-magenta` | `#5f4476` | `#d99aee` |
| `--dcfh-color-term-bright-red` | `--color-term-bright-red` | `#7e3330` | `#ff7b7c` |
| `--dcfh-color-term-bright-white` | `--color-term-bright-white` | `#24292f` | `#f4f5f7` |
| `--dcfh-color-term-bright-yellow` | `--color-term-bright-yellow` | `#6b5108` | `#f2d66d` |
| `--dcfh-color-term-cyan` | `--color-term-cyan` | `#3d7a7a` | `#56b6c2` |
| `--dcfh-color-term-green` | `--color-term-green` | `#2e6b3e` | `#44c97a` |
| `--dcfh-color-term-magenta` | `--color-term-magenta` | `#7b5799` | `#c678dd` |
| `--dcfh-color-term-red` | `--color-term-red` | `#a13c37` | `#f05d5e` |
| `--dcfh-color-term-selection-dark` | `--color-term-selection-dark` | `rgb(77 141 255 / 0.3)` | `rgb(77 141 255 / 0.3)` |
| `--dcfh-color-term-selection-inactive` | `--color-term-selection-inactive` | `rgb(128 128 128 / 0.2)` | `rgb(128 128 128 / 0.2)` |
| `--dcfh-color-term-selection-inactive-light` | `--color-term-selection-inactive-light` | `rgb(128 128 128 / 0.15)` | `rgb(128 128 128 / 0.15)` |
| `--dcfh-color-term-selection-light` | `--color-term-selection-light` | `rgb(37 99 235 / 0.25)` | `rgb(37 99 235 / 0.25)` |
| `--dcfh-color-term-white` | `--color-term-white` | `#666d75` | `#d7dae0` |
| `--dcfh-color-term-yellow` | `--color-term-yellow` | `#87660f` | `#e5c34b` |
| `--dcfh-color-text-agents-sheet-description` | `--color-text-agents-sheet-description` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-agents-sheet-label` | `--color-text-agents-sheet-label` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-agents-sheet-title` | `--color-text-agents-sheet-title` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-command-item` | `--color-text-command-item` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-command-muted` | `--color-text-command-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-command-placeholder` | `--color-text-command-placeholder` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-import-muted` | `--color-text-import-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-import-sep` | `--color-text-import-sep` | `var(--dcfh-color-text-import-muted)` | `var(--dcfh-color-text-import-muted)` |
| `--dcfh-color-text-import-title` | `--color-text-import-title` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-markdown-code` | `--color-text-markdown-code` | `var(--dcfh-color-brand-logo-text)` | `var(--dcfh-color-brand-logo-text)` |
| `--dcfh-color-text-markdown-link` | `--color-text-markdown-link` | `var(--dcfh-color-brand-logo-text)` | `var(--dcfh-color-brand-logo-text)` |
| `--dcfh-color-text-markdown-link-hover` | `--color-text-markdown-link-hover` | `#295984` | `#88b8e5` |
| `--dcfh-color-text-muted` | `--color-text-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-passive` | `--color-text-passive` | `oklch(0.62 0 0)` | `var(--dcfh-chart-3)` |
| `--dcfh-color-text-primary` | `--color-text-primary` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-settings-input` | `--color-text-settings-input` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-settings-muted` | `--color-text-settings-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-settings-placeholder` | `--color-text-settings-placeholder` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-settings-row` | `--color-text-settings-row` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-settings-title` | `--color-text-settings-title` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-terminal` | `--color-text-terminal` | `#3d3d3d` | `#d6d6d6` |
| `--dcfh-color-text-terminal-dim` | `--color-text-terminal-dim` | `#757575` | `#8e8e8e` |
| `--dcfh-color-text-topbar` | `--color-text-topbar` | `var(--dcfh-foreground)` | `var(--dcfh-foreground)` |
| `--dcfh-color-text-topbar-muted` | `--color-text-topbar-muted` | `var(--dcfh-muted-foreground)` | `var(--dcfh-muted-foreground)` |
| `--dcfh-color-text-topbar-passive` | `--color-text-topbar-passive` | `var(--dcfh-color-text-passive)` | `var(--dcfh-chart-3)` |
| `--dcfh-color-warning` | `--color-warning` | `var(--dcfh-color-status-needs-you)` | `var(--dcfh-color-status-needs-you)` |
| `--dcfh-color-working` | `--color-working` | `var(--dcfh-color-status-working)` | `var(--dcfh-color-status-working)` |
| `--dcfh-destructive` | `--destructive` | `#9d0006` | `#fb4934` |
| `--dcfh-fg` | `--fg` | `var(--dcfh-color-text-primary)` | `var(--dcfh-color-text-primary)` |
| `--dcfh-fg-muted` | `--fg-muted` | `var(--dcfh-color-text-muted)` | `var(--dcfh-color-text-muted)` |
| `--dcfh-fg-passive` | `--fg-passive` | `var(--dcfh-color-text-passive)` | `var(--dcfh-color-text-passive)` |
| `--dcfh-foreground` | `--foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-green` | `--green` | `var(--dcfh-color-success)` | `var(--dcfh-color-success)` |
| `--dcfh-input` | `--input` | `oklch(0 0 0 / 4%)` | `oklch(1 0 0 / 4%)` |
| `--dcfh-interactive-active` | `--interactive-active` | `var(--dcfh-color-interactive-active)` | `var(--dcfh-color-interactive-active)` |
| `--dcfh-interactive-hover` | `--interactive-hover` | `var(--dcfh-color-interactive-hover)` | `var(--dcfh-color-interactive-hover)` |
| `--dcfh-muted` | `--muted` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` |
| `--dcfh-muted-foreground` | `--muted-foreground` | `oklch(0.48 0 0)` | `oklch(0.720 0.002 250)` |
| `--dcfh-orange` | `--orange` | `var(--dcfh-color-working)` | `var(--dcfh-color-working)` |
| `--dcfh-popover` | `--popover` | `oklch(1 0 0)` | `oklch(0.300 0.002 250)` |
| `--dcfh-popover-foreground` | `--popover-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-primary` | `--primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` |
| `--dcfh-primary-foreground` | `--primary-foreground` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` |
| `--dcfh-red` | `--red` | `var(--dcfh-color-danger)` | `var(--dcfh-color-danger)` |
| `--dcfh-ring` | `--ring` | `oklch(0.64 0 0)` | `oklch(0.620 0.002 250)` |
| `--dcfh-secondary` | `--secondary` | `oklch(0.955 0 0)` | `oklch(0.295 0.002 250)` |
| `--dcfh-secondary-foreground` | `--secondary-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-sidebar` | `--sidebar` | `oklch(0.968 0 0)` | `oklch(0.180 0.002 250)` |
| `--dcfh-sidebar-accent` | `--sidebar-accent` | `oklch(0.94 0 0)` | `oklch(0.295 0.002 250)` |
| `--dcfh-sidebar-accent-foreground` | `--sidebar-accent-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-sidebar-border` | `--sidebar-border` | `var(--dcfh-border)` | `var(--dcfh-border)` |
| `--dcfh-sidebar-foreground` | `--sidebar-foreground` | `oklch(0.18 0 0)` | `oklch(0.970 0.002 250)` |
| `--dcfh-sidebar-primary` | `--sidebar-primary` | `oklch(0.24 0 0)` | `oklch(0.900 0.002 250)` |
| `--dcfh-sidebar-primary-foreground` | `--sidebar-primary-foreground` | `oklch(0.97 0 0)` | `oklch(0.210 0.002 250)` |
| `--dcfh-sidebar-ring` | `--sidebar-ring` | `oklch(0.64 0 0)` | `oklch(0.62 0 0)` |
| `--dcfh-surface` | `--surface` | `var(--dcfh-color-bg-secondary)` | `var(--dcfh-color-bg-secondary)` |
| `--dcfh-term-bg` | `--term-bg` | `var(--dcfh-color-bg-terminal)` | `var(--dcfh-color-bg-terminal)` |
| `--dcfh-radius` | `--radius` | `0.625rem` | `0.625rem` |
| `--dcfh-radius-agents-sheet` | `--radius-agents-sheet` | `var(--dcfh-radius-center-panel)` | `var(--dcfh-radius-center-panel)` |
| `--dcfh-radius-center-panel` | `--radius-center-panel` | `calc(var(--dcfh-radius-window) - var(--dcfh-size-center-panel-inset-mac))` | `calc(var(--dcfh-radius-window) - var(--dcfh-size-center-panel-inset-mac))` |
| `--dcfh-radius-chat-composer` | `--radius-chat-composer` | `20px` | `20px` |
| `--dcfh-radius-command-item` | `--radius-command-item` | `6px` | `6px` |
| `--dcfh-radius-command-palette` | `--radius-command-palette` | `var(--dcfh-radius-panel)` | `var(--dcfh-radius-panel)` |
| `--dcfh-radius-full` | `--radius-full` | `999px` | `999px` |
| `--dcfh-radius-lg` | `--radius-lg` | `var(--dcfh-radius)` | `var(--dcfh-radius)` |
| `--dcfh-radius-md` | `--radius-md` | `calc(var(--dcfh-radius) * 0.8)` | `calc(var(--dcfh-radius) * 0.8)` |
| `--dcfh-radius-panel` | `--radius-panel` | `calc(var(--dcfh-radius) * 1.4)` | `calc(var(--dcfh-radius) * 1.4)` |
| `--dcfh-radius-settings-action` | `--radius-settings-action` | `16px` | `16px` |
| `--dcfh-radius-settings-dialog-lg` | `--radius-settings-dialog-lg` | `24px` | `24px` |
| `--dcfh-radius-settings-panel` | `--radius-settings-panel` | `var(--dcfh-radius-lg)` | `var(--dcfh-radius-lg)` |
| `--dcfh-radius-settings-row` | `--radius-settings-row` | `16px` | `16px` |
| `--dcfh-radius-sm` | `--radius-sm` | `calc(var(--dcfh-radius) * 0.6)` | `calc(var(--dcfh-radius) * 0.6)` |
| `--dcfh-radius-swatch` | `--radius-swatch` | `2px` | `2px` |
| `--dcfh-radius-topbar-control` | `--radius-topbar-control` | `7px` | `7px` |
| `--dcfh-radius-welcome-panel` | `--radius-welcome-panel` | `var(--dcfh-radius-center-panel)` | `var(--dcfh-radius-center-panel)` |
| `--dcfh-radius-window` | `--radius-window` | `18px` | `18px` |
| `--dcfh-radius-xs` | `--radius-xs` | `calc(var(--dcfh-radius) * 0.4)` | `calc(var(--dcfh-radius) * 0.4)` |
| `--dcfh-space-0_5` | `--space-0_5` | `2px` | `2px` |
| `--dcfh-space-0_75` | `--space-0_75` | `3px` | `3px` |
| `--dcfh-space-1` | `--space-1` | `4px` | `4px` |
| `--dcfh-space-1_25` | `--space-1_25` | `5px` | `5px` |
| `--dcfh-space-1_5` | `--space-1_5` | `6px` | `6px` |
| `--dcfh-space-1_75` | `--space-1_75` | `7px` | `7px` |
| `--dcfh-space-10` | `--space-10` | `40px` | `40px` |
| `--dcfh-space-2` | `--space-2` | `8px` | `8px` |
| `--dcfh-space-2_25` | `--space-2_25` | `9px` | `9px` |
| `--dcfh-space-2_5` | `--space-2_5` | `10px` | `10px` |
| `--dcfh-space-2_75` | `--space-2_75` | `11px` | `11px` |
| `--dcfh-space-3` | `--space-3` | `12px` | `12px` |
| `--dcfh-space-3_25` | `--space-3_25` | `13px` | `13px` |
| `--dcfh-space-3_5` | `--space-3_5` | `14px` | `14px` |
| `--dcfh-space-3_75` | `--space-3_75` | `15px` | `15px` |
| `--dcfh-space-4` | `--space-4` | `16px` | `16px` |
| `--dcfh-space-4_5` | `--space-4_5` | `18px` | `18px` |
| `--dcfh-space-5` | `--space-5` | `20px` | `20px` |
| `--dcfh-space-5_5` | `--space-5_5` | `22px` | `22px` |
| `--dcfh-space-6` | `--space-6` | `24px` | `24px` |
| `--dcfh-space-8` | `--space-8` | `32px` | `32px` |
| `--dcfh-font-family-base` | `--font-family-base` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` | `"Geist Variable", "Geist", ui-sans-serif, system-ui, sans-serif` |
| `--dcfh-font-family-mono` | `--font-family-mono` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` | `"Geist Mono Variable", "Geist Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMono Nerd Font", "FiraCode Nerd Font Mono", "FiraCode Nerd Font", "MesloLGS NF", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` |
| `--dcfh-font-mono` | `--font-mono` | `var(--dcfh-font-family-mono)` | `var(--dcfh-font-family-mono)` |
| `--dcfh-font-sans` | `--font-sans` | `var(--dcfh-font-family-base)` | `var(--dcfh-font-family-base)` |
| `--dcfh-font-size-2xs` | `--font-size-2xs` | `10.5px` | `10.5px` |
| `--dcfh-font-size-base` | `--font-size-base` | `13px` | `13px` |
| `--dcfh-font-size-brand` | `--font-size-brand` | `16px` | `16px` |
| `--dcfh-font-size-caption` | `--font-size-caption` | `11px` | `11px` |
| `--dcfh-font-size-command-input` | `--font-size-command-input` | `16px` | `16px` |
| `--dcfh-font-size-heading` | `--font-size-heading` | `21px` | `21px` |
| `--dcfh-font-size-heading-lg` | `--font-size-heading-lg` | `22px` | `22px` |
| `--dcfh-font-size-heading-sm` | `--font-size-heading-sm` | `17px` | `17px` |
| `--dcfh-font-size-md` | `--font-size-md` | `14px` | `14px` |
| `--dcfh-font-size-md-sm` | `--font-size-md-sm` | `12.5px` | `12.5px` |
| `--dcfh-font-size-nano` | `--font-size-nano` | `8px` | `8px` |
| `--dcfh-font-size-settings-title` | `--font-size-settings-title` | `28px` | `28px` |
| `--dcfh-font-size-sm` | `--font-size-sm` | `12px` | `12px` |
| `--dcfh-font-size-sm-md` | `--font-size-sm-md` | `11.5px` | `11.5px` |
| `--dcfh-font-size-subtitle` | `--font-size-subtitle` | `15px` | `15px` |
| `--dcfh-font-size-xs` | `--font-size-xs` | `10px` | `10px` |
| `--dcfh-font-weight-medium` | `--font-weight-medium` | `500` | `500` |
| `--dcfh-font-weight-semibold` | `--font-weight-semibold` | `600` | `600` |
| `--dcfh-leading-command-item` | `--leading-command-item` | `22px` | `22px` |
| `--dcfh-leading-settings-mobile-hint` | `--leading-settings-mobile-hint` | `14px` | `14px` |
| `--dcfh-leading-settings-mobile-title` | `--leading-settings-mobile-title` | `22px` | `22px` |
| `--dcfh-leading-settings-mobile-warning` | `--leading-settings-mobile-warning` | `15px` | `15px` |
| `--dcfh-line-height-body-md` | `--line-height-body-md` | `1.55` | `1.55` |
| `--dcfh-line-height-loose` | `--line-height-loose` | `1.7` | `1.7` |
| `--dcfh-line-height-normal` | `--line-height-normal` | `1.5` | `1.5` |
| `--dcfh-line-height-relaxed` | `--line-height-relaxed` | `1.6` | `1.6` |
| `--dcfh-line-height-row` | `--line-height-row` | `1.25rem` | `1.25rem` |
| `--dcfh-line-height-snug` | `--line-height-snug` | `1.42` | `1.42` |
| `--dcfh-tracking-settings-mono` | `--tracking-settings-mono` | `0.08em` | `0.08em` |
| `--dcfh-tracking-settings-section` | `--tracking-settings-section` | `0.06em` | `0.06em` |
| `--dcfh-tracking-settings-title` | `--tracking-settings-title` | `-0.015em` | `-0.015em` |
| `--dcfh-tracking-tight` | `--tracking-tight` | `-0.01em` | `-0.01em` |
| `--dcfh-tracking-tight-lg` | `--tracking-tight-lg` | `-0.015em` | `-0.015em` |
| `--dcfh-tracking-tight-xl` | `--tracking-tight-xl` | `-0.025em` | `-0.025em` |
| `--dcfh-tracking-wide` | `--tracking-wide` | `0.06em` | `0.06em` |
| `--dcfh-tracking-wide-lg` | `--tracking-wide-lg` | `0.09em` | `0.09em` |
| `--dcfh-tracking-wide-md` | `--tracking-wide-md` | `0.08em` | `0.08em` |
| `--dcfh-tracking-wide-sm` | `--tracking-wide-sm` | `0.05em` | `0.05em` |
| `--dcfh-tracking-wide-xl` | `--tracking-wide-xl` | `0.12em` | `0.12em` |
| `--dcfh-tracking-wide-xs` | `--tracking-wide-xs` | `0.04em` | `0.04em` |
| `--dcfh-blur-overlay` | `--blur-overlay` | `1px` | `1px` |
| `--dcfh-blur-overlay-glass` | `--blur-overlay-glass` | `28px` | `28px` |
| `--dcfh-elevation-lg` | `--elevation-lg` | `0 16px 48px color-mix(in oklch, var(--dcfh-foreground) 16%, transparent)` | `0 8px 40px color-mix(in oklch, var(--dcfh-background) 55%, transparent)` |
| `--dcfh-elevation-md` | `--elevation-md` | `0 1px 0 color-mix(in oklch, var(--dcfh-foreground) 3%, transparent), 0 12px 30px color-mix(in oklch, var(--dcfh-foreground) 10%, transparent)` | `0 1px 0 color-mix(in oklch, var(--dcfh-background) 40%, transparent), 0 12px 32px color-mix(in oklch, var(--dcfh-background) 50%, transparent)` |
| `--dcfh-elevation-sm` | `--elevation-sm` | `0 1px 0 color-mix(in oklch, var(--dcfh-foreground) 6%, transparent)` | `0 1px 0 color-mix(in oklch, var(--dcfh-background) 35%, transparent)` |
| `--dcfh-elevation-xl` | `--elevation-xl` | `0 1px 0 color-mix(in oklch, var(--dcfh-foreground) 3%, transparent), 0 20px 50px color-mix(in oklch, var(--dcfh-foreground) 14%, transparent)` | `0 1px 0 color-mix(in oklch, var(--dcfh-background) 40%, transparent), 0 20px 50px color-mix(in oklch, var(--dcfh-background) 55%, transparent)` |
| `--dcfh-shadow-command-palette` | `--shadow-command-palette` | `var(--dcfh-shadow-popover)` | `var(--dcfh-shadow-popover)` |
| `--dcfh-shadow-control-inset` | `--shadow-control-inset` | `inset 0 1px 0 oklch(100% 0 0 / 12%), inset 0 -1px 0 oklch(0% 0 0 / 8%), 0 1px 3px oklch(0% 0 0 / 1%)` | `inset 0 1px 0 oklch(100% 0 0 / 12%), inset 0 -1px 0 oklch(0% 0 0 / 8%), 0 1px 3px oklch(0% 0 0 / 1%)` |
| `--dcfh-shadow-import-modal` | `--shadow-import-modal` | `var(--dcfh-shadow-popover)` | `var(--dcfh-shadow-popover)` |
| `--dcfh-shadow-popover` | `--shadow-popover` | `0 4px 12px -4px color-mix(in oklch, var(--dcfh-foreground) 5%, transparent)` | `0 4px 12px -4px oklch(0 0 0 / 14%)` |
| `--dcfh-shadow-settings-dialog` | `--shadow-settings-dialog` | `var(--dcfh-shadow-popover)` | `var(--dcfh-shadow-popover)` |
| `--dcfh-shadow-settings-qr` | `--shadow-settings-qr` | `var(--dcfh-elevation-md)` | `var(--dcfh-elevation-md)` |
| `--dcfh-animate-modal-in` | `--animate-modal-in` | `modal-in 120ms var(--dcfh-ease-out)` | `modal-in 120ms var(--dcfh-ease-out)` |
| `--dcfh-animate-modal-out` | `--animate-modal-out` | `modal-out 70ms cubic-bezier(0.4, 0, 1, 1)` | `modal-out 70ms cubic-bezier(0.4, 0, 1, 1)` |
| `--dcfh-animate-overlay-in` | `--animate-overlay-in` | `overlay-in 80ms var(--dcfh-ease-out)` | `overlay-in 80ms var(--dcfh-ease-out)` |
| `--dcfh-animate-overlay-out` | `--animate-overlay-out` | `overlay-out 60ms ease-in` | `overlay-out 60ms ease-in` |
| `--dcfh-animate-popover-in` | `--animate-popover-in` | `popover-in 150ms var(--dcfh-ease-out)` | `popover-in 150ms var(--dcfh-ease-out)` |
| `--dcfh-animate-popover-out` | `--animate-popover-out` | `popover-out 100ms cubic-bezier(0.4, 0, 1, 1)` | `popover-out 100ms cubic-bezier(0.4, 0, 1, 1)` |
| `--dcfh-animate-status-pulse` | `--animate-status-pulse` | `status-pulse 1.8s ease-in-out infinite` | `status-pulse 1.8s ease-in-out infinite` |
| `--dcfh-duration-fast` | `--duration-fast` | `120ms` | `120ms` |
| `--dcfh-duration-normal` | `--duration-normal` | `150ms` | `150ms` |
| `--dcfh-ease-in-out` | `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | `cubic-bezier(0.77, 0, 0.175, 1)` |
| `--dcfh-ease-out` | `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | `cubic-bezier(0.23, 1, 0.32, 1)` |
| `--dcfh-scale-press` | `--scale-press` | `0.97` | `0.97` |
| `--dcfh-breakpoint-inspector-compact` | `--breakpoint-inspector-compact` | `300px` | `300px` |
| `--dcfh-breakpoint-layout-narrow` | `--breakpoint-layout-narrow` | `680px` | `680px` |
| `--dcfh-gap-topbar-control` | `--gap-topbar-control` | `var(--dcfh-space-1)` | `var(--dcfh-space-1)` |
| `--dcfh-opacity-control-disabled` | `--opacity-control-disabled` | `0.35` | `0.35` |
| `--dcfh-ring-width-focus` | `--ring-width-focus` | `3px` | `3px` |
| `--dcfh-size-agent-shell-tab-max` | `--size-agent-shell-tab-max` | `192px` | `192px` |
| `--dcfh-size-board-empty` | `--size-board-empty` | `460px` | `460px` |
| `--dcfh-size-branch-chip` | `--size-branch-chip` | `13rem` | `13rem` |
| `--dcfh-size-browser-min` | `--size-browser-min` | `320px` | `320px` |
| `--dcfh-size-browser-url` | `--size-browser-url` | `29px` | `29px` |
| `--dcfh-size-center-panel-bottom-inset` | `--size-center-panel-bottom-inset` | `14px` | `14px` |
| `--dcfh-size-center-panel-inline-inset` | `--size-center-panel-inline-inset` | `16px` | `16px` |
| `--dcfh-size-center-panel-inset` | `--size-center-panel-inset` | `24px` | `24px` |
| `--dcfh-size-center-panel-inset-mac` | `--size-center-panel-inset-mac` | `6px` | `6px` |
| `--dcfh-size-command-item-inset` | `--size-command-item-inset` | `6px` | `6px` |
| `--dcfh-size-command-item-pad-l` | `--size-command-item-pad-l` | `14px` | `14px` |
| `--dcfh-size-command-pad-x` | `--size-command-pad-x` | `16px` | `16px` |
| `--dcfh-size-command-palette` | `--size-command-palette` | `720px` | `720px` |
| `--dcfh-size-command-palette-list-max` | `--size-command-palette-list-max` | `420px` | `420px` |
| `--dcfh-size-command-palette-list-vh` | `--size-command-palette-list-vh` | `50vh` | `50vh` |
| `--dcfh-size-command-palette-top` | `--size-command-palette-top` | `14vh` | `14vh` |
| `--dcfh-size-command-subtitle-max` | `--size-command-subtitle-max` | `45%` | `45%` |
| `--dcfh-size-composer-prompt-min` | `--size-composer-prompt-min` | `112px` | `112px` |
| `--dcfh-size-composer-start-button` | `--size-composer-start-button` | `7.25rem` | `7.25rem` |
| `--dcfh-size-composer-toolbar-height` | `--size-composer-toolbar-height` | `var(--dcfh-size-control-form)` | `var(--dcfh-size-control-form)` |
| `--dcfh-size-content-max` | `--size-content-max` | `320px` | `320px` |
| `--dcfh-size-control-board` | `--size-control-board` | `36px` | `36px` |
| `--dcfh-size-control-board-sm` | `--size-control-board-sm` | `30px` | `30px` |
| `--dcfh-size-control-form` | `--size-control-form` | `32px` | `32px` |
| `--dcfh-size-control-lg` | `--size-control-lg` | `34px` | `34px` |
| `--dcfh-size-control-md` | `--size-control-md` | `28px` | `28px` |
| `--dcfh-size-control-sm` | `--size-control-sm` | `24px` | `24px` |
| `--dcfh-size-control-xl` | `--size-control-xl` | `38px` | `38px` |
| `--dcfh-size-control-xs` | `--size-control-xs` | `20px` | `20px` |
| `--dcfh-size-daemon-failure-details-max` | `--size-daemon-failure-details-max` | `10rem` | `10rem` |
| `--dcfh-size-daemon-failure-toast` | `--size-daemon-failure-toast` | `22rem` | `22rem` |
| `--dcfh-size-dialog-lg` | `--size-dialog-lg` | `440px` | `440px` |
| `--dcfh-size-dialog-md` | `--size-dialog-md` | `420px` | `420px` |
| `--dcfh-size-dialog-orchestrator` | `--size-dialog-orchestrator` | `460px` | `460px` |
| `--dcfh-size-dialog-xl` | `--size-dialog-xl` | `560px` | `560px` |
| `--dcfh-size-dot-sm` | `--size-dot-sm` | `7px` | `7px` |
| `--dcfh-size-empty-offset-y` | `--size-empty-offset-y` | `5vh` | `5vh` |
| `--dcfh-size-flex-min` | `--size-flex-min` | `0px` | `0px` |
| `--dcfh-size-font-size-label` | `--size-font-size-label` | `44px` | `44px` |
| `--dcfh-size-hairline` | `--size-hairline` | `1px` | `1px` |
| `--dcfh-size-icon-2xs` | `--size-icon-2xs` | `12px` | `12px` |
| `--dcfh-size-icon-base` | `--size-icon-base` | `16px` | `16px` |
| `--dcfh-size-icon-lg` | `--size-icon-lg` | `15px` | `15px` |
| `--dcfh-size-icon-md` | `--size-icon-md` | `14px` | `14px` |
| `--dcfh-size-icon-sm` | `--size-icon-sm` | `13px` | `13px` |
| `--dcfh-size-icon-xl` | `--size-icon-xl` | `18px` | `18px` |
| `--dcfh-size-icon-xs` | `--size-icon-xs` | `9px` | `9px` |
| `--dcfh-size-import-dialog-padding` | `--size-import-dialog-padding` | `var(--dcfh-size-modal-padding)` | `var(--dcfh-size-modal-padding)` |
| `--dcfh-size-import-folder-dialog` | `--size-import-folder-dialog` | `640px` | `640px` |
| `--dcfh-size-import-modal-max` | `--size-import-modal-max` | `896px` | `896px` |
| `--dcfh-size-import-modal-padding` | `--size-import-modal-padding` | `var(--dcfh-space-8)` | `var(--dcfh-space-8)` |
| `--dcfh-size-import-mode-card-min` | `--size-import-mode-card-min` | `252px` | `252px` |
| `--dcfh-size-import-mode-card-min-sm` | `--size-import-mode-card-min-sm` | `292px` | `292px` |
| `--dcfh-size-import-mode-illustration` | `--size-import-mode-illustration` | `178px` | `178px` |
| `--dcfh-size-inspector-min` | `--size-inspector-min` | `280px` | `280px` |
| `--dcfh-size-inspector-status-chip-max` | `--size-inspector-status-chip-max` | `58%` | `58%` |
| `--dcfh-size-inspector-tabs` | `--size-inspector-tabs` | `var(--dcfh-size-topbar-secondary)` | `var(--dcfh-size-topbar-secondary)` |
| `--dcfh-size-kanban-glow` | `--size-kanban-glow` | `130px` | `130px` |
| `--dcfh-size-kv-label` | `--size-kv-label` | `74px` | `74px` |
| `--dcfh-size-mac-panel-header-bottom` | `--size-mac-panel-header-bottom` | `calc(var(--dcfh-size-traffic-light-clearance) - var(--dcfh-size-center-panel-inset-mac) - 1px)` | `calc(var(--dcfh-size-traffic-light-clearance) - var(--dcfh-size-center-panel-inset-mac) - 1px)` |
| `--dcfh-size-modal-padding` | `--size-modal-padding` | `var(--dcfh-space-6)` | `var(--dcfh-space-6)` |
| `--dcfh-size-notification-icon` | `--size-notification-icon` | `26px` | `26px` |
| `--dcfh-size-notification-max-height` | `--size-notification-max-height` | `420px` | `420px` |
| `--dcfh-size-notification-width` | `--size-notification-width` | `460px` | `460px` |
| `--dcfh-size-pr-col-number` | `--size-pr-col-number` | `64px` | `64px` |
| `--dcfh-size-pr-col-state` | `--size-pr-col-state` | `96px` | `96px` |
| `--dcfh-size-pr-table-actions` | `--size-pr-table-actions` | `220px` | `220px` |
| `--dcfh-size-preview-content` | `--size-preview-content` | `400px` | `400px` |
| `--dcfh-size-preview-max` | `--size-preview-max` | `760px` | `760px` |
| `--dcfh-size-resize-handle` | `--size-resize-handle` | `12px` | `12px` |
| `--dcfh-size-resize-handle-offset` | `--size-resize-handle-offset` | `6px` | `6px` |
| `--dcfh-size-row-md` | `--size-row-md` | `52px` | `52px` |
| `--dcfh-size-select-menu-max` | `--size-select-menu-max` | `320px` | `320px` |
| `--dcfh-size-session-pane-tab-max` | `--size-session-pane-tab-max` | `112px` | `112px` |
| `--dcfh-size-session-tab-max` | `--size-session-tab-max` | `260px` | `260px` |
| `--dcfh-size-session-topbar` | `--size-session-topbar` | `calc(var(--dcfh-size-inspector-tabs) + (2 * var(--dcfh-space-1)))` | `calc(var(--dcfh-size-inspector-tabs) + (2 * var(--dcfh-space-1)))` |
| `--dcfh-size-settings-action-height` | `--size-settings-action-height` | `38px` | `38px` |
| `--dcfh-size-settings-agent-menu-min-width` | `--size-settings-agent-menu-min-width` | `20rem` | `20rem` |
| `--dcfh-size-settings-dialog` | `--size-settings-dialog` | `575px` | `575px` |
| `--dcfh-size-settings-dialog-height` | `--size-settings-dialog-height` | `680px` | `680px` |
| `--dcfh-size-settings-dialog-max-h` | `--size-settings-dialog-max-h` | `680px` | `680px` |
| `--dcfh-size-settings-dialog-wide` | `--size-settings-dialog-wide` | `920px` | `920px` |
| `--dcfh-size-settings-inline-input-height` | `--size-settings-inline-input-height` | `28px` | `28px` |
| `--dcfh-size-settings-inline-input-max` | `--size-settings-inline-input-max` | `12rem` | `12rem` |
| `--dcfh-size-settings-inline-input-max-percent` | `--size-settings-inline-input-max-percent` | `42%` | `42%` |
| `--dcfh-size-settings-inline-input-min` | `--size-settings-inline-input-min` | `3.5rem` | `3.5rem` |
| `--dcfh-size-settings-menu-min-width` | `--size-settings-menu-min-width` | `9rem` | `9rem` |
| `--dcfh-size-settings-menu-width` | `--size-settings-menu-width` | `20rem` | `20rem` |
| `--dcfh-size-settings-mobile-desc` | `--size-settings-mobile-desc` | `420px` | `420px` |
| `--dcfh-size-settings-mobile-details-pad-x` | `--size-settings-mobile-details-pad-x` | `19px` | `19px` |
| `--dcfh-size-settings-mobile-dialog` | `--size-settings-mobile-dialog` | `550px` | `550px` |
| `--dcfh-size-settings-mobile-dialog-pad-x` | `--size-settings-mobile-dialog-pad-x` | `24px` | `24px` |
| `--dcfh-size-settings-mobile-label` | `--size-settings-mobile-label` | `55px` | `55px` |
| `--dcfh-size-settings-mobile-qr` | `--size-settings-mobile-qr` | `220px` | `220px` |
| `--dcfh-size-settings-mobile-qr-code` | `--size-settings-mobile-qr-code` | `204px` | `204px` |
| `--dcfh-size-settings-mobile-regen-width` | `--size-settings-mobile-regen-width` | `179px` | `179px` |
| `--dcfh-size-settings-mobile-switch-h` | `--size-settings-mobile-switch-h` | `26px` | `26px` |
| `--dcfh-size-settings-mobile-switch-travel` | `--size-settings-mobile-switch-travel` | `18px` | `18px` |
| `--dcfh-size-settings-mobile-switch-w` | `--size-settings-mobile-switch-w` | `42px` | `42px` |
| `--dcfh-size-settings-mobile-warning` | `--size-settings-mobile-warning` | `400px` | `400px` |
| `--dcfh-size-settings-row` | `--size-settings-row` | `52px` | `52px` |
| `--dcfh-size-settings-row-icon-gap` | `--size-settings-row-icon-gap` | `12px` | `12px` |
| `--dcfh-size-settings-row-padding` | `--size-settings-row-padding` | `16px` | `16px` |
| `--dcfh-size-settings-row-value-max` | `--size-settings-row-value-max` | `20rem` | `20rem` |
| `--dcfh-size-settings-row-value-max-percent` | `--size-settings-row-value-max-percent` | `55%` | `55%` |
| `--dcfh-size-settings-section-gap` | `--size-settings-section-gap` | `40px` | `40px` |
| `--dcfh-size-settings-section-inner-gap` | `--size-settings-section-inner-gap` | `12px` | `12px` |
| `--dcfh-size-shell-tab-max` | `--size-shell-tab-max` | `180px` | `180px` |
| `--dcfh-size-shell-tab-min` | `--size-shell-tab-min` | `144px` | `144px` |
| `--dcfh-size-shell-topbar` | `--size-shell-topbar` | `56px` | `56px` |
| `--dcfh-size-sidebar-default` | `--size-sidebar-default` | `240px` | `240px` |
| `--dcfh-size-sidebar-icon` | `--size-sidebar-icon` | `48px` | `48px` |
| `--dcfh-size-sidebar-mobile` | `--size-sidebar-mobile` | `288px` | `288px` |
| `--dcfh-size-sidebar-project-actions` | `--size-sidebar-project-actions` | `58px` | `58px` |
| `--dcfh-size-sidebar-project-actions-pinned` | `--size-sidebar-project-actions-pinned` | `84px` | `84px` |
| `--dcfh-size-swatch` | `--size-swatch` | `8px` | `8px` |
| `--dcfh-size-table-head` | `--size-table-head` | `var(--dcfh-space-10)` | `var(--dcfh-space-10)` |
| `--dcfh-size-textarea-min` | `--size-textarea-min` | `112px` | `112px` |
| `--dcfh-size-titlebar-cluster-left` | `--size-titlebar-cluster-left` | `calc(84px / var(--ao-window-zoom, 1))` | `calc(84px / var(--ao-window-zoom, 1))` |
| `--dcfh-size-titlebar-cluster-left-linux` | `--size-titlebar-cluster-left-linux` | `6px` | `6px` |
| `--dcfh-size-titlebar-cluster-left-linux-panel` | `--size-titlebar-cluster-left-linux-panel` | `calc(var(--dcfh-size-center-panel-inline-inset) + 10px)` | `calc(var(--dcfh-size-center-panel-inline-inset) + 10px)` |
| `--dcfh-size-titlebar-cluster-width` | `--size-titlebar-cluster-width` | `calc(3 * var(--dcfh-size-control-md) + 2 * 4px)` | `calc(3 * var(--dcfh-size-control-md) + 2 * 4px)` |
| `--dcfh-size-titlebar-content-gap` | `--size-titlebar-content-gap` | `12px` | `12px` |
| `--dcfh-size-titlebar-content-offset` | `--size-titlebar-content-offset` | `calc( var(--dcfh-size-titlebar-cluster-left) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` | `calc( var(--dcfh-size-titlebar-cluster-left) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` |
| `--dcfh-size-titlebar-content-offset-linux` | `--size-titlebar-content-offset-linux` | `calc( var(--dcfh-size-titlebar-cluster-left-linux-panel) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` | `calc( var(--dcfh-size-titlebar-cluster-left-linux-panel) + var(--dcfh-size-titlebar-cluster-width) + var(--dcfh-size-titlebar-content-gap) )` |
| `--dcfh-size-titlebar-content-offset-mac-panel` | `--size-titlebar-content-offset-mac-panel` | `calc( var(--dcfh-size-titlebar-content-offset) - var(--dcfh-size-center-panel-inset-mac) - 1px )` | `calc( var(--dcfh-size-titlebar-content-offset) - var(--dcfh-size-center-panel-inset-mac) - 1px )` |
| `--dcfh-size-toolbar` | `--size-toolbar` | `var(--dcfh-size-topbar-primary)` | `var(--dcfh-size-topbar-primary)` |
| `--dcfh-size-topbar-content` | `--size-topbar-content` | `calc(var(--dcfh-size-toolbar) - 1px)` | `calc(var(--dcfh-size-toolbar) - 1px)` |
| `--dcfh-size-topbar-context-max` | `--size-topbar-context-max` | `32rem` | `32rem` |
| `--dcfh-size-topbar-control` | `--size-topbar-control` | `28px` | `28px` |
| `--dcfh-size-topbar-primary` | `--size-topbar-primary` | `36px` | `36px` |
| `--dcfh-size-topbar-secondary` | `--size-topbar-secondary` | `36px` | `36px` |
| `--dcfh-size-traffic-light-clearance` | `--size-traffic-light-clearance` | `calc(var(--dcfh-size-toolbar) + 2 * (var(--dcfh-size-center-panel-inset-mac) + 1px))` | `calc(var(--dcfh-size-toolbar) + 2 * (var(--dcfh-size-center-panel-inset-mac) + 1px))` |
| `--dcfh-size-traffic-light-clearance-fullscreen` | `--size-traffic-light-clearance-fullscreen` | `var(--dcfh-size-toolbar)` | `var(--dcfh-size-toolbar)` |
| `--dcfh-size-window-titlebar` | `--size-window-titlebar` | `36px` | `36px` |
| `--dcfh-space-topbar-group` | `--space-topbar-group` | `4px` | `4px` |
| `--dcfh-space-topbar-x` | `--space-topbar-x` | `10px` | `10px` |
| `--dcfh-space-topbar-zone` | `--space-topbar-zone` | `10px` | `10px` |
| `--dcfh-z-chrome` | `--z-chrome` | `10` | `10` |
| `--dcfh-z-overlay` | `--z-overlay` | `50` | `50` |
| `--dcfh-z-sidebar-preview` | `--z-sidebar-preview` | `15` | `15` |
| `--dcfh-z-titlebar` | `--z-titlebar` | `20` | `20` |

## Other palettes

Named palettes in the user-suggestion theme layer (each has dark and light roles derived for each palette): `orchestrate` (default — owns the values in this file), `vercel`, `github`, `one`, `catppuccin`, `tokyo-night`, `dracula`, `nord`, `gruvbox`, `rose-pine`, `solarized`, `kanagawa`, `vscode`, `monokai`, `material`, `ayu`, `night-owl`, `everforest`, `vitesse`, `flexoki`. Separate palettes, not part of the app theme catalog: docs site (dark-only green-tinted system) and browser-extension pages.

## Tokens skipped

- **`@theme inline` bridge aliases** in the user-suggestion theme layer (227 entries: `--color-*` utility bridges, `--text-*`, `--radius-*`, `--spacing-*`, `--shadow-*`, `--font-*`, `--tracking-*`, `--leading-*`, `--size-*`, `--breakpoint-*`, `--z-index-*`, `--ring-width-focus` and `--font-sans`/`--font-mono`) — Tailwind theme mapping, not independent tokens; the tokens they point to are included. The 10 motion entries whose values are defined there (`--ease-out`, `--ease-in-out`, `--scale-press`, `--animate-*`) are included.
- **Component-local state variables** — `--button-face`, `--button-edge` (button); `--switch-color`, `--switch-face`, `--switch-thumb` (switch); `--document-canvas`, `--ao-file-canvas` (artifact document); scoped layout/onboarding/PDF/floating-topbar overrides — not visual design tokens.
- **Third-party integration variables** — `--diffs-*` (`.ao-pierre-surface`, Pierre diffs) and `--fontStack-*`, `--fgColor-*`, `--bgColor-*`, `--borderColor-*`, `--focus-outlineColor` (GitHub markdown renderer); they only map external library names onto the tokens included here.
- **Hardcoded highlight colours** — literals on `::highlight()` pseudo-elements, no custom property.
- **Platform-specific overrides** — `:root[data-ao-platform="darwin"]` font family swap (macOS desktop only); `--ao-window-zoom` stays referenced inside `--dcfh-size-titlebar-cluster-left` as an external runtime variable set by the Electron window, not a token.
- **Other palettes** — docs site (70 tokens) and browser extension; `--tw-prose-*` is Tailwind Typography docs-site configuration.

## Overlaps with `variables.css`

No exact `--dcfh-*` name overlaps exist (0 matches); the files are never merged. Related concepts with different names:

| `tokens.css` | `variables.css` (referenced/declared) | note |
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
