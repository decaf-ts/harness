# ui-env — implementation report

**Task**: one environment template at the repository root that onboards every
variable the harness needs and feeds the generated Angular client environment.
**Branch**: `refactoring`, work in place, no worktree, no push.

## What changed

### 1. Root `.env.template`

One `KEY=VALUE` template at the repository root (33 keys), grouped by comment
sections, with every default already filled. The comment immediately above a
key is its prompt/documentation and is preserved in the generated file.
`# --- Required` opens the only prompted block and `# --- Optional` closes it.
Only `HARNESS__LLM__PROVIDER`, `HARNESS__LLM__BASE_URL`,
`HARNESS__LLM__API_KEY` and `HARNESS__LLM__MODEL` sit inside it, so onboarding
asks at most four questions. `HARNESS__LLM__TIMEOUT_MS` sits before the marker
and is defaulted. `HARNESS__AUTH__TOKEN`, `CREATOR__WITH_AI__KEY` and
`CRYPTO__ENCRYPTION_KEY` carry the `openssl rand -hex 32` marker and are
generated silently. The web-client keys (`HARNESS_API_BASE_URL`,
`HARNESS_API_TOKEN`, `HARNESS_PLUGIN_UI_BASE`, `HARNESS_PLUGIN_ASSET_BASE`,
`HARNESS_PLUGIN_STYLESHEET_ORIGINS`, `HARNESS_PLUGIN_UI_DYNAMIC`,
`DECAF__I18N__ENABLED`) are defaulted in their own section.

Key set: `APP_NAME`, `HARNESS__HOST`, `HARNESS__PORT`, `HARNESS__HOME`,
`HARNESS__PROFILE`, `HARNESS__GUARD`, `HARNESS__CORS__ORIGINS`,
`HARNESS__AUTH__TOKEN`, `PERSISTENCE__ADAPTER`, `PERSISTENCE__ROOT`,
`PERSISTENCE__WATCH`, `LOGGING__LEVEL`, `PLUGINS__MODE`,
`PLUGINS__ENABLED__0`, `PLUGINS__ROOTS__0`, `PLUGINS__DISABLED__0`,
`HARNESS__LLM__TIMEOUT_MS`, `HARNESS__LLM__PROVIDER`,
`HARNESS__LLM__BASE_URL`, `HARNESS__LLM__API_KEY`, `HARNESS__LLM__MODEL`,
`CREATOR__WITH_AI__ENABLED`, `CREATOR__WITH_AI__KEY`,
`CRYPTO__ENCRYPTION_KEY`, `HARNESS__WEB__SEARCH__ENABLED`,
`HARNESS__WEB__SEARCH__API_KEY`, `HARNESS_API_BASE_URL`,
`HARNESS_API_TOKEN`, `HARNESS_PLUGIN_UI_BASE`, `HARNESS_PLUGIN_ASSET_BASE`,
`HARNESS_PLUGIN_STYLESHEET_ORIGINS`, `HARNESS_PLUGIN_UI_DYNAMIC`,
`DECAF__I18N__ENABLED`.

### 2. `bin/init-env.mjs`

Moved from `frontend/bin/` and adapted to the root template. It writes the
gitignored root `.env.<context>` (default `local`), mode `600`, preserving the
template comments. Defaults are copied, never prompted; only entries in the
`# --- Required` range prompt on a TTY; `openssl rand -hex 32` entries are
generated with `node:crypto` (32 random bytes, 64 hex characters). `--defaults`
or a non-TTY stdin writes every default without asking, and the TTY overwrite
confirmation is kept. The old `frontend/envs/` tree and scripts were deleted.

### 3. `bin/patch-env.mjs`

Moved from `frontend/bin/` and adapted to the root template. It starts from the
template defaults, overlays the optional root `.env` and the required root
`.env.<context>` (`ENV_CONTEXT`, default `local`), derives
`api.host` from `HARNESS__HOST:HARNESS__PORT`, mirrors
`HARNESS__AUTH__TOKEN` into an empty `HARNESS_API_TOKEN`, and expands the
source body into `frontend/src/environments/environment.ts` with `app`, `env`,
`api: { host, protocol, baseUrl }` and a `client` section. Unresolved `${KEY}`
placeholders exit `1` before anything is written. The env parser also accepts
an optional `export ` prefix and matching quotes so the owner's existing
shell-style `.env.local` loads unchanged.

