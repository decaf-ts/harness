# Desktop app for Windows

**Approved**: 2026-12-28 - user: "Aprovo", with every recommendation of section 8 (D1 to D9).
Decisions already taken: [SCOPE.md](./SCOPE.md). The Linux app this extends: [desktop-linux/plan.md](../desktop-linux/plan.md).

Marks: **[read]** = seen in our code or in the current documentation; **[to prove]** = believed, only a real Windows can tell.

## 1. Result

A person on Windows 11 (or 10 22H2) x64 runs one `setup.exe`, with no administrator password, opens "Decaf Harness" from the Start menu and gets the same opening window, onboarding and application as on Linux. No repository, Node or terminal needed.

## 2. What exists, and where the seam goes

| Part of `desktop/` | On Windows |
| --- | --- |
| `splash/`, `tests/`, `messages.rs`, `tray.rs`, decisions of `window.rs`, `log.rs` except the file mode | as it is |
| `server/start.mjs` | same file, one change: the orderly stop (section 6) |
| `scripts/pack.mjs` | same file; the Bubblewrap part becomes a step of the Linux target; plugin list by target |
| `runtime.json` | one entry per platform (`linux-x64`, `win32-x64`): Node archive, checksum; `bubblewrap` only in Linux |
| `provision.rs` | same flow; what changes is the unpacking (`.zip`, `node.exe` at the root, no `bin/`), `npm.cmd`, links |
| `server.rs`, `instance.rs` | same rules; the descriptor of the lock (`RawFd`) becomes a type of the platform |
| `app.rs` | same pipeline; the WebKitGTK policy, the session bus and `/usr/lib` leave it for the platform |
| `src-tauri/src/linux/` | gets a twin `src-tauri/src/windows/` |
| `isolation/`, `build-deb.mjs`, `check-deb.mjs`, `check-install*.{mjs,sh}`, `check-isolation.mjs`, `check-clean-start.mjs`, `smoke-linux.sh` (Xvfb), QEMU check | Linux only; the Windows checks are new and short |

**Seam.** `src-tauri/src/platform.rs`: `#[cfg(target_os)] pub use crate::linux as platform` or `windows`. Both modules have the same names (`folders`, `environment`, `process`, `file`, `space`, `clipboard`, `autostart`, `presence`, `webview`) and the shared files import only `platform::`. No trait and no runtime choice: one program has one platform, and the compiler checks the twin. `bus.rs` becomes the Linux side of `presence` ("is there a tray, show the first window"). GTK, WebKitGTK, `zbus` and `libc` go under `[target.'cfg(target_os = "linux")'.dependencies]`; `tauri.windows.conf.json` holds the bundle.

`src/backend` already has Windows branches (config folder, PowerShell, process tree, `PATHEXT`, system places) **[read]**; none was ever run on Windows by us **[to prove]**.

## 3. Where to build and test

| Option | Gives | Cannot prove |
| --- | --- | --- |
| Cross build on Linux (`cargo-xwin`, `makensis`; both present on the build computer) | fast check that it compiles, a test `.exe` | anything that runs; Tauri calls it a last resort |
| CI runner `windows-2025` | build, `cargo test`, Node suites, silent install, first start, isolation, stop; a clean machine on every run | it is Windows Server, runs as administrator, and no person looks at it: not SmartScreen, tray, start at sign-in, microphone, a standard user |
| Virtual machine with Windows 11 under QEMU | clean system, standard user, snapshots, screenshots, repeatable | real microphone and GPU, sleep; needs a Windows licence (evaluation image: 90 days) and about 64 GB of disk |
| The owner's other computer | the truth for the person: SmartScreen, antivirus, tray, sound, scaling | a clean system; not repeatable; costs the owner's time |

**Recommendation:** the CI runner builds and is the gate of every slice; the virtual machine proves a clean Windows 11 with a standard user; the owner's computer gets one short list at the end of W3 and W5. The runner needs a push, which only the owner does. Cross build stays a compile check, never the release.

## 4. Installer, signing, updates, WebView2

- **Installer: NSIS**, `installMode: currentUser` (`%LOCALAPPDATA%\Decaf Harness`, no administrator). MSI builds only on Windows, installs for the whole computer and serves company deployment, which nobody asked for.
- **WebView2:** part of Windows 11 and of updated Windows 10. For the rest, `downloadBootstrapper`, silent: the first start needs internet anyway. The offline one adds about 127 MB.
- **C++ runtime:** the program links it statically (`+crt-static`), so a clean system never asks for `VCRUNTIME140.dll` **[to prove]**.
- **Signing.** Without it SmartScreen shows "Windows protected your PC" and Smart App Control may refuse the app with no way around. Azure Artifact Signing costs about US$ 10 a month, but its public certificates are limited to organisations of some countries and to individuals of the USA and Canada; elsewhere, an OV certificate of a commercial authority with a cloud key. Check the current rule before paying. Tauri takes either through `signCommand`. A signature lowers the warning; reputation still grows with downloads.
- **Updates:** as on Linux, the person runs a newer installer; the code folder by content already handles the rest. The installer must ask a running app to quit and wait, since Windows locks files in use. Automatic updates (`tauri-plugin-updater`) need their own signing key and a place to publish: another spec, for both systems.
- **Uninstall** removes the program, the shortcut and the start entry, and keeps the data, as on Linux.

