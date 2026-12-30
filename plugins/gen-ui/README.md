[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-genui

GenUI for the decaf harness: declarative inline UI through the ```decaf-ui fence, interactive components, an action loop back to the model, and the genui skill

![Licence](https://img.shields.io/github/license/decaf-ts/harness.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/harness?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/harness?style=plastic)

[![Build & Test](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/harness.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/harness.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/harness.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/harness.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/harness.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/harness.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-genui.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

GenUI for the decaf harness: declarative inline UI through the ```decaf-ui fence, interactive components, an action loop back to the model, and the genui skill

GenUI for the decaf harness: declarative, interactive UI emitted inline in an
assistant reply through the ```decaf-ui fence.

This package ports the audit-required surface of upstream
`@changfenhuang/dsh-genui` 0.16.0 (SAA-2026 verdict: CLEAN). It ships the
fence-teaching prompt sections, the `genui` skill, the shared spec guard, the
`render_ui` and `validate_decaf_ui` model tools, the turn-boundary fence-repair
loop, the action relay, and the `/genui` HTTP surface. The Angular renderer is
published separately as `@decaf-ts/for-angular/gen-ui`.

## Enable

The plugin is allowlist-gated. Add the package name to the harness plugin
allowlist and restart (or enable it from `POST /plugins/:id/enable`):

```bash
PLUGINS__ENABLED__0=@decaf-ts/harness-genui
```

## Configuration

All keys are nested under `genui` and use the usual `GENUI__...` override
syntax:

| Key | Default | Meaning |
|:--|:--|:--|
| `genui.fence.section` | `full` | `full`, `minimal`, or `false` |
| `genui.fence.feedback` | `true` | Enqueue one repair turn when a fence cannot render, or is drawn with a `progress` held at 0 or 100 |
| `genui.tools.renderUi` | `true` | Register `render_ui` |
| `genui.tools.validate` | `true` | Register `validate_decaf_ui` |
| `genui.actions.enabled` | `true` | Accept `POST /genui/actions` |
| `genui.assets.enabled` | `true` | Serve lazy engine assets from installed engines |
| `genui.assets.directory` | `dist/assets` | Legacy flat `.js` fallback folder inside the plugin package |
| `genui.surface.enabled` | `true` | Register the `/genui` controller |

## Wire use

- The model writes a ```decaf-ui`` block whose body is a JSON component tree.
- `validate_decaf_ui` is a pure local pre-flight check; `render_ui` renders a spec
  in the tool row and carries the repaired spec in `meta.presentationMeta`.
- A rendered interaction posts to `POST /genui/actions` with
  `{ sessionId, name, payload }`; the relay appends a durable `genui/action`
  event and enqueues `[genui-action] <name> <payload>` exactly as the composer
  would, so the model receives it as ordinary user input with provenance.
- Lazy engine bundles are fetched from `GET /genui/assets/:file?rev=...`. The server start downloads nothing. The first time a drawing needs one engine (Mermaid, Three.js or MapLibre), the renderer asks `POST /genui/assets/:engine/ensure` on the same controller and access rule as the drawing asset route (REST auth, no loopback restriction, so a remote authenticated user is not left without a drawing); the server downloads only that engine once (`plugins/gen-ui/src/shared/engines.ts`), pinned by version and SHA-512 into `<harness home>/externals/genui/<engine>/<version>/`, verified against `INSTALLED.json` on every serve. Concurrent drawings, tabs and servers on the same folder join the single install. An engine already in the installed folder, the legacy package folder or the Files `mermaid` extra is used with no download. While it comes the drawing shows its preparing text and redraws when ready; offline it shows the existing fallback and offers Try again. The settings `/genui/engines` routes and `genui.engines` live stream stay for manual install, cancel and remove; they are local-machine only.

## Develop

```bash
npm --workspace @decaf-ts/harness-genui run build
```

The guard, fence parser, and skill text come from the audited commit
`90c3617`; any upstream change requires a fresh audit before re-vendoring.


### How to Use

`@decaf-ts/harness-genui` is a `plugins/*` npm-workspace package. Build it, then
allowlist it when booting the harness. The default `source` loading mode reads
the built package from its own folder in place, so no npm-workspace symlink and
no `node_modules` staging copy is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-genui node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead.
`PLUGINS__MODE=auto` (the default) resolves to `source` when a compiled-source
root or plugin directory is configured. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) for the full
matrix and the [plugin catalog](../../workdocs/plugin-catalog.md) for what every
first-party plugin contributes.

See the [harness usage guide](../../workdocs/5-HowToUse.md) for configuration,
HTTP surface, and the full plugin lifecycle.


### Related

[![Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=harness)](https://github.com/decaf-ts/harness)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)



#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/harness/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](../../workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](../../workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

By developers, for developers...


## Settings

Settings: one `@table` model, `GenuiSettings`, registered and saved by `harness-genui-settings`
through `GET`/`PUT /genui/settings`, which answer also while the plugin is off (`registerAlways`).
While no row is saved the `GENUI__...` environment is in force; once saved, the row wins for the
fields of the model. The screen is the `HarnessPlugin` of `src/ui` (form, texts en/pt), and
`decaf.plugin.settings` of `package.json` repeats the `@panel` of the model. `surface` needs a restart, or the plugin off and on.
