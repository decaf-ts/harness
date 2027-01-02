# decaf-dialog-swap checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `NODE_OPTIONS=--max-old-space-size=16384 npx eslint ./plugins ./src/frontend/src --ignore-pattern '.claude/**'`; `NODE_OPTIONS=--max-old-space-size=16384 npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk --ignore-pattern '.claude/**'`; `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/modal-footer.test.ts tests/unit/frontend/harness-ui`; `out=$(npx vitest run tests/unit/structure/ui-skill.test.ts 2>&1 || true) && printf '%s\n' "$out" | grep -q 'generator is too old' && printf '%s\n' "$out" | grep -Eq 'Tests +1 failed \| 4 passed'`
Known pre-existing unit failure: `tests/unit/structure/ui-skill.test.ts` fails on `generator is too old` (recorded in `workdocs/ai/artifacts/BUG-01-01-2027-01-tests-already-failing-on-master-before-t.md`); the Build command runs the other changed unit tests and asserts only that known failure remains. The full `npm run test:unit` baseline also has pre-existing failures listed in that bug (16 failures in 6 files at `49f4ff8e5`; 15 failures in 5 files after the swap).
Run frontend: `npm run test:frontend -- 'src/app/utils/dialog-contract.spec.ts' 'src/app/services/harness-shortcuts.service.spec.ts' 'src/app/pages/login/login.page.spec.ts' '../../../plugins/chat/src/ui/components/feedback-dialog/feedback-dialog.component.spec.ts' '../../../plugins/chat/src/ui/components/rewind-dialog/rewind-dialog.component.spec.ts' '../../../plugins/chat/src/ui/components/message-actions/message-actions.component.spec.ts' '../../../plugins/core/src/ui/components/settings/delete-dialog/delete-dialog.component.spec.ts' '../../../plugins/core/src/ui/components/settings/video-acceleration/video-acceleration.component.spec.ts' '../../../plugins/git/src/ui/components/branch/branch.component.spec.ts' '../../../plugins/voice/src/ui/components/models/models.component.spec.ts' '../../../plugins/agents/src/ui/components/rule-editor/rule-editor.component.spec.ts' '../../../plugins/workspaces/src/ui/components/archive-dialog/archive-dialog.component.spec.ts' '../../../plugins/workspaces/src/ui/components/delete-dialog/delete-dialog.component.spec.ts' '../../../plugins/workspaces/src/ui/components/rename-dialog/rename-dialog.component.spec.ts'`
Plan: `workdocs/ai/specs/features/decaf-dialog-swap/plan.md`

Counts measured at HEAD `49f4ff8e5` (before the swap), over `git ls-files` inside the plan's limits (`plugins`, `src`, `tests`, `workdocs/ai/skills/harness-*`, `AGENTS.md` files):

