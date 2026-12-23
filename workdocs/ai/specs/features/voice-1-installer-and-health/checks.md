# Voice 1: core installer, one externals folder, FFmpeg and health - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run typecheck`; `npx eslint src/backend/core src/backend/plugins plugins/voice`
Run core: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/core/externals --verbose`
Run voice: `cd plugins/voice && NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand --config jest.config.cjs tests/unit/voice-health.test.ts --verbose`
Run server: `npm run build && npm --prefix plugins/voice run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/voice-health.test.ts --verbose`
Plan: `workdocs/ai/specs/features/voice-1-installer-and-health/plan.md`

No test named here exists yet: each `it` starts with its check id. The installer takes its `fetch` and its process launcher as options,
and the tests give fakes that answer for `https` addresses and record what was asked; no test runs a real `pkexec`, reaches the network or opens a microphone.

22 checks in 4 slices · 4 one-way doors · 1 open, of which 0 block

## Checks

### S1 - The core installs a fixed plan

**C1** - `harnessExternalsPath()` is `/data/h/externals` with `HARNESS__HOME=/data/h`, and `~/.decaf-harness/externals` without it (AC 1, door 2)
Proof: run core | ✓ C1 answers the externals folder of the harness home

**C2** - A plan of two files ends `ready` with both files and `INSTALLED.json` in its destination, and no sibling folder (AC 2, door 1)
Proof: run core | ✓ C2 installs a plan whole

**C3** - A wrong hash ends `failed` with `integrity`, one byte too many ends with `too-large`, and the files of the older install are the same bytes (AC 3, door 3)
Proof: run core | ✓ C3 a wrong file leaves nothing and keeps the older install

**C4** - A cancel in the middle ends `absent`, or `ready` over an older install, with no sibling folder (AC 4)
Proof: run core | ✓ C4 a cancel leaves nothing

**C5** - Two starts at once make one request for each file and give the same state (AC 5)
Proof: run core | ✓ C5 two starts make one download

**C6** - `start("nobody")` throws with code 404 and starts no process (AC 6)
Proof: run core | ✓ C6 an unknown plan starts nothing

**C7** - `http://`, `../x`, `/etc`, `ffmpeg; rm` and `-oX=1` are each refused by `register`, and `libvulkan1` is accepted (AC 7)
Proof: run core | ✓ C7 refuses a plan that leaves its limits

**C8** - A redirect to `http` fails with `network`, one to another `https` host is followed (AC 8)
Proof: run core | ✓ C8 follows only https redirects

**C9** - The disposer stops the download and a later `start` of the plan throws with code 404 (AC 9)
Proof: run core | ✓ C9 a plugin that goes off takes its plans

### S2 - Administrator rights

**C10** - Debian, Fedora, Arch and an unknown system give the arguments of AC 10, with no `shell` in the options (AC 10)
Proof: run core | ✓ C10 runs pkexec with the arguments of the system

**C11** - Exit 126, 127, 1 and a missing `pkexec` give `declined`, `unavailable`, `failed` and `unavailable`, each with the `sudo` command (AC 11)
Proof: run core | ✓ C11 says how the privileged step ended

**C12** - With fake time, an end at 5 minutes gives `ready` and no end at 30 minutes gives `failed` (AC 12)
Proof: run core | ✓ C12 waits for a long system install

**C13** - A second plan with packages throws with code 409 while the first one runs (AC 13)
Proof: run core | ✓ C13 runs one privileged step at a time

### S3 - FFmpeg

**C14** - With an `ffmpeg` in the path, the row is ok, has that path, and the fake `fetch` saw no request (AC 14)
Proof: run voice | ✓ C14 uses the ffmpeg of the machine

**C15** - Without it, the fix installs from the release of the fake `fetch` into `externals/ffmpeg`, compared with its checksum file; an archive that does not open gives `extract`, and a binary that ends with 1 for `-version` gives `verify` (AC 15)
Proof: run voice | ✓ C15 installs its own ffmpeg

**C16** - After the install the next status has `engineAvailable: true`, and `process.env.PATH` is the same text as before (AC 16)
Proof: run voice | ✓ C16 the engine finds the installed ffmpeg

**C17** - `darwin` and `linux` arm64 have a fix `manual`, and the fix answers 409 (AC 17)
Proof: run voice | ✓ C17 a machine without a build gets the command

### S4 - Health

**C18** - `GET /voice/health` answers `200` with the rows `ffmpeg` and `for-os`; the fakes saw no write, no download and no start (AC 18, door 4)
Proof: run server | ✓ C18 answers the health rows

**C19** - The fix and the cancel from the address `10.0.0.2` answer `403` and nothing starts; the three routes without a token answer `401` (AC 19)
Proof: run server | ✓ C19 only the machine repairs itself

**C20** - An unknown row answers `404` to the fix and to the cancel, a row that is ok answers `409`, a missing one answers `202`, and its cancel `200` (AC 20)
Proof: run server | ✓ C20 repairs only a row that has a repair

**C21** - A body with `command`, `url` and `packages` changes nothing in the arguments the fake process received for a row of kind `admin` (AC 21)
Proof: run server | ✓ C21 ignores what the request brings

**C22** - The unit tests of the voice plugin that exist at the base commit pass (AC 22)
Proof: `npm --prefix plugins/voice run test:unit`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| values refused in a plan, AC 7 (5) | http address C7 · destination above C7 · absolute destination C7 · package with a command C7 · package that is an option C7 | - |
| systems, AC 10 (4) | Debian C10 · Fedora C10 · Arch C10 · other C10 | - |
| ends of `pkexec`, AC 11 (4) | 126 C11 · 127 C11 · other C11 · missing C11 | - |
| `InstallState.state` (7) | absent C4 · downloading C5 · verifying C2 · extracting C15 · authorizing C10 · ready C2 · failed C3 | - |
| `InstallState.code` (10) | network C8 · integrity C3 · too-large C3 · extract C15 · verify C15 · unsupported C10 · declined C11 · unavailable C11 · cancelled C4 · failed C11 | - |
| `GET /voice/health` statuses (2) | 200 C18 · 401 C19 | - |
| `POST /voice/health/:id/fix` statuses (5) | 202 C20 · 401 C19 · 403 C19 · 404 C20 · 409 C20 | - |
| `POST /voice/health/:id/cancel` statuses (4) | 200 C20 · 401 C19 · 403 C19 · 404 C20 | - |
| kinds of fix (3) | install C15 · admin C21 · manual C17 | - |

## Swept

- validation: C7, C21
- failure modes: C3, C11, C12
- idempotency: C5
- authorization: C19
- concurrency: C5, C13
- data lifecycle: C4, C9
- dependency failure: C8, C17
- state transitions: C2, C3, C4
- observability: existing - the services log plan id, state and code through `logCtx`, never a path of the user

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** C18 to C21 not run: the server does not load with the installed `for-nest` (`BUG-21-12-2026-23`)
- **Walked:** no screen in this spec
