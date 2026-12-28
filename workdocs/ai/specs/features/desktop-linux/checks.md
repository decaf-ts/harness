# Desktop app for Linux - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/backend/server plugins/core plugins/terminal desktop tests/unit/desktop --no-error-on-unmatched-pattern`; `test ! -f desktop/src-tauri/Cargo.toml || cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets -- -D warnings`
Run pack: `npx vitest run tests/unit/desktop --reporter=verbose`
Run page: `npx vitest run tests/integration/server/local-page.test.ts --reporter=verbose`
Run clean: `node desktop/scripts/check-clean-start.mjs`
Run rust: `cargo test --manifest-path desktop/src-tauri/Cargo.toml`
Run window: `npx playwright test -c desktop/tests/playwright.config.ts --reporter=list`
Run smoke: `bash desktop/scripts/smoke-linux.sh all`
Run sandbox: `npx vitest run plugins/sandbox-bwrap/tests/unit --reporter=verbose`
Run settings: `npx vitest run tests/unit/plugins/core/general-settings.test.ts --reporter=verbose`
Run screen: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/helpers/settings-tabs.spec.ts' '**/main.component.spec.ts'`
Run package: `node desktop/scripts/check-deb.mjs`
Run isolation: `node desktop/scripts/check-isolation.mjs`
Run install: `node desktop/scripts/check-install.mjs`
Plan: `.specs/features/desktop-linux/plan.md`

A test or script that does not exist yet is written by its slice, in the file and with the title given here. The commands run from the root, one at a time.

- `Run pack`, `Run page`, `Run sandbox`, `Run rust`, `Run window`, `Run settings` and `Run screen` need no internet and no screen.
- `Run clean`, `Run smoke`, `Run isolation` and `Run install` need internet the first time and keep what they download in `desktop/.cache`, which git ignores. `Run clean` hides the repository, the home folder and every Node of the computer with Bubblewrap. `Run smoke` uses `xvfb-run` and `dbus-run-session`, with the folders of the app in a temporary place. `Run isolation` and `Run install` start a virtual machine of the official Ubuntu 24.04 cloud image with QEMU and `/dev/kvm`, with no root on this computer; the image is checked against the published SHA-256, and each run writes to a new layer over it. Each prints one line `ok - <title>` for each case and exits 1 at the first `not ok`.
- `Run smoke` and `Run package` need the `.deb` built by `npm run desktop:deb`.
- No proof uses the data of the person, a real key or a paid provider.

54 checks in 5 slices · 8 one-way doors · 0 open, of which 0 block

C8 is a condition of release: it cannot pass until the address fix of `@decaf-ts/integrations` is published.

## Checks

### S1 - The packed server runs with no repository

**C1** - The pack has 0 files of `node_modules`, `*.map`, `*.d.ts`, `src`, `tests`, `.env*` and the UI build of a plugin, no `dummy` and no `creator`; a compiled file whose source was deleted is absent (AC 1)
Proof: run pack | ✓ carries only compiled code that still has a source

**C2** - With the build of one plugin removed, and then older than its source, and with the page missing, the pack exits 1 and names each (AC 2)
Proof: run pack | ✓ names what is missing or old

**C3** - Every bare import of the packed code is a package of the packed lock or a packed workspace, with the exceptions written in the script, and the lock has 0 packages `@angular/*` and no `@decaf-ts/for-angular` (AC 3)
Proof: run pack | ✓ every import has an owner in the pack

**C4** - A manifest with one version changed and the old lock makes the pack exit 1 with the command that writes the lock; a lock entry with no integrity does too (AC 4)
Proof: run pack | ✓ refuses a lock that does not match

**C5** - In an empty folder, with the repository hidden and no Node on `PATH`, `GET /` answers `200` with the page and `GET /api/plugins` has the 13 default plugins, the sandbox and the terminal active, 15 in all (AC 5)
Proof: run clean | ok - page and first-start plugins

**C6** - `sideMenu` saved by `PUT /api/general-settings`, the server closed and started again, `GET` answers the saved value; the list of files changed in the hidden home has nothing outside the folders of door 2 (AC 6)
Proof: run clean | ok - a saved setting survives and nothing is written elsewhere

