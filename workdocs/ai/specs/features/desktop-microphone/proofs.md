# desktop-microphone proofs

**HEAD**: 75d4d87b1
**Tree**: dirty - workdocs/ai/specs/features/desktop-microphone/REPORT.md, workdocs/ai/specs/features/desktop-microphone/screens.md
**Shell**: /bin/sh
**Result**: 54 pass, 2 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run rust / deliver::tests::writes_both_selections_then_sends_the_key ... ok` | pass |
| C2 | `run mic / ok - the text arrives in the field in front` | pass |
| C3 | `run rust / session::tests::terminal_by_whole_name ... ok` | pass |
| C4 | `run mic / ok - the clipboard outlives the delivery` | pass |
| C5 | `run rust / deliver::tests::wayland_only_copies ... ok` | pass |
| C6 | `run rust / deliver::tests::no_key_without_clipboard ... ok` | pass |
| C7 | `run rust / deliver::tests::cleans_by_target ... ok` | pass |
| C8 | `run mic / ok - only the orb may deliver` | pass |
| C9 | `run mic / ok - the key works with the window hidden` | pass |
| C10 | `run orb / ✓ one tap is one recording` | pass |
| C11 | `run orb / ✓ hold records while the key is down` | pass |
| C12 | `run rust / hotkey::tests::press_and_release_are_apart ... ok` | pass |
| C13 | `run mic / ok - a new key without a restart` | pass |
| C14 | `run mic / ok - a taken key is told and the orb still records` | pass |
| C15 | `run mic / ok - the plugin switch owns orb and key` | pass |
| C16 | `run settings / ✓ the desktop fields have defaults and limits` | pass |
| C17 | `run settings / ✓ the desktop fields come back as saved` | pass |
| C18 | `run settings / ✓ the voice line follows the settings and the plugin` | pass |
| C19 | `run rust / server::tests::reads_the_voice_line ... ok` | pass |
| C20 | `run mic / ok - the orb appears also on a hidden start` | pass |
| C21 | `run mic / ok - the orb never takes the focus` | pass |
| C22 | `run mic / ok - the orb stays where it was left` | pass |
| C23 | `run rust / orb::tests::place_stays_on_a_monitor ... ok` | pass |
| C24 | `run orb / ✓ click records, click ends, busy ignores` | pass |
| C25 | `run orb / ✓ silence and the longest time end it` | pass |
| C26 | `run orb / ✓ sends raw samples at 16 kHz` | pass |
| C27 | `run orb / ✓ a missing microphone falls back to the default` | pass |
| C28 | `run orb / ✓ every end says what happened` | pass |
| C29 | `run orb / ✓ no usable engine opens no microphone` | pass |
| C30 | `run rust / orb::tests::visible_by_display_and_phase ... ok` | pass |
| C31 | `run mic / ok - the orb follows the life of the server` | pass |
| C32 | `browser - open /desktop/panel in a window of 324 by 454 with the dark theme, close the voice row, save capture` | **not judged** (screens.md) |
| C33 | `run mic / ok - the panel opens at the row of the item` | pass |
| C34 | `run panel / ✓ panel.component.spec.ts saves each control of the voice row` | pass |
| C35 | `run mic / ok - hide lasts until the next start` | pass |
| C36 | `run panel / ✓ panel.component.spec.ts saves each control of the settings row` | pass |
| C36 | `run mic / ok - display, opacity and on top without a restart` | pass |
| C37 | `run panel / ✓ panel.component.spec.ts says the engine or why not` | pass |
| C38 | `run panel / ✓ panel.component.spec.ts a refused save goes back` | pass |
| C39 | `run mic / ok - the panel hides on blur and Escape` | pass |
| C40 | `run panel / ✓ panel.component.spec.ts opens with the plugin off` | pass |
| C41 | `run rust / tray::tests::nine_items_in_two_languages ... ok` | pass |
| C42 | `browser - open the tray menu of the installed app, save the same picture as captures/app-menu.running.png and ` | **not judged** (screens.md) |
| C43 | `run mic / ok - the tray never records` | pass |
| C44 | `run mic / ok - the close items and the settings agree` | pass |
| C45 | `run mic / ok - logs and restart of the server` | pass |
| C46 | `run mic / ok - restart and quit leave nothing behind` | pass |
| C47 | `run routes / ✓ the desktop pages do nothing outside the app` | pass |
| C47 | `run panel / ✓ mic-button.component.spec.ts` | pass |
| C48 | `run package / ok - no new system package` | pass |
| C48 | `bash desktop/scripts/smoke-linux.sh all` | pass |
| C48 | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `npx eslint plugins/voice desktop --no-error-on-unmatched-pattern` | pass |
| Build | `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets -- -D warnings` | pass |

## Output

`Run rust` - exit 0

```

