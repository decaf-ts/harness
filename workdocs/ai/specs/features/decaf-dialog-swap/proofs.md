# decaf-dialog-swap proofs

**HEAD**: 37fa1afb4
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/specs/features/decaf-dialog-swap/checks.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md
**Shell**: /bin/sh
**Result**: 35 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `test -z "$(git grep -nE 'ngx-decaf-harness-modal/DcfHarnessModal/dcfModal/data-modal-/resetModalLayers/harness` | pass |
| C2 | `python3 -c "import re,subprocess,sys; out=subprocess.run(['git','ls-files','-z','--','plugins','src','tests','` | pass |
| C3 | `python3 -c "import re,subprocess,sys; ps=['plugins','src','tests','workdocs/ai/skills/harness-*','AGENTS.md','` | pass |
| C4 | `out=$(node workdocs/ai/skills/harness-ui/scripts/check.mjs 2>&1); test "$(printf '%s\n' "$out" / grep -c 'gene` | pass |
| C5 | `run frontend / ✓ rule-editor.component.spec.ts > DcfHarnessAgentsRuleEditorComponent > puts the focus in the f` | pass |
| C5 | `run frontend / ✓ feedback-dialog.component.spec.ts > DcfHarnessChatFeedbackDialogComponent > puts the focus on` | pass |
| C5 | `run frontend / ✓ rewind-dialog.component.spec.ts > DcfHarnessChatRewindDialogComponent > focuses Cancel and en` | pass |
| C5 | `run frontend / ✓ delete-dialog.component.spec.ts > is a harness modal that shows the name as text, with the fi` | pass |
| C5 | `run frontend / ✓ video-acceleration.component.spec.ts > DcfHarnessSettingsVideoAccelerationComponent > puts th` | pass |
| C5 | `run frontend / ✓ branch.component.spec.ts > DcfHarnessGitBranchComponent > focuses the name field of the creat` | pass |
| C5 | `run frontend / ✓ models.component.spec.ts > DcfHarnessVoiceModelsComponent > puts the focus on Keep when the r` | pass |
| C5 | `run frontend / ✓ archive-dialog.component.spec.ts > DcfHarnessWorkspacesArchiveDialogComponent > puts the focu` | pass |
| C5 | `run frontend / ✓ delete-dialog.component.spec.ts > DcfHarnessWorkspacesDeleteDialogComponent > names the conve` | pass |
| C5 | `run frontend / ✓ rename-dialog.component.spec.ts > DcfHarnessWorkspacesRenameDialogComponent > stays closed wi` | pass |
| C5 | `run frontend / ✓ login.page.spec.ts > opens the token window with the focus on the first field of the token fo` | pass |
| C6 | `run frontend / ✓ login.page.spec.ts > closes the token modal on Escape and returns focus to the button` | pass |
| C7 | `run frontend / ✓ dialog-contract.spec.ts > closes only the dialog opened last on Escape` | pass |
| C8 | `run frontend / ✓ dialog-contract.spec.ts > leaves Escape and Tab to an ion-modal presented over the dialog` | pass |
| C9 | `run frontend / ✓ video-acceleration.component.spec.ts > DcfHarnessSettingsVideoAccelerationComponent > ignores` | pass |
| C10 | `run frontend / ✓ branch.component.spec.ts > [GP-C36] C34 loads the graph in pages read-only and Escape leaves ` | pass |
| C11 | `run frontend / ✓ dialog-contract.spec.ts > emits closeEvent once for the close button, Escape and the mask` | pass |
| C12 | `run frontend / ✓ dialog-contract.spec.ts > resets fullscreen and the dragged size when the dialog closes and o` | pass |
| C13 | `run frontend / ✓ dialog-contract.spec.ts > labels the header buttons with the app texts in English and Portugu` | pass |
| C14 | `run frontend / ✓ harness-shortcuts.service.spec.ts > HarnessShortcutsService > blocks a page shortcut while a ` | pass |
| C15 | `walk - open a window in the running app with playwright-cli and read getComputedStyle(surface).animationDurati` | pass (Walked) |
| C16 | `walk - close a window in the running app with playwright-cli, measure the time until the overlay leaves the DO` | pass (Walked) |
| C17 | `walk - emulate prefers-reduced-motion: reduce in playwright-cli, open a window and read its computed animation` | pass (Walked) |
| C18 | `walk - open each window kind in the running app in light and dark with playwright-cli; screenshots and notes i` | pass (Walked) |
| C19 | `walk - compute the contrast of the window text over its surface in light and dark in the running app with play` | pass (Walked) |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `NODE_OPTIONS=--max-old-space-size=16384 npx eslint ./plugins ./src/frontend/src --ignore-pattern '.claude/**'` | pass |
| Build | `NODE_OPTIONS=--max-old-space-size=16384 npx eslint --quiet --config eslint.max-lines.js src plugins harness-pl` | pass |
| Build | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` | pass |
| Build | `out=$(npx vitest run tests/unit/structure/ui-skill.test.ts 2>&1 // true) && printf '%s\n' "$out" / grep -q 'ge` | pass |

## Output

`Run frontend` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:87:4:
      87 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`test -z "$(git grep -nE 'ngx-decaf-harness-modal/DcfHarnessModal/dcfModal/data-modal-/resetModalLayers/harness` - exit 0

```
(no output)
```

`python3 -c "import re,subprocess,sys; out=subprocess.run(['git','ls-files','-z','--','plugins','src','tests','` - exit 0

```
(no output)
```

`python3 -c "import re,subprocess,sys; ps=['plugins','src','tests','workdocs/ai/skills/harness-*','AGENTS.md','` - exit 0

```
(no output)
```

`out=$(node workdocs/ai/skills/harness-ui/scripts/check.mjs 2>&1); test "$(printf '%s\n' "$out" / grep -c 'gene` - exit 0

```
(no output)
```