**C7** - With `npm ci --ignore-scripts`, a terminal session opened by the API returns `ok` for `echo ok`, and `node-pty` is `1.2.0-beta.19` (AC 7)
Proof: run clean | ok - terminal on the ready binary

**C9** - `GET /workspace` gives the page with `HARNESS_API_BASE_URL` at `<origin>/api`, an empty token and `HARNESS_DESKTOP` true; `GET /api/plugins` gives JSON; a stream of `/api/updates` receives an event and its WebSocket opens (AC 9)
Proof: run page | ✓ page, api, stream and socket on one address

**C10** - `Host: evil.example` gets `403` for `/`, for `/api/plugins` and for an upgrade; a `PUT` from another `Origin` gets `403` and stores nothing; a `PUT` with no `Origin` is accepted (AC 10)
Proof: run page | ✓ refuses another host and another origin

**C11** - A file asked with the same `ETag` gets `304`; a path that leaves the page folder gets `403`; with the page folder empty the answer is `503` (AC 9)
Proof: run page | ✓ statuses of the page files

**C12** - With 17480 busy the page is at 17481 and `ready` says 17481; with the 10 busy the program ends with code 1 and a message with `17480` and `17489` (AC 11)
Proof: run page | ✓ takes the next port and ends when none is free

**C13** - Two servers started at the same moment get two different ports (AC 11)
Proof: run page | ✓ two at once do not share a port

**C14** - With a command that sleeps running, closing the standard input ends the server and the command within 20 s, with code 0 (AC 12)
Proof: run clean | ok - end of input ends server and commands

**C15** - The remote entry answers as before; the one intended difference is that a path that leaves the page answers `403` instead of the old `400` (AC 13)
Proof: `npx vitest run tests/integration/server/remote.test.ts tests/integration/server/remote-access.test.ts tests/integration/server/remote-access-change.test.ts tests/integration/server/remote-device-routes.test.ts`

**C16** - Only `client.ts` writes the globals of the page and removes `/api`: 0 other files of `src/backend` have either (AC 9, 13)
Proof: run pack | ✓ one owner of the page and of the api prefix

**C17** - The packed server gives the plugin loader the version of the root `package.json`, not `0.0.0` (AC 14)
Proof: run clean | ok - version of the harness

**C50** - In the machine, with no other Bubblewrap and `kernel.apparmor_restrict_unprivileged_userns` at 1: before the rule the probe of the sandbox provider is refused; after it, a command confined by `BwrapSandboxProvider` in `workspace-write` writes in the workspace and is refused outside, and `read-only` writes nowhere; SIGTERM and SIGKILL from the harness end the confined command and its children, a command does not outlive its parent, and a shell inside stops its own child after reading its `/proc`; with the signal receive lines removed the same proof fails (AC 45, 12, 24)
Proof: run isolation | ok - refused without the rule
Proof: run isolation | ok - confined command with the rule
Proof: run isolation | ok - confined commands end with the harness
Proof: run isolation | ok - the stop proof can fail

**C51** - In the machine, a command started by that `bwrap` has `CapEff` 0, also when asked with `--cap-add ALL`, cannot mount and cannot make a namespace; `unshare -Ur` and a copy of the same `bwrap` in the home folder are refused as before the rule; the file is of root, 0755, with no setuid bit and no capability (AC 46)
Proof: run isolation | ok - the child has no privilege
Proof: run isolation | ok - no other program gains

**C52** - The package scripts, in the machine: one line at install with the path of the rule; twice gives the same state; an update loads the new text; an update whose text the parser refuses keeps the older rule loaded and on disk; an aborted removal puts it back; removal leaves it neither loaded nor on disk; and with the parser absent, ABI 4.0 absent, AppArmor off or a rule the parser refuses, the script ends 0 with no rule left (AC 47)
Proof: run isolation | ok - rule put, replaced and removed
Proof: run isolation | ok - rule skipped where it cannot be

**C53** - The pack takes `bwrap` from the address of `runtime.json`, refuses a file with another SHA-256, and puts the licence, the copyright and the three source files beside it (AC 37)
Proof: run pack | ✓ bubblewrap is the pinned one and brings its source

