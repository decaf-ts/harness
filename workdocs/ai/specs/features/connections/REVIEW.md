# Review: every live connection of the browser goes through the one entry

## Step 0

Commits judged: `d0954209`, `8eb1c11f`, `4f25adf8`, `24500163`. Tests in the tree, with the uncommitted work of another session present; breaks in a copy of `24500163`.

**Verdict: REJECTED**, for the text of the skills only. The code, the guard and the tests are right and need no change.

### Finding that refuses

**F1. With only the skill, whoever makes a plugin cannot decide alone for a heavy flow.** `workdocs/ai/skills/harness-plugin/references/updates.md:9-18`; the last two parts also in
`plugins/creator/skills/creator/harness-ui-contrib/SKILL.md:34-48`. The proof is the text itself; the rule is the one of `REVIEWER-PROMPT.md`: "a doubt is a finding", and the log of a build is one of its three cases.

- **Two rules for `type`.** Line 10 always gives `WEBSOCKET` to a heavy flow. Line 17 says to give it only when the flow cannot work with the other one. Today an update carries no data, so every flow works by SSE, and by line 17 nobody would give it.
- **The log of a build fits two rows.** "The progress of a job" (line 9) shares; "output of a program" (line 10) has its own WebSocket. Line 14, "the output after the last position it has", leans to the second, but no line says it.
- **The harm of line 10 is not one of today.** "Above 1 MiB not read the connection is cut" needs updates with data, which come in step 2. An update of today is under 100 bytes for a short id. So the harm does not help to choose.
- Fix, a few lines of text: one rule for `type`; progress is a state (a number, a phase) and a log is output; which harm exists today and which one comes with step 2.

DECISION FLAGGED FOR REVIEW: REJECTED for the text of a skill, by the refusal rule of `REVIEWER-PROMPT.md`, vs APPROVED with the reviewer correcting the text - the task forbids me to edit those files, and the skill is part of what step 0 delivers (AC 6).

### The two flagged decisions

- **The guard counts classes by AST, on both sides: right.** It caught a nameless class and a class with no `name`, which the list of names alone does not see. No list or rule got looser.
- **An update only says "changed": right to write it**, and better than teaching what does not exist. Whoever makes a plugin decides alone for a badge (no constructor). For a log, not yet (F1). For a video, the page gives a clear way out: the last image by its route, or, if each frame must be pushed, stop and ask the owner. Step 2 must rewrite this paragraph in both skills.

### Questions of the prompt

| Question | Answer |
| --- | --- |
| A screen or plugin that opens a connection, or knows an address or type | none new; the choice is only in `connection.service.ts:49-79` |
| An old path beside the new one | no: `connection?: ConnectionType` left `plugin.ts` in the same commit |
| Class, option or file the plan does not name | none. `connectionKey` is the key of the plan's item 3 |
| A structure rule that got looser | none; two were added |
| Private name, outside path, secret, line naming an AI in the commits | none |
| No constructor shares, by the stored type; `own` without `type` follows the setting | yes, C01, C02; `plugin.ts:74`, `connection.service.ts:56` |
| `own` made only when it observes, closed with its last item | yes, C01, C18, C32. The adapter object stays in the map, with no connection |
| The breaks | each one failed. The messages say what to do: `evidence/review-head-breaks.txt` |
| The documents say the same | yes for the skill, `transport.md`, the dummy, the creator skill and `plugin-development.md`; two parts of F1 are in both skills, and the two rules for `type` only in `updates.md` |

### Notes, which refuse nothing

1. `new ConnectionAdapter(...)` written in a plugin passes the structure test (tried in the copy). AC 5 does not list it, and the class is not exported by the core plugin. One pattern in the test would close it, before step 5.
2. These still offer `enableSse()` with no "not for new code": `README.md:970` and `:2219`, `workdocs/5-HowToUse.md:862` and `:2123`, `workdocs/architecture.md:731`, `src/backend/server/AGENTS.md:197`.
3. The WebSocket and the version of Node, older than this step and already decision 1 of `REPORT.md`. `package.json:159` allows `>=22.0.0`. On 22.17.0 the server leaves the door off (`LiveDoor.ts:78`), there is no fallback, and a page by WebSocket is told nothing: `websocket > C32` fails there.
   But "it needs 24.9" in `plan.md` and `REPORT.md` is not exact: 22.22.0 has the callback and C32 passes on 22.23.2, so the minimum may stay in Node 22. `evidence/review-head-node-versions.txt`. One line about it in the skill would help, in the same edit as F1.
4. `REPORT.md` has `not available` for the tokens, which the rules accept.

### Gates

| Gate | Result |
| --- | --- |
| `tsc`, server | exit 0 |
| `tsc`, application | exit 0 |
| `eslint`, line of `checks.md` | exit 0 |
| C1, C2, C5, C6: `Run zero` | in the tree 34 files, 424 passed; in the clean copy 416 passed and 8 failed, all `not a git repository` |
| C3: `plugin.spec.ts` | 7 passed |
| C4: `Run entry` | 28 passed, 1 skipped (the same as in `REPORT.md`) |
| C7 | exit 0 |
| Regression test | `updates.test.ts` present, C32 passes by both types |
| Scripts of `code-reviewer` | 95/100, approve, no critical issue |

The gates ran in the working tree, where the files of the step equal `24500163`. Not run: builds, full lint, full suite, browser.

Tokens of the reviewer: not available.

REJECTED

STATUS: DONE

### Re-review of step 0

Only `54e61230` and `d3c6c47c`. **Verdict: APPROVED.**

- **F1 is closed.** Read again as a newcomer, `updates.md:7-21` alone: a badge is a state, no constructor, read the count by its route; the log of a build is in one row only, own WebSocket, read the output after the last position; a video is in the same row, read the last image, and ask the owner if each frame must be pushed. One rule for `type`, and the harm of today is apart from the one that comes with data in an update. The creator skill gives the same three answers.
- **The guard refuses what it should.** In a copy: the adapter imported under another name, and a dynamic `import()` of its file, each fail (1 failed, 16 passed); a comment that names it and a class `GitConnectionAdapterView` pass (17 passed).
- **`type` only together with `own`: contradicts neither the constructor nor the owner's rule.** The constructor still takes each one alone, and C02 proves it; "both optional" says what is accepted, and the skill says what to use. It is narrower than the rule, though: `updates.md` no longer says that `type` alone or `own` alone work. The flagged decision goes to the owner as it is.
- **The documents agree**: `instructions.md`, `SKILL.md`, `transport.md`, the dummy, the creator skill and the six places of `enableSse`.
- **Note, refuses nothing.** "Node 22.22 or later" (`updates.md:17`, creator skill line 48) is not exact: 23.11.0 has no `shouldUpgradeCallback` (22.22.0, 24.18.1 and 26.11.1 have it), and by `plan.md` the 24 line has it only from 24.9, which was not tried here. Better: "22.22 or later of the 22 line, or 24.9 or later".
- Gate: `tests/unit/structure` in the tree, 33 files, 421 passed. Nothing else was run.

APPROVED

STATUS: DONE
