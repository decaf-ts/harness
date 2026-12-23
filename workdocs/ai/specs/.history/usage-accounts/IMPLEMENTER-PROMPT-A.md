# Track A: the plugin is `usage` (spec usage-accounts, story S0)

Close C33 to C42 and C44 to C51 of `checks.md`. C40 with the saved calls and C43 depend on track B: until its commit is here, C40 uses the rows its test gives, and you leave C43 to B. C46 is a walk: do it yourself in the running application.

Skills: `harness-plugin`, `harness-ui-components`, `harness-settings`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-renderer`, `decaf-angular-pages`, `decaf-angular-route-access`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`; global `frontend-design` and `accessibility-audit`. The owner asked for the pattern of the skills right now, so that no repair round is needed.

Follow the "Prompt" section of `/home/demerson/.claude/skills/skt-teams/references/prompt-frontend.md`, with these slots:

- ANALOG: `plugins/providers/src/ui/` (layout, `components/list`, `plugin.ts`, `shell.ts`) for the plugin and its components; `plugins/workspaces/src/ui/slots.ts` for the slot; `src/frontend/src/app/pages/home/HomePageModel.ts` for the page; `plugins/core/src/ui/components/settings/tabs/README.md` for the tabs. The content itself is the two present screens in `src/ui/harness/usage/`.
- FACTS: the tables of `guide.md`, section S0.
- BROWSER: delegate verifies. Use a server and an application of your own, on free ports, with a data folder and `HARNESS__HOME` under your scratch folder, never the ones of the owner. Evidence goes in `workdocs/ai/specs/features/usage-accounts/evidence/`.
- GATES: the `Run structure` and `Run ui` lines of `checks.md`, the specs and tests of the consumers you change, the frontend typecheck, `npm run lint`.

First commit: the pure move with `git mv`. Then the rewrite. `node_modules/@decaf-ts/harness-cost` is a relative link: replace it by hand with `node_modules/@decaf-ts/harness-usage -> ../../plugins/usage`.

## Files to change

- plugins/cost/**
- plugins/usage/** (not `src/backend` readers and services, which are of track D)
- src/ui/harness/usage/**
- src/ui/harness/public-api.ts
- src/ui/harness/ai/i18n.spec.ts
- src/ui/harness/shell/harness-destinations.ts
- src/ui/harness/shell/harness-destinations.spec.ts
- plugins/providers/src/ui/**
- src/frontend/**
- plugins/extensions-marketplace/src/catalog.ts
- src/backend/core/config.ts
- package.json, package-lock.json (only the entries of the renamed plugin, by hand)
- AGENTS.md, PARITY.md, README.md, workdocs/5-HowToUse.md, workdocs/user-guide/**
- tests/unit/structure/**, tests/unit/frontend/**, tests/unit/plugins/ai-bundles.test.ts, tests/e2e/**
- tests/integration/server/usage-accounts.plugin.test.ts and the present server tests that name the old package

## Rules of every track

Working folder, the only place you may write: `/home/demerson/development/pdm/harness/.claude/worktrees/usage-and-claude-cli` (branch `spec/usage-and-claude-cli`). It is installed and built. Other tracks work in the same folder at the same time.

- Read whole before the first edit: the `plan.md`, `checks.md` and `guide.md` of your spec, the root `AGENTS.md`, `workdocs/ai/project/instructions.md`, and the skills named below in `workdocs/ai/skills/<name>/SKILL.md` with the references they send you to. The plan and the checks bind; the guide saves reading, and its line numbers may drift.
- There is no planner: before you change anything, run the present tests of your files and write the result in your report as the baseline. A failure that is already there is not yours.
- Tests come from the checks: each `it` starts with its check id and the title of its proof line. A check changes only with the owner: never edit `plan.md` or `checks.md`. Commit rules and the way to build: `/home/demerson/.claude/skills/spec-lean/references/build.md`.
- Write only the files of your list. A file that belongs to another track: write the text or the change it needs in your report, under `## For other tracks`. A new file inside your folders is yours.
- `git add <paths>` and `git commit -- <paths>`, only your paths. If `.git/index.lock` exists, wait and try again. Subject `DECAF-895 <type>(<scope>): <summary>`. No AI attribution line, no push, no stash, no reset, no branch change.
- What writes `lib/` or `dist/`, or boots the built server or the application, runs under `flock /tmp/claude-1000/s/125786440501/scratchpad/build.lock <command>`. Jest and vitest by file, and typecheck, run without it. No full suite.
- A failure in a file of another track is not yours: try again later, or report it.
- No `npm install` or `npm ci`: the lockfile does not match `package.json` at the base commit.
- `src/frontend/src/environments/environment.ts` shows as modified by the build: never commit it.
- Never open `.env*`, a provider file or the login file of a CLI. Never call a real provider. Never start the real `claude`.
- `/home/demerson/development/saaskit/harness/dsh` is the owner's code: read and copy from it, never change it. `/home/demerson/development/_ai/agent-orchestrator` is read only, and no code is copied from it.
- Everything in the repository is in English. Name no third-party product as a visual reference.
- Report: `REPORT-<track>.md` in the folder of your spec: what changed, the baseline, the real output line of each check, deviations, `DECISION FLAGGED FOR REVIEW` lines, `## For other tracks`, tokens. Commit it with your last slice. Your final message has at most 15 lines and ends with `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
- No browser validation (owner decision, 2026-12-23): do not open the application, walk a screen or take screenshots. The owner does it, and a fix round follows if needed. A check that is a walk is reported as `not run: the owner walks it`, with its steps. This wins over any other line of this prompt.