**C54** - With `SANDBOX_BWRAP__PROGRAM` set, the probe and the argv use it; empty or absent, `bwrap`; and no other file of the repository names the path of the package but the ones in `desktop` (AC 48)
Proof: run sandbox | ✓ the program comes from the configuration

### S2 - The app opens from the menu

**C18** - From a local server of files, a first start downloads, checks, copies, installs and renames, in this order, and `app/<id>` appears only at the end (AC 15)
Proof: run rust | provision::tests::renames_only_at_the_end ... ok

**C19** - An archive with one byte changed is deleted, never opened, and the failure has the word `checksum` (AC 16)
Proof: run rust | provision::tests::refuses_a_wrong_checksum ... ok

**C20** - A start after an end in the download, in the copy and in the install removes what was left and finishes (AC 17)
Proof: run rust | provision::tests::recovers_from_each_step ... ok

**C21** - After a kill in the middle of `npm ci`, the second install asks the registry for no package that was already kept (AC 17)
Proof: run smoke | ok - second install uses what was downloaded

**C22** - With the folder complete and the network taken away, the app reaches its main window (AC 18)
Proof: run smoke | ok - later start without internet

**C23** - With no network and no folder, the window fails with the text about the first start; with the network back, "Try again" reaches the main window (AC 19)
Proof: run smoke | ok - first start without internet, then again

**C24** - With 999 MB free the first start fails before any request and names the space; with 1 GB it goes on (AC 20)
Proof: run rust | provision::tests::asks_for_space_first ... ok

**C25** - The environment of the server has none of the variables of the person in the 5 groups, has the folders of door 2 and the `bwrap` of the package, and keeps the others, the proxy ones included (AC 21)
Proof: run rust | linux::environment::tests::drops_the_groups_of_the_server ... ok

**C26** - `PATH` is the one of the login shell and ends with the folder of the app's Node; a shell that waits 6 s, prints a greeting or does not exist gives the `PATH` received or the right one, never the greeting (AC 21)
Proof: run rust | linux::environment::tests::path_of_the_login_shell ... ok

**C27** - The folders follow the 3 `XDG` variables, and their defaults when absent, empty or not absolute (AC 21)
Proof: run rust | linux::folders::tests::follows_the_conventions ... ok

**C28** - The main window opens at the port of `ready` and the opening window is gone; a line of log that looks like `ready` on standard error opens nothing (AC 22)
Proof: run smoke | ok - main window at the port of the server

**C48** - A server that never prints `ready` is ended at 60 s, and one that ends at once is noticed at once; both give the failure state with the last error line, and "Try again" starts another (AC 44)
Proof: run rust | server::tests::fails_without_ready ... ok

**C29** - A second launch ends with code 0 and the first window is shown again; with no session bus the second ends with a message and there is 1 server (AC 23)
Proof: run smoke | ok - one instance, with and without a session bus

**C30** - 25 s after quitting, and after `SIGKILL` of the app, 0 processes started by it are left, a sleeping command included; a `SIGKILL` in the middle of the first install leaves no installer either (AC 24)
Proof: run smoke | ok - nothing left after quit and after a kill

**C31** - In the main window a call of a Tauri command is refused; a link and `window.open` to another address leave the window where it is and call the opener once each; an address that is neither `http`, `https` nor `mailto` is not opened (AC 25)
Proof: run smoke | ok - page has no command and links go out

**C32** - A download made by the page is saved in the downloads folder, and a second one of the same name gets another name (AC 26)
Proof: run smoke | ok - downloads are kept

**C33** - The answer to a request of the page is yes for the microphone and no for the camera, and no for both when the page is of another address (AC 27)
Proof: run rust | window::tests::microphone_yes_camera_no ... ok

### S3 - The opening window says what happens

