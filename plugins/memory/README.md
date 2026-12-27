[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-memory

Composable, layered memory for the decaf harness: working, project and cross-session layers, a provider registry, View/Route/Action receipts, prompt assembly and memory-backed skills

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
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-memory.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

Composable, layered memory for the decaf harness: working, project and cross-session layers, a provider registry, View/Route/Action receipts, prompt assembly and memory-backed skills

Composable, layered memory for the decaf harness, ported from upstream
`dsh-mnemon` 0.5.48 (SAA-2049, verdict CLEAN; capability-surface port only).

- **Layers:** working memory is in-process per session; project and
  cross-session memory persist through the decaf `ModelService` stack
  (`harness_memory_entries`).
- **Providers:** `MemoryProviderRegistryService` holds reversible provider and
  source registrations. `mnemon-native` is the only shipped provider; it
  contributes the three layered sources.
- **Views:** `MemoryViewService` composes a digested, session-pinned View per
  turn using the `default-three-tier` strategy. Views offer exact route ids
  (`search`, `recall`, `related`, `inspect`) and action ids (`mutate`), bound to
  host-side read grants and bounded by the View budget.
- **Tools:** `mnemon_view_route` (read) and `mnemon_view_action` (write,
  approval-required) execute only ids offered by the current View.
- **Prompt assembly:** `agent/pre-step` adds `mnemon:strategy`,
  `mnemon:runtime-memory` and `mnemon:view` sections. Memory text is always
  inside a labeled quoted envelope; the snapshot and View are composed once per
  turn. When the agent of the conversation asks for no memory
  (`payload.useMemory === false`), the handler adds no section and removes the
  memory sections and the two memory tools from that turn.
- **Skills:** `MemorySkillProvider` catalogues project and cross-session skill
  entries through `SkillRegistryService`; `save()` writes them back to memory.
- **Session info line:** the session info box shows whether memory is on, with a link to its settings (slot
  `workspace.info.environment`, no component); the line follows the plugin switch without a reload.

Configuration is `Environment.accumulate` under the `memory` group. Loading is
allowlist-gated by `PluginLoaderService`; see `AGENTS.md` for the binding
security invariants.


### How to Use

`@decaf-ts/harness-memory` is a `plugins/*` npm-workspace package. Build it, then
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
PLUGINS__ENABLED__0=@decaf-ts/harness-memory node bin/harness.cjs web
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

Settings: one `@table` model, `MemorySettings`, registered and saved by `harness-memory-settings`
through `GET`/`PUT /memory/settings`, which answer also while the plugin is off (`registerAlways`).
While no row is saved the `MEMORY__...` environment is in force; once saved, the row wins for the
fields of the model. The screen is the `HarnessPlugin` of `src/ui` (form, texts en/pt), and
`decaf.plugin.settings` of `package.json` repeats the `@panel` of the model. The skill version routes follow a restart, or the plugin off and on.
