# Track J: the tab "CLIs" of the providers settings (spec claude-cli-provider, story S7), and the CLI in the usage accounts

Close C51 to C57 and C59 of `checks.md`. C58 is a walk: report it as `not run: the owner walks it`, with its steps.

The API is ready: tracks E, F, G and H are approved. Track I (live conversation) works at the same time on `plugins/providers/src/cli/backend`: never change a file there. If the screen needs something the API does not give, write it in the report under `## For other tracks` and go on with what there is. The tabs of the section exist since the spec `usage-accounts`: read `plugins/providers/src/ui/slots.ts`, `ui/components/tabs/` and `ProvidersTabsLayoutModel`. The order is "Por chave", "CLIs", then the tabs of other plugins.

Read "Screen (S7)" of `guide.md`, `texts.md` whole (it binds), and the lines "Screen" and "Usage accounts" of `REPORT-E.md`. From them:

- `list`, `pane` and `models` of the providers plugin read their state from `DcfHarnessProvidersService`. First give it to them through a token whose default is that service, with the present specs green, in a commit of its own. Then provide the state of the CLIs.
- `mcpServers` and `environment` are lists of objects declared as `textarea`: they need a control that edits a list. Look for one that exists before you make it. If one is needed, it breaks AC 49 ("the only new part SHALL be the rows of the quota"): use what exists, for example one line for each entry, and flag the decision.
- The word `claude` is in no file of `src/cli/ui` (check C64): it comes from the API or from the JSON of the texts.
- C59: `GET /usage/accounts` lists a CLI that is on, `kind: "cli"`, with its windows. The place is marked in `plugins/usage/src/backend/UsageAccountsService.ts`; `account(id)` needs it too. Get the service with `Service.get("harness-cli")` behind a local interface, with no import between the plugins.

The owner asked more than once for pages and components in the pattern of the skills right now, with no repair round.

Skills, each whole, with the references they send you to: `harness-settings`, `harness-ui-components`, `harness-plugin`, `decaf-angular`, `decaf-angular-renderer`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`; global `frontend-design` and `accessibility-audit` (from the code, with no browser). Follow the "Prompt" section of `/home/demerson/.claude/skills/skt-teams/references/prompt-frontend.md`, with `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` as the ANALOG; its browser steps do not apply.

## Files to change

- plugins/providers/src/cli/ui/**
- plugins/providers/src/ui/** (the token, the tab, the texts)
- plugins/usage/src/backend/UsageAccountsService.ts and its tests, plugins/usage/README.md
- src/frontend/src/app/plugins/tsconfig.browser-app.json, src/frontend/src/tailwind.css, src/frontend/angular.json, src/frontend/tsconfig.json, src/frontend/tsconfig.spec.json, plugins/providers/tsconfig.json (as the guide says)
- tests/unit/structure/settings-layouts.test.ts, and tests/integration/server/usage-accounts.accounts.test.ts or a new cli-provider.accounts.test.ts for C59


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