**C34** - The window shows the logo, whose file is equal to `src/frontend/src/assets/harness/icons/decaf.svg`, the name, one status, "Show details" and close, with the log hidden; in Portuguese "Ver detalhes"; each of the 5 steps has its text in the two languages; always dark from the first paint in both system themes, a `dark` field of `start` ignored; the two radial gradients of the brand token behind the logo (still, no shadow on the logo, following the brand block in the failure state), its box reaching past the card top so no edge shows (no neighbouring row step over 2 from the border to the logo in the four states); the radius and border tokens of the kit with no px radius left; only the spinner in the brand colour and the bar in the primary token (AC 28)
Proof: run window | ✓ card in two languages on the dark palette
Proof: run window | ✓ glow has no hard edge under the card top

**C35** - Over the events of a first start the bar never goes back and is full only at the last; with the events of a later start there is no bar (AC 29)
Proof: run window | ✓ progress only when preparing

**C36** - "Show details" asks for the large size and shows the lines sent before it; "Hide details" asks for the small size (AC 30)
Proof: run window | ✓ details open and close

**C37** - The box follows a new line, stays after a scroll up, and follows again back at the end; after 2,001 lines it has 2,000; `<img onerror>` in a line is text (AC 30)
Proof: run window | ✓ log follows, stops and is bounded

**C38** - A failure shows the reason, no spinner, the box open, "Try again" and "Close"; an error line is red and has a mark that is text; "Try again" asks once also when pressed twice; "Copy" gives every line; close asks to end (AC 30)
Proof: run window | ✓ failure state and its buttons

**C39** - Every button is reached by keyboard with a visible focus, the status is announced, each text has at least 4.5:1 over the background it is painted on (the glow included, loading and failure states) in both system themes, and with reduced motion the spinner has no animation (AC 30)
Proof: run window | ✓ keyboard, contrast and motion

### S4 - Living on the desktop

**C40** - A row stored without the two fields reads `closeToTray` true and `startWithComputer` false; a value that is not a boolean gets `400` and stores nothing; a limited device gets `403`; the listener of the service is called at the start and once for each save (AC 31, 33)
Proof: run settings | ✓ desktop choices of the general settings

**C41** - The group "Desktop app" with its two switches is on the General tab when `HARNESS_DESKTOP` is true and absent when it is not, and a change of a switch saves that field alone (AC 31, 32)
Proof: run screen | ✓ settings-tabs.spec.ts desktop group only in the app

**C42** - In the app, saving start with the computer writes the entry in the autostart folder and saving it off removes it, with no restart; the entry starts the app with `--hidden` (AC 33, 35)
Proof: run smoke | ok - start with the computer follows the setting

**C43** - What a close does, for the 4 pairs of close to tray and tray present: hide only with both, else quit; the same table decides if `--hidden` shows a window (AC 34, 35)
Proof: run rust | tray::tests::hides_only_when_it_can_come_back ... ok

**C49** - On a session bus with a stand-in for the tray: closing hides the window and the server answers; a hidden window stays hidden when the tray host leaves (no auto-show); opening from the tray, "Try again" or a second launch shows the window again (the second launch keeps the page and its text as it was); "Quit" of the tray leaves 0 processes. With no stand-in, closing ends the app; with close to tray off too (AC 34)
Proof: run smoke | ok - close hides, comes back and quits

**C44** - With the server killed, the opening window comes back in the failure state with the log, and "Try again" opens the main window with the same settings (AC 36)
Proof: run smoke | ok - a server that ends goes back to the opening window

### S5 - The package

**C8** - The packed address rule refuses `169.254.169.254` written as `::ffff:a9fe:a9fe` and as `64:ff9b::a9fe:a9fe` (AC 8)
Proof: run clean | ok - embedded link-local address refused

**C45** - The file is `decaf-harness_<version of the root package.json>_amd64.deb` with at most 40 MB, package `decaf-harness`, one menu entry `Name=Decaf Harness` with its icon, `Depends` with the web view, GTK, `xz-utils`, `libcap2`, `libselinux1` and a C library not older than the program asks, the licence and source of Bubblewrap, and install scripts that do nothing but the rule (AC 37, 40)
Proof: run package | ok - package