### 4. Browser globals

`frontend/src/app/runtime/browser-environment.ts` exports
`applyEnvironmentToGlobals(environment = Environment, scope = globalThis)`. It
publishes `HARNESS_API_BASE_URL`, `HARNESS_API_TOKEN`,
`HARNESS_PLUGIN_UI_BASE`, `HARNESS_PLUGIN_ASSET_BASE`,
`HARNESS_PLUGIN_STYLESHEET_ORIGINS`, `HARNESS_PLUGIN_UI_DYNAMIC` and
`DECAF__I18N__ENABLED` for non-empty configured values, derives the API base
from `protocol://host` when `api.baseUrl` is empty, and never overwrites a
global the embedding page already set. `frontend/src/main.ts` calls it before
`bootstrapApplication`. `resolveHarnessApiBase` keeps its precedence: global >
`Environment.api` > loopback default.

### 5. Scripts, ignores, tooling

`env:init`, `patch-env:local|dev|prod` now run `bin/*.mjs`;
`prestart`, `prebuild` and `prebuild:prod` are unchanged. `.gitignore` ignores
`/.env` and `/.env.*` and keeps `!.env.template`. `jest.config.cjs` matches
`bin/*.spec.ts` instead of `frontend/bin`, the `test:unit`/`test:all` path
patterns include `/bin/`, and the dead `frontend/bin/**/*.mjs` ESLint globals
block was removed.

### 6. Docs

`frontend/AGENTS.md` and `PARITY.md` describe the root template and scripts;
README gains a short "Environment onboarding" subsection under Configuration.
No current architecture doc points at `frontend/envs` or `frontend/bin`.

## Deviations from the plan

- `HARNESS__LLM__API_KEY` moved into the `# --- Required` block and
  `HARNESS__LLM__TIMEOUT_MS` before it, so the prompted range is exactly the
  four keys the coordinator named and every other key is defaulted.
- The template's header no longer spells the literal `openssl rand -hex 32`
  marker, and secret detection reads only the comment block after the last
  blank line: the with-ai whole-block scan made the header mark `APP_NAME` as a
  secret.
- `bin/patch-env.mjs` parses `export KEY=VALUE` and quoted values (the template
  itself uses neither) so the owner's existing root `.env.local` works without
  being rewritten.
- `README.md` documents onboarding because `patch-env` requires the context
  file, so a fresh checkout needs `npm run env:init` before `npm run build` or
  `npm run start`.
- The generated `environment.ts` committed in this round is the template-default
  version (`127.0.0.1:3080`); the build gate regenerates it from the local
  `.env.local` (`127.0.0.1:3480`) and the working tree copy was restored to the
  committed defaults afterwards.

## Difficulties

- The root `.env.template` already existed untracked and was listed in
  `.git/info/exclude`; the first slice needed `git add -f`. The `.gitignore`
  negation (`!.env.template`) now outranks the local exclude.
- ESM imports evaluate before the `main.ts` body, so `app.config` reads
  `DECAF__I18N__ENABLED` before `applyEnvironmentToGlobals()` publishes it (see
  the flagged decision). The default `true` is unaffected; the embedding page
  still wins because it sets the global before the bundle runs.
- Non-TTY `env:init` overwrites an existing `.env.<context>` without a prompt
  (the prior behaviour, kept because the coordinator defined non-TTY as
  "writes every default"); use `--context` or a backup when re-running it over
  a populated file.

## Flagged decisions

DECISION FLAGGED FOR REVIEW: `applyEnvironmentToGlobals()` is called in the
`main.ts` body exactly as briefed vs a side-effect module imported before
`app.config` — the brief's placement keeps the diff minimal and publishes every
global before bootstrap, but the generated `DECAF__I18N__ENABLED=false` is read
by `app.config` at module-evaluation time, before the call, so only an
embedding page (or a consumer reading the global later) can disable i18n.

