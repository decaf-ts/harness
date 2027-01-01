# The harness uses the dialog of the library

**Approved**: 2027-01-01 - user: "O plano está aprovado aí da spec antecipadamente."

## Problem

The harness keeps its own copy of a dialog that now also lives in `@decaf-ts/for-angular`, where the owner gave it motion. Every fix has to be written twice, and the windows of the harness open with no animation. The evidence is the request of the owner; no measure of cost was given.

When this ships, every window of the harness is the dialog of the library, opens with its motion, and does everything it did before.

**Start state** (2027-01-01): the ticket the owner named as the gate is archived and pushed (`3d63f922f`), so work starts on `master` from there. The counts below were measured on `c5d4fac16` and are measured again before the swap. `node_modules/@decaf-ts/for-angular` is a link to the local build `angular-lib/` (1.7.3-7), whose dialog and section were compared with 1.7.3-14; the link stays. `harness-ui/scripts/check.mjs` already fails before the swap with one issue (`generator is too old`), so criterion 4 means no issue beyond that one. `split-long-files` starts only after the owner has tested this one.

## Shape

It reuses `ngx-decaf-dialog` and `ngx-decaf-dialog-section` with their own layer stack, focus and resize, and adds no wrapper. No rule that changes an outcome is written here: those rules are in the library, and the specs of the callers and `tests/unit/structure` reach what we bind.

1. a window of a plugin (exists) binds `open` and projects its content -> `ngx-decaf-dialog` (exists) - same inputs and the same `closeEvent` as today
2. `ngx-decaf-dialog` (exists) - enters the one stack of open dialogs, shows its overlay in the top layer, focuses `[data-dialog-autofocus]`
3. the style sheets of `@decaf-ts/styles` and of the library (exists), loaded by `global.scss` (exists) - give motion to the classes the dialog sets
4. the catalogues of the application (exists) - keep our texts under `component.dialog.*`, over those of the library

```mermaid
flowchart LR
    W[Window of a plugin] -- 1. open and content --> D[ngx-decaf-dialog]
    D -- 2. stack, top layer, focus --> P((page))
    S[Animation sheets in global.scss] -- 3. motion --> D
    I[en.json and pt.json] -- 4. labels --> D
```

**All at once.** Each component has a stack of its own in a module variable. With both in use, two stacked windows would both answer Escape and Tab. So the swap is one commit.

**What was compared** (our modal against the library, names normalised):

| Point | Result |
| --- | --- |
| Inputs, outputs, slots, `closeEvent`, `ion-modal` handling, stack, resize | the same |
| Only in the library | inputs `animation` (`slide-bottom`, `fade`, `scale`) and `theme`; the overlay leaves the page about 0.25s after the close |
| Colours | `--dcf-harness-*` tokens here, white and gray there (open question 1) |
| Resize handle | 24px here; two thirds of `--dcf-control-height` there, 24px at the 36px base; its focus ring takes the primary colour |
| Library 1.7.3-14 (installed) and 1.7.3-15 (local) | no difference in dialog, section, animation or translations: **no version bump** |
| Not exported by the library | `resetDialogLayers`, `dialogTheme`, `IDialogTheme`, `DialogSize`. Only the first has a user outside the component |

### Replaced by exact text

Limits: `plugins`, `src`, `tests`, `workdocs/ai/skills/harness-*`, `AGENTS.md` files. Never `workdocs/ai/specs`, `tasks`, `artifacts` or the `decaf-*` skills.

| Text | Becomes | Where now |
| --- | --- | --- |
| `ngx-decaf-harness-modal` (also gives `-section`) | `ngx-decaf-dialog` | 45 templates with 59 windows, 13 templates with 19 sections, 14 `.ts` files |
| `dcfModalFooter`, `dcfModalActions`, `dcfModalTitleIcon` | `dcfDialogFooter`, `dcfDialogActions`, `dcfDialogTitleIcon` | 46, 1 and 0 uses in templates; 2 tests |
| `data-modal-autofocus` (also as `[attr.data-modal-autofocus]`) | `data-dialog-autofocus` | 11 templates with 12 uses, 4 `.ts` files |
| `DcfHarnessModalSectionComponent`, `DcfHarnessModalComponent` | `DcfDialogSectionComponent`, `DcfDialogComponent` | 46 `.ts` files that are not specs, 2 specs |
| `(["'=])modal-(dialog\|header\|description\|controls\|fullscreen\|close\|body\|footer\|resize-handle\|section)(?=["'\]])` | `$1dialog-$2` | about 16 `.ts` files |

`data-modal-scroll` exists only inside our component. No `dialog-*` testid is taken today.

