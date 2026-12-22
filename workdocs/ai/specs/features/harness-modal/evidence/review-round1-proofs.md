# harness-modal proofs

**HEAD**: 89d8f52
**Tree**: dirty - plugins/browser/src/backend/bundle.ts, plugins/browser/src/backend/cdp/client.ts, plugins/browser/src/backend/dom/service.ts, plugins/browser/src/backend/http/BrowserController.ts, plugins/browser/src/backend/index.ts
**Shell**: /bin/sh
**Result**: 45 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ [C1]` | pass |
| C2 | `run unit / ✓ [C2]` | pass |
| C2 | `walk - open the probe page, open the modal and read document.querySelector('[popover]').matches(':popover-open` | pass (Walked) |
| C3 | `run unit / ✓ [C3]` | pass |
| C4 | `run unit / ✓ [C4]` | pass |
| C5 | `run unit / ✓ [C5]` | pass |
| C6 | `run unit / ✓ [C6]` | pass |
| C7 | `run unit / ✓ [C7]` | pass |
| C8 | `run unit / ✓ [C8]` | pass |
| C9 | `run unit / ✓ [C9]` | pass |
| C10 | `run unit / ✓ [C10]` | pass |
| C11 | `run unit / ✓ [C11]` | pass |
| C29 | `run unit / ✓ [C29]` | pass |
| C31 | `run unit / ✓ [C31]` | pass |
| C12 | `run unit / ✓ [C12]` | pass |
| C13 | `run unit / ✓ [C13]` | pass |
| C14 | `run unit / ✓ [C14]` | pass |
| C15 | `run unit / ✓ [C15]` | pass |
| C16 | `run unit / ✓ [C16]` | pass |
| C17 | `run unit / ✓ [C17]` | pass |
| C18 | `run unit / ✓ [C18]` | pass |
| C19 | `run unit / ✓ [C19]` | pass |
| C21 | `run unit / ✓ [C21]` | pass |
| C22 | `run unit / ✓ [C22]` | pass |
| C23 | `run unit / ✓ [C23]` | pass |
| C24 | `run unit / ✓ [C24]` | pass |
| C25 | `run unit / ✓ [C25]` | pass |
| C26 | `run unit / ✓ [C26]` | pass |
| C27 | `run unit / ✓ [C27]` | pass |
| C28 | `run unit / ✓ [C28]` | pass |
| C30 | `run unit / ✓ [C30]` | pass |
| C20 | `node -e "for(const l of ['en','pt']){const m=require('./src/frontend/src/assets/i18n/'+l+'.json').harness.moda` | pass |
| C32 | `python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/harness/modal'); want=set('harness-modal/README.md harn` | pass |
| C33 | `python3 -c "import pathlib,re,sys; r=pathlib.Path('src/ui/harness/modal'); t=lambda p:(r/p).read_text(); m=t('` | pass |
| C34 | `run unit / ✓ harness-modal/harness-modal.component.spec.ts` | pass |
| C34 | `run unit / ✓ harness-modal/modal-layer-stack.spec.ts` | pass |
| C34 | `run unit / ✓ harness-modal/modal-resize.spec.ts` | pass |
| C34 | `run unit / ✓ harness-modal-section/harness-modal-section.component.spec.ts` | pass |
| C35 | `run regression / ✓ renders nothing while closed and the labelled modal dialog when opened` | pass |
| C35 | `run regression / ✓ closes on Escape, closing the folder browser first when it is open` | pass |
| C36 | `cd src/frontend && npx ng build harness-client --browser ../../workdocs/ai/specs/features/harness-modal/eviden` | pass |
| C36 | `walk - run the live scenario of IMPLEMENTER-PROMPT.md on the probe page` | pass (Walked) |
| Build | `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | pass |
| Build | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | pass |
| Build | `npx eslint --no-error-on-unmatched-pattern src/ui/harness/modal src/ui/harness/public-api.ts` | pass |

## Output

`Run unit` - exit 0

```
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by fullscreen, and accepts the next one 29ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by size="full", and accepts the next one 28ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by resizable off, and accepts the next one 27ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by headless, and accepts the next one 34ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C30] stays open when a drag is released over the mask 16ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C11] reopens windowed and at the preset size 21ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C28] uses only harness tokens or light and dark pairs for colours 2ms

 Test Files  4 passed (4)
      Tests  57 passed (57)
   Start at  22:30:12
   Duration  3.30s (transform 2.55s, setup 719ms, import 3.93s, tests 778ms, environment 1.26s)


vite-runner memory (8 workers): min: 0.7 GB, avg: 1.9 GB, max: 3.3 GB
```

`Run regression` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > does not cancel while a creation is in flight 17ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > resets the form each time it reopens 27ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > browses folders: lists directories, goes in and up, uses one and creates one 39ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > shows a browser alert when listing fails 28ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > renders every theme slot through the DOM 27ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > exposes the IDecafComponent surface 17ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > follows the media service dark palette and honours enableDarkMode 14ms

 Test Files  1 passed (1)
      Tests  18 passed (18)
   Start at  22:30:28
   Duration  3.50s (transform 1.53s, setup 213ms, import 2.30s, tests 535ms, environment 327ms)


vite-runner memory (8 workers): min: 0.1 GB, avg: 1.7 GB, max: 2.8 GB
```

`node -e "for(const l of ['en','pt']){const m=require('./src/frontend/src/assets/i18n/'+l+'.json').harness.moda` - exit 0

```
(no output)
```

`python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/harness/modal'); want=set('harness-modal/README.md harn` - exit 0

```
(no output)
```

`python3 -c "import pathlib,re,sys; r=pathlib.Path('src/ui/harness/modal'); t=lambda p:(r/p).read_text(); m=t('` - exit 0

```
(no output)
```

`cd src/frontend && npx ng build harness-client --browser ../../workdocs/ai/specs/features/harness-modal/eviden` - exit 0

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

Application bundle generation complete. [12.279 seconds] - 2026-12-22T01:30:45.152Z

Output location: /home/demerson/development/pdm/harness/dist/harness-modal-probe
```
