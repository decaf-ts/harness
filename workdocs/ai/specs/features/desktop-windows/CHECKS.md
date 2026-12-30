# Windows desktop checks

Plan: [PLAN.md](PLAN.md), sections 2–8, approved 2026-12-28. W5 and W6 have separate checks.
Build: `npm run build:prod`; `npm run build:client`; `npx tsc -p tsconfig.json --noEmit`; `npx eslint src/backend desktop tests/unit/desktop --no-error-on-unmatched-pattern`; `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets --locked -- -D warnings`

Run rust: `cargo test --locked --manifest-path desktop/src-tauri/Cargo.toml`
Run stop: `npx vitest run tests/unit/server/close-on-signal.test.ts tests/unit/cli/serve-signals.test.ts tests/unit/desktop/start.test.ts --reporter=verbose`
Run pack: `npx vitest run tests/unit/desktop/pack.test.ts --reporter=verbose`
Run page: `npx vitest run tests/integration/server/local-page.test.ts --reporter=verbose`
Run splash: `npx playwright test -c desktop/tests/playwright.config.ts --reporter=list`
Run paths: `npx vitest run tests/unit/desktop/windows-paths.test.ts --reporter=verbose`

Run from the repository root, sequentially on each machine. W0 runs on Linux. W1–W4 require Windows for every proof marked R (windows-2025), V (Windows VM, standard user, Windows 11 unless specified) or O (owner’s computer). L means Linux. A cross build proves compilation only. New proof names below are requirements for the slice, pending execution. Record actual pass lines in the slice report. Missing tests, skips of applicable cases, missing captures, timeouts and empty selections fail.

For Windows use `node desktop/scripts/check-windows.mjs <case>` (W1), extended by W2–W4. Each named case runs independently, asserts every listed value, exits 0 only on success and prints its case name. Reject unknown cases. Use disposable profiles and fixtures. For V/O, the same command checks the recorded observations and required captures after the named walk. An absent observation fails. Record OS, account type, build ID and actual results. A person verifies visual claims.

## Checks

### W0 - Linux seam (§2, §6–7)

**C1** - Text checkout uses LF even with autocrlf enabled. Script bytes and binary hashes match the index.
Proof: `node desktop/scripts/check-line-endings.mjs` on L, compare a disposable checkout with core.autocrlf=true.

**C2** - Shared Rust imports use platform only. Linux supplies all nine modules, with GTK, GLib, WebKitGTK, zbus and libc direct dependencies Linux-scoped.
Proof: `node desktop/scripts/check-platform.mjs` on L, inspect imports and Cargo metadata, reject platform escapes.

**C3** - One holder wins. A launch waits for the quitting owner and cannot take a lock still held by its server.
Proof: run rust | instance::tests::one_holder_at_a_time ... ok
Proof: run rust | instance::tests::waits_for_a_lock_left_by_a_quitting_app ... ok
Proof: run rust | instance::tests::waits_for_a_lock_left_by_a_dead_app ... ok

**C4** - Wrong SHA-256 leaves no unpacked Node. A partial install retries and only completed code becomes current.
Proof: run rust | provision::tests::refuses_a_wrong_checksum ... ok
Proof: run rust | provision::tests::recovers_from_each_step ... ok
Proof: run rust | provision::tests::renames_only_at_the_end ... ok

**C5** - Close hides only with a usable tray. External links follow gesture policy, microphone is allowed for the app and camera is denied.
Proof: run rust | tray::tests::hides_only_when_it_can_come_back ... ok
Proof: run rust | window::tests::links_go_out ... ok
Proof: run rust | window::tests::microphone_yes_camera_no ... ok

**C6** - EOF plus close, even with both readers gone, runs one close, no self-signal, exit 0. A hung close ends at the 20 s limit.
Proof: run stop | ✓ direct close runs once without a self-signal
Proof: run stop | ✓ keeps the orderly stop when the app closes its output pipes first
Proof: run stop | ✓ ends itself 20 s after standard input closes when shutdown hangs

