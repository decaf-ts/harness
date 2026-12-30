# Navigation performance: planner report

**Base commit:** cbea049ff4a131f469f92f691ad0961b9a3060f0

The request names branch `master`; the checkout is on `DECAF-895-nav-performance`, at the base commit, clean when I started. I did not change branch. No source file was changed.

## Playbook

Feature, spec route: more than 10 files. The performance numbers of `workdocs/ai/reports/REPORT-30-12-2026-dmc-performance.md` are the measured baseline; I did not measure them again.

## Claims checked

| Claim | Result |
| --- | --- |
| each section mounts another Settings page | true: 4 sections, 4 pages in the prototype |
| a derived strategy keeps one page | only while the person stays in Settings: up to 3 after leaving and returning |
| `settings-section.ts:46-59` waits in sequence | true, four independent reads |
| every held route announces its changes | false for general settings, most workspace settings, the PIN, `/ai/providers` and the CLIs |
| the Tauri splash is enough | false today: `app.rs:1141-1148` shows the window and closes the splash when the server is ready, before the page is painted |
| a REVIEW file goes with the performance report | no such file exists |

## Throughput

- Blocking first steps: none for S1 and S2; the announcements (S3a) come before the cache (S3b), and the cache before the warm start (S4).
- Independent workstreams: S1 with S2 server reads, and S4b (Rust) after its command name is fixed. Not worth a second implementer: S2 and S3 change the same clients.
- Shared mutable state: `connection.service.ts`, `harness-api.client.ts` and `settings-menu.component.ts`; so the slices run in sequence.
- Smallest safe decomposition: one implementer, seven parts, a commit for each.

## Decision

Compared in `evidence/PROPOSALS.md`; P2 in each part.

- DECISION FLAGGED FOR REVIEW: a parent route `settings` with children and the default `IonicRouteStrategy` vs the strategy derived from it that was asked for — the prototype proves that the derived strategy still mounts up to 3 pages, and the parent route keeps 1 with less code.
- DECISION FLAGGED FOR REVIEW: the shell keeps its splash until the page says `page_ready`, 10 s at most, vs leaving the desktop as it is — today it closes before the page is painted, so the warm start would show an empty window.
- DECISION FLAGGED FOR REVIEW: CLIs and applications warm in the background and do not hold the splash vs waiting for them — they start programs of the computer, and one slow program would hold every entry to the limit.
- DECISION FLAGGED FOR REVIEW: data changed outside the harness is dropped when the window is focused and it is older than 30 s, and on the existing Refresh vs a new button — nothing new on the screen. A sign-in made in the built-in terminal is seen by Refresh.
- DECISION FLAGGED FOR REVIEW: a remote page holds only the items a limited device may follow, known by a new page global, vs holding all — after `full` becomes `limited` the page would keep data it may no longer read.
- DECISION FLAGGED FOR REVIEW: limits of 3 s (page), 10 s (fail-safe and shell) and 30 s (age) as constants vs settings — nobody has a reason to choose them yet.

Known limits: by SSE the page is not told that the stream fell, so a held value may be old until decaf reconnects (1 s to 10 s retry). Settings saved by another harness process on the same home are not announced here.

## Baseline

Measured at the base commit, scoped to the touched area.

| Gate | Result |
| --- | --- |
| `npx vitest run` on `connection.test.ts`, `tests/unit/shared/updates.test.ts`, `tests/unit/core/updates`, `tests/unit/structure`, `tests/integration/server/updates.test.ts` | 670 pass, 5 skipped, **4 fail**, 42 s |
| `npm run test:frontend -- src/app/components/settings-menu/settings-menu.component.spec.ts` | 8 pass, 4 s |
| `npx tsc -p tsconfig.json --noEmit` | no errors |
| `npx tsc -p tsconfig.app.json --noEmit` in `src/frontend` | no errors |
| `npx eslint` on `plugins/core/src`, `plugins/workspaces/src/ui/helpers`, `plugins/providers/src`, `src/frontend/src/app`, `src/backend/server/updates` | 0 errors, 41 warnings |

The 4 failures are in `tests/unit/structure` and exist before this work: `chat-split.test.ts` (C35), `terminal-plugin-structure.test.ts` (2) and `ui-skill.test.ts` (1, the sibling `for-angular` checkout has an older generator). They are not part of this task.

Not run: the full suite, the desktop smoke, the Rust tests, any test that does not exist yet.

## Survey of sequential reads

Changed: `settings-section.ts:46-59`, `settings-menu.component.ts:412` with `:432`, `RemoteService.ts:501-506`, `RunnerService.ts:298-299`, `CliProfiles.ts:233-234`.
Left alone because one read needs the other or the order is a rule: `cli.service.ts:155-156`, `worktrees.component.ts` (list by workspace), `files/src/ui/provide.ts`, `tab.component.ts` `fetchText`, `mic-button.component.ts` `refresh`, the onboarding services, `savedPin` and `pinRow`, the home folder start, and the session, tool and git paths.

## Complexity

- Score: 8
- Justification: 40 checks, 6 one-way doors, about 65 files in the page, the server and the Rust shell, with concurrency between reads, writes and announcements; forecast tokens not estimated.

## Regression test

required: `tests/unit/plugins/core/connection.test.ts` and `tests/integration/server/updates.test.ts` guard the sharing, rest, hello and lost rules of the updates connection, and the structure tests guard the contract of every plugin (C39, C40).

## Validators

`validate_plan.py` and `validate_checks.py`: result below, in the last run of this file's author.

## Tokens

not available
