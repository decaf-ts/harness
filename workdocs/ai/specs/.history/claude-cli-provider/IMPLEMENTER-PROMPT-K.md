# Track K: the approval mode of the chat goes to the program (decision of the owner, 2026-12-23)

The owner, 2026-12-23: "ele tem que seguir as permissões do modo que está"; "se for pra seguir o correto, tem que passar o modo pra o claude"; "Usar permissões do agente é referente ao agente criado no harness, as permissões dele que vencem, nao tem nada a ver com o cli do claude"; about permissions of the agent, which it does not have today: "mas vai ter".

This changes criteria 20 to 22, 24 and 53 of `plan.md` and the checks C22, C23, C25, C28 and C70. Track G made one gate that looks only at the sandbox mode, starts the program always in `default`, and asks about everything. Today the mode "Usar permissões do agente" (preset `ask`) lets a write inside the workspace pass, while the tools of the harness ask.

## What it has to do

| Mode of the chat | Preset | Program | Who decides |
| --- | --- | --- | --- |
| Usar permissões do agente | `ask` | `default` | the harness, each action: a tool that only reads passes, anything else asks, also with `isolated` off (the allow rules of Claude Code do not count here) |
| Aceitar edições | `workspace-write` | `acceptEdits` | the program; what it asks goes to the person |
| Aprovação automática | `auto` | `auto` | the program; what it asks goes to the person |
| Ignorar permissões | `danger-full-access` | `bypassPermissions`, with `allowDangerouslySkipPermissions` | nobody |
| read-only | `read-only` | as today | the gate of today |

- Read the preset with `harness-permissions` (`apply` answers its name, `resolve` its rule) and choose by its rule (`sandbox`, `approval`, `allow`), not by its name: the presets are configurable. A child conversation is never wider than its parent: use what `apply` answers.
- In every mode, full access included, a write to the data folder of the harness is denied without asking (criterion 54). That hook stays for all.
- What the program asks (`canUseTool`) goes to the approval broker. A tool of the list that only reads still passes, web ones included: the ones of the harness do the same in every mode. A doubt, a service that fails or an approval that expires denies, as today.
- The decision by mode is in one function of one file, with one place, named in its comment, where the permissions of the agent of the harness come in when they exist. Write no code for them now.
- The mode can change between messages and while a program is kept: use `setPermissionMode`, or end and resume as the model does today; say which and why. It never goes on with a wider mode than the one of the chat, also in the middle of an answer.
- A model or an account where `auto` is not offered: the program falls back to asking. Prove it from the types and the documentation of the SDK, and say it in the report.
- `isolated` keeps its meaning (settings, hooks, MCP servers, skills). With `isolated` off, `defaultMode` of the settings of the person never wins over the mode of the chat.
- Texts: the help of `isolated` in `texts.md` and in the two JSON files says "what Claude Code already allows runs without asking": correct it to what is true now, and add one line in the README of the plugin with the table above.

Update `plan.md` and `checks.md` yourself, only in the criteria and checks named above, each with "(owner, 2026-12-23)"; run `validate_plan.py` and `validate_checks.py` of `/home/demerson/.claude/skills/spec-lean/scripts/` after. This is the exception to the common rule below.

Write each failing test first. Prove the options and hooks given to the SDK in each of the five modes, in the turn and in the kept process, `isolated` on and off, and a mode that gets narrower while a tool is being asked.

Skills: `harness-plugin`; global `security-check`, `typescript`. Read `REPORT-G.md`, `REVIEW-G.md`, `REPORT-I.md`, `REVIEW-I.md`, and `src/backend/core/interaction/PermissionPresetService.ts` whole.

## Files to change

- plugins/providers/src/cli/backend/CliGate.ts, CliDriver.ts, claude/live.ts, claude/tool-calls.ts, services/CliConversations.ts, and one new file for the decision by mode
- plugins/providers/src/ui/i18n/{en,pt}.json (only the help of `isolated`), plugins/providers/README.md, plugins/providers/AGENTS.md
- plugins/providers/tests/unit/cli/**, tests/integration/server/cli-provider.*.test.ts
- workdocs/ai/specs/features/claude-cli-provider/{plan,checks,texts}.md (as said above)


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