## 5. Isolation of commands, the biggest doubt

Today, on Windows, `read-only` and `workspace-write` **refuse** every shell command (`SANDBOX_UNAVAILABLE`); `sandbox-bwrap` is Linux only **[read]**. The default mode, `edits`, is confined: with nothing done, the app opens and the agent can run commands only by asking each time.

**What others do.** Claude Code has no sandbox on native Windows: commands run after a permission prompt, and it sends the person to WSL2. Codex has two: `elevated` (own low-privilege users, file permissions, firewall rules; needs an administrator once) and `unelevated` (a write-restricted token of the same user plus file permissions). The upstream reference uses the second way with low integrity on top.

| Option | Promise | Price |
| --- | --- | --- |
| A. None, ask for each command | none; the person decides, as in Claude Code | zero; tiring, and `auto` is worth little |
| B. Restricted token, low integrity, Job Object | a command **writes and deletes** only in the workspace and in its temporary folder; its whole tree ends with it | a small native program of ours; marks permissions on the workspace folder (slow once in a large one); no administrator |
| C. Own users and firewall | B, and also reading and network | administrator, local accounts, refused in many companies; the most code |
| D. AppContainer | reading, writing, network | every folder the command reads must be opened one by one: Git, Node and compilers break |
| E. WSL2 | the same as Linux | it is another system: other paths, other tools, installed by the person |

**Recommendation: A in the first version, B right after, as its own slice and plugin** (`plugins/sandbox-windows`, the same `registerProvider` seam as `sandbox-bwrap`). C, D and E stay out.

**With B we can say:** "commands cannot change files outside the workspace". **We cannot say** that they do not read your files, do not use the network, or that it equals Linux. Known holes, to be written in the README: a hard link inside the workspace reaches its other name; FAT and network drives have no permissions to rely on, so there it refuses. The runner reports `partial`, never `full`; the core must accept `partial` **from this runner** as enough for a confined command, which is a change of rule and needs the owner's word (D4).

**Stays refused, in A and B:** a confined command with no working runner (it may ask to run wider, as today); writing in the harness home, persistence root, system and secret places. The list of secret places gets the Windows ones (`%APPDATA%\gcloud`, `%APPDATA%\GitHub CLI`, `%LOCALAPPDATA%\Microsoft\Credentials`, browser profiles). Creating a workspace on a UNC path is allowed; confined commands there are refused.