**Names that stay:** `shortcutModal` and `data-shortcut-modal` (read by `shortcuts/dom.ts` and the sidebar), the reason `"modal"` of the shortcut registry, `ion-modal`, `presentModalConfirm`, `presentModalAlert`, and testids of the callers such as `git-file-modal` and `browser-perm-modal`. A general `modal` to `dialog` replacement breaks them.

### Done by hand

- Imports: the two classes come from `@decaf-ts/for-angular`, joined to the import that is there, no longer from `@decaf-ts/harness-core/ui/common` or a relative path.
- `plugins/git/src/ui/components/pull-request/pull-request.component.ts:308` and `:475` are product code that looks for `[data-testid="modal-dialog"]` to place the focus. The pattern covers them; check them by eye.
- `message-actions.component.spec.ts` calls `resetModalLayers` six times. Destroy its fixtures between cases: a destroyed dialog leaves the stack.
- `global.scss`: load `@decaf-ts/styles/dist/components/animations.css`, then `assets/theme/utils/animation.scss` and `assets/theme/utils/a11y.scss` of the library. Today none is loaded; the dialog would open with no motion and no error. `@decaf-ts/styles` is a dependency of the library; if it is imported by name here, it has to be a declared dependency here.
- Texts: move the four strings of `harness.modal` to `component.dialog` in `en.json` and `pt.json`; correct the map of `feedback-dialog.component.spec.ts`.
- Delete `harness-modal/` and `harness-modal-section/` of the core plugin, their three exports in `common.ts` and `harness.modal`.
- Tooling of the `harness-ui` skill: `config.json` (two guide selectors leave; the three `dcfDialog*` marks go in `projectionAttributes`, since no source of ours declares them any more), the texts that say "ten", `api.json` and `INDEX.md` generated again.
- Tests: `ui-skill.test.ts` (ten becomes eight, and the names of the marks), `modal-footer.test.ts` (the attribute it searches), `moved-folders.json` (its two entries leave; 21 tests of `tests/unit/frontend/harness-ui` read it).
- Documents: 24 READMEs of callers, `plugins/core/AGENTS.md`, `PARITY.md`, and the skills `harness-ui`, `harness-ui-components` (`menus-and-dialogs.md`, `which-component.md`) and `harness-git`.
- The copy of the `decaf-angular-ui` skill that knows `ngx-decaf-dialog` is in the main checkout, not committed. It has to be committed first, or the checker refuses the tag.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none |
| stored data | nothing to migrate |
| readers | every window of the harness; seven places of the library that use `dcfAnimation` also start to move; `a11y.scss` cuts every animation and transition of the page for who asked the system for reduced motion |

Data: none - only the screen changes

## Surface

None - no route changes

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| the public dialog of a plugin | `import { DcfDialogComponent, DcfDialogSectionComponent } from "@decaf-ts/for-angular"`; `DcfHarnessModalComponent`, `DcfHarnessModalSectionComponent` and `resetModalLayers` leave `@decaf-ts/harness-core/ui/common` | aliases or a wrapper in the core: a second name for one component, kept for no caller. A wrapper returns as an option only through open question 1 |

On approval the implementer adds the decision to `STATE.md`: it replaces AD-018 (our modal and its slots) and the class named in AD-069. AD-019 (top layer, not `ion-modal`) still holds, now inside the library. AD-069 still rules confirmations.

## Criteria

### S1: every window is the dialog of the library (P1)

One commit, tested by the owner before anything else starts.

**Acceptance Criteria**

1. The repository SHALL have zero matches of `ngx-decaf-harness-modal`, `DcfHarnessModal`, `dcfModal`, `data-modal-`, `resetModalLayers` and `harness.modal` in the limits above
   - the history in `PARITY.md` may name the old component only to say what replaced it
2. The templates SHALL have as many `ngx-decaf-dialog`, `ngx-decaf-dialog-section`, `dcfDialogFooter` and `data-dialog-autofocus` as they had of the old names, measured just before the swap
3. The names listed in "Names that stay" SHALL have the same number of matches before and after
4. The command `node workdocs/ai/skills/harness-ui/scripts/check.mjs` SHALL exit 0 with no new pending case

### S2: nothing is lost (P1)

**Acceptance Criteria**

5. WHEN a window with a `data-dialog-autofocus` mark opens THEN the focus SHALL be on that control, or on its first inner control
   - each marked window is tested, since a wrong name fails in silence: delete a conversation → Cancel; rewind → its marked button
6. WHEN a window opens from a button and the user closes it THEN the focus SHALL return to that button
7. WHILE two windows are open, WHEN the user presses Escape THEN the system SHALL close only the one opened last
   - the branch manager of git with the create window over it → the manager stays
