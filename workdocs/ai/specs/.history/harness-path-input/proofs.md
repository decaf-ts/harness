# harness-path-input proofs

**HEAD**: 08386d5 (run in a clean copy of that commit, not in the shared checkout)
**Tree**: clean
**Shell**: /bin/sh
**Result**: 55 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ [C1]` | pass |
| C2 | `run unit / ✓ [C2]` | pass |
| C3 | `run unit / ✓ [C3]` | pass |
| C4 | `run unit / ✓ [C4]` | pass |
| C5 | `run unit / ✓ [C5]` | pass |
| C6 | `run unit / ✓ [C6]` | pass |
| C7 | `run unit / ✓ [C7]` | pass |
| C8 | `run unit / ✓ [C8]` | pass |
| C9 | `run unit / ✓ [C9]` | pass |
| C30 | `node -e "for(const l of ['en','pt']){const m=require('./src/frontend/src/assets/i18n/'+l+'.json').harness.path` | pass |
| C36 | `run unit / ✓ [C36]` | pass |
| C37 | `run unit / ✓ [C37]` | pass |
| C38 | `run unit / ✓ [C38]` | pass |
| C44 | `run unit / ✓ [C44]` | pass |
| C45 | `run unit / ✓ [C45]` | pass |
| C46 | `run unit / ✓ [C46]` | pass |
| C10 | `run unit / ✓ [C10]` | pass |
| C11 | `run unit / ✓ [C11]` | pass |
| C11 | `walk - on the probe page read getComputedStyle(...).textTransform as none on the button of a row and of a brea` | pass (Walked) |
| C12 | `run unit / ✓ [C12]` | pass |
| C13 | `run unit / ✓ [C13]` | pass |
| C14 | `run unit / ✓ [C14]` | pass |
| C15 | `run unit / ✓ [C15]` | pass |
| C16 | `run unit / ✓ [C16]` | pass |
| C39 | `run unit / ✓ [C39]` | pass |
| C40 | `run unit / ✓ [C40]` | pass |
| C17 | `run unit / ✓ [C17]` | pass |
| C18 | `run unit / ✓ [C18]` | pass |
| C19 | `run unit / ✓ [C19]` | pass |
| C20 | `run unit / ✓ [C20]` | pass |
| C21 | `run unit / ✓ [C21]` | pass |
| C22 | `run unit / ✓ [C22]` | pass |
| C23 | `run unit / ✓ [C23]` | pass |
| C24 | `run unit / ✓ [C24]` | pass |
| C25 | `run unit / ✓ [C25]` | pass |
| C26 | `run unit / ✓ [C26]` | pass |
| C27 | `run unit / ✓ [C27]` | pass |
| C28 | `run unit / ✓ [C28]` | pass |
| C29 | `run unit / ✓ [C29]` | pass |
| C41 | `run unit / ✓ [C41]` | pass |
| C42 | `run unit / ✓ [C42]` | pass |
| C31 | `run unit / ✓ [C31]` | pass |
| C32 | `python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/harness/path-input'); want=set('harness-path-input/READ` | pass |
| C33 | `python3 -c "import pathlib,re,sys; r=pathlib.Path('src/ui/harness/path-input/harness-path-input'); t=lambda p:` | pass |
| C34 | `(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -cE 'harness-path` | pass |
| C34 | `run unit / ✓ harness-path-input/harness-path-input.component.spec.ts` | pass |
| C34 | `run unit / ✓ harness-path-input/path-input-path.spec.ts` | pass |
| C35 | `run regression / ✓ browses folders: lists directories, goes in and up, uses one and creates one` | pass |
| C35 | `run regression / ✓ shows a browser alert when listing fails` | pass |
| C35 | `run regression / ✓ closes on Escape, closing the folder browser first when it is open` | pass |
| C43 | `cd src/frontend && npx ng build harness-client --browser ../../workdocs/ai/specs/features/harness-path-input/e` | pass |
| C43 | `walk - run the live scenario of IMPLEMENTER-PROMPT.md on the probe page` | pass (Walked) |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | pass |
| Build | `npx eslint --no-error-on-unmatched-pattern src/ui/harness/path-input src/ui/harness/public-api.ts` | pass |

## Output

`Run unit` - exit 0

```
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C29] writes the path of the host chooser and ignores a dismissed one 62ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C29] hides the host chooser for good after a rejection 15ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C41] writes a host-chosen path outside startDir as absolute 6ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C42] takes HarnessUiApi as the source without a cast 12ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S5 theme contract > [C31] uses only harness tokens or light and dark pairs for colours 1ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S5 theme contract > renders every theme slot 18ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S5 theme contract > references only ids that exist 10ms

 Test Files  2 passed (2)
      Tests  128 passed (128)
   Start at  23:40:22
   Duration  4.21s (transform 1.56s, setup 472ms, import 2.24s, tests 1.31s, environment 639ms)


vite-runner memory (8 workers): min: 0.6 GB, avg: 2.2 GB, max: 3.5 GB
```

`Run regression` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > does not cancel while a creation is in flight 15ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > resets the form each time it reopens 23ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > browses folders: lists directories, goes in and up, uses one and creates one 33ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > shows a browser alert when listing fails 22ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > renders every theme slot through the DOM 26ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > exposes the IDecafComponent surface 15ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > follows the media service dark palette and honours enableDarkMode 14ms

 Test Files  1 passed (1)
      Tests  18 passed (18)
   Start at  23:40:47
   Duration  4.53s (transform 2.15s, setup 343ms, import 3.10s, tests 482ms, environment 445ms)


vite-runner memory (8 workers): min: 0.6 GB, avg: 2.2 GB, max: 3.4 GB
```

`node -e "for(const l of ['en','pt']){const m=require('./src/frontend/src/assets/i18n/'+l+'.json').harness.path` - exit 0

```
(no output)
```

`python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/harness/path-input'); want=set('harness-path-input/READ` - exit 0

```
(no output)
```

`python3 -c "import pathlib,re,sys; r=pathlib.Path('src/ui/harness/path-input/harness-path-input'); t=lambda p:` - exit 0

```
(no output)
```

`(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) / grep -cE 'harness-path` - exit 0

```
(no output)
```

`cd src/frontend && npx ng build harness-client --browser ../../workdocs/ai/specs/features/harness-path-input/e` - exit 0

```
chunk-C3ALZL2C.js   | -                           | 419.95 kB | 
chunk-6TNZPPTF.js   | -                           | 157.13 kB | 
chunk-YF64CMSF.js   | index                       | 156.10 kB | 
chunk-L56CFBGL.js   | -                           | 122.02 kB | 
chunk-HUVK4FKJ.js   | ion-datetime-entry          |  98.81 kB | 
chunk-ER5S2WY5.js   | ion-modal-entry             |  88.92 kB | 
chunk-UWALZNGM.js   | ion-select_3-entry          |  77.09 kB | 
chunk-KE2LQCUB.js   | -                           |  76.61 kB | 
chunk-TH6Y7J3H.js   | ion-app_8-entry             |  68.59 kB | 
chunk-33PF25AT.js   | ion-item_8-entry            |  68.58 kB | 
...and 100 more lazy chunks files. Use "--verbose" to show all the files.

Application bundle generation complete. [17.164 seconds] - 2026-12-22T02:41:11.345Z

Output location: /tmp/claude-1000/s/495706334736/scratchpad/head/dist/harness-path-input-probe
```
