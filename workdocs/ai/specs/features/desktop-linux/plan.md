# Desktop app for Linux

**Approved**: 2026-12-27 - user: "o resto ok"; "segue"

## Problem

Today the harness runs only for someone who has the repository, Node, npm and a terminal: they clone, install, build and keep `npm start` open, and the page lives in a browser tab. A person who only wants to use it cannot start it. Starting it from a menu is not possible, and closing the terminal ends every agent that is working. The request gives no numbers for this.

When this ships, a person on Ubuntu installs one `.deb`, opens "Decaf Harness" from the menu, sees a small window say what is happening, and gets the application in its own window, with no repository, no Node and no terminal.

## Shape

This reuses the owner of the page that remote control already serves (`src/backend/server/remote/client.ts`), the server boot (`startHarnessServer`, `closeOnSignal`), the one settings model of `plugins/core` and the npm lock format; the shell adds only what the operating system needs. The rules that change an outcome run in three places a test reaches: the pack scripts (`tests/unit/desktop`), the server (`tests/integration/server`) and Rust modules with no window in them (`cargo test`).

1. a developer runs `npm run desktop:deb` -> `desktop/scripts/pack.mjs` (door 4) - copies our compiled server, plugins and built page to `desktop/pack`, with the lock, and gives the content an id
2. `desktop/src-tauri` (door 1) - Tauri puts the pack, the opening window and the program in the `.deb`
3. the person opens the app -> `desktop/src-tauri/src/instance.rs` (new) - takes the only place, or shows the window that is already open and ends
4. `desktop/splash` (new) - the opening window appears; from here each step sends it a status, and each line passes `log.rs`
5. `desktop/src-tauri/src/provision.rs` (new) - when the folder of this id is not complete: downloads Node, checks its checksum, copies the pack, runs `npm ci` with the lock, and renames the folder at the end (door 2)
6. `desktop/src-tauri/src/server.rs` (new) - starts `desktop/server/start.mjs` (door 3) with that Node, a clean environment and a pipe on standard input
7. `desktop/server/start.mjs` (new) - calls `startHarnessServer` (exists) on a free private port and opens the local page
8. `src/backend/server/local/LocalPage.ts` (new) - listens on the loopback address (door 7), gives the page through the functions of `src/backend/server/remote/client.ts` (exists) and hands `/api` to the application of the same process
9. out: one `ready` line with the port the server really bound; the shell opens the main window there and closes the opening window
10. `GeneralSettingsService` (exists) - on start and on each save tells `start.mjs` the two desktop choices (door 5), which reach the shell as a `settings` line

```mermaid
sequenceDiagram
    participant K as desktop/scripts/pack.mjs
    participant T as desktop/src-tauri
    participant I as desktop/src-tauri/src/instance.rs
    participant W as desktop/splash
    participant P as desktop/src-tauri/src/provision.rs
    participant S as desktop/src-tauri/src/server.rs
    participant N as desktop/server/start.mjs
    participant H as startHarnessServer
    participant L as src/backend/server/local/LocalPage.ts
    participant C as src/backend/server/remote/client.ts
    participant G as GeneralSettingsService
    K->>T: 1. and 2. the pack goes into the .deb
    T->>I: 3. the person opens the app
    I->>W: 4. the opening window, a status per step
    I->>P: 5. first start or new version only
    P->>S: 6. complete folder
    S->>N: 6. starts, standard input stays open
    N->>H: 7. server on a private port
    N->>L: 7. local page
    L->>C: 8. page, API prefix, globals
    N-->>S: 9. ready, port, main window opens
    G-->>N: 10. the two choices
    N-->>S: 10. settings
```

**One owner for each decision**