**File tools** are not commands: they run in the server and check paths themselves. On Linux they check the opened file through `/proc/self/fd`, which Windows does not have, and `O_NOFOLLOW` does not exist there **[read]**. The fallback is the real path before and after opening; it must be tested against junctions, `\\?\` paths, short names (`PROGRA~1`), `file:stream` names, reserved names (`CON`, `NUL`) and different letter case.

## 6. The system, item by item

- **Tray:** always present; closing hides when the setting is on. No bus to watch.
- **Start with the computer:** value in `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` with `--hidden`; if the person turned it off in Task Manager, we do not turn it on again.
- **One instance:** a file in the data folder opened with no sharing takes the place of `flock`; `tauri-plugin-single-instance` shows the first window. The server inherits the handle, as today.
- **Terminal:** `node-pty` 1.2.0-beta.19, the pinned one, uses ConPTY and its packaged `conpty.dll`; check that the package has the `win32-x64` binaries, since install scripts do not run **[to prove]**. Shell: PowerShell 7, else 5.1, already chosen by the server; UTF-8 forced on 5.1.
- **Orderly stop:** `start.mjs` sends itself `SIGTERM`; on Windows that **ends the process at once**, with no cleanup **[read]**. The end of standard input must call the same shutdown function directly (`closeOnSignal` gets a `close()`), on both systems. One owner, no signal.
- **Nothing left behind:** a Job Object with "kill on close", whose last handle is held by the **server**, not by the shell: if the shell is killed, the server still has its 20 s, and when it ends Windows ends what it started.
- **No black windows:** every `spawn` of the server and plugins with `windowsHide`; a structure test looks for the ones without it.
- **Folders:** `%LOCALAPPDATA%\decaf-harness\{db,work,webview,runtime,app,log}`, cache in `...\cache`; `%APPDATA%\decaf-harness\home.json` (already so in `locations.ts`). Data does not go to `%APPDATA%` because companies copy that folder over the network. The program folder has another name, so uninstalling never touches the data. Downloads by the Known Folder, not `<home>\Downloads`.
- **Private files:** `0600` means nothing; the profile folder already keeps other users out. The secret store and the log get no inherited access only if the home is outside the profile.
- **Long paths:** `node_modules` below `app\<sha256>` passes 260 characters. Use the first 12 characters of the id, a manifest with `longPathAware`, and `\\?\` when copying and deleting.
- **Spaces, drives, UNC:** `C:\Users\Ana Maria` is the normal case; the shared folder field (SCOPE 1) gets a list of drives, `\` and UNC from the route that lists folders. `X:` alone is not a folder; `X:\` is.
- **Line endings:** `.gitattributes` with `eol=lf` before the first checkout on Windows, or content ids, checksums and shell scripts change. File tools keep the ending the file has.
- **npm packages:** with optional packages and scripts off, the lock has one native package, `node-pty`; the lock serves both systems **[read]**. `npm.cmd` cannot be started without a shell since Node's 2024 fix: run `node.exe npm-cli.js`. Antivirus makes the first install slower; the 60 s for `ready` may need another value **[to prove]**.
- **Page policy:** links, new windows and permissions through WebView2 events (`NavigationStarting`, `FrameNavigationStarting`, `NewWindowRequested`), fed to the decisions of `window.rs`. The Linux code relies on the user gesture; the events have `IsUserInitiated`.
- **Default language:** `wry` 0.58 already gives WebView2 the display language (`GetUserDefaultUILanguage`), not the regional format **[read]**. The opening window uses the same call. A choice of the person wins, a language we do not have gives English, as on Linux. Test: English display with Brazilian formats opens in English.

## 7. Slices

Size is the work of an agent with its review, not calendar time; waiting for the runner or the owner is apart.

| Slice | Leaves | Proof | Size |
| --- | --- | --- | --- |
| W0 Seam | Linux app the same, over `platform::`; `.gitattributes`; stop without signal | all Linux tests and the `.deb` smoke, unchanged | medium |
| W1 Server on Windows | pack, `npm ci`, server and page, terminal, file tools and stop | runner: unit and integration suites; `echo ok` in a terminal; no process left after closing the input and after killing the parent | **large, the least known**: first real run of the server there |
| W2 Shell | `windows/` twin; opens, provisions, tray, one instance, links, language | runner: `cargo test`, start with a user name with a space and accent, second launch, kill in the middle of the install; screenshot of both windows | large |
| W3 Installer | `setup.exe`, update, uninstall, `README.md` | runner: silent install, update keeping a setting, uninstall with nothing left; VM: clean Windows 11, standard user; owner: short list | medium |
| W4 Folder field on Windows | drives, UNC, `\` in the same field | unit tests with `win32` paths; route on the runner; look at it in the VM | small |
| W5 Isolation B | `plugins/sandbox-windows` and its program | runner and VM: writing and deleting outside refused by `cmd`, PowerShell, Node and Git; another workspace refused; junction; tree ended; FAT and UNC refused; independent security review | **large and risky** |
| W6 Signing | signed program and installer | `signtool verify`; download by the browser in the VM | small, plus the wait for the certificate |

Order W0, W1, W2, W3, with W4 beside W2; W5 after W3; W6 when the certificate exists. The first installer a person can use is W3. If W1 finds that the server needs deep changes, stop and bring the list to the owner before W2.

## 8. Decisions for the owner

| # | Question | Recommendation |
| --- | --- | --- |
| D1 | Where to build and test? | runner as gate, VM for clean Windows 11, your computer for a short list; needs your push |
| D2 | First version without isolation (commands ask), B after? | yes, with a notice in the app that says so |
| D3 | Isolation B, with only the promise about writing? | yes; the others cost an administrator or break tools |
| D4 | May `partial` count as enough for a confined command, for this runner only? | yes, with "protects writing, not reading or network" on the screen |
| D5 | Pay for a signature? | not for tests; yes before giving it to people outside |
| D6 | NSIS, for one user, no administrator? | yes |
| D7 | Oldest system | Windows 10 22H2 x64, tested on 11; no ARM |
| D8 | Automatic update | not now; a spec for both systems |
| D9 | Work folder of the onboarding: typed only, or a folder outside the workspace? (open in SCOPE) | typed only, as today |

## 9. Out of scope

ARM64, MSI, Microsoft Store, WSL2 as a place to run commands, automatic update, isolation of reading and network, the `creator` plugin.

## 10. Skills the implementer must load

- `spec-lean`: build and verify against this plan and its checks, written after the approval.
- `harness-plugin` with `references/decorators.md`: `sandbox-windows` and any change in a plugin.
- `harness-ui-components`: drives and UNC in the folder field; the notice about isolation.
- `decaf-angular-component`, `decaf-angular-testing`: the component of that field and its specs.
- `context7-mcp`: Tauri 2, WebView2 and NSIS configuration, never from memory.
- `vitest`, `typescript`: pack scripts, server and path tests.
- `security-check`: W1 (file tools), W5 (isolation) and W6.
- `migration`: W0, moving the Linux code behind the seam with no change of behaviour.

## Sources

Tauri 2, [Windows installer](https://v2.tauri.app/distribute/windows-installer/) and [signing](https://v2.tauri.app/distribute/sign/windows/); WebView2, [environment options](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2environmentoptions); Codex, [Windows](https://developers.openai.com/codex/windows) and [its sandbox](https://openai.com/index/building-codex-windows-sandbox/); Claude Code, [sandboxing](https://code.claude.com/docs/en/sandboxing); Microsoft, [Artifact Signing](https://azure.microsoft.com/en-us/products/artifact-signing).
