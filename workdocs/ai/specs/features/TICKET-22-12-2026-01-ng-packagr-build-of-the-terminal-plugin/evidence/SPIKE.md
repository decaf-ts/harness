# Spike

Run on 2026-12-21 in a `mktemp -d` copy of `57c14eb` with a copy of `node_modules`. The checkout was not changed.
Files that worked: `recipe/`. Screenshot: `spike-outside-app.png`.

## The entry builds

`ng-packagr` 21.2.7 with the repository's TypeScript 6.0.3 (its peer range says below 6.0; it worked). About 2 s.
The entry has 39 kB of code and 15 kB of types.

| Trap | What it did | Answer in the recipe |
| --- | --- | --- |
| `rootDir` is the folder of the entry file | `../shared` is outside it; TypeScript crashed with an unrelated `Cannot destructure property 'pos'` | stage copy, `../shared/...` rewritten to the package's own `./shared` |
| `package.json` must sit beside `ng-package.json` | the mandatory `src/ui` tree has none | written in the stage only |
| `build-scripts` rewrites `exports` in `package.json` on every build | it dropped the `types` of the `./ui` object; the consumer then failed with TS7016 | `./ui` is a plain string and the types are `.d.mts` beside the module |
| nested `dist/ui/package.json` | it would shadow `sideEffects` of the plugin | deleted after the build |
| `HarnessError` from `@decaf-ts/harness/shared` | the published `@decaf-ts/harness` is 0.4.0 and has no `./shared` | the two client errors extend `TerminalError` |

## An app with no harness

Angular 21 app, packed plugin (`npm pack`), own in-memory transport, Chrome:

```
status  Connected  | one TerminalSettings class: true
rows ["fake$ echo outside-ok","outside-ok","fake$"] http requests to /terminal/pty: 0
```

Development and production builds both pass. npm installed no Nest and no harness package.

**It works only with the local `angular-lib` build of `@decaf-ts/for-angular`, packed for the test.** With the published
1.7.2 the install succeeds and the app cannot work: that version has no `DcfButtonComponent`, `DcfIconComponent` or
`TerminalEmulatorComponent`, although the local build carries the same version number. Its `./terminal` entry exports only
the approval, question and surface components. It also asks for Ionic 8, the local build for Ionic 9.

What the app installed and provided: `spike-outside-app-package.json` and `recipe/consumer/src`:

- packages: the plugin, `@decaf-ts/for-angular` with its peers (Angular 21, Ionic, `ionicons`, `rxjs`), `@ngx-translate/core`, `@xterm/xterm`, `@xterm/addon-fit`, `reflect-metadata`, `tslib`. Without the xterm packages the build fails;
- TypeScript `skipLibCheck: true`: the types of the published decaf packages do not pass without it;
- a `globalThis.process` with `env` before the app starts, which the decaf packages read;
- Tailwind 4 with an `@source` on the plugin's `dist/ui`. Without it the border and hover colours of the panel are missing;
- the seven `--dcf-harness-*` colours the panel uses, and the eight `harness.workspace.rightPanel.terminal.*` texts;
- its transport, through `provideTerminalPtyTransport`.

## The dependency, without an install in the checkout

`npm install -D ng-packagr` stops with ERESOLVE (Ionic). `--legacy-peer-deps` rewrites the lock file: 44 packages removed
and 192 entries changed. `--force` with `--package-lock-only` only adds: 34 entries, none removed, none changed. 3 of the 34
are `plugins/open-with`, missing from the lock file today.

Procedure that worked, in a scratch folder with the two root manifests and every workspace `package.json`:

1. `npm install -D ng-packagr@^21.2.7 --package-lock-only --ignore-scripts --force`
2. `node compare-lock.cjs <base lock> package-lock.json` exits 0
3. `npm ci --force --ignore-scripts`
4. copy the 20 folders of `recipe/added-packages.txt` into the checkout's `node_modules` (15 MB). None exists there, so
   nothing is overwritten and the local `@decaf-ts/for-nest` and `for-angular` are not touched.

npm marks every `ng-packagr` version as deprecated in favour of `@angular/build:library`. That builder is in
`@angular/build` 22.3.2 and not in 21.2.34, the last 21.

## This repository

| Check, in the copy | Result |
| --- | --- |
| three frontend typechecks, `ng build` | exit 0 |
| terminal and `terminal-panel*` specs | 42 passed |
| `plugin-ui-exports.test.ts` | breaks: Node cannot load an Angular entry. Passes with `./shared` |
| `terminal-plugin-structure.test.ts` | two tests must learn the new manifest: dependencies (lock file) and exports |
| server suites | 22 passed; in a later run `terminal-approval-timeout` failed by time-out, see `REPORT.md` |
| `npm run build:plugins` | exit 0, 72 s in total. The terminal build went from 3.5 s to about 5 s |

`with-ai-dependency-edge.test.ts` failed in the copy because it needs a vendored folder that git ignores.