- Templates with the old component: 45 files / 59 `<ngx-decaf-harness-modal>`; 13 files / 19 `<ngx-decaf-harness-modal-section>`; `dcfModalFooter` 46 caller templates (47 with the removed component's own template); `dcfModalActions` 1 caller template (2 with the removed one); `dcfModalTitleIcon` 0 caller templates (1 only in the removed component); `data-modal-autofocus` 12 uses in 11 templates; 0 of `ngx-decaf-dialog`, `ngx-decaf-dialog-section`, `dcfDialogFooter`, `data-dialog-autofocus`.
- `DcfHarnessModalComponent` / `DcfHarnessModalSectionComponent`: 46 `.ts` files that are not specs and 2 specs (50 and 4 including the removed component's own files). `modal-*` testid pattern in 24 caller `.ts` files (25 with the removed component's spec).
- Names that stay, measured in the files the swap leaves in place (the two removed component folders and the regenerated `harness-ui/api.json` excluded, since only the removed component declared `shortcutModal` there): `shortcutModal` 1 occurrence in 1 file (7 in 6 including the removed files), `data-shortcut-modal` 2 in 2 (8 in 6), `ion-modal` 8 in 6 (15 in 9), `presentModalConfirm` 131 in 35 (133 in 36), `presentModalAlert` 2 in 2 (3 in 3), `git-file-modal` 9 in 2, `browser-perm-modal` 5 in 3, reason `"modal"` of the shortcut registry 1. The new contract spec `src/frontend/src/app/utils/dialog-contract.spec.ts` adds two test-only `ion-modal` strings; it is left out of this old-file count.

19 checks in 4 slices · 1 one-way door · 0 open, of which 0 block

## Checks

### S1 - the swap

**C1** - The limits hold zero files matching `ngx-decaf-harness-modal`, `DcfHarnessModal`, `dcfModal`, `data-modal-`, `resetModalLayers` or `harness.modal` (AC 1); `PARITY.md` names the old component only in its history line; the public dialog of a plugin is `DcfDialogComponent`/`DcfDialogSectionComponent` from `@decaf-ts/for-angular`, and `DcfHarnessModalComponent`, `DcfHarnessModalSectionComponent` and `resetModalLayers` are gone from `@decaf-ts/harness-core/ui/common` (Landing door 1)
Proof: `test -z "$(git grep -nE 'ngx-decaf-harness-modal|DcfHarnessModal|dcfModal|data-modal-|resetModalLayers|harness\.modal' -- plugins src tests 'workdocs/ai/skills/harness-*' AGENTS.md ':(glob)**/AGENTS.md' || true)" && test -z "$(grep -n 'DcfHarnessModal\|resetModalLayers' plugins/core/src/ui/common.ts || true)" && test "$(grep -c 'DcfHarnessModal' PARITY.md)" = 1`

**C2** - The templates carry 59 `ngx-decaf-dialog`, 19 `ngx-decaf-dialog-section`, 46 `dcfDialogFooter` and 12 `data-dialog-autofocus`, the counts of the old names measured before the swap (AC 2)
Proof: `python3 -c "import re,subprocess,sys; out=subprocess.run(['git','ls-files','-z','--','plugins','src','tests','workdocs/ai/skills/harness-*','AGENTS.md',':(glob)**/AGENTS.md'],capture_output=True,text=True).stdout; fs=[f for f in out.split(chr(0)) if f.endswith('.html')]; rd=lambda f: open(f,encoding='utf8').read(); n=lambda p: sum(len(re.findall(p,rd(f))) for f in fs); counts={'ngx-decaf-dialog':n(r'<ngx-decaf-dialog(?!-section)[\\s>]'),'ngx-decaf-dialog-section':n(r'<ngx-decaf-dialog-section[\\s>]'),'dcfDialogFooter':n(r'(?<![\\w-])dcfDialogFooter(?![\\w-])'),'data-dialog-autofocus':n(r'data-dialog-autofocus')}; expected={'ngx-decaf-dialog':59,'ngx-decaf-dialog-section':19,'dcfDialogFooter':46,'data-dialog-autofocus':12}; sys.exit(0 if counts==expected else 'counts %r' % counts)"`

**C3** - The names that stay keep their counts: `shortcutModal` 1, `data-shortcut-modal` 2, `ion-modal` 8, `presentModalConfirm` 131, `presentModalAlert` 2, `git-file-modal` 9, `browser-perm-modal` 5, reason `"modal"` 1, measured in the files the swap leaves (AC 3)
Proof: `python3 -c "import re,subprocess,sys; ps=['plugins','src','tests','workdocs/ai/skills/harness-*','AGENTS.md',':(glob)**/AGENTS.md']; out=subprocess.run(['git','ls-files','-z','--']+ps,capture_output=True,text=True).stdout; fs=[f for f in out.split(chr(0)) if f and f not in ('workdocs/ai/skills/harness-ui/api.json','src/frontend/src/app/utils/dialog-contract.spec.ts')]; rd=lambda f: open(f,encoding='utf8',errors='ignore').read(); occ=lambda t: sum(rd(f).count(t) for f in fs); got={t:occ(t) for t in ['shortcutModal','data-shortcut-modal','ion-modal','presentModalConfirm','presentModalAlert','git-file-modal','browser-perm-modal']}; got['reason-modal']=sum(len(re.findall(r'reason:\\s*\"modal\"',rd(f))) for f in fs); exp={'shortcutModal':1,'data-shortcut-modal':2,'ion-modal':8,'presentModalConfirm':131,'presentModalAlert':2,'git-file-modal':9,'browser-perm-modal':5,'reason-modal':1}; sys.exit(0 if got==exp else 'counts %r' % got)"`

**C4** - `node workdocs/ai/skills/harness-ui/scripts/check.mjs` reports no issue beyond the one the plan's start state records (`generator is too old`) and no new pending case (AC 4)
Proof: `out=$(node workdocs/ai/skills/harness-ui/scripts/check.mjs 2>&1); test "$(printf '%s\n' "$out" | grep -c 'generator is too old')" = 1 && test "$(printf '%s\n' "$out" | grep -v 'generator is too old' | grep -v 'harness-ui check failed: 1 issue(s)' | grep -c .)" = 0 && test "$(printf '%s\n' "$out" | grep -c 'harness-ui check failed: 1 issue(s)')" = 1`

### S2 - nothing is lost

**C5** - Each of the 11 templates / 12 `data-dialog-autofocus` marks opens with focus on the marked control or its first inner control: rule editor name, feedback first category, rewind Cancel, settings delete Cancel, video acceleration Cancel, branch create-branch name, branch create-worktree name, voice replace Keep, archive Cancel, delete conversation Cancel, rename input, login token form (AC 5)
Proof: run frontend | ✓ rule-editor.component.spec.ts > DcfHarnessAgentsRuleEditorComponent > puts the focus in the first field when it opens
Proof: run frontend | ✓ feedback-dialog.component.spec.ts > DcfHarnessChatFeedbackDialogComponent > puts the focus on the first category when it opens
Proof: run frontend | ✓ rewind-dialog.component.spec.ts > DcfHarnessChatRewindDialogComponent > focuses Cancel and ends with the destructive button
Proof: run frontend | ✓ delete-dialog.component.spec.ts > is a harness modal that shows the name as text, with the first focus on Cancel and Delete last
Proof: run frontend | ✓ video-acceleration.component.spec.ts > DcfHarnessSettingsVideoAccelerationComponent > puts the focus on Cancel when the confirmation opens
Proof: run frontend | ✓ branch.component.spec.ts > DcfHarnessGitBranchComponent > focuses the name field of the create branch and create worktree dialogs
Proof: run frontend | ✓ models.component.spec.ts > DcfHarnessVoiceModelsComponent > puts the focus on Keep when the replacement question opens
Proof: run frontend | ✓ archive-dialog.component.spec.ts > DcfHarnessWorkspacesArchiveDialogComponent > puts the focus on Cancel when the question opens
Proof: run frontend | ✓ delete-dialog.component.spec.ts > DcfHarnessWorkspacesDeleteDialogComponent > names the conversation, lists what stops, and starts on Cancel
Proof: run frontend | ✓ rename-dialog.component.spec.ts > DcfHarnessWorkspacesRenameDialogComponent > stays closed without a request, and open selects the present title
Proof: run frontend | ✓ login.page.spec.ts > opens the token window with the focus on the first field of the token form

**C6** - Closing a window opened from a button returns focus to that button (AC 6)
Proof: run frontend | ✓ login.page.spec.ts > closes the token modal on Escape and returns focus to the button

**C7** - With two windows open, Escape closes only the one opened last; the one below stays and a second Escape closes it (AC 7)
Proof: run frontend | ✓ dialog-contract.spec.ts > closes only the dialog opened last on Escape

**C8** - While a window is open, a `presentModalConfirm` question presented over it keeps Escape and Tab for itself until it is dismissed (AC 8)
Proof: run frontend | ✓ dialog-contract.spec.ts > leaves Escape and Tab to an ion-modal presented over the dialog

**C9** - With `closeDisabled`, the close button, Escape and a click on the mask leave the window open (AC 9)
Proof: run frontend | ✓ video-acceleration.component.spec.ts > DcfHarnessSettingsVideoAccelerationComponent > ignores close, mask and Escape while the save runs and keeps the confirmation open

**C10** - With `closeOnEscape` false, Escape leaves the window open and the close button closes it (AC 10)
Proof: run frontend | ✓ branch.component.spec.ts > [GP-C36] C34 loads the graph in pages read-only and Escape leaves the graph and the manager open

**C11** - Closing a window by the close button, Escape or the mask emits `closeEvent` once (AC 11)
Proof: run frontend | ✓ dialog-contract.spec.ts > emits closeEvent once for the close button, Escape and the mask

**C12** - After a resize or fullscreen, closing and opening the window gives its first size and leaves fullscreen (AC 12)
Proof: run frontend | ✓ dialog-contract.spec.ts > resets fullscreen and the dragged size when the dialog closes and opens again

**C13** - Header buttons keep the app texts in both languages: en "Close", "Expand to full screen", "Exit full screen", "Resize dialog"; pt "Fechar", "Expandir para tela cheia", "Sair da tela cheia", "Redimensionar janela" (AC 13)
Proof: run frontend | ✓ dialog-contract.spec.ts > labels the header buttons with the app texts in English and Portuguese

**C14** - While a window is open, a page shortcut is blocked and runs again after the window closes (AC 14)
Proof: run frontend | ✓ harness-shortcuts.service.spec.ts > HarnessShortcutsService > blocks a page shortcut while a dialog is open and lets it run after the dialog closes

### S3 - it moves

**C15** - Opening a window runs an animation of 0.15s on its surface, read from the computed style in a browser (AC 15)
Proof: walk - open a window in the running app with playwright-cli and read `getComputedStyle(surface).animationDuration` and the running animation's duration (results in Walked)

**C16** - Closing a window removes its overlay from the page in less than 0.5s, and the leaving overlay takes no click (AC 16)
Proof: walk - close a window in the running app with playwright-cli, measure the time until the overlay leaves the DOM and click it while it leaves (results in Walked)

**C17** - With reduced motion asked by the system, the animation lasts no more than 0.01ms (AC 17)
Proof: walk - emulate `prefers-reduced-motion: reduce` in playwright-cli, open a window and read its computed animation duration (results in Walked)

### S4 - it looks right

**C18** - Each window kind opens in light and dark with title, body, footer and close button, no cut and no overlap: small question (delete conversation), form (new task), large (git file), `bodySize="blank"`, full screen, resizable, stacked, title from a cleared state (commands form), window removed by its own `@if` (checks, entry PIN), login token (AC 18)
Proof: walk - open each window kind in the running app in light and dark with playwright-cli; screenshots and notes in Walked

**C19** - The text of a window has a contrast of at least 4.5:1 in light and dark (AC 19)
Proof: walk - compute the contrast of the window text over its surface in light and dark in the running app with playwright-cli (results in Walked)

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| old names, every family (6) | `ngx-decaf-harness-modal` C1 · `DcfHarnessModal` C1 · `dcfModal` C1 · `data-modal-` C1 · `resetModalLayers` C1 · `harness.modal` C1 | - |
| Landing door 1: public dialog of a plugin (1) | imports from `@decaf-ts/for-angular`, old exports gone from `ui/common` C1 | - |
| templates, old count -> new name (4) | `ngx-decaf-dialog` 59 C2 · `ngx-decaf-dialog-section` 19 C2 · `dcfDialogFooter` 46 C2 · `data-dialog-autofocus` 12 C2 | - |
| names that stay (8) | `shortcutModal` C3 · `data-shortcut-modal` C3 · `ion-modal` C3 · `presentModalConfirm` C3 · `presentModalAlert` C3 · `git-file-modal` C3 · `browser-perm-modal` C3 · reason `"modal"` C3 | - |
| tooling `harness-ui` check (1) | `check.mjs` issues C4 | - |
| marked windows (12) | rule editor C5 · feedback first category C5 · rewind C5 · settings delete C5 · video acceleration C5 · branch create branch C5 · branch create worktree C5 · voice replace C5 · archive C5 · delete conversation C5 · rename C5 · login token C5 | - |
| user exits (3) | close button C11 · Escape C11 · mask C11 | - |
| header labels (8) | en Close C13 · en Expand to full screen C13 · en Exit full screen C13 · en Resize dialog C13 · pt Fechar C13 · pt Expandir para tela cheia C13 · pt Sair da tela cheia C13 · pt Redimensionar janela C13 | - |
| window kinds in the browser (10) | small question C18 · form C18 · large C18 · `bodySize="blank"` C18 · full screen C18 · resizable C18 · stacked C18 · title from cleared state C18 · window removed by its `@if` C18 · login token C18 | - |
| motion in the browser (3) | open 0.15s C15 · leave < 0.5s and no click C16 · reduced motion <= 0.01ms C17 | - |
| contrast in the browser (2) | light >= 4.5:1 C19 · dark >= 4.5:1 C19 | - |

## Swept

- validation: n/a - a UI frame with no user-entered value; the close guards are C9 and C10
- failure modes: C9, C10
- idempotency: C11
- authorization: existing - the shortcut registry guard (reason `modal`) is kept by C14; no route changes
- concurrency: C7, C8
- data lifecycle: C12, C13
- dependency failure: existing - the caller specs of the swapped windows cover their failed requests; the swap adds no external call
- state transitions: C9, C10, C12
- observability: n/a - no logging or metrics in a UI swap

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier (claudep, fresh session, page prompts/decaf-dialog-swap-verify) on 2027-01-01
- **Boundary:** C1-C14 closed by tests and the build, C15-C19 walked in the running app (Angular dev server on a temporary server with a temporary `HARNESS__HOME` and `PERSISTENCE__ROOT`, never the owner data); ready for the Verifier
- **Abandoned:** none (the entry PIN window was walked in the fix round after enabling the remote plugin in the temporary home)
- **Walked:** playwright-cli against `http://127.0.0.1:4310` with the API on temporary data. (C15) On Home > New Workspace, `getComputedStyle(overlay).animationDuration` and `getComputedStyle(dialog).animationDuration` read `0.15s` and the running `dcf-fade` + `dcf-slide-bottom-small` animations had `duration: 150` ms on both overlay and surface. (C16) Closing with the close button left the overlay in the DOM with computed `pointer-events: none` and class `dcf-animation-reverse`, running the two leave animations at `250` ms; it left the DOM at 258.3 ms (workspace dialog) and 269.4 ms (login dialog), and `elementFromPoint(640, 360)` during leave hit the page (`LABEL`), not the overlay. (C17) `emulateMedia({ reducedMotion: 'reduce' })` made `matchMedia('(prefers-reduced-motion: reduce)').matches` true, computed `animationDuration` `1e-05s` (0.01 ms) on overlay and surface, and `getAnimations()` empty. (C18) In light and dark (class on `documentElement`, theme stored through the app): small question — workspace page, conversation actions > Delete (with `deleteConversations` on), shows `Delete this conversation for good?` with body, Cancel and Delete For Good; form — Orchestration board > New Task, shows New task title, fields, Cancel/Create Task; form — Settings > Commands > New, title `New command` from the null window; large + `bodySize="blank"` + resizable — workspace right panel Changes > notes.txt > Open file, shows `notes.txt` with blank body padding, fullscreen toggle and resize handle; full screen — same window fullscreen toggle (`aria-pressed=true`) filled the 1280x720 viewport; stacked — Settings > Providers > Test Provider > Edit model m1 > Delete Model, the library `Edit model` dialog stayed open under the `ion-modal` confirmation (2 dialogs, 2 popovers, 1 ion-modal); window removed by its own `@if` — Settings > Checks (workspace `wsrepo2`) > Add Check, the `Check` dialog host was present while open and absent after Cancel with no `[role=dialog]` left; entry PIN (remote plugin on via `POST /plugins/remote/enable` in the temporary home) — Settings > Remote control, Entry PIN label opened `Choose the entry PIN` with `New entry PIN` and `Entry PIN again` inputs, Cancel and Turn On Entry PIN; while open `[data-testid="remote-entry-pin-dialog"]` was present and 1 `[role=dialog]`, after Cancel it was absent with 0 `[role=dialog]` and the switch unchecked; login token — `/login` with an account, `Sign In With A Token` opened `Sign in with a token` and `document.activeElement` was `input[name=token]` inside `login-token-form`. Screenshots (18, light and dark per kind) at `/tmp/claude-1000/s/529652395113/scratchpad/shots/`: small-question-delete-conversation-{light,dark}.png, form-new-task-{light,dark}.png, git-file-large-{light,dark}.png, fullscreen-{light,dark}.png, stacked-confirm-over-dialog-{light,dark}.png, commands-form-title-new-{light,dark}.png, checks-add-window-{light,dark}.png, entry-pin-{light,dark}.png, login-token-{light,dark}.png. (C19) Computed via canvas-normalized colors and effective background across window kinds in light and dark: delete conversation text light minimum 6.58:1 (description, `oklch(0.48 0 0)` on white), dark minimum 5.09:1 (white on danger `rgb(202, 57, 40)`); New command form text and placeholders light minimum 6.58:1 (`my-command` placeholder), dark minimum 5.51:1 (placeholders; labels and buttons 12.46:1 or more); git file large/blank text light minimum 6.58:1 (line numbers), dark minimum 6.46:1 (line numbers), its only disabled control is the icon-only Save (aria-label, no visible text) at 3.49:1 light / 4.89:1 dark, above 3:1 non-text and not a text element; entry PIN text and placeholders light minimum 6.58:1, dark minimum 5.51:1; login token text and placeholder light minimum 6.58:1, dark minimum 5.51:1. Every measured text element passed 4.5:1 in both palettes.