**C7** - SIGINT, SIGTERM and SIGHUP still close the CLI. Copies within 500 ms coalesce, a later signal forces 128 + signal number. A failed close exits 1.
Proof: run stop | ✓ takes the copies of one Ctrl-C as one
Proof: run stop | ✓ ends with an error code when the close fails
Proof: run stop | ✓ closes the server on SIGINT
Proof: run stop | ✓ closes the server on SIGTERM
Proof: run stop | ✓ closes the server on SIGHUP

**C8** - Linux retains the pinned Bubblewrap binary and sources, rejects stale locks and serves one API prefix.
Proof: run pack | ✓ C53 bubblewrap is the pinned one and brings its source
Proof: run pack | ✓ C4 refuses a lock that does not match
Proof: run pack | ✓ C16 one owner of the page and of the api prefix

**C9** - English and Portuguese opening cards retain the dark palette.
Proof: run splash | card in two languages on the dark palette

**C10** - The rebuilt amd64 package passes the existing package checks and every Xvfb scenario, including absent and returning tray host, second launch, retry and shutdown.
Proof: `node desktop/scripts/check-deb.mjs` on L
Proof: `bash desktop/scripts/smoke-linux.sh all` on L

### W1 - Packed server (§2, §5–8 D1–D2)

**C11** - Manual and desktop-windows push triggers only, read-only checkout, no secrets. The first independent job reports checkout, dependency and focused test results before waiting for a production build.
Proof: `node desktop/scripts/check-windows-workflow.mjs` on L, verify event, permission, cache and dependency graph. Record actual job timings on R.

**C12** - Windows pack selects win32-x64 Node 24.24.0 ZIP and verifies SHA-256 before extraction. A changed byte fails. No Bubblewrap or creator, terminal present, carried packages checked against the lock.
Proof: R `node desktop/scripts/check-windows.mjs pack`

**C13** - A clean copy outside the checkout installs with the archive’s node.exe and npm-cli.js, omitting dev and optional dependencies and ignoring scripts. No lock change, no external workspace target, no fallback to global Node.
Proof: R `node desktop/scripts/check-windows.mjs install`

**C14** - One ready JSON line selects 17481 when 17480 is busy. Loopback page and /api/workspaces return 200, generated assets load, and all ten occupied ports cause failure without ready.
Proof: R `node desktop/scripts/check-windows.mjs page`

**C15** - Desktop isolation returns isolated=false. The rendered warning in English and Portuguese explains per-call approval without Linux instructions. No warning on the ordinary web page.
Proof: R `node desktop/scripts/check-windows.mjs notice`

**C16** - In read-only and workspace-write, shell, job and PTY cannot start confined without a runner. SANDBOX_UNAVAILABLE leaves no marker. Denial leaves none, one explicit wider approval runs only that call.
Proof: R `node desktop/scripts/check-windows.mjs approval`

**C17** - Packed node-pty 1.2.0-beta.19 loads its x64 native binding and conpty.dll. Typing echo ok through the terminal returns a separate output line ok, distinct from echoed input.
Proof: R `node desktop/scripts/check-windows.mjs terminal`

**C18** - PowerShell 7 wins when installed. With 7 absent, 5.1 round-trips UTF-8 text “ação” through the terminal.
Proof: R `node desktop/scripts/check-windows.mjs powershell`

**C19** - File tools preserve LF and CRLF byte endings through edits. A path with spaces and mixed case resolves inside the correct workspace, never its similarly prefixed sibling.
Proof: R `node desktop/scripts/check-windows.mjs files`

**C20** - Junctions, junction swaps during open, extended paths, short-name aliases, alternate streams and reserved names cannot expose or mutate an outside sentinel. Check read, create, overwrite, rename and delete. Verify a real short alias exists before testing it.
Proof: R `node desktop/scripts/check-windows.mjs aliases` on NTFS with an available short alias, otherwise V with that fixture.

**C21** - Harness home, persistence, system places and Windows credential and browser profile paths remain protected through aliases, including after a wider command approval at the file-tool boundary.
Proof: R `node desktop/scripts/check-windows.mjs protected` using synthetic directories only.

**C22** - Every server and plugin child-process launch hides its console. The structural test catches a missing option even through a wrapper.
Proof: L and R `npx vitest run tests/unit/structure/windows-hide.test.ts --reporter=verbose` with a failing negative fixture.

