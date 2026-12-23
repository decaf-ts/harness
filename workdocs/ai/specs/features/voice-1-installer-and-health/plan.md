# Voice 1: core installer, one externals folder, FFmpeg and health

**Status**: waiting for the owner's approval. Nothing is built before he gives it.

## Problem

A plugin that needs something external solves it alone. The browser plugin has its own `PkexecRunner`, the files plugin its own
download job, and the voice plugin has nothing: without `ffmpeg` its engine only says that it is not available, and nobody can
see in the screen what is missing or repair it. The next engines need five more kinds of download, one of them with
administrator rights. The source gives no numbers.

When this ships, a plugin names a fixed install plan and the core does it, always inside `<harness home>/externals`; the voice
plugin lists what it needs, says what is missing and repairs it, with the password dialog of the system when root is needed.

## Skills

- `harness-plugin` (`workdocs/ai/skills`): bundle registration, disposers, the context a plugin receives.
- `typescript` (global): the plan contract, a closed union with no free text.
- `security-check` (global): a process that runs as root and files that come from the network.
- `skt-code-documenter` (global): JSDoc of the new public symbols.

## Shape

It reuses the pattern of `PkexecRunner` (`plugins/browser/src/backend/install/privilege-runner.ts`) and of the marker and sibling
folder of `FilesExtrasService` (`plugins/files/src/backend/services/FilesExtrasService.ts`), and the folder both already use. The
rules run in `src/backend/core/externals` and in the services of the voice plugin, which `tests/unit` and
`plugins/voice/tests/unit` reach with fake processes and an injected `fetch`.

1. `POST /voice/health/:id/fix` -> `VoiceHealthController` (new) - accepts only the machine itself, hands on the row id
2. `VoiceHealthService` (new) - finds the row, refuses one without an automatic fix, hands on the id of its plan
3. `ExternalInstallerService` (door 1) - runs the registered plan of that id
4. `PrivilegedRunner` (door 1) - only for system packages: `pkexec` with an argument list
5. out: files under `<harness home>/externals` (door 2) with `INSTALLED.json`, and the state of the plan
6. `VoiceService` (exists) - its next probe finds `ffmpeg`, because `captureEnvironment` (exists) puts the installed folder in the path

