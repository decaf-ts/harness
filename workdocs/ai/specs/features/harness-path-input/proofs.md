# harness-path-input proofs

**HEAD**: 5836f06
**Tree**: dirty - plugins/browser/src/shared/constants.ts, plugins/browser/src/ui/browser-feed.ts, plugins/browser/src/ui/browser-panel.component.html, plugins/browser/src/ui/browser-panel.component.spec.ts, plugins/browser/src/ui/browser-panel.component.ts
**Shell**: /bin/sh
**Result**: 54 pass, 0 fail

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
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C29] writes the path of the host chooser and ignores a dismissed one 61ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C29] hides the host chooser for good after a rejection 12ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C41] writes a host-chosen path outside startDir as absolute 6ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S4 creating a folder and the host chooser > [C42] takes HarnessUiApi as the source without a cast 12ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S5 theme contract > [C31] uses only harness tokens or light and dark pairs for colours 1ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S5 theme contract > renders every theme slot 16ms
 ✓ |harness-client| ui/harness/path-input/harness-path-input/harness-path-input.component.spec.ts > DcfHarnessPathInputComponent > S5 theme contract > references only ids that exist 12ms

 Test Files  2 passed (2)
      Tests  121 passed (121)
   Start at  22:50:02
   Duration  5.85s (transform 2.67s, setup 350ms, import 4.19s, tests 1.11s, environment 605ms)


vite-runner memory (8 workers): min: 0.6 GB, avg: 2.0 GB, max: 3.1 GB
```

`Run regression` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > does not cancel while a creation is in flight 10ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > resets the form each time it reopens 17ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > browses folders: lists directories, goes in and up, uses one and creates one 23ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > shows a browser alert when listing fails 16ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > renders every theme slot through the DOM 23ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > exposes the IDecafComponent surface 11ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > follows the media service dark palette and honours enableDarkMode 10ms

 Test Files  1 passed (1)
      Tests  18 passed (18)
   Start at  22:50:21
   Duration  3.02s (transform 1.37s, setup 198ms, import 2.03s, tests 362ms, environment 317ms)


vite-runner memory (8 workers): min: 0.6 GB, avg: 1.9 GB, max: 2.9 GB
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
chunk-DS7HXFDF.js   | -                  | 156.91 kB | 
chunk-MGNRTC54.js   | index              | 155.94 kB | 
chunk-NHP44V45.js   | -                  | 121.91 kB | 
chunk-KACGIRQB.js   | ion-datetime-entry |  98.76 kB | 
chunk-KMH73GDG.js   | ion-modal-entry    |  88.86 kB | 
chunk-YD5ZUUT2.js   | ion-select_3-entry |  77.03 kB | 
chunk-ERDCMUXC.js   | -                  |  76.56 kB | 
chunk-DHPBIY7K.js   | ion-app_8-entry    |  68.53 kB | 
chunk-NXSOUE6S.js   | ion-item_8-entry   |  68.52 kB | 
chunk-F4EAOP7P.js   | index              |  64.98 kB | 
...and 99 more lazy chunks files. Use "--verbose" to show all the files.

Application bundle generation complete. [14.104 seconds] - 2026-12-22T01:50:40.216Z

Output location: /home/demerson/development/pdm/harness/dist/harness-path-input-probe
```
