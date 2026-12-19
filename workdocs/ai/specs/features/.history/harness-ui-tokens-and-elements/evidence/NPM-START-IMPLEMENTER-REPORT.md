# npm start fix — implementer report

## Fix table

| File | Error group | Root cause | Fix |
|:--|:--|:--|:--|
| `src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.ts` | TS1005/TS1109/TS1128 cascade | Stray `baseClassName?: InputSignal<string> \| undefined;` inserted inside the `projectOptions` array literal; unused `InputSignal` import | Removed the stray line and the import |
| `plugins/browser/src/ui/browser-panel.component.ts` | Syntax | Same stray `baseClassName?: InputSignal<string> \| undefined;` inside the constructor | Removed the stray line and unused `InputSignal` import |
| `src/frontend/src/app/components/shell/header/header.component.ts` | TS2416 | Library `DcfHeaderComponent` now declares `theme` as `InputSignal<Partial<IHeaderTheme>>` and `resolvedTheme` | Declared `override readonly theme = input<Partial<IShellHeaderTheme>>()` and `resolvedTheme = computed(() => mergeTheme<IShellHeaderTheme>(shellHeaderTheme, this.theme()))` |
| `src/frontend/src/app/components/shell/header/header.component.html` | TS2339 | Template read the old class-map `theme` property | Reads `resolvedTheme().slot` |
| `src/frontend/src/app/components/shell/root-shell.component.ts` | TS2654 | Library `DcfBaseDirective` now requires abstract `theme` and `resolvedTheme` members | Added `theme` input, `resolvedTheme` computed via `mergeTheme`, and kept a `shellTheme` getter over it |
| `src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts` | TS2347 | `nativeElement` is `any`; generic type argument rejected on untyped call | Removed the type argument and cast the query result to `HTMLButtonElement \| null` |
| `src/ui/harness/board/harness-board-page/harness-board-page.component.html` | TS2339/TS2345 (Event) | Library kanban outputs were renamed with the `Event` suffix | Bound `taskSelectedEvent`, `selectionClearedEvent`, `taskMovedEvent`, `taskMoveRejectedEvent` |
| `src/ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.html` | TS2345 (Event) | Library tab output renamed to `tabChangeEvent` | Bound `(tabChangeEvent)` |
| `src/ui/harness/evals/harness-prompt-eval.page.ts` | NG8107 warning | `baseline()` inferred non-nullable though index access can be `undefined` | Typed `baseline` computed as `EvalVariantResult \| undefined` |
| `src/ui/harness/studio/harness-agentic-run.page.html` | NG8102 warnings | `??` on fully-keyed `Record<string, string>` theme maps | Replaced with `\|\|` fallback |
| `src/ui/harness/studio/harness-agentic-run.page.ts` | NG8113 warning | Unused `DcfInputFieldComponent` import | Removed from import and component `imports` |

## Commit scope note

The following files also carried the owner's pre-existing uncommitted edits and were committed with the fix:
`plugins/browser/src/ui/browser-panel.component.ts`,
`src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.ts`,
`src/ui/harness/evals/harness-prompt-eval.page.ts`,
`src/ui/harness/studio/harness-agentic-run.page.ts`.

## Gate evidence

Run: `CI=1 NO_COLOR=1 HARNESS__OPEN_BROWSER=false timeout 300 npm start`, log
`/home/demerson/.claude/jobs/ee4fc071/tmp/npm-start-clean.log`.

- `grep -c "\[ERROR\]"` = `0`
- Warnings: none
- Stayed up 60 s after ready: log line count unchanged (`98 -> 98`), no new output
- Ports bound: API `127.0.0.1:3480`, web `127.0.0.1:4210`
- `npx tsc -p tsconfig.json --noEmit`: exit 0 (no `Model<false>` errors remain)
- `npx tsc -p plugins/browser/tsconfig.json --noEmit`: exit 0

### First 15 lines

```
> @decaf-ts/harness@0.5.0 prestart
> npm run check:deps

> @decaf-ts/harness@0.5.0 check:deps
> node ./bin/check-decaf-packages.cjs

check-decaf-packages: @decaf-ts/ui-decorators@1.8.2 at node_modules/@decaf-ts/ui-decorators
check-decaf-packages: 29 workspace link(s) allowed; one physical copy each of 51 @decaf-ts runtime package(s)

> @decaf-ts/harness@0.5.0 start
> node bin/ng-serve.mjs

harness: using env file .env.local
```

### Last 15 lines

```
[web] chunk-DRQ76XPQ.js   | ion-select_3-entry |  77.03 kB | 
[web] chunk-JEQF2O27.js   | -                  |  76.56 kB | 
[web] chunk-KFBZ6WUU.js   | ion-app_8-entry    |  68.53 kB | 
[web] chunk-EDM4PFH7.js   | ion-item_8-entry   |  68.52 kB | 
[web] ...and 105 more lazy chunks files. Use "--verbose" to show all the files.
[web] 
[web] Application bundle generation complete. [9.409 seconds] - 2026-12-19T20:18:12.174Z
[web] 
[web] Watch mode enabled. Watching for file changes...
[web] NOTE: Raw file sizes do not reflect development server per-request transformations.
[web]   ➜  Local:   http://127.0.0.1:4210/
[api] harness: received SIGTERM, shutting down
[api] HARNESS__PORT=3480 node --env-file-if-exists=.env.local bin/harness.cjs web exited with code SIGTERM
--> Sending SIGTERM to other processes..
[web] cd src/frontend && ng serve exited with code SIGTERM
```

(The final four lines are the clean shutdown after the 60 s hold.)
