# Baseline gates

Base commit: `4424bf02612c84154fd022a22b5d0fcd1c76a708` (branch `task/right-panel-terminal`).

| Gate | Command | Result |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (3.1 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | raw exit 2, 348 errors, all `TS6059`; non-`TS6059` count 0 (3.0 s) |
| Lint, touched area | `npx eslint src/ui/harness/workspaces/harness-workspace-inspector src/frontend/src/app/plugins/right-panel.registration.ts src/frontend/src/app/components/workspace-panel-stubs/workspace-panel-stubs.registration.ts src/frontend/src/app/pages/workspace/WorkspacePageModel.ts` | exit 0, no issues (0.45 s) |
| PTY contract integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/terminal/terminal-pty-contract.test.ts --runInBand --verbose` | 2 passed (1.5 s) |
| Frontend app spec runner | `npm run test:frontend -- 'src/app/plugins/open-with.registration.spec.ts'` | 1 file, 5 tests passed (13.9 s) |
| Frontend `src/ui` spec runner | `npm run test:frontend -- 'src/ui/harness/workspaces/harness-workspace-files-tab/harness-workspace-files-tab.component.spec.ts'` | exit 1: no tests found; `src/ui/**/*.spec.ts` is outside the Angular test discovery (TICKET-20-12-2026-04) |

Known pre-existing failures recorded by other artifacts (not re-run here): Jest
`tests/unit/frontend` harness-ui standards failures and 11 `src/app/components/**`
spec failures are BUG-21-12-2026-19. Root `tsc` and the filtered frontend
typecheck are green.

## Blocker check (resolved)

- `node_modules/@decaf-ts/for-angular` is a symlink to `../../angular-lib`.
- `angular-lib/package.json` (version 1.7.2) declares `./terminal` types
  `./types/decaf-ts-for-angular-terminal.d.ts` and default
  `./fesm2022/decaf-ts-for-angular-terminal.mjs`, and lists `@xterm/xterm
  ^6.0.0` and `@xterm/addon-fit ^0.11.0` as optional peer dependencies.
- `angular-lib/types/decaf-ts-for-angular-terminal.d.ts:792-903` declares
  `TerminalEmulatorComponent` (`ngx-decaf-terminal-emulator`) with inputs
  `writable`, `scrollback`, `maxCols`, `maxRows`, `ariaLabel`, `fontFamily`,
  `fontSize`, plus outputs `dataEvent` and `resizeEvent` and public methods
  `write(data)` and `reset(snapshot?)`.
- `angular-lib/fesm2022/decaf-ts-for-angular-terminal.mjs` contains the
  compiled `TerminalEmulatorComponent` class.
- `node_modules/@xterm/xterm` (6.0.0) and `node_modules/@xterm/addon-fit`
  (0.11.0) are present, with `lib/xterm.mjs`, `css/xterm.css` and
  `lib/addon-fit.mjs`; they are not yet declared in the harness root
  `package.json`.