**C23** - Closing stdin with active turns, terminal and a grandchild closes streams, logs stopped once, exits 0 within 20 s and leaves zero tracked descendants and no listener.
Proof: R `node desktop/scripts/check-windows.mjs eof`

**C24** - Killing the parent alone closes the pipes. The server can finish cleanup, then its last Job Object handle closes. Even forced server death leaves zero children and grandchildren. No unrelated process dies.
Proof: R `node desktop/scripts/check-windows.mjs parent-death`

**C25** - The full unit and integration runs pass on Windows with nonzero test counts, including pack, local page, shutdown and terminal. Linux still installs and starts the packed server.
Proof: R `npm run test:unit` with Windows-compatible scripts.
Proof: R `npm run test:integration` with Windows-compatible scripts.
Proof: L `node desktop/scripts/check-clean-start.mjs` after a fresh Linux pack.

### W2 - Native shell (§2, §6–7)

**C26** - On R the x64 Windows target compiles with all nine platform modules. Shared decisions pass on the native target, including tray, link and permission tests.
Proof: run rust | window::tests::links_go_out ... ok
Proof: R run rust | tray::tests::hides_only_when_it_can_come_back ... ok
Proof: R `cargo build --locked --manifest-path desktop/src-tauri/Cargo.toml --release --features custom-protocol`

**C27** - First launch from a profile path with a space and accent reaches ready and the page. Save opening.png and main.png from the actual windows. Record elapsed time against the 60 s ready limit.
Proof: R `node desktop/scripts/check-windows.mjs launch` with a redirected test profile.
Proof: V `node desktop/scripts/check-windows.mjs launch` with a real account.

**C28** - Local data contains db, work, webview, runtime, app, log and cache. Only the home record goes under roaming settings. A redirected Downloads folder receives the file, with no overwrite.
Proof: R `node desktop/scripts/check-windows.mjs folders`

**C29** - The code directory uses 12 hex characters of the full ID. A path beyond 260 characters survives copy, launch and cleanup. A colliding prefix never loads the wrong pack.
Proof: R `node desktop/scripts/check-windows.mjs long-path` including manifest inspection.

**C30** - Killing during download and during npm ci leaves no completed marker. Retry reuses cached packages, verifies the archive and reaches ready. A warm relaunch works offline.
Proof: R `node desktop/scripts/check-windows.mjs retry`

**C31** - Two concurrent launches produce one server and one visible first window. Killing the shell leaves the lock held through server shutdown. A subsequent launch succeeds.
Proof: R `node desktop/scripts/check-windows.mjs instance`

**C32** - With the tray setting enabled, close hides and tray click restores. Disabled close quits. A hidden sign-in start uses one quoted HKCU Run entry with --hidden. Disabling it in Task Manager survives relaunch.
Proof: V `node desktop/scripts/check-windows.mjs tray` after a real sign-out and sign-in.

**C33** - Main navigation, frame navigation and new windows enforce the shared origin and gesture decisions. A clicked external link opens once outside, an automatic one opens zero times. Camera denied, app microphone allowed.
Proof: R `node desktop/scripts/check-windows.mjs webview` with actual WebView2 events and a recording opener.

**C34** - English display with Brazilian formats opens both windows in English. Portuguese display gives Portuguese, unsupported display gives English, a saved language wins.
Proof: V `node desktop/scripts/check-windows.mjs language` after changing display language and restarting. Capture both windows per case.

**C35** - Outside the profile, log and secret files inherit no access for a second ordinary account. Within the profile that account cannot read either.
Proof: V `node desktop/scripts/check-windows.mjs privacy` using two disposable accounts.

### W3 - Installer (§4, §7–9 D5–D8)

**C36** - One x64 NSIS setup.exe installs silently for the current user, with one Start shortcut and a program folder separate from data. No MSI, updater, elevation request or dynamic VCRUNTIME140 dependency in the shell.
Proof: R `node desktop/scripts/check-windows.mjs setup` including import-table and installed-file checks.

**C37** - Updating an open app waits for shutdown before replacing locked files. The newer build starts with the saved setting and conversation. A failed update leaves the previous usable code.
Proof: R `node desktop/scripts/check-windows.mjs update` using two distinct builds.