running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s


running 0 tests

test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

   Compiling decaf-harness v0.5.3 (/home/demerson/development/pdm/harness/.claude/worktrees/desktop-microphone/desktop/src-tauri)
    Finished `test` profile [unoptimized + debuginfo] target(s) in 9.35s
     Running unittests src/lib.rs (desktop/src-tauri/target/debug/build/decaf-harness/90458ba722e1aa02/out/decaf_harness_lib-90458ba722e1aa02)
     Running unittests src/main.rs (desktop/src-tauri/target/debug/build/decaf-harness/68d6daf6aaa2c19c/out/decaf_harness-68d6daf6aaa2c19c)
   Doc-tests decaf_harness_lib
```

`Run mic` - exit 0

```
ok - a new key without a restart
ok - the plugin switch owns orb and key
ok - a taken key is told and the orb still records
ok - the orb appears also on a hidden start
ok - the orb never takes the focus
ok - the orb stays where it was left
ok - the panel opens at the row of the item
ok - hide lasts until the next start
ok - the panel hides on blur and Escape
ok - display, opacity and on top without a restart
ok - the tray never records
ok - the close items and the settings agree
ok - logs and restart of the server
ok - the orb follows the life of the server
ok - restart and quit leave nothing behind
```

`Run orb` - exit 0

```
  ✓   5 desktop/tests/orb.spec.ts:454:3 › microphone orb page › sends raw samples at 16 kHz (550ms)
  ✓   6 desktop/tests/orb.spec.ts:481:3 › microphone orb page › a missing microphone falls back to the default (3.1s)
  ✓   7 desktop/tests/orb.spec.ts:500:3 › microphone orb page › every end says what happened (9.1s)
  ✓   8 desktop/tests/orb.spec.ts:575:3 › microphone orb page › no usable engine opens no microphone (200ms)
  ✓   9 desktop/tests/splash.spec.ts:371:1 › card in two languages on the dark palette (230ms)
  ✓  10 desktop/tests/splash.spec.ts:553:1 › progress only when preparing (190ms)
  ✓  11 desktop/tests/splash.spec.ts:603:1 › details open and close (163ms)
  ✓  12 desktop/tests/splash.spec.ts:632:1 › log follows, stops and is bounded (299ms)
  ✓  13 desktop/tests/splash.spec.ts:685:1 › failure state and its buttons (197ms)
  ✓  14 desktop/tests/splash.spec.ts:772:1 › the log box takes keyboard focus, the toggle says its state and a rejected retry enables again (205ms)
  ✓  15 desktop/tests/splash.spec.ts:801:1 › glow has no hard edge under the card top (876ms)
