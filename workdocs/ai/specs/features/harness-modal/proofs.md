# harness-modal proofs

**HEAD**: e35f101
**Tree**: dirty - plugins/browser/src/shared/constants.ts, plugins/browser/src/ui/browser-panel.component.html, plugins/browser/src/ui/browser-panel.component.spec.ts, plugins/browser/src/ui/browser-panel.component.ts, plugins/browser/src/ui/index.ts
**Shell**: /bin/sh
**Result**: 49 pass, 0 fail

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
| C34 | `run suitepath / ✓ harness-modal/harness-modal.component.spec.ts [C31]` | pass |
| C34 | `run suitepath / ✓ harness-modal/modal-layer-stack.spec.ts` | pass |
| C34 | `run suitepath / ✓ harness-modal/modal-resize.spec.ts` | pass |
| C34 | `run suitepath / ✓ harness-modal-section/harness-modal-section.component.spec.ts follows the dark palette` | pass |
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
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by fullscreen, and accepts the next one 32ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by size="full", and accepts the next one 35ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by resizable off, and accepts the next one 34ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by headless, and accepts the next one 35ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C30] stays open when a drag is released over the mask 21ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C11] reopens windowed and at the preset size 29ms
 ✓ |harness-client| ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C28] uses only harness tokens or light and dark pairs for colours 3ms

 Test Files  4 passed (4)
      Tests  57 passed (57)
   Start at  22:40:43
   Duration  4.07s (transform 3.36s, setup 943ms, import 5.12s, tests 860ms, environment 1.51s)


vite-runner memory (8 workers): min: 0.4 GB, avg: 1.8 GB, max: 3.3 GB
```

`Run suitepath` - exit 0

```
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by fullscreen, and accepts the next one 33ms
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by size="full", and accepts the next one 35ms
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by resizable off, and accepts the next one 34ms
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C27] ends a drag whose handle is removed by headless, and accepts the next one 40ms
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C30] stays open when a drag is released over the mask 19ms
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C11] reopens windowed and at the preset size 27ms
 ✓ |harness-client| ../ui/harness/modal/harness-modal/harness-modal.component.spec.ts > DcfHarnessModalComponent > size, fullscreen and resize > [C28] uses only harness tokens or light and dark pairs for colours 2ms

 Test Files  4 passed (4)
      Tests  57 passed (57)
   Start at  22:41:06
   Duration  4.41s (transform 3.59s, setup 1.05s, import 5.36s, tests 963ms, environment 1.57s)


vite-runner memory (8 workers): min: 0.5 GB, avg: 1.9 GB, max: 3.3 GB
```

`Run regression` - exit 0

```
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > does not cancel while a creation is in flight 12ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > resets the form each time it reopens 20ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > browses folders: lists directories, goes in and up, uses one and creates one 35ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > shows a browser alert when listing fails 19ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > renders every theme slot through the DOM 19ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > exposes the IDecafComponent surface 12ms
 ✓ |harness-client| ui/harness/workspaces/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec.ts > DcfHarnessNewWorkspaceDialogComponent > follows the media service dark palette and honours enableDarkMode 11ms

 Test Files  1 passed (1)
      Tests  18 passed (18)
   Start at  22:41:31
   Duration  4.15s (transform 1.95s, setup 326ms, import 2.68s, tests 421ms, environment 508ms)


vite-runner memory (8 workers): min: 0.5 GB, avg: 1.8 GB, max: 2.9 GB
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

Application bundle generation complete. [15.168 seconds] - 2026-12-22T01:41:51.943Z

Output location: /home/demerson/development/pdm/harness/dist/harness-modal-probe
```
