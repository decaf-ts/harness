[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-creator

Creator-mode plugin for the decaf harness: the five first-party creator skills, the creator theme, and an optional gated decaf-ts skill subset. @decaf-ts/with-ai is a build-time devDependency only.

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
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-creator.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

Creator-mode plugin for the decaf harness: the five first-party creator skills, the creator theme, and an optional gated decaf-ts skill subset. @decaf-ts/with-ai is a build-time devDependency only.


### How to Use

`@decaf-ts/harness-creator` is a creator-mode plugin for the decaf harness. It
is a `plugins/*` npm-workspace package discovered through the allowlist-gated
plugin loader.

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot with the creator plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-creator node bin/harness.cjs web

# the dev shortcut also unlocks the gated decaf subset from ./.with-ai
npm run start:creator
```

Creator mode is only available in `source` loading mode, because creator
scaffolding works against plugin source folders. In `PLUGINS__MODE=npm` the
creator bundle is skipped at boot with an informational log and boot does not
fail; an explicit `enable("@decaf-ts/harness-creator")` in npm mode raises a
clear `PluginLoadError`. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) for the matrix.

The package registers the five first-party creator skills and the creator theme
at boot (rank 50) and, after an unlock, the gated decaf-ts skill subset
(rank 60). It has no runtime side effects until the harness allowlists it.

#### Creator console

When the host bundle exposes `registerModel` and the live plugin loader
(`context.plugins`), the plugin also mounts the optional **creator console** at
`/creator`. It is the request → plan → isolated sandbox build/preview → diff →
explicit approval → apply/rollback pipeline for installing, updating, or
removing plugins. Disable it while keeping the skills with
`CREATOR__CONSOLE__ENABLED=false`.

| Variable | Default | Meaning |
|:--|:--|:--|
| `CREATOR__CONSOLE__ENABLED` | `true` | Mount the `/creator` console when the host supports it. |
| `CREATOR__CONSOLE__SANDBOX_ROOT` | *(empty → OS temp dir)* | Root for per-request build/preview/backup workspaces. |
| `CREATOR__CONSOLE__SOURCE_ROOTS` | *(empty)* | Comma-separated extra roots a local `source` may live under (the process cwd and the sandbox root are always allowed). |
| `CREATOR__CONSOLE__MAX_FILES` | `2000` | Maximum files hashed per tree. |
| `CREATOR__CONSOLE__MAX_FILE_BYTES` | `2000000` | Per-file size cap; larger files hash as `unhashed:<size>`. |
| `CREATOR__CONSOLE__MAX_SNAPSHOT_BYTES` | `50000000` | Total bytes copied into a snapshot or backup. |

The state machine is `draft → planned → preview → approved → applied →
rolled_back` (plus `failed`/`cancelled`). Drive it over HTTP:

```bash
BASE=http://127.0.0.1:3080
id=$(curl -s -X POST "$BASE/creator/requests" -H 'content-type: application/json' \
  -d '{"prompt":"install a plugin called harness-sample"}' | jq -r .id)
curl -s -X POST "$BASE/creator/requests/$id/plan" >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/build" >/dev/null
curl -s "$BASE/creator/requests/$id/preview"; curl -s "$BASE/creator/requests/$id/diff"
curl -s -X POST "$BASE/creator/requests/$id/approve" -H 'content-type: application/json' \
  -d '{"approved":true,"actor":"operator"}' >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/apply"
curl -s -X POST "$BASE/creator/requests/$id/rollback"
curl -s "$BASE/creator/requests/$id/audit"
```

`approve` requires an explicit boolean, `apply` requires both `approved` and a
persisted preview, and install never auto-enables a plugin. Apply/rollback are
idempotent and audited. Every response and audit row is redacted:
`env:`/`secret:` references survive only as references, and well-known token
shapes and environment secret values become `[REDACTED]`. Local `source` is
`realpath`-confined to the process cwd, the sandbox root, or
`CREATOR__CONSOLE__SOURCE_ROOTS`, and a `registry` must be an `http(s)` URL
without embedded credentials that does not target a literal loopback, private,
link-local, or metadata host. `CreatorRequest` and `CreatorAuditEvent` are
persisted but kept off the generated CRUD routes.

See the [harness usage guide](../../workdocs/5-HowToUse.md#shipped-plugin-decaf-ts-harness-creator-creator-console)
for the full flow, and [plugin development](../../workdocs/plugin-development.md).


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

