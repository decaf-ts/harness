[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-modlens

Vision bridge for the decaf harness: typed image evidence from local files and SSRF-guarded remote URLs through inline API providers or agent CLIs, plus the modlens skill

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
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-modlens.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

Vision bridge for the decaf harness: typed image evidence from local files and SSRF-guarded remote URLs through inline API providers or agent CLIs, plus the modlens skill

Vision bridge for the decaf harness, ported from upstream `@liustack/modlens`
3.27.5 (`SAA-2057`, verdict CLEAN; capability-surface port only).

- **Tool:** `modlens_read_image` accepts a local path or an http(s) URL and
  returns typed evidence: summary, layout outline in reading order, full
  transcription, semantics, and uncertainty.
- **Providers:** Gemini API, Anthropic API, OpenAI-compatible endpoints,
  Antigravity CLI and Claude Code CLI. The chain fails over and reports every
  attempt with a redacted error.
- **Input gates:** magic-byte type sniffing, a 25 MB streaming cap, and an
  SSRF guard (private/reserved ranges, redirect re-validation, DNS pinning) on
  every remote download.
- **Agent isolation:** agent CLIs run in a throwaway cwd with only a 0600 copy
  of the image, fixed argv, no shell, and a scrubbed environment.
- **Skill:** the bundled `modlens` skill explains when to call the tool and how
  to configure providers.

Configuration is `Environment.accumulate` under the `modlens` group
(`MODLENS__PROVIDERS__*`, `MODLENS__DEFAULTS__*`, `MODLENS__TOOL__*`). Loading
is allowlist-gated by `PluginLoaderService`; see `AGENTS.md` for the binding
security invariants and dropped upstream surface.


### How to Use

`@decaf-ts/harness-modlens` is a `plugins/*` npm-workspace package. Build it, then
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
PLUGINS__ENABLED__0=@decaf-ts/harness-modlens node bin/harness.cjs web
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

Settings: one `@table` model, `ModlensSettings`, registered and saved by `harness-modlens-settings`
through `GET`/`PUT /modlens/settings`, which answer also while the plugin is off (`registerAlways`).
While no row is saved the `MODLENS__...` environment is in force; once saved, the row wins for the
fields of the model. The screen is the `HarnessPlugin` of `src/ui` (form, texts en/pt), and
`decaf.plugin.settings` of `package.json` repeats the `@panel` of the model. Provider keys, addresses and commands stay in the environment; keys are never stored nor returned.
