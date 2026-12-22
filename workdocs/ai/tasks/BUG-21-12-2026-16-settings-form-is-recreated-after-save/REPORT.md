# BUG-21-12-2026-16 settings form is recreated after save: report

**Base commit:** 37b04be

The branch is shared with parallel deliveries. This task is only `a8bd5bf` (test), `bbc8a3b` (fix) and
the commit that adds this folder; review them with `git show <sha>`, not with `37b04be..HEAD`.

## Playbook: small-fix

Route: bug, the open `BUG-21-12-2026-16`. Four files, one mechanism, no contract change.

## Root cause

Confirmed, with a correction to the bug file. There are two causes, and removing the first one alone
does not fix the symptom:

1. `reload` was `SettingsMenuComponent.loadMain`, which clears the page slot and publishes
   `state: 'loading'`: the spinner replaces the form.
2. `DcfRendererComponent` destroys and rebuilds its tree for every new `model` reference. Publishing a
   fresh model (the fix suggested in the bug file), republishing the plugin status or bumping
   `modelRevision` after the save would still recreate the form, only without the spinner.

## Decision

Narrowest layer: the producer refreshes the published model in place and `MainComponent` writes the
read values into the controls of the mounted form. One obvious shape given cause 2; no proposals.

- `DECISION FLAGGED FOR REVIEW: a failed refresh after a successful save shows only the "saved" toast
  and keeps the submitted values vs also warning that the refresh failed` - the save did succeed, and
  the form shows what was saved; before, the whole form was replaced by the error screen.
- `DECISION FLAGGED FOR REVIEW: a field edited while the refresh is pending keeps the new text vs the
  server value always winning` - the form is now editable during the refresh, so writing over it would
  erase typing.
- `DECISION FLAGGED FOR REVIEW: the refresh does not re-read the plugin status vs reading it as before`
  - a save does not change it, and a new status object rebuilds the form.

## Consumers checked

- `reload` has one caller, `MainComponent.handleSubmit`. `loadMain` stays for navigation and Retry.
- Sections with `save`: workspace, branding, files, workflow. All four were run in the browser.
- Component sections (appearance, providers) publish a `reload` that nobody calls; left as is.
- browser, genui, memory, modlens and terminal have no `save`: submit does nothing, as before.
- Select options are not re-read on the mounted form; a save does not change the catalogues.

## Files to change

src/frontend/src/app/components/main/main.component.ts
src/frontend/src/app/components/settings-menu/settings-menu.component.ts
src/frontend/src/app/components/main/main.component.spec.ts
PARITY.md

## Complexity

3 - two components of the app shell, no one-way door; the risk is in async ordering, which the spec covers.

## Regression test

required: `src/frontend/src/app/components/main/main.component.spec.ts` (new), the form survives a save;
the bug shipped and no test guarded it.

## Baseline gates

- `NO_COLOR=1 npm run test:frontend -- 'src/app/components/main/main.component.spec.ts'`
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` and `-p tsconfig.spec.json`: only `TS6059`
  (`rootDir`) errors about files outside `src/frontend`; no other error.
- ESLint: the root config ignores `src/frontend/src/app/components`, so lint does not cover these files.

## Resolution

- `settings-menu.component.ts`: `reload` is now `refreshModel`, which reads the section again, updates the
  published model in place and returns the values; nothing when the section changed.
- `main.component.ts`: `handleSubmit` captures the model and `reload` before the save, keeps the form on a
  failed save or refresh, and `refreshFields` writes the server values into the mounted controls. An error
  of a save that ends after a section change no longer lands on the new section's form.
- `PARITY.md`: one clause in the settings row.

Proof before (`evidence/before-spec.txt`): 5 failed, 2 passed. The two that passed (failed save; section
changed during the refresh) guard behaviour that was already right.
Proof after (`evidence/after-spec.txt`): 8 passed.

Live (`evidence/after-live.txt`, script `evidence/live.cjs`, own API with the mock provider and a temporary
home): workspace, branding, files and workflow keep the same input element, never show the spinner, and
branding shows the value trimmed by the server. Screenshot: `evidence/after-workspace-saved.png`.

Deviation: the fix commit also edits the spec. It corrects the selector of the `enabled` switch, in a line
the failing run never reached, and adds the case of a toggle after a failed refresh.

Not run: the full frontend suite (forbidden by the dispatch).

Documented symbols: `SettingsMenuComponent` (module comment), `refreshModel`, `SettingsFieldControl`
(renamed from `ServerErrorControl`), `resolvedReload`, `handleSubmit`, `fieldValues`, `refreshFields`.

Out of scope, filed: `BUG-22-12-2026-01-plugin-toggle-in-settings-discards-unsav.md`.

## Fix round 1

Finding (MAJOR, confirmed): save, leave the section, return before the save ends. The returned form kept the
value read before the save, and the next save wrote it back. The model and `reload` captured before the save
no longer matched the form on screen.

Commits: `85092f0` (failing test), `15ee7e8` (fix).

- `handleSubmit` reads `save` and `reload` from the page store after the save. The same `save` function means the
  same section; another section is left alone.
- `refreshModel` updates the model on screen in place and publishes `refreshed`; every mounted `MainComponent`
  writes those values into its form. The page recreates the component on navigation, so the instance that
  submitted may not be the one on screen. A field the user edited keeps what was typed.
- `save` and `reload` are published while loading too: a save that ends then restarts the load, which may have
  read the settings before the save landed.
- When the refresh fails, the returned form gets the submitted values.
- The library switch does not follow its form control, so its `value` is written as well.

This replaces the description of `reload` and `refreshFields` under `## Resolution`.

