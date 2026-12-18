# Installer and cross-OS facts for the spec amendment

Confirmed on 2026-12-18 at base commit `4204e5e` (read-only; nothing installed or downloaded).

## playwright-core 1.65.0 (already in root `node_modules`)

- Package: `node_modules/playwright-core/package.json` — `"version": "1.65.0"`, `"engines":
  {"node": ">=20"}`, `"bin": {"playwright-core": "cli.js"}`, exports include
  `./lib/coreBundle`. `cli.js` loads `./lib/bootstrap`, `./lib/coreBundle` (`libCli`) and
  `./lib/utilsBundle` (`program`) and parses `process.argv`.
- Registry exports (`require("playwright-core/lib/coreBundle").registry`): `Registry`,
  `registry` (instance), `registryDirectory`, `defaultRegistryDirectory`,
  `buildPlaywrightCLICommand`, `installBrowsersForNpmInstall`, `browserDirectoryToMarkerFilePath`,
  `runOopDownloadBrowserMain`.
- `registry.findExecutable("chromium")` returns the Chrome for Testing descriptor:
  `revision: 1254`, `browserVersion: "158.0.8127.18"`, `directory` under the registry root
  (default `/home/demerson/.cache/ms-playwright/chromium-1254`), `executablePath()`, and
  `downloadURLs` (`https://cdn.playwright.dev/builds/cft/158.0.8127.18/linux64/chrome-linux64.zip`
  on linux x64).
- Supported browser builds (`lib/coreBundle.js:34520-34530` `EXECUTABLE_PATHS.chromium` and
  `:34570-34610` `DOWNLOAD_PATHS.chromium`): linux x64 + arm64 (`chrome-linux64/chrome`,
  `chrome-linux-arm64/chrome`), macOS x64 + arm64 (`chrome-mac-x64/...`, `chrome-mac-arm64/...`),
  Windows x64 (`chrome-win64/chrome.exe`). Windows arm64 is not in the table (`<unknown>` → no
  build).
- `PLAYWRIGHT_BROWSERS_PATH` is read when the module initializes (`lib/coreBundle.js:34818-34830`):
  `"0"` → package `.local-browsers`, a value → that directory (relative resolved against `INIT_CWD`
  or cwd), unset → platform cache (`defaultCacheDirectory()` in `lib/serverRegistry.js:1927-1929`:
  linux `$XDG_CACHE_HOME || ~/.cache/ms-playwright`, darwin `~/Library/Caches/ms-playwright`,
  win32 `%LOCALAPPDATA%/ms-playwright`). Passing it in a spawned child's environment is therefore
  the reliable way to choose the install directory.
- CLI install command (`lib/coreBundle.js:76601`): `install [browser...]` with `--with-deps`,
  `--dry-run`, `--list`, `--force`, `--only-shell`, `--no-shell`, `--no-progress`, `--no-remove`.
  Dry-run observed at this checkout:
  `node node_modules/playwright-core/cli.js install --dry-run chromium` prints
  `Chrome for Testing 158.0.8127.18 (playwright chromium v1254)`, install location
  `/home/demerson/.cache/ms-playwright/chromium-1254`, download url
  `https://cdn.playwright.dev/builds/cft/158.0.8127.18/linux64/chrome-linux64.zip` (exit 0).
- CLI deps command (`lib/coreBundle.js:76620`): `install-deps [browser...]` (`--dry-run`), runs the
  distro package manager (`apt-get` on Ubuntu/Debian) to install Chromium host libraries; it needs
  root.
- Download mechanics (`lib/coreBundle.js:34076-34340`): `Registry.install()` forks
  `lib/entry/oopBrowserDownload.js` (`child_process.fork`, line 34116), downloads the zip over
  HTTPS to a temp dir, checks non-chunked `content-length` size mismatch, extracts with
  `extractZip`, `chmod`s the executable and writes the `INSTALLATION_COMPLETE` marker
  (`browserDirectoryToMarkerFilePath`, line 34409). No checksum or signature manifest is published
  or verified by Playwright. Progress reaches the parent only as `progress(done, total)` IPC
  messages rendered to stdout by `getDownloadProgress()` (`:34159`); the non-TTY form prints
  `|...| NNN% of X MiB` lines (`:34186-34199`).
- `Registry.install()` holds a directory lock and runs GC; it exposes no abort or progress hook to
  callers. The CLI route (`node cli.js install chromium`) is a single spawned node child whose
  stdout carries the download progress lines and whose exit code carries success/failure.

## dsh reference (read-only)

- `src/tools/browser/chrome-install.ts` (329 lines): managed Chrome for Testing installer using
  `@puppeteer/browsers` (`install`, `detectBrowserPlatform`, `BrowserPlatform`), pinned build
  `PINNED_CHROME_BUILD = "151.0.7922.71"` in `src/tools/browser/shared/chrome.ts:14`; phases
  `idle|downloading|verifying|done|error` (`src/tools/browser/shared/types.ts:21-27`), progress
  from `downloadProgressCallback`, `AbortController` + `abortChromeInstall()` (kill wait 1500 ms,
  remove build dir), smoke test `<exe> --version` (10 s timeout), marker `.skt-installed` under
  `$DSH_HOME/skt-browser/chrome`. Supported platforms: `LINUX`, `MAC`, `MAC_ARM`, `WIN32`, `WIN64`.