contrast [{"name":15.77,"status":7.14,"details-toggle":7.14,"close-window":6.84},{"status-failure":7.4,"details-toggle-failure":7.05,"retry":13.17,"close-app":15.64,"close-window-failure":6.83,"log-heading":5.6,"copy":5.6,"log-line":12.65,"log-line-error":6.05},{"name":15.77,"status":7.14,"details-toggle":7.14,"close-window":6.84},{"status-failure":7.4,"details-toggle-failure":7.05,"retry":13.17,"close-app":15.64,"close-window-failure":6.83,"log-heading":5.6,"copy":5.6,"log-line":12.65,"log-line-error":6.05}]
  ✓  16 desktop/tests/splash.spec.ts:857:1 › keyboard, contrast and motion (864ms)

  16 passed (18.6s)
```

`Run settings` - exit 0

```
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > C1b carries the runtime files plugins name in their manifest files 2ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > the pack lock installs the versions of the root lock 6ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > C3 every import has an owner in the pack 223ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > C4 refuses a lock that does not match 543ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > C16 one owner of the page and of the api prefix 14ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > C53 bubblewrap is the pinned one and brings its source 193ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > carried copy is used 222ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > an unlisted difference from the registry is refused 191ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > the check of our packages compares against the pack lock, not the root lock 211ms
 ✓ |main| tests/unit/desktop/pack.test.ts > desktop pack > a carried entry equal to the registry is refused as no longer needed 208ms

 Test Files  4 passed (4)
      Tests  52 passed (52)
   Start at  00:52:14
   Duration  6.13s (transform 223ms, setup 54ms, import 896ms, tests 6.64s, environment 0ms)
```

`Run panel` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:86:4:
      86 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:87:4:
      87 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`Run routes` - exit 0

```

stderr | tests/integration/server/voice-routes.test.ts > harness server integration: voice routes > reads and saves the settings while the plugin is off, and keeps them for when it is on
ERROR - Unhandled error on GET /voice/status | Unhandled error on GET /voice/status - Stack trace:
NotFoundException: Cannot GET /voice/status

stderr | tests/integration/server/voice-routes.test.ts > harness server integration: voice routes > reads and saves the settings while the plugin is off, and keeps them for when it is on
ERROR - Unhandled error on POST /voice/transcriptions | Unhandled error on POST /voice/transcriptions - Stack trace:
NotFoundException: Cannot POST /voice/transcriptions

stderr | tests/integration/server/voice-routes.test.ts > harness server integration: voice routes > reads and saves the settings while the plugin is off, and keeps them for when it is on
ERROR - Unhandled error on GET /voice/health | Unhandled error on GET /voice/health - Stack trace:
NotFoundException: Cannot GET /voice/health

stderr | tests/integration/server/voice-routes.test.ts > harness server integration: voice routes
WARN TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run package` - exit 0

```
ok - no new system package
```

`bash desktop/scripts/smoke-linux.sh all` - exit 0

```
ok - first start with npm offline shows the npm network error
ok - real app renders a generated visual and a PDF preview
desktop/scripts/smoke-linux.sh: line 611: 480007 Killed                  "${prefix[@]}" XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" HOME="$env/home" DECAF_HARNESS_RESOURCES="$resources" FIXTURE_STATE="$env/fixture-state.txt" "${vars[@]}" "$BIN" "${args[@]}" > "$out" 2> "$err"
ok - real server stops a signal-ignoring terminal program on close, SIGTERM and SIGKILL
ok - main window at the port of the server
ok - one instance, with and without a session bus
ok - nothing left after quit and after a kill
ok - page has no command, frames load, links go out
ok - downloads are kept, blob downloads and the app's new window
ok - start with the computer follows the setting
ok - the autostart entry keeps the program path after an update while open
ok - close hides, comes back and quits
ok - tray icon follows the tray host appearing and going away
ok - a server that ends goes back to the opening window
ok - the failure reason and Copy show masked text without clipboard programs
```

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/desktop-microphone


 Test Files  3 passed (3)
      Tests  128 passed (128)
   Start at  00:58:09
   Duration  2.72s (transform 306ms, setup 37ms, import 869ms, tests 2.42s, environment 0ms)
```
