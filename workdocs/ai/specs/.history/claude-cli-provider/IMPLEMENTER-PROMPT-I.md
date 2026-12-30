# Track I: the live conversation (spec claude-cli-provider, story S5), and the ends of the profiles through a turn

Close C33 to C35, C37 to C40, and the live half of C66 of `checks.md`. Then the ends that track H could only prove in `CliProfiles`: C46, C47, C48, C49 (`DELETE` while a message is answered), C50 and C72 through a real turn, in the built server where the check asks for it. C41 is a walk with the owner.

Tracks E, F, G and H are done: read their `REPORT-*.md` and `REVIEW-*.md`, above all the sections "For other tracks". From them:

- `createCliGate`, `splitMessages`, `answerMark` and the options and the hook of `claude/turn.ts` are made to serve `open` too. There is one gate and one way of making the options: do not write a second.
- A profile that is removed must not leave a live process in a folder that is gone: `CliConversations` closes by profile, and `CliProfiles.remove` calls it.
- `guide.md`, "Expired login": when a conversation is live, the quota of its profile is asked through its process. Today `CliQuota` always starts one of its own. Do it if it fits `CliConversation` in a few lines; if not, say why in the report.
- `cli-provider.base.test.ts` inherits `CLAUDE_CONFIG_DIR` and the real `HOME`: make it clean its environment as `cli-provider.models.test.ts` does.

- Notes of REVIEW-F: (1) a request of quota or models while the CLI is off starts a process: criterion 6 says none exists, so answer the last known value with `stale: true` for the quota, and `409` for the fetch of the models; (2) the saved default of a CLI is read again also when it is turned on, not only at the start of the server; (3) a failure of the SDK in the quota leaves its reason in the log.

The check with the real program (C41) comes after you. Write in the report the exact steps for the owner, and what each one proves.

Skills: `harness-plugin`; global `security-check`, `typescript`, `skt-code-documenter`. Read "Live process", "Conversation" and "Routing" of `guide.md`, and `plugins/terminal/src/backend/services/TerminalLiveService.ts` whole: it is the example of a process that ends while it is still starting.

## Files to change

- plugins/providers/src/cli/backend/services/CliConversations.ts, services/CliProfiles.ts (only the call above), services/CliQuota.ts (only the point above)
- plugins/providers/src/cli/backend/claude/ (`open` of the driver, a file of its own for the live process, and what must be shared out of `turn.ts`)
- plugins/providers/src/cli/backend/CliService.ts and services/CliModels.ts (only the notes of REVIEW-F)
- plugins/providers/tests/unit/cli/ and tests/integration/server/cli-provider.live.test.ts, cli-provider.base.test.ts, and what you add to the fake program
- plugins/providers/README.md and plugins/providers/AGENTS.md: the texts that tracks F, G and H left in their reports, and yours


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