Proof before (`evidence/round1-before-spec.txt`): 4 failed, 8 passed. After (`evidence/round1-after-spec.txt`):
12 passed, "leaves the new section alone when it changes while the save is pending" included. Live
(`evidence/round1-after-live.txt`, the reviewer's script in `evidence/round1-live.cjs`): the returned form ends
with the saved value and saving only the badge keeps the headline; the four sections of the first round still
keep the same element.

Documented symbols: `SettingsRefresh`, `refreshModel`, `resolvedReload`, `resolvedRefresh`, `handleSubmit`,
`fieldValues`, `refreshFields`, `setFieldValue`.

## Fix round 2

Finding (MAJOR, confirmed): with two saves in a row, the refresh of the first could arrive after the second and
put the older value back in the form; the next save then sent it to the server.

### Rule

Owner's direction: "throttle", applied by state. **A section accepts one save at a time.** From the submit until
the save and its refresh have settled, the section is `saving`: Update is disabled and shows a loader, and Enter
does nothing. The state lives in `PageService` under the section key, so it survives the form being recreated by
leaving and returning, and another section saves normally. Fields stay editable.

### Orderings

S = save, R = the refresh after it, L = load of a section, T = plugin toggle. "Spec" is the case in
`main.component.spec.ts`; "rule" means the ordering can no longer happen.

| # | Ordering | Expected | Covered by |
|:--|:--|:--|:--|
| 1 | S, R | server values shown, same form | spec |
| 2 | S fails | form and typed text kept, error shown, save released | spec |
| 3 | S, R fails | saved values kept, save released | spec |
| 4 | typing during S or R | typed text kept | spec |
| 5 | S1, second submit before S1 ends | second submit ignored, typed text kept, sent by the next save | rule, spec |
| 6 | S1, R1 late, second submit | as 5: R1 can never meet a second save | rule, spec |
| 7 | S1 and S2 reach the server in the other order | impossible, S2 starts after S1 ended | rule |
| 8 | S pending, leave, return, submit | the returned form cannot save before S ends, so it cannot send back the old value it shows | rule, spec |
| 9 | S pending, leave, return, S ends | the returned form gets the saved value, typed text kept | spec |
| 10 | S pending, leave, return, S fails | the returned form keeps the server value, save released, error toast | same path as 2 |
| 11 | S pending, leave, return, S ends while L is reading | L starts again: it may have read before the save | spec, `mainSeq` |
| 12 | S pending, leave, return, S ends, R fails | the returned form gets the submitted values | spec |
| 13 | S or R pending, another section open | that section is untouched and can save | spec |
| 14 | R pending, leave, return | L reads after S; the late R names the old model and is ignored | model check in `refreshFields` |
| 15 | L pending, another section opened | the late L is ignored | spec, `mainSeq` |
| 16 | L fails | error state with Retry | existing |
| 17 | S never answers | released after the limit, error shown, typed text kept | spec |
| 18 | R never answers, then answers after the limit and a second save | released after the limit as 3; the late answer is dropped with the timed out read | spec |
| 19 | T during S or R, S during T | independent: S and R never write `enabled`, T writes only `enabled` | separate fields |
| 20 | T succeeds or fails | only the switch moves, typed text kept | spec |
| 21 | second T before T ends | ignored; the switch ends on the resulting status | rule, BUG-22-12-2026-12 |
| 22 | T pending, leave, return, T ends | the returned switch shows the result | BUG-22-12-2026-12 |
| 23 | T pending, another section open | that section is untouched | BUG-22-12-2026-12 |

`mainSeq` is the only counter left. It existed before this task and orders loads (11 and 15), which navigation
starts and a save lock does not cover. The check of it in `refreshModel` is removed as useless.

Residual: a save that passes the limit (17) may still reach the server later. The client cannot know; the user is
told it failed and the form keeps the text.

### Resolution of round 2

Commits: `f1389a6` and `b64b185` (failing specs), `d10d809` (fix). `b64b185` corrects the late refresh case, which
passed by luck in `f1389a6`; at `b64b185` it fails with `expected 'First' to be 'Second'`.

- `handleSubmit` holds the section in the page store and ignores a submit while it is held; `saveSection` does the
  work, and a `finally` releases it.
- `gateSubmit` uses the submit gate of the library form (`disabledRegistry`), so the button and Enter are both
  closed, and shows a loader icon on Update. `app-main` has `aria-busy` meanwhile.
- The API client has **no** timeout for these requests, so `withinLimit` bounds each one to 30 seconds.
- The section key replaces the comparison of `save` functions; the `mainSeq` check in `refreshModel` is gone.

`DECISION FLAGGED FOR REVIEW: 30 seconds as the limit of each settings request vs another value` - the client has
none; 30 s is long enough for a slow network and still releases the form. It is one constant,
`SETTINGS_REQUEST_LIMIT_MS`.

Proof before (`evidence/round2-before-spec.txt`): 7 failed, 14 passed. After
(`evidence/round2-after-spec.txt`): 21 passed. Live, all scenarios of the three rounds at `0cee4e8`
(`evidence/round2-after-live.txt`): every reviewer scenario `ok`, "two saves, first refresh late" included.
Scripts: `evidence/round2-scenarios.cjs`, `evidence/round2-busy.cjs`. Screenshot: `evidence/round2-saving.png`.

Documented symbols: `SETTINGS_REQUEST_LIMIT_MS`, `withinLimit`, `refreshModel`, `resolvedSection`, `saving`,
`handleSubmit`, `saveSection`, `gateSubmit`, `SettingsSave`.

## Tokens

- planner: not available
- planner, fix round 1: not available
- planner, fix round 2: not available