```mermaid
flowchart TD
    A[1. VoiceHealthController] --> B[2. VoiceHealthService]
    B --> C[3. ExternalInstallerService]
    C -->|system packages| D[4. PrivilegedRunner]
    C -->|downloads| E[5. harness home/externals]
    E --> F[6. VoiceService and captureEnvironment]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | new term: install plan - what to download or which system packages to install, and where; written only in code |
| stored data | nothing in the database; files under `externals`, which `.gitignore` already leaves out |
| readers | `captureEnvironment` of `plugins/voice/src/backend/engines/for-os.ts` adds the FFmpeg folder when it exists |
| other plugins | browser and files keep their own code; a ticket asks for their move |

Data: none - what is installed is read from the disk.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /voice/health` | nothing | `{ os: string; items: VoiceHealthRow[] }` | `200`, `401` | same guard as `GET /voice/status` |
| `POST /voice/health/:id/fix` | row id in the path; the body is ignored | `InstallState` | `202`, `401`, `403`, `404`, `409` | the machine itself, by socket address; another address gets `403` |
| `POST /voice/health/:id/cancel` | row id in the path | `InstallState` | `200`, `401`, `403`, `404` | the machine itself; another address gets `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. How a plugin installs something external | `ctx.installer` of `BundleContext` (capability `services`): `register(plan: InstallPlan): () => void`, `start(id: string): InstallState`, `cancel(id): Promise<InstallState>`, `state(id): Promise<InstallState>`, `path(...segments): string`; `type InstallPlan = { id: string; destination: string; downloads: InstallDownload[]; verify?(folder): Promise<void> } \| { id: string; packages: { apt?: string[]; dnf?: string[]; pacman?: string[] }; verify?(): Promise<void> }` - a plan with `packages` is the one that needs root. `type InstallDownload = { url: string; hash: { sha256: string } \| { sha512: string } \| { checksumsUrl: string; asset: string }; bytes?: number; maxBytes: number; archive?: "tgz" \| "tar.xz" \| "zip"; strip?: number; into?: string; keep?: string[] }`: `bytes` is the exact size when it is known, `checksumsUrl` is for a release that moves, as FFmpeg, `into` a folder inside the destination, `keep` the files of the archive that stay | a method that receives a command: a text from a screen, a request or a model could reach root |
| 2. The one folder of what is downloaded | `harnessExternalsPath(...segments)` in `src/backend/core/config.ts` = `<HARNESS__HOME or ~/.decaf-harness>/externals/...`; models in `externals/models/<kind>/<id>/` | a new environment variable: `HARNESS__HOME` already moves everything, and the browser and files plugins already use this folder |
| 3. State of an install | `interface InstallState { id: string; state: "absent" \| "downloading" \| "verifying" \| "extracting" \| "authorizing" \| "ready" \| "failed"; progress?: number; code?: "network" \| "integrity" \| "too-large" \| "extract" \| "verify" \| "unsupported" \| "declined" \| "unavailable" \| "cancelled" \| "failed"; manualCommand?: string }` | the text of the failed process: it can carry paths, and it cannot be translated |
| 4. Row of the health list | `interface VoiceHealthRow { id: string; ok: boolean; level: "error" \| "warn"; detail: string; fix?: { kind: "install" \| "admin" \| "manual"; command?: string }; install?: InstallState }`, `detail` and labels as translation keys | the free text of the DSH rows: English only |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The core installs a fixed plan (P1)

A registered plan goes from absent to ready, or leaves nothing.

**Acceptance Criteria**

1. The system SHALL answer `<home>/externals` from `harnessExternalsPath()`, with `<home>` from `HARNESS__HOME`
   - `HARNESS__HOME=/data/h` → `/data/h/externals`; not set → `~/.decaf-harness/externals`; `("models", "whisper")` → `.../externals/models/whisper`
2. WHEN `start(id)` runs a plan with downloads THEN the system SHALL write them in a sibling folder, check size and hash, write `INSTALLED.json`, rename the folder to its destination and answer state `ready`
3. IF the size or the hash of a file is not the one of the plan THEN the state SHALL be `failed` with code `integrity`, no new file SHALL stay, and an install that was there before SHALL stay whole
   - more bytes than the plan says → the download stops there, code `too-large`
4. WHEN `cancel(id)` is called during a download THEN the state SHALL be `absent`, or `ready` when an older install exists, and the sibling folder SHALL be gone
5. WHEN `start(id)` is called twice at once THEN the system SHALL make one download and give both callers the same state
6. IF `start` receives an id that no plugin registered THEN the system SHALL answer `404` and start no process
7. IF a plan has an address that is not `https`, a destination that leaves `externals`, or a package name outside `^[a-z0-9][a-z0-9+._-]*$` THEN `register` SHALL throw and keep nothing
   - `destination: "../x"` → throws; `"/etc"` → throws; package `"ffmpeg; rm"` → throws; package `"-oX=1"` → throws; `libvulkan1` → accepted
8. IF an answer redirects to an address that is not `https` THEN the download SHALL fail with code `network`; a redirect to another `https` host SHALL be followed, since the hash decides
9. WHEN the plugin that registered a plan goes off or the server stops THEN its downloads SHALL stop and its plans SHALL be gone

### S2: Administrator rights only through the system dialog (P1)

The user types the password in the window of the system; the harness never sees it.

**Acceptance Criteria**

10. WHEN a plan with `packages` starts on Debian or Ubuntu THEN the system SHALL run `pkexec` with the arguments `apt-get`, `install`, `-y` and the names of the plan, with no shell, and give state `authorizing`
    - Fedora → `dnf install -y`; Arch → `pacman -S --needed --noconfirm`; another system → `failed`, code `unsupported`, no process
11. IF `pkexec` ends with 126, 127 or another number, or does not exist, THEN the state SHALL be `failed` with code `declined`, `unavailable`, `failed` or `unavailable`, and `manualCommand` SHALL have the same command with `sudo`
12. WHILE a system install runs, the system SHALL wait up to 30 minutes for it
    - ends well after 5 minutes → `ready`; 30 minutes without an end → `failed`
13. IF a plan with packages starts while another one runs THEN the system SHALL answer `409` and run no second `pkexec`

### S3: FFmpeg of the machine, or ours (P1)

The voice plugin works on a machine without FFmpeg after one press.

**Acceptance Criteria**

14. WHEN `ffmpeg` is in the path of the machine THEN the row `ffmpeg` SHALL be ok with its path, and no download SHALL happen
15. WHEN `ffmpeg` is absent and the user asks for the fix THEN the system SHALL install the BtbN build into `externals/ffmpeg`, compared with the `checksums.sha256` of the same release, and `ffmpeg -version` SHALL end with 0 before the state is `ready`
16. WHEN that install ends THEN the next `GET /voice/status` SHALL have the for-os engine available with no restart, and the `PATH` of the server process SHALL be unchanged
17. IF the machine has no build (macOS, arm64) THEN the row SHALL have a fix of kind `manual` with the command of its package manager, and the fix route SHALL answer `409`

### S4: Health of the voice plugin (P1)

One list says whether everything is in place.

**Acceptance Criteria**

18. WHEN `GET /voice/health` is called THEN the system SHALL answer one row for `ffmpeg` and one for `for-os`, and SHALL download nothing, write nothing and open no microphone
19. IF the fix route is called from another machine THEN the system SHALL answer `403` and start nothing
20. IF the row does not exist THEN the fix route SHALL answer `404`; IF the row is ok or has no automatic fix THEN it SHALL answer `409`
21. WHEN the body of a fix request carries a command, an address or package names THEN the system SHALL ignore them
22. The present behaviour of the voice plugin SHALL stay: its 83 unit tests of the base commit pass

## Out of scope

| Excluded | Why |
| --- | --- |
| Moving the browser and files plugins to the new installer | not asked; `TICKET-23-12-2026-18` |
| The screen of the health list | spec `voice-3-settings-screen` |
| Rows for models, engines and the graphics card | spec `voice-2-local-engines`, which registers those plans |
| Installing at boot, without a press | a server must not download by itself; DSH also installs only on an action |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Where downloads go | `<harness home>/externals`, models in `externals/models` | owner: "a pasta fica na raiz do harness, que provavelmente é uma variável de ambiente, /externals, /models"; the folder exists and `HARNESS__HOME` moves it | y |
| Who owns FFmpeg | the voice plugin, through the core handler | owner: "quem tem que lidar com isso é o próprio plugin de áudio" | y |
| The model of for-os (about 17 MB) | stays where the package puts it | for-os is not changed (owner), and its source is not on this machine outside `node_modules` | n |
| Hash of FFmpeg | the checksum file of the same release, as DSH | BtbN removes old builds, so a fixed hash would stop working | n |
| Waiting time of the dialog | 30 minutes for the whole command | the 60 seconds of DSH also count the install and would kill it half way | n |

**Open questions:** Q5 (`open`) - may an agent read `node_modules/@decaf-ts/for-os` once, to see whether its model can go to
`externals/models`? Default: no, the model stays where it is.

## Sources

- Owner's dictation of 2026-12-23, items 7 to 10 - binding - one folder, FFmpeg, `pkexec`, health
- DSH `src/core/self-install/host.ts`, `src/core/ffmpeg-ensure.ts`, `src/tools/voice/host/voice.ts:160-278` - binding - behaviour to repeat

## Differences from the source

None - matches the dictation; what is not copied from the DSH code (60 second limit, command cut at spaces, change of the global
`PATH`) is a defect there and is in Assumptions