| Decision | Owner | What it decides |
| --- | --- | --- |
| Which Node, its checksum, how packages are installed | `desktop/runtime.json` | Node `24.24.0`, `linux-x64`, its SHA-256 and the arguments of `npm ci`. Inside `^22.21.0 \|\| >=24.9.0`, the range the terminal plugin needs, and a long-term release. The npm is the one inside that Node |
| Versions of third-party packages | `desktop/server/package-lock.json` | every package with its integrity hash; `npm ci` refuses a mismatch |
| What travels | `desktop/scripts/pack.mjs` | our code only |
| Folders | `desktop/src-tauri/src/linux/folders.rs` | door 2 |
| Address and port | `LocalPage` | door 7; the shell never picks a port, it reads the one in `ready` |
| Page, API prefix, globals of the page | `src/backend/server/remote/client.ts` | also for remote control |
| Environment of the server | `desktop/src-tauri/src/linux/environment.rs` | what is removed, what is set, `PATH` |
| Plugins on at the first start | `desktop/server/start.mjs` | the defaults of the product plus the sandbox and the terminal |
| Life of the server | `desktop/src-tauri/src/server.rs` | start, end, failure |
| What reaches screen and file, masked | `desktop/src-tauri/src/log.rs` | every line passes here once |
| Close to tray, start with the computer | `GeneralSettings` in `plugins/core` | door 5 |
| Which Bubblewrap runs | `plugins/sandbox-bwrap`, setting `SANDBOX_BWRAP__PROGRAM`, `bwrap` when absent | one runner; the app only gives the path |
| Origin and checksum of the Bubblewrap in the package | `desktop/runtime.json` | door 8 |
| The rule of the system, put and removed | `desktop/isolation` (rule and package scripts) | door 8 |

**Where this departs from the reference shell, and why**

| Reference | Here | Why |
| --- | --- | --- |
| Uses a Node or package manager found on the computer, else downloads | always its own Node | one version to test; scanning costs it about 300 lines and two of its known failures |
| pnpm, installed apart, lock not enforced | the npm inside Node, `npm ci`, lock enforced | the repository already uses npm; nothing else to download; the same versions everywhere |
| Port chosen when the package is built, probed by the shell | fixed range, bound by the server | a probe followed by a bind has a gap; the package is the same for everyone |
| One-time token turned into a cookie | no credential, like the application run from the source | see Assumptions: a configured credential refuses the approvals of a phone with full access |
| Restarts a server that fell, with growing waits | goes back to the opening window, log open, "Try again" | a loop hides the reason; a person decides |
| Host process id kept in a file and killed at the next start | the server ends when its standard input closes | the operating system closes it also when the shell is killed; the same works on Windows |
| `PATH` of the process as it comes | `PATH` of the login shell | an app opened from the menu does not see tools installed by version managers, and the providers that run on this computer would not be found |
| Second Linux subsystem, own browser view, notifications, updater leftovers | none | not needed in this version |

Its rules that stay: folder named by content, rename at the end, old folder used when a new one cannot be prepared, page opened with no Tauri command, microphone allowed and camera denied.

**Licence of the reference.** The shell was imported from a public repository whose root has an MIT licence file (copyright line of the original project), and whose package manifest also says MIT; 62 of its 65 imported files are identical there, 3 were not found. MIT code may enter this AGPL-3.0 repository if its copyright and permission notice is kept. Decision: the shell is written anew, because the part that runs the server alone has about 7,000 lines, a good part for other systems. The reference card is Apache-2.0 and the reference log box is MIT: they are looked at, not copied. If a passage is copied from any of them, `desktop/THIRD_PARTY_NOTICES.md` gets its notice in the same commit; nothing is copied from the 3 files not found.

**Isolation.** Ubuntu 24.04 refuses the namespaces Bubblewrap needs to a program with no AppArmor rule, so the commands of the confined modes would be refused by default. The package brings its own `bwrap` and a rule for that path alone, as other desktop apps do for their own sandbox programs.

