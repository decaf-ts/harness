---
author: claude-code/claude-opus-5-6
session: 06a19732-d24c-43c8-a0a0-a80c299df5b8
date: 2026-12-23
---

# Trim the harness CSS variables and unify the brand colours

Analysis only, asked by the owner on 2026-12-23. No CSS was changed. Do not start without the owner's word.

## What is missing

The harness follows the decaf kit, but `src/ui/harness/styles/tokens.css` holds 553 `--dcf-harness-*` variables. They
were copied from the "orchestrate" palette (header of that file), not from decaf.

| Group | Count | Suggested end |
|:--|--:|:--|
| No use found | 328 | delete |
| Read only by `variables.css`, which maps them to other names | 92 | keep only what the library really reads |
| Read only by another token or by the theme palettes | 48 | review with the ones above |
| Used in components, and already mapped to another name in `variables.css` | 26 | use the decaf name |
| Used in components, with no such mapping | 59 | see below |

- The last group appears about 1,920 times. Six names make about 1,490 of them: `fg` (425), `fg-muted` (390),
  `color-border` (279), `interactive-hover` (179), `bg-2` (109) and `bg` (104). They are text, border and background,
  which the Tailwind `gray-*` scale covers; `grayScale` in `src/ui/harness/theme/theme-palette.service.ts` already changes
  that scale with the theme.
- Of the 125 names that `variables.css` fills straight from a harness token, 34 were found in the two library files
  checked (`src/tailwind.theme.css`, `src/assets/theme/variables.scss` of for-angular). The other 91 were not looked for
  elsewhere in the library.

Method: text search in `src` and `plugins` (`.ts`, `.html`, `.css`, `.scss`; no specs, no build output). A name built at
run time, or used only in tests, is not seen: confirm each one before deleting it.

## Brand colours

- `--dcf-harness-color-brand-logo` (`#338ad3`, blue) is the colour of the logo and also the focus ring or outline of the
  chat, model selector, right panel, Git, Providers, Browser and Open with. The palette has no such blue.
- `--dcf-harness-color-context-ring` (`#9c67d2`, the purple the owner took from the brand) is used only by the context
  meter, and no theme replaces it: it stays the same when the theme changes.
- A second focus colour exists, the grey `--dcf-harness-alias-border-focus`, with 164 uses.

The owner wants these loose colours unified under three names that are specific to the harness, documented as such, and
replaced by the theme when it changes. The names were left to the agent; the ones proposed are
`--dcf-harness-color-brand-primary` (the purple), `-secondary` (the blue) and `-tertiary` (the readable blue: `#2f6da4`
light, `#66a4de` dark). The decaf `primary`, `secondary` and `tertiary` do not change.

Open: whether the grey focus stays or joins the brand one. The owner was asked and gave no decision.

## Where to start

1. Brand colours: `tokens.css` lines 199 to 203, 947 and 948, their uses, and `paletteTokens` in
   `theme-palette.service.ts` (line 95), the only place that says which colour of a theme each token takes.
2. The 328 with no use, confirmed one by one.
3. The six large names, one area at a time: grey replaces grey, so the owner has to look at the screens.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes
it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