- `src/tools/browser/shared/chrome.ts:97-143`: `getSystemChromePaths()` — win32
  `C:\Program Files\Google\Chrome\Application\chrome.exe`, `C:\Program Files (x86)\...`,
  `%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe`; darwin
  `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; linux `/usr/bin/google-chrome`,
  `/usr/bin/chromium-browser`, `/usr/bin/chromium`, `/snap/bin/chromium`. `resolveChrome()` order:
  configured `chromePath` → `CHROME_PATH` env → system paths → managed (exe + marker) → none.
- `src/web-sidebar/extended/client/native-browser.ts:176-204`: Tauri bridge through
  `window.__TAURI__.core.invoke`, commands `browser_supported`, `browser_open`,
  `browser_navigate`, `browser_back`, `browser_forward`, `browser_reload`, `browser_set_bounds`,
  `browser_set_visible`, `browser_set_zoom`, `browser_eval`, `browser_design_drain`,
  `browser_close`; event `skt-browser:state`.
- `src/web-sidebar/extended/client/NativeBrowserView.tsx`, `native-host.ts`,
  `native-host-types.ts`, `native/{index.ts,surface.ts,tab-adapter.tsx}`: desktop native right
  sidebar host and tab surface (files opened, not ported).

## Manual install commands (verified vs unverified)

Verified from repository files:

- `node node_modules/playwright-core/cli.js install chromium` — `cli.js` + `lib/coreBundle.js:76601`,
  dry-run output observed above.
- `node node_modules/playwright-core/cli.js install-deps chromium` — `lib/coreBundle.js:76620`
  (needs root on Linux).
- Playwright cache directories — `lib/serverRegistry.js:1927-1929` and
  `lib/coreBundle.js:34818-34830`.

Unverified suggestions (package ids cannot be verified from this repository or host; the panel
labels them as manual alternatives):

| OS | apt / dnf / pacman | brew | winget / choco |
| --- | --- | --- | --- |
| Linux | `sudo apt-get install -y chromium` · `sudo dnf install -y chromium` · `sudo pacman -S --needed chromium` | — | — |
| macOS | — | `brew install --cask chromium` · `brew install --cask google-chrome` | — |
| Windows | — | — | `winget install --id Google.Chrome` · `choco install googlechrome` |

## Harness home and `externals` (owner correction, 2026-12-18)

- Harness home root: `src/core/config.ts:117` (`HarnessServerEnvironment.harness.home` default
  `"~/.decaf-harness"`, env override `HARNESS__HOME`), `resolveHarnessHome()` at
  `src/core/config.ts:259` and `harnessHomePath()` at `src/core/config.ts:282`; also read in
  `src/server/bootstrap.ts:1245-1248` and `src/core/credentials/secretStore.ts:57`.
- Planned layout: `<externals>/chromium/<platform>-<arch>/<version>/` with `externals` defaulting
  to `<resolveHarnessHome()>/externals` (`BROWSER__EXTERNALS_DIR` override); the Playwright CLI
  child receives `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>` and
  writes its own `chromium-<revision>/` directory plus `INSTALLATION_COMPLETE` marker inside it;
  the executable path is the registry's `EXECUTABLE_PATHS` entry relative to that directory. The
  repository `.gitignore` gets an `externals/` rule; the harness home is outside the checkout by
  default (`~/.decaf-harness`), while dev/test `HARNESS__HOME` may point inside the repo (the
  existing `/.harness` rule covers the default local root).

## Linux deps escalation facts (owner correction, 2026-12-18)

- Playwright's own `install-dependencies` on Linux is apt-get only (`lib/coreBundle.js:33769-33815`:
  `commands2.push("apt-get update")`, `"apt-get install -y --no-install-recommends ..."`,
  `transformCommandsForRoot`); no `dnf`/`pacman` branches exist in `playwright-core@1.65.0`.
  Therefore `dnf`/`pacman` need the runtime-resolved distro package manager command; the
  Debian/Ubuntu family can use `node node_modules/playwright-core/cli.js install-deps chromium`.
- `pkexec` is present on this host at `/usr/bin/pkexec`; it shows the polkit authentication dialog
  and passes the chosen `argv` to the program as root; the caller never sees the password.
  Exit conventions used by the spec: 0 installed; 126 authentication dialog dismissed; 127 error
  (including no polkit authentication agent / headless); spawn `ENOENT` when `pkexec` is absent.
- dsh's `chrome-install.ts` runs `runSmokeTest` (`<exe> --version`, 10 s timeout) and removes the
  partial build directory on abort/error (`abortChromeInstall`, `ABORT_WAIT_MS = 1500`); the
  decaf port keeps the smoke test and cleanup and adds the fakeable `IChromePrivilegeRunner` seam
  so tests never invoke a real `pkexec`.

## macOS / Windows portable archive (owner correction, 2026-12-18)

- Playwright's Chrome for Testing downloads are portable archives (`.zip`) unpacked by the CLI
  into `chrome-win64/`, `chrome-mac-x64|arm64/`, `chrome-linux64|arm64/` (`coreBundle.js:34520-34530`);
  no installer binary, no administrator and no permission dialog is involved.
- Official Chrome installers (`.exe`, `.msi`, `.pkg`, `.dmg`) are not run by this spec; the Tauri
  ticket mentions them as an optional alternative.
