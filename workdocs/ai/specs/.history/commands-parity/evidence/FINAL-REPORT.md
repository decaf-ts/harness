# Final report - skills-parity slice W and commands-parity S6

Date: 2026-12-22. Branch: `spec/terminal-plugin-owned-ui`. No push.

## Part 1 - skills-parity slice W (C13, C15)

Commit `94cac5d8` (`DECAF-895 feat(skills): list user-invocable skills in the command menu`,
`Spec: skills-parity`):

- `src/plugins/builtin/base.bundle.ts` passes a live host-command matcher to
  `SkillInvocationService`; it joins command contributions with registered handlers (declared name,
  derived name fallback, first-party `en`/`pt` aliases), evaluated at invocation time because the
  base bundle registers before the commands bundle.
- `tests/integration/server/skills-host-command.test.ts` (C13): `/goal ship it` with a workspace
  skill also named `goal` runs the host command on the command route and injects no skill on the
  message route; a sanity `/helper now` still injects its skill. Run:
  `NODE_OPTIONS=--experimental-vm-modules npx jest tests/integration/server/skills-host-command.test.ts --runInBand --verbose`
  -> 1 passed.
- Client (C15): `command-menu.ts` builds the `Skills` section from
  `SkillCatalogEntry` (user-invocable only, `[user only]` prefix for
  `modelInvocable: false`, sorted by name, host command wins and duplicate skills dropped);
  `harness-command-directory.service.ts` reads `GET /skills` via optional `AGENT_SKILL_TRANSPORT`
  alongside the command catalogue; `harness-workspace-chat.component.ts` inserts `/<name> ` for a
  skill row and sends a typed `/skill-name …` line as a plain message, never a command;
  `en.json`/`pt.json` gained `harness.commands.section.skills` and `harness.commands.skill.userOnly`;
  README and specs updated (`command-menu.spec.ts`, `harness-command-directory.service.spec.ts`,
  `harness-workspace-chat.component.spec.ts` `[C15]` test).
- Client runs: `ng test harness-client` for directory, command-menu, chat-slash-commands and
  workspace-chat specs -> 4 files, 68 tests passed. Root `tsc --noEmit` and frontend
  `tsconfig.app.json --noEmit` exit 0; eslint on the touched files exit 0.

## Part 2 - commands-parity S6

Commits: `8fbc672c` (live finding fix: hidden attachment trigger), `78356ee3` (AGENTS module map),
`e5b863dd` (README / 5-HowToUse slash-command docs), `f62675bc` (checks Walked + REPORT),
`48092434` (C48 baseline tsconfig plugin UI mappings + REPORT decision). `PARITY.md` mapping is in
`35ee4937` (present in HEAD, verified). `STATE.md` AD-044 and AD-045 checked present and matching.
`DESIGN.md` unchanged (no token or menu rule changed).

- **Live scenario (C15, C49):** scratch copy of HEAD, `build-scripts --dev`, mock LLM API on
  `127.0.0.1:4871`, `ng serve` on `127.0.0.1:4872`, fresh `HARNESS__HOME`/`PERSISTENCE__ROOT`,
  one registered workspace. All 9 steps pass (menu and `+` identical, `GET /sessions` stays empty
  while typing, fuzzy `/cpt`, empty `/xyz`, Goal claim + Send row without assistant turn and
  survives reload, `/plan` on/off, Feedback dialog toast with no row, `/feedback key
  sk-abc1234567890abcdef` row shows `Feedback recorded for session <id>` while `feedback/record`
  holds `description: "key [REDACTED]"` and no event holds the key, Model/Permission popups keep draft,
  attachment + `/compact` refusal keeps draft/card, `/nope` unknown keeps draft, Export ZIP
  `harness-session-<id>.zip` with 15-line `session.jsonl`, keyboard-only steps 1/2/6 with focus
  never on `body`). C15 snapshot compare: listbox/Add/Commands/option texts and order match the
  dsh snapshot, plus the `Skills` section from slice W (`genui`); deviation flagged: listbox
  accessible name is the existing localized "Slash commands" instead of "Trigger suggestions"
  (i18n files were dirty from a neighbour task when observed).
- **`/export` with and without `fflate`:** with `fflate`, the browser downloads
  `harness-session-agent-chat-1797910967984-1.zip` holding `session.jsonl` (15 events); without
  `fflate` (second scratch server with a `node_modules` shadow without `fflate`),
  `GET /sessions/:id/export` answers 501 `SessionExportUnavailableError` and `/export` shows the
  install toast (`after-export-missing-fflate-wide-light.png`).
- **Live finding fixed (`8fbc672c`):** the hidden attachment trigger was still visible next to the
  composer `+` because `className="hidden"` lost to the component's inner `inline-flex` root; it is
  now wrapped in `hidden` and asserted in the workspace spec. All 32 after screenshots retaken.
- **Screenshots (uncommitted, `evidence/`):** `after-{menu,fuzzy,empty-query,popup,chip,dialog,transcript-row,error-toast}-{wide,390}-{light,dark}.png`
  (32), `after-export-missing-fflate-wide-light.png`, and BEFORE from base commit `c4c5f21e` in
  its own scratch copy: `before-{menu,composer}-{wide,390}-{light,dark}.png` (8). Other states
  did not exist at the base and have no BEFORE.
- **Gates:** `structure.py api` and `structure.py client` exit 0; C47 lists 9 spec files; C48
  baseline (`agent-chat` spec, 43 tests) passes; `check_proofs.py commands-parity` -> 59 pass,
  0 fail (exit 1 only because the shared tree is dirty from neighbour tasks, as reported by the
  script: `src/core/skills/SkillFsProvider.ts`, `tests/unit/core/skills/skill-fs-provider-parity.test.ts`,
  `hooks-parity` docs, `api.pid`).
- **Flagged decision:** `evidence/baseline/tsconfig.json` gained `@decaf-ts/harness-files/ui`,
  `@decaf-ts/harness-webhook/ui` and `@decaf-ts/harness-hooks/ui` mappings matching current
  `src/frontend/tsconfig.json`, unblocking C48 after those plugin UIs landed; recorded in
  `REPORT.md`.
- **Cleanup:** all live servers stopped by PID; scratch copies removed with
  `node_modules/.bin/rimraf`; ports 4871/4872/4873/4881/4882 free.

STATUS: DONE