- **What it risks.** Any program of the computer may call that `bwrap`, and so get a namespace it could not make by itself. Two parts of the rule hold this: `bwrap` has only the capabilities its set-up needs, and what it starts moves to a second profile with no capability and no new namespace. What is left is what `bwrap` itself does with the arguments it receives. The rule names no other path, the file belongs to root, it has no setuid bit, and `kernel.apparmor_restrict_unprivileged_userns` is not touched. The reviewer checks the rule line by line and tries to pass it.
- **Where the binary comes from.** The package `bubblewrap` `0.9.0-1ubuntu0.3` of Ubuntu 24.04, from the permanent archive of Launchpad, SHA-256 `2461f1beee9cb04c8942739fe1a2b37e7b7c2a3d518f0779dc75f9245baa3094`. It needs `libcap2` and `libselinux1`. Its security updates no longer come from the system: a new one asks for a new package of the app, and the package check names the version it carries.
- **Licence.** LGPL-2.0 or later. It runs as a separate program, so it does not change the licence of the harness. Shipping the binary asks for its licence, its copyright notice and its complete source together with it: the package carries the three source files (136 KB, checksums in `runtime.json`) in `/usr/share/doc/decaf-harness/bubblewrap`.
- **How it is proven without root.** A virtual machine of the official Ubuntu 24.04 image, run by QEMU as the person who builds, with root only inside it. The computer of the developer has a hand-made rule for the system's `bwrap`, so it proves nothing.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `node-pty` accepted by the terminal plugin goes from `^1.1.0` to `^1.1.0 \|\| 1.2.0-beta.19`: 1.1.0 is the newest stable and has no ready Linux binary; the beta has `linux-x64` and `linux-arm64`. Its README and AGENTS text follow |
| domain | serving the page and removing `/api` move from inside `RemoteEntry` to functions of `client.ts` that `RemoteEntry` and `LocalPage` call; what remote control answers does not change |
| domain | `plugins/sandbox-bwrap` reads the program from its configuration, `SANDBOX_BWRAP__PROGRAM`; its default does not change |
| domain | the version of the harness, which the plugin loader reads from the current folder when it runs as ES modules, is given by the boot: the current folder of the app is not the code. `npm start` and the command line keep what they read |
| stored data | two fields added to the general settings row; an old row reads their defaults, nothing to migrate |
| documents | `README.md` gets the section "Desktop app" (install, folders, update, removal, what the isolation rule is, what it allows and how to see it); `AGENTS.md` gets `desktop/` in the module map and `LocalPage` beside the remote entry; `PARITY.md` its row; `.gitignore` the pack, the Rust output and the downloads of the tests |
| readers | the General tab of the settings page (criteria 31 and 32), `start.mjs` (criterion 33) |

```mermaid
erDiagram
    GeneralSettings
```

New: nothing but two fields of `GeneralSettings`. One-way constraints: field names (door 5).

```mermaid
stateDiagram-v2
    [*] --> Preparing : no complete folder for this id
    [*] --> Starting : folder complete
    Preparing --> Starting : folder renamed
    Preparing --> Failed : download, checksum, disk, install
    Preparing --> Starting : cannot prepare, earlier folder complete
    Starting --> Open : ready
    Starting --> Failed : ends or 60 s pass
    Failed --> Preparing : Try again
    Failed --> [*] : Close
    Open --> Hidden : close, with close to tray
    Hidden --> Hidden : tray host leaves, stays hidden
    Hidden --> Open : tray or second launch
    Open --> Failed : server ended by itself
    Open --> [*] : quit
    Hidden --> [*] : quit
```

**Skills to load**

| Skill | Who | Why |
| --- | --- | --- |
| `spec-lean` | implementer, reviewer | build and verify against these files |
| `harness-plugin` | both | the terminal and core plugins change; its `references/decorators.md` before the model |
| `harness-settings` | both | two fields of the General page and how they are saved |
| `harness-ui-components` | both | the group of the settings page; reuse before creating |
| `decaf-angular`, `decaf-angular-styling`, `decaf-angular-testing` | both, slice 4 | texts, tokens and specs of the settings group |
| `frontend-design`, `accessibility-audit` | both, slice 3 | the opening window: states, contrast, keyboard |
| `vitest`, `typescript` | implementer | pack scripts and server tests |
| `context7-mcp` | implementer | Tauri 2 configuration and Rust API, never from memory |
| `security-check` | implementer of S1, reviewer | the isolation rule, downloads, environment, masking, what the page may do |

**Order**

| Slice | Leaves running | Needs | May run beside |
| --- | --- | --- | --- |
| S1 | the packed server and page in a browser, with no repository, and the isolation proven on a clean Ubuntu 24.04 | - | S3 |
| S3 | the opening window, driven by a script in a browser | - | S1 |
| S2 | the app installed from a `.deb`, opening the page | S1, S3 | - |
| S4 | tray, close, start with the computer | S2, and the work in progress in `plugins/core` finished | S5 |
| S5 | update, removal, clean systems, guide | S2 | S4 |

