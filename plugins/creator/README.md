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

Creator mode is loading-mode independent: the creator plugin activates in both
`source` and `npm` loading modes. Local `source` proposals still require a path
inside the configured source roots (`confineSource`); `files` proposals,
scaffolded proposals, and registry packages work in npm mode. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) for the matrix.

The package registers the five first-party creator skills and the creator theme
at boot (rank 50) and, after an unlock, the gated decaf-ts skill subset
(rank 60). It has no runtime side effects until the harness allowlists it.

#### What the console scaffolds

The id, class, table and service keys come from the whole package name (`@acme/harness-git` gives `acme-harness-git`);
plan refuses one already in use.

A request with no `source` or `files` writes a package in the structure of `plugins/dummy`: `GET /<id>/ping`, a
settings model with `GET`/`PUT /<id>/settings` (unless the request refuses settings) and a model tool (when asked),
with `src/` and its compiled `dist/`. No package script runs for it, as they need the packages of the harness, which
the confined build does not see. Once installed outside the repository it gets a `node_modules` link to them.

**It has no screen and no settings page**: screens are compiled with the application, from
`plugins/<id>/src/ui/plugin.ts`. Write a plugin with a screen in the repository. Proposals (`files`, `source`) that
import `@decaf-ts/harness` or `harness-core` are refused by the creator policy, so they cannot carry a screen either.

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
| `CREATOR__CONSOLE__SANDBOX_ROOT` | `<ctx.harnessHome>/creator-sandbox` (OS temp `harness-creator-sandbox` when no host folder) | Root for per-request build/preview/backup workspaces. |
| `CREATOR__CONSOLE__BUILD_STEP_TIMEOUT_MS` | `120000` | Per-step build/typecheck/test timeout. |
| `CREATOR__CONSOLE__BUILD_TIMEOUT_MS` | `300000` | Total build stage timeout. |
| `CREATOR__CONSOLE__BUILD_MAX_OUTPUT_BYTES` | `16384` | Bounded stdout/stderr tail size. |
| `CREATOR__CONSOLE__ALLOW_DEPENDENCY_INSTALL` | `false` | Explicit operator approval for `npm install --ignore-scripts` (D4 default no). |
| `CREATOR__CONSOLE__MAX_WORKSPACES` | `20` | Workspace retention cap. |
| `CREATOR__CONSOLE__RETAIN_APPLIED_DAYS` | `30` | Retention window for finished workspaces. |
| `CREATOR__CONSOLE__SOURCE_ROOTS` | *(empty)* | Comma-separated extra roots a local `source` may live under (the process cwd, the plugin root the cwd sits in when its nearest `package.json` declares `decaf.plugin`, and the sandbox root are always allowed). |
| `CREATOR__CONSOLE__MAX_FILES` | `2000` | Maximum files hashed per tree; trees beyond the cap are rejected, never truncated. |
| `CREATOR__CONSOLE__MAX_FILE_BYTES` | `2000000` | Per-file size cap; larger files are rejected, never left unhashed. |
| `CREATOR__CONSOLE__MAX_SNAPSHOT_BYTES` | `50000000` | Total bytes copied into a snapshot or backup. |

The state machine is `draft → planned → preview → approved → applied →
rolled_back` (plus `failed`/`cancelled`). The `/creator` console exposes the
request composer, plan/preview/diff review, an embedded approval-broker widget
(`<ngx-harness-approval-broker>`) for broker-routed guarded-tool approvals,
diagnostics, and
apply/rollback controls (testids: `creator-diagnostics`, `creator-policy`,
`creator-plan-source-kind`, `creator-preview-source-kind`,
`creator-preview-digest`, `creator-build`, `creator-confirm`,
`creator-approval-channel`, `creator-approval-warning`, `creator-apply`,
`creator-rollback`, `creator-rollback-unavailable`). `approvalChannel` is
`interactive` when guard mode is `ask` and a human approval handler is
configured, otherwise `unavailable`. Creator `approve`/`apply`/`rollback` are
human-only (D3) and use `POST /creator/requests/:id/approve|apply|rollback`;
they require a verified human credential (`HARNESS__APPROVAL__TOKEN`,
`HARNESS__AUTH__TOKEN`, `HARNESS__HOST__TOKEN`, or the desktop secret) or a
single-use session nonce minted by `POST /approvals/session`. The console sends
that nonce in `x-harness-approval-token`, a body-supplied `actor` is ignored,
and the recorded actor is server-derived (`HARNESS__APPROVAL__ACTOR`, default
`human`). Loopback with no configured credential fails closed with `401`;
read-only routes remain usable. Guarded-tool approvals use the broker
(`GET /approvals`, `GET /approvals/:id`, `POST /approvals/session`,
`POST /approvals/:id`, SSE `/sse/approvals/stream`) by default, and approval-kind
`/terminal/interactions/:id/{answer,cancel}` when the terminal plugin replaces
the approval handler; both paths enforce the same human credential/nonce,
server-derived actor, and loopback `401` fail-closed rules, and approval-kind
terminal cancellation follows the same auth rule. Creator mode is
loading-mode independent (D5), and the sandbox root persists at
`<ctx.harnessHome>/creator-sandbox` (the harness folder resolved by the owner and passed in `ctx.harnessHome`; OS temp `harness-creator-sandbox` when no host folder is given) with retention and boot reconciliation (D7).
Drive it over HTTP:

```bash
BASE=http://127.0.0.1:3080
id=$(curl -s -X POST "$BASE/creator/requests" -H 'content-type: application/json' \
  -d '{"prompt":"install a plugin called harness-sample"}' | jq -r .id)
curl -s -X POST "$BASE/creator/requests/$id/plan" >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/build" >/dev/null
curl -s "$BASE/creator/requests/$id/preview"; curl -s "$BASE/creator/requests/$id/diff"
# human credential or one-time nonce; the server derives the actor
APPROVAL_TOKEN=...
curl -s -X POST "$BASE/creator/requests/$id/approve" \
  -H 'content-type: application/json' -H "x-harness-approval-token: $APPROVAL_TOKEN" \
  -d '{"approved":true}' >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/apply" \
  -H "x-harness-approval-token: $APPROVAL_TOKEN" >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/rollback" \
  -H "x-harness-approval-token: $APPROVAL_TOKEN" >/dev/null
curl -s "$BASE/creator/requests/$id/audit"
```

`approve` requires an explicit boolean and a stored complete preview digest
(supply `previewDigest` to detect a stale review, mismatch returns 409); `apply`
re-verifies the build/preview digest immediately before touching the installed
plugin and installs only an immutable verified copy of the approved regular
files (symlinks, non-regular entries, extras, missing files, and truncated or
unhashed trees are rejected; policy scans every file and fails closed on
unreadable, unsupported, or oversized content), and install never auto-enables
a plugin. The model-facing `harness_improve` tool
exposes create/plan/build/preview/diff/get/list/audit/cancel only; human
approval and apply stay on the console or HTTP API. Apply/rollback are
idempotent and audited. Every response and audit row is redacted:
`env:`/`secret:` references survive only as references, and well-known token
shapes and environment secret values become `[REDACTED]`. Local `source` is
`realpath`-confined to the process cwd, the plugin root the cwd sits in (nearest
`package.json` declaring `decaf.plugin`), the sandbox root, or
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

This project is released under the license detailed in [LICENSE.md](./LICENSE.md).

By developers, for developers...

