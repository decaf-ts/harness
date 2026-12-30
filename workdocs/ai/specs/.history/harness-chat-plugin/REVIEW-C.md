# Review C - harness chat plugin, batch C (S4; C18-C24; first note of REVIEW-B)

**APPROVED**

Range: `git diff -M ce876f92..a5b92432`, at head `a5b92432`, clean tree before this file. No refusing finding. No sensitive data found in the added lines.
The look was not seen in a browser: the owner checks it.

## Runs

| Run | Result | Against the baseline |
| --- | --- | --- |
| `tsc` x3 (`./node_modules/.bin`) | exit 0 | same |
| `eslint` of the `Build:` line, with `plugins/chat` | 0 errors, 1 warning (`src/ui/gen-ui/schedule-data.ts`) | same |
| `npm run test:frontend` | 299 files (2 failed), 3931 tests (4 failed) | exactly the 4 baseline tests |
| jest `structure\|frontend\|ui` | 72 suites (1 failed), 501 tests (1 failed) | the baseline one (`usage plugin structure > C48`) |
| `compile-global-styles.mjs` | used for the cascade below | - |

The live suite was not run: no check of C18-C24 names it.

## Look, from the compiled CSS and the library templates

| Surface | Background light / dark | Border | Radius | Text | Height |
| --- | --- | --- | --- | --- | --- |
| Card (tool and skill) | `bg-1`: `oklch(1 0 0)` / `oklch(0.25 0.002 250)` | 1px `color-border`: black 8% / white 7% | `rounded-xl` | `fg`: `#121212` / `#f4f5f6` | auto (content) |
| Chip (skill name) | `bg-2`: `oklch(0.955 0 0)` / `oklch(0.295 0.002 250)` | none | `rounded-lg` | `fg`, mono, `text-sm` | auto (`py-0.5`) |
| Text block | that of the card | none | none | `fg-muted`; `color-text-danger` for errors | auto up to `max-h-52`, then scrolls |
| Diff lines on this screen | 16% added / deleted tint | none | none | `fg` | inside the block |

Why these win:

- `bg-[...bg-1]!` (important, layered) beats the `bg-transparent` of `size="blank"`. That same class keeps `.dcf-card:not(.bg-transparent)` of `global.scss` off the card.
- The card has `border-gray-200` and `text-gray-900`, so the unlayered `[class~=...]` rules give `color-border` and `fg`.
- `h-auto!` beats the unlayered `height: 100%` of cards on the chat page. `overflow-hidden!` beats `.dcf-card.bg-transparent { overflow: visible }`.
- The badge span has `bg-gray-100 text-gray-700`; the unlayered rules turn them into `bg-2` and `fg`, over the `dark:` utilities too.

## Points of the dispatch

- **BUG-22 on the skill chip:** not the same problem. The wrapper classes reach the inner `span` through `*:` variants (`*:block *:max-w-full *:truncate`), all present in the compiled CSS. The chip passes no paint classes.
- **Folded group and rows in a row:** the group list has no gap, as before. An open card adds `pb-1`; the section has `gap-2`. Card hosts are children of a flex column, so they are blockified. Spacing not seen.
- **Long path:** truncated on the line and in the edit header. **Long command:** wraps; the header of the card has no height limit (it had none before). **Wide diff line:** wraps. **Empty output / running with no output:** the shell card shows only the command; no empty block.
- **Ids:** fixed. Each instance takes its own number; C22 asserts distinct ids across three rows.
- **`resultText`:** read only by the generic/subagent branch of the tool template. `commandResultText` of the Workspace screen is unrelated. Live and replayed failures set `errorText` and no output (`agentEnvelopeChunks.ts:316`, `harness-session-transcript.ts:126`), so a failed shell does not print its text twice.

## Findings

Blocker: none. Major: none.

## Notes

- `plugins/chat/eslint.config.js:7` - a relative path into the backend of **another** plugin passes. Proof (ESLint API, from `components/tool/`, restricted rule reported?): `export * from "../../../../../git/src/backend/bundle"` -> false. Expected by AC 11: true. No such import exists at this head. Fix: also match `(?:^|/)src/backend(?:/|$)` for relative paths.
- `eslint.config.js:44` - a template-literal `import()` passes: ``import(`@decaf-ts/harness-chat/ui`)`` from `src/ui` -> false. `source.value` sees only string literals. Unlikely in practice.
- Visible changes of the screen that no flagged decision names. All follow AC 18 and AC 23, so the owner should look at them: diff lines now wrap (they scrolled sideways, `whitespace-pre`); a diff is now capped at `max-h-52` (it had no cap); the tinted header band and the dividers of the old cards are gone.
- `tests/unit/structure/chat-tool-rows.test.ts:36` - the `painted` pattern misses `diffCountAdd` and `diffCountRemove` (`diffCounts` has an `s`). An override of those would pass C24.
- `plugins/chat/src/ui/components/tool/tool.component.html` - the focusable `div[data-slot="diff"]` (`tabindex="0"`) has no role or accessible name. The `pre` blocks beside it have none either.
- Quality scripts: `BLOCK, 60/100`. The critical "SQL injection" hit is in `tool.component.spec.ts`, a test with no query. The high and medium hits are C# heuristics on an Angular template and a spec. None refuses.
- Cases "nobody listed" were tried on the lint rules (four probes, above). For the rows (long content, no output, both error and output) they were read in the code and data paths, not run: the dispatch allows no file besides this one.

## Flagged decisions of batch C

| Decision | Verdict |
| --- | --- |
| `line.ts` also holds the two card strings | Sound. One surface for three rows. |
| The badge paints the chip | Sound. C20 forbids an own surface. Corner and padding change slightly. |
| Tool blocks `max-h-52`, `text-sm` | Sound. AC 20 asks for one block. |
| Subagent row loses warning icon, 22 px, right status | Sound under AC 17. A visible change for the owner to see. |
| Chevron always visible, muted line, mono target | Sound. It is the skill row. |
| Error in its own block, `resultText` without fallback | Sound. No duplicate in the live or replayed paths. |

None changes something the owner did not ask for beyond the redo of the rows.

## Checks

| Check | State | Would the test fail if the claim were false? |
| --- | --- | --- |
| C18 | proven | Yes: line classes, DOM order of four slots, counters, running and failed text. |
| C19 | proven | Yes: one library card, title, bounded block, order of the parts. It does not cover the unbounded command header. |
| C20 | proven | Yes: one card, one badge, theme regex on the chip. |
| C21 | proven | Yes for copies of the two marker strings. |
| C22 | proven | Yes: `aria-expanded`, element behind `aria-controls`, unique ids. Enter and Space are simulated in jsdom. |
| C23 | proven | Yes: shell, edit, generic; danger class; error printed once. |
| C24 | proven (gap above) | Yes, except for the two count slots. |
| First note of REVIEW-B | closed for its three cases | C12 tries them; two residual gaps above. |

Tokens of this review: not available.

VERDICT C: APPROVED