DECISION FLAGGED FOR REVIEW: the generated `frontend/src/environments/environment.ts`
stays tracked while `.env.*` are ignored vs gitignoring the generated file — the
brief scopes `.gitignore` to the env files, but every `prebuild`/`prestart`
with a local `.env.local` rewrites a tracked file (for example
`HARNESS__PORT=3480`), and the committed copy is now a template-default
snapshot.

DECISION FLAGGED FOR REVIEW: `HARNESS_API_TOKEN` mirrors
`HARNESS__AUTH__TOKEN` at generation time vs leaving the mirror out of the
generated file — the brief requires the mirror, but once `env:init` generates a
server token, the next `patch-env` writes it into the tracked
`environment.ts`; a deployment that commits that file would leak the token.

DECISION FLAGGED FOR REVIEW: `bin/patch-env.mjs` requires `.env.<context>` vs
falling back silently to template defaults — a missing file fails the build
with the `env:init` hint, so `prebuild:prod` cannot ship a development default;
a fresh checkout must onboard first.

## Changed files

- `.env.template` (new, root)
- `bin/init-env.mjs` (new, moved from `frontend/bin/`)
- `bin/patch-env.mjs` (new, moved from `frontend/bin/`)
- `bin/patch-env.spec.ts` (new, moved from `frontend/bin/`)
- `frontend/bin/{init-env.mjs,patch-env.mjs,patch-env.spec.ts}` (deleted)
- `frontend/envs/{env.template,.env.local,.env.dev,.env.prod}` (deleted)
- `frontend/src/app/runtime/browser-environment.ts` (new)
- `frontend/src/app/runtime/browser-environment.spec.ts` (new)
- `frontend/src/environments/types.ts` (modified: `client` section)
- `frontend/src/environments/environment.ts` (regenerated)
- `frontend/src/main.ts` (modified: publish globals before bootstrap)
- `package.json` (modified: root scripts, test path patterns)
- `jest.config.cjs` (modified: `bin/*.spec.ts`)
- `eslint.config.js` (modified: drop the `frontend/bin` block)
- `.gitignore` (modified: `/.env`, `/.env.*`, `!.env.template`)
- `frontend/AGENTS.md` (modified)
- `PARITY.md` (modified)
- `README.md` (modified: onboarding subsection)
- `workdocs/ai/specs/features/ui-env/REPORT.md` (this report)

## Proof results

### Affected gates

`NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="(frontend/src/app/runtime/browser-environment|frontend/src/app/services/harness-api.client|bin/patch-env)"`:

```
Test Suites: 4 passed, 4 total
Tests:       18 passed, 18 total
```

`node bin/init-env.mjs --context local` in a temporary tree copy (non-TTY),
then comparing the generated key list with the template:

```
Generated HARNESS__AUTH__TOKEN.
Generated CREATOR__WITH_AI__KEY.
Generated CRYPTO__ENCRYPTION_KEY.
Wrote /tmp/harness-init-env-check/.env.local
exit=0
KEYS MATCH
33 keys
600 .env.local
```

### Final gates

- `npx tsc -p tsconfig.json --noEmit` — exit 0, no output.
- `cd frontend && npx tsc -p tsconfig.app.json --noEmit` — exit 0, no output.
- `npm run lint` — exit 0 (`eslint .`, no findings).
- `npm run build` — exit 0; `prebuild` regenerated
  `frontend/src/environments/environment.ts`, then
  `Scripts built successfully.`
- `node bin/harness.cjs --help` — exit 0, usage and command list printed.
- `npm run test:unit` — exit 0, detached, 281.976 s:
  `Test Suites: 1 skipped, 346 passed, 346 of 347 total`;
  `Tests: 11 skipped, 3267 passed, 3278 total`. Both new specs appear as
  `PASS` (`bin/patch-env.spec.ts`,
  `frontend/src/app/runtime/browser-environment.spec.ts`).

## Tokens

- planner: not available (no planner token counters in this run)
- implementer: not available (the harness exposes no token counters to this delegate)