**Sizes, measured on 2026-12-27**

| Part | Size | How |
| --- | --- | --- |
| Built page | 22 MB, 4.6 MB as xz | production build |
| Server, plugins, carried packages and plugin SDK, ES modules, no maps | 51 MB (server 15 MB, plugins 11 MB, carried packages 25 MB, SDK 0.2 MB) | copy of the builds on disk and of the carried packages from `node_modules` |
| Node 24.24.0 `linux-x64` `.tar.xz` | 32.3 MB to download (`.tar.gz` is 58.5 MB) | size given by the server |
| Third-party packages | 427 registry packages in the lock (39 workspaces; `npm ci` adds 448 packages), 62.1 MB to download, 321 MB on disk | `npm ci --omit=dev --omit=optional --ignore-scripts` with the pinned Node and a fresh cache; tarballs counted from the npm cache (62,098,063 bytes), `node_modules` measured with `du -sb` (320,675,233 bytes) |
| Program of the shell | not measured, does not exist yet | criterion 40 holds the total |

Install scripts do not run: `node-pty` brings its binary, and the script of `@decaf-ts/for-os` only builds an icon for a tray the harness does not use, not the voice model. The trimmed lock has no Angular package. It leaves out optional packages: one of them alone, a ready binary of a provider CLI, has 326 MB on disk, and the harness uses the CLI installed by the person. The cloud SDKs (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@azure/identity`, `@azure/storage-blob`, `@google-cloud/storage`) travel as normal dependencies because `@decaf-ts/integrations` imports its blob providers statically; the carried copies of `@decaf-ts/for-nest` and `@decaf-ts/integrations` replace their registry tarballs until those are published.

First start footprint, measured again with the carried packages: unpacked Node 202 MB + pack copy 73 MB + `node_modules` 321 MB = 596 MB in the data folder; the npm cache 63 MB and the Node archive 31 MB in the cache folder bring the peak to about 690 MB. 1 GB (criterion 20) still holds, with about 310 MB to spare.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /<path>` on the local page | path | the built page or its file, with the API address and the desktop flag in the page | `200`, `304`, `403`, `503` | this computer with a loopback `Host`, others `403` |
| `ANY /api/<path>` on the local page | the request without `/api` | what the application answers | `403`, and those of the application | the same as the application run from the source, others `403` |
| `PUT /general-settings` | `closeToTray`, `startWithComputer` | every field | `200`, `400`, `403` | the person at the computer or a device with full access, a limited device `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Identity, read by the package manager, the menu, the start list and the session bus | product `Decaf Harness`; identifier `io.github.decaf-ts.harness`; package and program `decaf-harness`; file `decaf-harness_<version>_amd64.deb`; version from the root `package.json` | an identifier with a private name: the repository is public and the name cannot change without losing the update path |
| 2. Folders | `${XDG_DATA_HOME:-~/.local/share}/decaf-harness/{home,db,work,webview,runtime,app,instance.lock}`; `${XDG_CACHE_HOME:-~/.cache}/decaf-harness/{npm,downloads}`; `${XDG_STATE_HOME:-~/.local/state}/decaf-harness/log/desktop.log`. `home` is `HARNESS__HOME`, `db` is `PERSISTENCE__ROOT`, `work` is the current folder, `app/<id>` the code, `app/current` the id that last answered | `~/.decaf-harness`: a server run from the source uses it, and two servers would write the same files. Code in the cache: a cleaner would break a start without internet. Current folder inside `app/<id>`: attachments are written under it and would go with the old version |
| 3. Lines between server and shell | standard output, one JSON object per line: `{"event":"ready","port":17480}` and `{"event":"settings","closeToTray":true,"startWithComputer":false}`; everything else goes to standard error and is log; end of standard input means close | the shell asking routes: it would need the address first, polling for changes and a second reader of the settings |
| 4. Pack | `pack/pack.json` `{"id":"<sha256 of the files>","version":"0.5.0"}`, `pack/server/{package.json,package-lock.json,start.mjs,lib/esm,plugins/<id>,harness-plugin-sdk}`, `pack/client` | our plugins from the registry: most are not published |
| 5. Settings fields | `closeToTray: boolean` default `true`, `startWithComputer: boolean` default `false`, in `GeneralSettings` | a new plugin or a file of the shell: the owner wants one settings model |
| 6. New dependencies | Rust, in `desktop/src-tauri` only: `tauri` 2 with `tray-icon`, `tauri-plugin-single-instance` 2, `tauri-plugin-autostart` 2, `tauri-plugin-opener` 2, `serde`, `serde_json`, `reqwest` with rustls, `sha2`; `@tauri-apps/cli` 2.13.1 in `desktop/package.json`, outside the workspaces; `node-pty` exactly `1.2.0-beta.19` in the pack | the CLI in the root `package.json`: everyone who installs the repository would download it |
| 7. Address of the page | `http://127.0.0.1:<first free of 17480 to 17489>` | port 0: the look of this browser and drafts are kept by address, and would be lost at each start |

| 8. Isolation in the system | program `/usr/lib/decaf-harness/bwrap`, mode 0755, root; rule `/etc/apparmor.d/decaf-harness-bwrap` with the profiles `decaf-harness-bwrap` and `decaf-harness-bwrap-child`; its source in `/usr/share/decaf-harness/apparmor`; `bwrap` in `runtime.json` with address, version and SHA-256 | a rule for `/usr/bin/bwrap`: it opens the way for every program that uses it and collides with the one of the system. Only a notice: commands refused by default on the only supported system |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The packed server runs with no repository (P1)

The riskiest parts first: our code and a lock, in an empty folder, become a working application, and its commands are isolated on a system nobody prepared.

**Acceptance Criteria**

1. WHEN `node desktop/scripts/pack.mjs` ends THEN the system SHALL have in `desktop/pack` only our compiled code, the built page, the lock and `start.mjs`
   - `node_modules`, `*.map`, `*.d.ts`, `src`, `tests`, `.env` files and the UI build of a plugin -> 0 files; a compiled file whose source was deleted -> absent
2. IF a plugin or the page was not built, or is older than its source, THEN the pack SHALL exit 1 and name it
3. The pack SHALL name in its `package.json`, or carry, every package that its code imports by name, and SHALL have no `@angular/*` and no `@decaf-ts/for-angular` in the lock
4. IF the lock does not match the packed manifests THEN the pack SHALL exit 1 with the command that writes it again
5. WHEN the packed server starts in an empty folder, with the repository hidden and no Node on `PATH` THEN the system SHALL answer the page with `200` and `GET /api/plugins` with every plugin of the first-start list active
   - the list: `DEFAULT_ENABLED_PLUGINS`, `@decaf-ts/harness-sandbox-bwrap`, `@decaf-ts/harness-terminal`
6. WHEN a general setting is saved, the server closed and started again THEN the system SHALL answer the saved value, and SHALL have written nothing outside the folders of door 2
7. WHEN a terminal is opened on the packed server and `echo ok` is typed THEN the system SHALL answer `ok`, with `node-pty` `1.2.0-beta.19` installed with no install script run
9. WHEN the local page gets a request THEN the system SHALL serve the built page with the API at `<origin>/api`, an empty token and `HARNESS_DESKTOP` true, and SHALL give `/api/<path>`, streams and WebSocket upgrades to the application as a request of this computer
   - `/workspace` reloaded -> the page; `/api/plugins` -> JSON; `/api/updates` upgrade -> open
10. IF the `Host` is not a loopback name with the port of the socket, or the `Origin` of a write is another site, THEN the local page SHALL answer `403`
    - `Host: evil.example` -> 403 for the page and for `/api`; an `Origin` of `evil.example` on `PUT` -> 403; no `Origin` -> accepted
11. IF a port of the range is busy THEN the server SHALL take the next, and with the 10 busy SHALL end with a message that names the range
12. WHEN the standard input of the server closes THEN the server SHALL stop its turns, its commands and itself within 20 s
    - under the AppArmor rule on a clean Ubuntu 24.04, SIGTERM and SIGKILL from the harness end a confined command and its children, and a shell inside stops its own child (C50)
13. The remote control SHALL answer as before the page functions moved
    - a path that leaves the page answers `403` instead of the old `400` (C13b)
14. The packed server SHALL report the version of the root `package.json`
45. WHEN `bwrap` of the package and its rule are put on a clean Ubuntu 24.04 with no other Bubblewrap THEN the sandbox of the harness SHALL run a command in `workspace-write`, with a write inside the workspace accepted and one outside refused
    - without the rule, on the same system -> refused, which proves that the rule is what makes it work
46. The rule SHALL give nothing beyond that program: on that system a command started by it SHALL have no capability, mount nothing and make no namespace, and a program at another path SHALL be refused as before, a copy of the same `bwrap` included
47. The package scripts SHALL put the rule with one line of output that says what and where, SHALL replace it on an update, and SHALL unload and delete it on removal
    - no AppArmor, no parser, or no ABI 4.0 -> no rule, no error, no line of failure, install goes on; run twice -> the same state; a rule the parser refuses -> removed again, install goes on
48. WHERE `SANDBOX_BWRAP__PROGRAM` is set the sandbox plugin SHALL use that program for the probe and for every command, and WHERE it is not SHALL use `bwrap`

### S2: The app opens from the menu (P1)

A person installs the `.deb`, opens it and works.

**Acceptance Criteria**

15. WHEN the app starts and `app/<id>` is not complete THEN the shell SHALL download Node, check its SHA-256, copy the pack, run `npm ci` and only then give the folder its final name
16. IF the checksum differs THEN the shell SHALL delete the file, run nothing of it and fail with "checksum"
17. IF the app ends in the middle of a download or an install THEN the next start SHALL remove what was left and finish, and SHALL not download again the packages already in the npm folder of the app
18. WHEN `app/<id>` is complete THEN the shell SHALL start with no internet
19. IF there is no internet at the first start THEN the shell SHALL fail with a text that says that the first start needs internet, and "Try again" SHALL go on after it is back
20. IF less than 1 GB is free where the data folder is THEN the first start SHALL fail before downloading, with the space needed
21. The server SHALL start with no `HARNESS__`, `PERSISTENCE__`, `PLUGINS__`, `LLM__` or `LOGGING__` variable of the person, with the folders of door 2, with `SANDBOX_BWRAP__PROGRAM` at the `bwrap` of the package, and with the `PATH` of the login shell followed by the folder of the app's Node
    - `PERSISTENCE__ROOT=/other` exported -> ignored; a tool in `~/.local/bin` added by the shell profile -> found; a login shell that does not answer in 5 s -> the `PATH` received
22. WHEN the server prints `ready` THEN the shell SHALL open the main window at that port and close the opening window
44. IF the server ends before `ready`, or 60 s pass without it, THEN the shell SHALL end it and show the failure state with the last error line; "Try again" SHALL start it again
23. WHEN the app is opened a second time THEN the system SHALL show the window of the first and end the second with code 0; IF there is no session bus THEN the second SHALL end with a message and start no server
24. WHEN the app ends, or is killed with `SIGKILL`, THEN no process that it started SHALL remain after 25 s
    - open -> the server ends by its standard input; in the middle of the first install -> the installer ends too, by the signal Linux sends to a child when its parent dies
    - a confined command does not outlive its parent under the AppArmor rule (C50)
25. The page SHALL have no Tauri command; WHEN it asks for another address THEN the system SHALL open it in the browser of the person and the window SHALL stay where it is
26. WHEN the person downloads a file in the page THEN the system SHALL save it in the downloads folder, without writing over another
27. The page SHALL get the microphone when it asks, and SHALL be refused the camera

### S3: The opening window says what happens (P1)

A small clean card, and a log for whoever wants it.

**Acceptance Criteria**

28. WHEN the window opens THEN the system SHALL show the logo of the app menu (`src/frontend/src/assets/harness/icons/decaf.svg`), "Decaf Harness", one status line with a spinner, "Show details" and a button to close, with the log hidden
    - texts in Portuguese when the system is in Portuguese ("Ver detalhes", "Ocultar detalhes", "Copiar", "Tentar de novo", "Fechar"), else in English
    - always dark, whatever the theme of the system: the dark palette of `plugins/core/src/ui/styles/tokens.css` active from the first paint (`.dcf-palette-dark` in the page markup); `start` carries no `dark` field and one sent is ignored
    - a soft still glow of the brand token behind the logo (`ellipse 52% 66% at 50% 34%`, brand at 16%, transparent at 76%; `ellipse 80% 90% at 50% 38%`, brand at 6%, transparent at 82%), no shadow on the logo, following the logo when the failure state moves it; its box reaches past the card top, so no edge shows when the logo sits lower (from the border to the logo the background changes smoothly in every state)
    - corners and borders by the tokens of the kit, never a number: the window `--dcf-harness-radius-xl` (14 px) with `--dcf-harness-color-border`, buttons, close button and log box `--dcf-harness-radius-lg`, small ones `--dcf-harness-radius-sm`, the focus ring of the kit; no px radius in the stylesheet; the transparent corners of the window follow the same radius
    - the moving part of the spinner in `--dcf-harness-color-brand-primary`, the progress bar in `--dcf-harness-color-primary` (white in the dark palette), nothing of them in the failure state
    - the background of the opening window before its page is drawn is the dark of the kit, never white; the main window is dark before its page is drawn too (the shell cannot know the choice before the page, so dark always)
    - statuses, one per step: preparing, downloading Node, installing packages, starting the server, opening
29. WHILE a first start or a new version is being prepared the window SHALL show a progress bar that never goes back and is full only at the end; in any other start there SHALL be none
30. The window SHALL have a log box and a failure state that behave so:
    - "Show details" -> the window grows and the box shows every line since the start; "Hide details" -> the first size
    - a new line -> the box follows it; after the person scrolls up -> it stays; back at the end -> it follows again
    - a line of an error -> red, and marked as an error also in its text; "Copy" -> the whole log, masked, in the clipboard
    - a failure -> the reason in the status line, no spinner, the box open by itself, "Try again" and "Close"
    - the close button -> the app ends, with the download or the server; a line with HTML -> shown as text; more than 2,000 lines -> the oldest leave the box
    - keyboard: every button is reached and shows its focus; text has at least 4.5:1 over its painted background, the glow included; reduced motion -> the spinner does not turn

### S4: Living on the desktop (P2)

The person chooses if it stays in the tray and if it starts with the computer.

**Acceptance Criteria**

31. WHEN the person opens Settings > General in the app THEN the system SHALL show "Desktop app" with two switches, close to tray (on) and start with the computer (off)
32. WHILE the page is not the one of the app's local page (application run from the source, device by remote control) the system SHALL not show that group
33. WHEN the person changes one of them THEN the server SHALL store it and the shell SHALL follow it with no restart
    - start with the computer on -> an entry in `${XDG_CONFIG_HOME:-~/.config}/autostart`; off -> no entry
34. WHEN the person closes the window THEN the system SHALL hide it if close to tray is on and the desktop shows tray icons, else end the app
    - hidden -> the agents go on; a window the person hid never comes back by itself (when the tray host leaves, the app stays hidden); "Open" in the tray or a second launch -> the window, with the page as it was; "Quit" in the tray -> criterion 24; closing while there is no tray quits
35. WHEN the app starts with the computer THEN the system SHALL stay in the tray with no window, if closing would hide it; else it SHALL open
36. WHEN the server ends by itself with the app open THEN the system SHALL show the opening window in its failure state, with the log

### S5: The package (P1)

Install, update, remove.

**Acceptance Criteria**

8. The packed server SHALL refuse a link-local IPv4 address written inside an IPv6 address, as the source does
37. The `.deb` SHALL have the name, package, version and menu entry of door 1 and the icon of criterion 28, and SHALL depend on what the program and its `bwrap` link to and on `xz-utils`, and SHALL carry the licence and the source of Bubblewrap
38. WHEN the package is installed on a clean Ubuntu 24.04 with `apt install ./<file>.deb` THEN the app SHALL reach the page on the first start
39. IF the `bwrap` of the package cannot make its namespace THEN the app SHALL open, the application SHALL show a notice, through the notices it already has, that commands are refused in the confined modes and how to allow it, and the log SHALL have the same in one line
40. The `.deb` SHALL have at most 40 MB
41. WHEN a newer package is installed over an older one THEN the next start SHALL prepare the new code, keep every setting and conversation, and delete the older code only after the new one answered
    - the new one cannot be prepared and the older is complete -> the older starts, and the log says why
    - a plugin that did not change between the two -> active
    - installed with the app open or in the tray -> the running version goes on; the new one starts after "Quit", and `README.md` says so
42. WHEN the package is removed or purged THEN the system SHALL leave no file of the package and no rule, loaded or on disk, and SHALL not touch the folders of door 2
43. The shell SHALL mask every line before it reaches the screen, the file or the clipboard; the file SHALL have mode `0600`, at most 5 MB, and the log of the start before SHALL be kept as `desktop.1.log`
    - `Authorization: Bearer abc`, `//registry/:_authToken=abc`, an address with `user:abc@` before the host, `API_KEY=abc`, `sk-` and `ghp_` keys -> no `abc`; the name `TOKENIZER_PATH=/x` -> as it is

## Out of scope

| Excluded | Why |
| --- | --- |
| Windows | second spec. Room left: what is only of Linux is in `src-tauri/src/linux`, the end by standard input works there, `runtime.json` is by platform |
| Choosing a provider, plugins and the first workspace on the first use | a screen of the application, in its own spec; the shell only opens the page, and `/` decides what is shown |
| Updater, store, signing, a package repository | a person installs a newer `.deb` by hand; none is needed for a first version |
| `arm64`, other package formats | no machine to prove them; Node and `node-pty` have the binaries when wanted |
| Restarting a server that fell | criterion 36 gives the choice to the person |
| Moving data from a server run from the source | separate on purpose; nobody asked |
| Remembering size and place of the window, notifications of the system | not asked; add when someone misses them |
| The plugins `dummy` and `creator` in the package | the first is an example; the console of the second finds the harness by the current folder and needs the repository layout |
| An own registry of packages of a company | the app uses the public one, and the proxy variables of the person |
| Commands left by a server that was itself killed with `SIGKILL` | the same as the application run from the source today |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Credential between shell and server | none; loopback, `Host` and `Origin` rules, like `npm start` | with a credential configured the server refuses the approvals of a phone with full access, since its page is served without one, and the page itself would give the token to any local process. What stays open: another account of the same computer can reach the port, as today | n |
| Close to tray at first | on | agents go on working; where there is no tray, closing ends the app | y |
| Plugins on at the first start | the defaults plus sandbox and terminal | without the sandbox plugin every confined command is refused; the terminal is part of the Workspace | n |
| Oldest system | Ubuntu 24.04, built on it | the program needs the C library of the system it is built on; an older base needs a build container | y |
| Isolation on a clean Ubuntu 24.04 | the package brings its own `bwrap` and an AppArmor rule for that path alone; one line in the output of the installer, no question | decided by the owner. If the proof of criterion 45 cannot be made to pass, the fallback is criterion 39 alone, with the owner told | y |
| `@decaf-ts/integrations` | the published version that has the address fix | the repository runs on a local build with a fix that 1.8.1 of the registry does not have; criterion 8, in the last slice, stays red until it is published. Condition of release, not of the build | y |
| Files that travel | ES modules only | the server already prefers them; criterion 5 proves it, and if a plugin needs the other format it is added for that plugin | n |

**Open questions:** none blocks the build. One condition of release: `@decaf-ts/integrations` published with the address fix (criterion 8).

## Differences from the source

None - no source binds; the owner named two references for the look and decided the additions in criteria 28 to 30

## Sources

- request of the owner, 2026-12-27 - binding - name, logo, place outside `src`, Linux first, download on the first start, the opening window and its log box, choices in `GeneralSettings`
- the reference card - non-binding - user: "Eu gosto mais da splash" - composition: logo, name, one line with a spinner, a button to close
- the reference log box - non-binding - user: "Não aparecer, mas ter o botão para o cara clicar lá e poder ver" - a hidden box that opens the window downwards
- the reference shell - non-binding - an existing Tauri 2 shell for another server: folders by content, known failures turned into checks
