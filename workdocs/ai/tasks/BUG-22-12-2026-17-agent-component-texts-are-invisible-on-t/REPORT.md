# BUG-22-12-2026-17-agent-component-texts-are-invisible-on-t

**Base commit:** 7908952

## Playbook: bug-fix

Planned and fixed in one run.

## Decision

Fix in the `theme.ts` of each component, with existing tokens. Root cause: `bef845e` turned tinted backgrounds into
full-strength tokens. The same scan found more cases than the bug lists: the code block, the tool JSON of a message, and
three more backdrops.

| Slot | Now |
| --- | --- |
| Console, code block, tool JSON | `alias-code-bg`, `alias-code-text` and the `code-*` syntax tokens |
| Console warning and error lines | `bg-1` behind the status text |
| Agent step error box and finished states | `bg-2`, the state stays in the border |
| Approve button | `color-primary` with `color-primary-contrast` |
| Text on danger buttons | `alias-text-on-danger` |
| Five backdrops | `alias-surface-scrim` |

DECISION FLAGGED FOR REVIEW: the Approve button is now the neutral primary colour vs green; no existing token gives
readable text on the success colour in light mode (white on it is 3.30).

DECISION FLAGGED FOR REVIEW: the console and code blocks follow the palette vs staying dark in both; they were
already light in dark mode after `bef845e`, and the syntax tokens are made for the palette surface.

## Regression test

required: `tests/unit/frontend/harness-ui/text-contrast-css.test.ts`. It resolves the tokens in both palettes and fails when
the text and background of one class string are closer than 2:1, which covers the same token and twins such as
`color-danger` with `color-text-danger`, and when a full-screen backdrop is the opaque text colour. On the base it
failed with 6 pairs and 5 backdrops. It cannot see a text whose background comes from a parent element.

## Resolution

- `1e4bbe5` guard, `77f8930` fix, `616c078` approval chip (4.35 to 5.02 in dark mode).
- Measured in Chromium with the real components mounted in the built client, before and after
  (`evidence/before-contrast.txt`, `after-contrast.txt`). Lowest text contrast before: 1.00. After: 4.68, in the code block.
- Not measured: message tool JSON, message history delete button, settings drawer, history, knowledge base and
  attachment backdrops. They use the same tokens.

## Remaining

- `chat-composer` background `success` still puts white on green (3.30 light, 1.74 dark), and `warning` white in dark
  mode; no template in this repository sets those values.
- `chat-skill-row` and `chat-reference-text` were left to skills-parity. The guard passes on both.

## Gates

- Clean clone at `616c078`: 3139 frontend tests and 417 Jest tests passed.

## Complexity

4/10: twelve theme files, no behaviour.

## Tokens

- planner: not available
