# Report: voice-1-installer-and-health

**Base commit:** f99f4470



## Playbook

feature

## Data shape

`InstallPlan`, a closed union (downloads, or system packages), and `InstallState`, its state machine

## Throughput

- blocking first steps: the core installer, before the routes
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

Fixed plans registered in code and started by id, in the core. Rejected: a handler that receives a command, and a copy of the runner in each plugin. Proposals by the planner itself: it runs as a subagent.

## Live scenario

a machine without `ffmpeg`: health says it is missing, the fix installs it from the release of a fake `fetch`, the next status has the engine available (C15, C16). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 6
- Justification: about 25 files, 22 checks, 4 one-way doors, code that runs as root; isolated in the core and one plugin

## Regression test

required: `npm --prefix plugins/voice run test:unit` (C22), the 83 present tests; the capture environment and the engine probe are touched

## Tokens

- Planner: not available

## Built

- Core: `ctx.installer` (`src/backend/core/externals`), `harnessExternalsPath()`, `InstallState` in `src/shared/externals`.
- Voice: FFmpeg plan, `VoiceHealthService`, `GET /voice/health`, `POST /voice/health/:id/fix|cancel`, capture environment with the installed folder.
- Data shape: no database; `<harness home>/externals/ffmpeg/bin/{ffmpeg,ffprobe}` and `externals/ffmpeg/INSTALLED.json`.

## Proofs

| Checks | Result |
| --- | --- |
| C1 to C13 (run core) | `Tests: 13 passed, 13 total` |
| C14 to C17 (run voice) | 4 passed |
| C22 (`npm --prefix plugins/voice run test:unit`) | `Tests: 92 passed, 92 total` (includes the neighbour's audio tests) |
| C18 to C21 (run server) | `Tests: 4 passed, 4 total` |
| `tests/integration/server/files-extras.test.ts` | `Tests: 1 passed, 1 total` |
| `tests/unit/structure` | `Tests: 89 passed, 89 total` |
| voice typecheck, eslint of the changed folders | exit 0 |
| `npx tsc -p tsconfig.json --noEmit`, `npm run build` | exit 0 |

## After the review

- Blocker fixed: `bootstrap.ts` imported `ExternalInstallerService` only as a type, so the built server did not boot (`No Service found for harness-external-installer`). Now a side-effect import plus the type import. It was mine: the earlier run blamed the server failure on `for-nest` alone and never reached this.
- Also fixed: a download job published `ready` or `failed` before removing its temporary folders (C3 failed 1 run in 8); the final state now comes after the cleanup. 15 of 15 runs pass.
- The `for-nest` errors of the first run are gone with the updated worktree packages.
- The server tests need the plugins they enable built (`core`, `workspaces`, `files`, `voice`).

## Live scenario result

On fakes: the fix installs FFmpeg from a fake release, and the next status has `engineAvailable: true` (C15, C16).
Not visually verified: no screen in this spec. No real download, `pkexec` or microphone was used.

## Deviations

- `.gitignore` (outside the list): `externals/` also ignored the new source folders; two negations added.
- `VoiceService.ts` (outside the list): a probe is stale when FFmpeg was installed since, so the next status waits for a new one (AC 16).
- `src/backend/core/externals/` also holds `download.ts` and `privileged.ts`; `plugins/voice/tests/unit/voice-health.test.ts` has one test more than the checks.
- The docs-validation question of `skt-code-documenter` was not asked: unattended run. No docs command was run.

DECISION FLAGGED FOR REVIEW: the voice plugin declares `VoiceInstallState` and `VoiceInstaller` itself vs importing them from `@decaf-ts/harness` - the plugin has no path to the host types and they need a root build, which fails here; the voice tests hand it the real installer, so a difference fails them.

DECISION FLAGGED FOR REVIEW: `detail` of an ok `ffmpeg` row is the path vs a translation key - AC 14 asks for the path and the row has no other field.

DECISION FLAGGED FOR REVIEW: a cancel without an older install answers `{ state: "absent", code: "cancelled" }` vs no code - the coverage table of the checks names the code under C4.

## Documented symbols

`harnessExternalsPath`, `InstallState`, `InstallStateName`, `InstallErrorCode`, `InstallDownload`, `InstallPlan`, `ExternalInstaller`, `ExternalInstallerService`, `InstallFailure`, `downloadFile`, `unpack`, `packageCommand`, `runPrivileged`, `VoiceHealthRow`, `VoiceHealthView`, `VoiceInstallState`, `VoiceInstaller`, `VoiceInstallPlan`, `VoiceHealthService`, `VoiceHealthController`, `ffmpegPlan`, `ffmpegManualCommand`, `findExecutable`; the comment of `captureEnvironment` and of the bundle updated.

## Tokens of the implementer

- Implementer: not available

