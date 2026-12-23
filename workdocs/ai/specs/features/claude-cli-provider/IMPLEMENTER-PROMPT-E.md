# Track E: the base of the CLIs (spec claude-cli-provider, story S1)

Close C1 to C5, C36, C60 and C61 for the routes you make, C64 (the part of the service and the fake driver) and C67 (the part of starting and ending a process) of `checks.md`. C6 closes in the parts that exist: off means no process, and no model offered.

You make what the other tracks of this spec stand on: the contract `CliDriver` of door 2, the three models of door 4, `CliService` as the only entry, which receives which CLI, the search of the executable, the environment of the child, the status of Claude (`--version`, `auth status --json`), the configuration, and the routes `GET /cli`, `GET /cli/:id` and `PUT /cli/:id`. Then the mark `noFallback` in `LlmRoutingService`, and `LLM_STREAM_CHANNEL` exported by `llm/public.ts`.

After you, three tracks work at once: models and quota, conversation, profiles. Leave each a file of its own to fill (`claude/models.ts`, `claude/usage.ts`, `claude/turn.ts`, `services/CliProfiles.ts` or the names you choose), so that they never edit the same one, and list them in the report. A driver method that is not made yet answers with a `HarnessError` that says so. `@anthropic-ai/claude-agent-sdk` is not installed: nothing of yours imports it.

The rule of criterion 52 (an expired login starts no process) holds for the status you make.

Skills: `harness-plugin` with `references/persistence.md`, `harness-settings` (`references/model.md`, for the fields of `CliProvider`, with `helperText` keys as in `texts.md`); global `security-check`, `typescript`, `skt-code-documenter`. Read `plugins/providers/AGENTS.md`, `src/backend/core/AGENTS.md`, and in the DSH, whole: `src/providers/cli/binary-resolver.ts`, `claude-home.ts`, `drivers/types.ts`, `drivers/claude-sdk.ts`.

The fake `claude` for the server tests is yours: a Node script in `tests/integration/server/fixtures/`, which the other tracks extend.

## Files to change

- plugins/providers/src/cli/** (not `ui/`)
- plugins/providers/src/index.ts, plugins/providers/package.json, plugins/providers/tsconfig.json, plugins/providers/AGENTS.md, plugins/providers/README.md
- src/backend/core/ai/routing/LlmRoutingService.ts
- src/backend/core/llm/public.ts
- plugins/providers/tests/unit/cli/**
- tests/unit/core/ai/routing-no-fallback.test.ts
- tests/integration/server/cli-provider.base.test.ts
- tests/integration/server/fixtures/fake-claude*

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