**C38** - Silent uninstall removes program, shortcut and Run value, leaves zero running processes and retains the saved data. Reinstall reads the original conversation.
Proof: R `node desktop/scripts/check-windows.mjs uninstall`

**C39** - Clean Windows 11 x64, standard user, no Node, repository or terminal. Double-click setup, launch from Start, finish four-step onboarding and reopen. No administrator password or missing runtime dialog.
Proof: V `node desktop/scripts/check-windows.mjs clean-user` after the walk, with Start and onboarding captures.

**C40** - Windows 10 22H2 x64 without WebView2 obtains it via the silent download bootstrapper and opens the page. With the download blocked, setup reports failure instead of claiming a usable installation.
Proof: V `node desktop/scripts/check-windows.mjs bootstrap` with two clean snapshots. Windows 11 alone cannot settle this.

**C41** - Record the actual SmartScreen and antivirus result of the unsigned test installer, tray restore, display scaling and microphone response. Any refusal blocks the affected walk. Record the first-start duration.
Proof: O `node desktop/scripts/check-windows.mjs owner` after the owner’s walk. Use a separate evidence checker if the computer has no Node. No bypass of OS protections.

### W4 - Shared folder field (§5–7 D9, SCOPE §1)

**C42** - On L drive roots retain one trailing separator, UNC shares stop at the share, child and parent round-trip, bare X: is rejected, Linux paths retain literal backslashes.
Proof: run paths | ✓ drive UNC and POSIX boundaries

**C43** - GET /api/workspaces/picker/list exposes available drives without granting access to protected directories. A permitted directory with spaces lists its children. Bare X: fails validation.
Proof: R `node desktop/scripts/check-windows.mjs picker` using the actual route and allowed roots.

**C44** - An authorized UNC share lists and saves as a workspace. A confined command there is refused, with no side effect. An unavailable share displays an error without replacing the prior value.
Proof: R `node desktop/scripts/check-windows.mjs unc` with a disposable share, or V if no share is available on R.

**C45** - In onboarding, new workspace, both global folder layouts and work-folder settings, choose a directory using the shared field. Reopen and compare the saved absolute path. The onboarding work folder remains typed only.
Proof: V `node desktop/scripts/check-windows.mjs field` after walking all five surfaces, with captures and persisted values.

## Coverage

| Set | Member and check | Unproven |
| --- | --- | --- |
| Platform (9/9) | folders C2/C28 · environment C2/C27 · process C2/C31 · file C2/C35 · space C2/C30 · clipboard C2/C10 · autostart C2/C32 · presence C2/C32 · webview C2/C33 | Windows runtime |
| Shutdown (6/6) | EOF C6/C23 · close C6 · SIGINT C7 · SIGTERM C7 · SIGHUP C7 · lost parent C24 | Windows process tree |
| Pack targets (2/2) | linux-x64 C8/C10 · win32-x64 C12/C13 | Windows install |
| File boundaries (7/7) | junction C20 · extended C20 · short C20 · stream C20 · reserved C20 · case C19 · protected C21 | NTFS fixtures |
| Installer (4/4) | install C36/C39 · update C37 · uninstall C38 · missing WebView2 C40 | Windows 10 and 11 |
| Folder consumers (5/5) | onboarding C45 · new workspace C45 · global inline C45 · global expanded C45 · work folder C45 | VM walk |
| Decisions (9/9) | D1 C11/C39/C41 · D2 C15/C16 · D3 W5 · D4 W5 · D5 C41/W6 · D6 C36/C39 · D7 C39/C40 · D8 C37 · D9 C45 | W5 and W6 separate |

## Swept

- Validation C1, C12, C20, C42
- Failure modes C6, C14, C30, C37, C40
- Idempotency C6, C30, C32
- Authorization C16, C21, C35, C43
- Concurrency C3, C20, C31
- Data lifecycle C19, C28, C37, C38, C45
- Dependency failure C13, C18, C40
- State transitions C23, C24, C30, C32
- Observability C14, C15, C27, C41

## Handoff

45 checks in five slices. Planning only. No build, test, dispatch or walk performed. W0 precedes W1. Hold W2 for owner review if W1 needs deep changes. W4 may run beside W2. Record each boundary and proof against its commit.