**C46** - On a clean Ubuntu 24.04 machine: `apt install ./<file>.deb` says the one line of the rule, the first start reaches the page and a confined command runs; a newer package with one plugin changed starts the new code, with the setting and the conversation kept, the unchanged plugins active and the older folder deleted after `ready`; a newer one that cannot install starts the older and says why; with the rule taken away the app opens and the notice of the application and the log say it; after `apt purge` no file of the package and no rule is left and the data folder is as it was (AC 38, 39, 41, 42)
Proof: run install | ok - install
Proof: run install | ok - update keeps the data
Proof: run install | ok - update that fails uses the older code
Proof: run install | ok - isolation refused is said and the app opens
Proof: run install | ok - purge keeps the data and leaves no rule

**C47** - The 6 examples of the plan leave no `abc` on the screen, in the file and in the copy, `TOKENIZER_PATH=/x` stays, a key cut between two reads of the output is masked too, the file has mode `0600` and at most 5 MB, and the one before is `desktop.1.log` (AC 43)
Proof: run rust | log::tests::masks_once_for_every_reader ... ok
Proof: run rust | log::tests::keeps_the_file_small_and_private ... ok

## Seen by the owner

What no script here can say. None of it holds a check open; each is asked when its slice ends.

- S2: the app on the real desktop, X11 and Wayland: the window in the middle, sharp text, the icon in the dock.
- S2: dictation with a real microphone; one conversation with a provider; a CLI of the computer found.
- S3: the look of the opening window (dark, glow, corners) and the text in Portuguese.
- S4: the tray icon and its menu; a real login with start with the computer on.
- S5: the app installed on a computer that is not the one of the developer.

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /<path>` statuses (4) | 200 C9 · 304 C11 · 403 C10 · 503 C11 | - |
| `ANY /api/<path>` statuses (2) | 403 C10 · those of the application C9 | - |
| `PUT /general-settings` statuses (3) | 200 C6 · 400 C40 · 403 C40 | - |
| ways into the local page (4) | page C9 · route C9 · stream C9 · WebSocket C9 | - |
| one-way doors (8) | identity C45 · folders C27 · lines C28 · pack C1 · settings fields C40 · dependencies C7 · address C12 · isolation C50 | - |
| folders of door 2 (3) | data C6 · cache C21 · state C47 | - |
| places that start the server (3) | `npm start` and command line C15 · packed C5 · installed C28 | - |
| steps of the first start that can fail (6) | space C24 · download C23 · checksum C19 · copy C20 · install C20 · server start C48 | - |
| transitions of the app (12) | to Preparing C18 · to Starting C22 · Preparing to Starting C18 · Preparing to Failed C23 · older folder C46 · Starting to Open C28 · Starting to Failed C48 · Failed to Preparing C23 · Failed to end C38 · Open to Hidden and back C49 · Open to Failed C44 · quit C49 | - |
| groups of variables removed (5) | C25, table-driven over all 5 | - |
| gestures of the opening window (6) | show C36 · hide C36 · copy C38 · try again C38 · close C38 · scroll C37 | - |
| gestures of the main window (5) | link C31 · new window C31 · download C32 · microphone C33 · camera C33 | - |
| close decision (4) | C43, table-driven over all 4 | - |
| gestures of the tray and of the close button (3) | close C49 · second launch C49 · Quit C49 | - |
| reasons to skip the rule (4) | parser C52 · ABI C52 · AppArmor off C52 · refused text C52 | - |
| ways around the rule (5) | capabilities C51 · mount C51 · namespace C51 · copy of the program C51 · another program C51 | - |
| settings fields (2) | `closeToTray` C40 · `startWithComputer` C42 | - |
| masked examples (6) | C47, table-driven over all 6 | - |
| known failures of the reference that apply (7) | blank window with the server up C5 · second launch swallowed C29 · installer missing at the second start C22 · busy port C12 · half-made folder C20 · dependency missing from the pack C3 · old build in the pack C1 | - |

## Swept

- validation: C10, C31, C40
- failure modes: C19, C20, C24, C48
- idempotency: C20, C38, C52
- authorization: C10, C31, C33, C40, C51
- concurrency: C13, C29
- data lifecycle: C6, C46, C47
- dependency failure: C22, C23, C46
- state transitions: C43, C44, C48, C49
- observability: C44, C47

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
