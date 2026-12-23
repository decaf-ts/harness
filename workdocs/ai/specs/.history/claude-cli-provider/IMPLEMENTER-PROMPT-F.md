# Track F: models and quota (spec claude-cli-provider, stories S2 and S3)

Close C7 to C17 and C62 of `checks.md`, and the quota half of C66. C18 is a walk with the owner. C17 closes in the parts that exist: the state, the models and the quota; the turn is of track G and the profiles of track H.

Track E is done: read `REPORT-E.md` and `REVIEW-E.md`. It says which files it left for you. Track G (conversation) and track H (profiles) work at the same time on their own files. Use the profile that `CliService` gives you; do not make one.

Skills: `harness-plugin` with `references/persistence.md`; global `security-check`, `typescript`, `skt-code-documenter`. Read in `guide.md` "The seams of the harness", "Quota" and "Expired login". The types of the Agent SDK are in `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`.

## Files to change

- plugins/providers/src/cli/backend/claude/ (only the files of models and quota)
- plugins/providers/src/cli/backend/ (a file of yours for the offer of the models and one for the quota; in `CliService.ts` and the controllers, only the methods and routes of models and quota)
- plugins/providers/tests/unit/cli/ (test files of your own)
- tests/integration/server/cli-provider.models.test.ts, and what you add to the fake program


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