8. WHILE a window is open, WHEN a `presentModalConfirm` question opens over it THEN Escape and Tab SHALL act only on the question
9. IF `closeDisabled` is set THEN the close button, Escape and a click on the mask SHALL leave the window open
10. IF `closeOnEscape` is `false` THEN Escape SHALL leave the window open, and the close button SHALL close it
11. WHEN the user closes a window by the close button, Escape or the mask THEN `closeEvent` SHALL be emitted once
12. WHEN the user resizes a window or puts it in full screen, closes it and opens it again THEN it SHALL have its first size
13. The header buttons SHALL keep the texts of today in both languages
    - en: "Close", "Expand to full screen", "Exit full screen", "Resize dialog"; pt: "Fechar", "Expandir para tela cheia", "Sair da tela cheia", "Redimensionar janela"
14. WHILE a window is open, a shortcut of the page SHALL be blocked as today

### S3: it moves (P1)

**Acceptance Criteria**

15. WHEN a window opens THEN its surface SHALL run an animation of 0.15s, read from the computed style in a browser
16. WHEN a window closes THEN its overlay SHALL leave the page in less than 0.5s and take no click while it leaves
17. IF the system asks for reduced motion THEN the animation SHALL last no more than 0.01ms

### S4: it looks right (P1)

**Acceptance Criteria**

18. WHEN the builder opens each window of the list below, in light and dark, THEN the page SHALL show title, body, footer and close button with no cut and no overlap
    - one of each kind: small question (delete conversation), form (new task), large (git file), `bodySize="blank"`, full screen, resizable, stacked, title from a state that is cleared (commands form), window removed by its own `@if` (checks, entry PIN), login token
19. The text of a window SHALL have a contrast of at least 4.5:1 in light and dark

## Skills

The implementer and the reviewer load all of them before the first file.

| Skill | Why |
| --- | --- |
| `harness-plugin`, `harness-ui-components` | mandatory for a change in a plugin; the second holds the dialog guide that changes |
| `harness-ui` | the checker, its configuration and the generated index |
| `harness-git`, `harness-settings` | git windows; windows inside settings pages |
| `decaf-angular`, `decaf-angular-ui` | the README and the bindings of the dialog |
| `decaf-angular-overrides`, `decaf-angular-styling` | `theme`, tokens, dark palette, where a library sheet is loaded |
| `decaf-angular-testing`, `vitest` | the specs that change |
| `decaf-code-smells`, `accessibility-audit`, `code-reviewer` | reviewer: templates, focus and contrast, the diff |
| `typescript` | imports |
| `frontend-design`, `playwright-cli` | required by the UI rules; the visual check |

Before the commit: root and front-end `tsc`, `npm run lint`, `npm run test:frontend`, `npm run test:unit`, and the two structure tests of `AGENTS.md`.

## Out of scope

| Excluded | Why |
| --- | --- |
| Confirmations by `presentModalConfirm` | AD-069 holds |
| Changes in `for-angular` | another repository; only if open question 1 asks for it |
| Other choices of `animation` per window | the default is what the owner built |
| The workaround for Escape in an open select (`harness-new-workspace-dialog`) | harmless; the library select now handles it, so it can go later |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| wrapper or direct tag | direct tag, all at once | the coordinating session gave it as decided with the owner | n |
| texts of the header buttons | ours, over those of the library ("Expand", "Collapse") | nothing is lost; the catalogue of the application wins | n |
| reduced motion | load `a11y.scss` | without it the new motion ignores the choice of the person | n |

**Open questions:** (answered by the approval: the recommended choice of each one holds)

1. `blocks` - **Colours.** The theme of the library is an input of each use; there is no global provider. In dark, the window goes from a neutral gray to a bluish one (`gray-800`) and the mask from 85% to 50%. In light the change is small. Options:
   - a. accept the library colours (recommended to see first: nothing to maintain);
   - b. colour tokens in the library, `--dcf-dialog-*`, as `--dcf-menu-*` already works: one place, no wrapper, but needs a library release (recommended if "a" is refused);
   - c. one shared theme object bound in all 59 uses: no release, easy to forget in a new window;
   - d. a wrapper in the core that holds the theme: one place, one more component to keep.
2. `open` - **Motion on close.** About 24 windows draw their content with an `@if` on the state that closes them. That content goes at once and the empty frame fades for 0.25s. Recommended: keep the motion and let the owner judge it in the test. The other choices are no motion on close, or holding the content in each of those windows.

## Differences from the source

None - no source draws a screen

## Sources

- request of the owner, relayed by the coordinating session on 2027-01-01 - binding - replace our modal with the one of the library, keep its animation, lose no functionality, first in the queue
- `src/lib/components/dialog/README.md` of `@decaf-ts/for-angular` - non-binding for the look - the contract of the component
