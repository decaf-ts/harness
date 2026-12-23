---
author: claude-code/claude-opus-5-6
session: 06a19732-d24c-43c8-a0a0-a80c299df5b8
date: 2026-12-23
---

# Trim the harness CSS variables and unify the brand colours

Asked by the owner on 2026-12-23. Done the same day: the base font size, the three brand colours filled by every theme, the
tokens with no reader (540 to 138) and the lines of `variables.css` that repeated the library. The numbers below are those
of the analysis, before that work.

Still open, each needs the owner's word: the grey focus colour (joins the brand one or stays), the six large names (`fg`,
`fg-muted`, `color-border`, `interactive-hover`, `bg-2`, `bg`), and the text inside the fields of the library, which does
not follow the font size.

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

## What for-angular already covers

`src/ui/harness/styles/variables.css` sets 329 names, compared with the installed package
(`node_modules/@decaf-ts/for-angular`, assets and compiled code):

| Names in `variables.css` | Count | Suggested end |
|:--|--:|:--|
| Defined by the library, set to the same value | at least 34 | delete the line |
| Defined by the library, set to another value | up to 133 (106 are colours) | keep only a wanted difference |
| Not defined by the library, but read by it | 85 | keep |
| Neither defined nor read by the library | 77, of which 47 have no reader found here | delete the 47, review the rest |

The comparison is by text, so equal values written differently fall in the second row: the font sizes below are such a
case.

## Base font size

Settings > General > Theme > Font size must change the text of the whole application (owner, 2026-12-23). Today it changes
only the conversation. It is the base font size of the theme, so it must override the variable of the library:
`--dcf-font-size` (`0.875rem`, 14 px, the default of the field), in `assets/theme/variables.scss`. The library derives
its text scale from it, and says there that this is the variable to override on `:root`.

It has no effect today because `variables.css` (lines 419 to 430) fixes the scale again. Those lines bring nothing: at
14 px the values are the same.

| Name | Library | At 14 px | Harness |
|:--|:--|--:|--:|
| `--text-xs` | base - 0.125rem | 12 px | 12 px |
| `--text-sm` | base | 14 px | 14 px |
| `--text-base` | base + 0.125rem | 16 px | 16 px |
| `--text-lg` | base + 0.1875rem | 17 px | 17 px |
| `--text-xl` | base + 0.4375rem | 21 px | 21 px |

Deleting those five overrides and setting `--dcf-font-size` from the preference makes the 666 uses of the `text-xs` to
`text-lg` utilities follow. What does not follow is text with a fixed size in the class: about 330 uses, most of them
`text-[11px]` (108), `text-[13px]` (55), `text-[10px]` (38), `text-[10.5px]` (36) and `text-[11.5px]` (30). On touch
screens the library sets the base to 1rem: the preference must not undo that.

The owner's view: the variables of for-angular already cover this, and the harness should not add its own on top.

## Where to start

1. Base font size: the smallest step and the one the owner is waiting for.
2. Brand colours: `tokens.css` lines 199 to 203, 947 and 948, their uses, and `paletteTokens` in
   `theme-palette.service.ts` (line 95), the only place that says which colour of a theme each token takes.
3. The 328 with no use, confirmed one by one.
4. The names of `variables.css` that the library covers, then the six large names, one area at a time: grey replaces grey, so the owner has to look at the screens.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes
it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
