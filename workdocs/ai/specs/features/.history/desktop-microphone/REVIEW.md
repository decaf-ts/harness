# Review - microphone in the desktop app

**Verdict**: CHANGES REQUESTED
**Base**: `836d7117f` - **HEAD reviewed**: `f32ea8677` (the builder committed `75d4d87b1` and
`1d9e88416` while this review ran; code is unchanged since `fed39733c` except documentation and
comments)
**Artifacts**: `screens.md` (independent screens judgement), `verification.md` (per-check
judgement), `proofs.md` from `python3 <global-ai>/skills/spec-lean/scripts/check_proofs.py
desktop-microphone` at `f32ea8677` (56 pass, 0 fail, clean tree)
**Code index**: `codegraph_explore "VoiceSettingsService update parse_line ShellLine tray_labels build_tray quit_app on_window_event"` and `codegraph_explore "DcfHarnessVoicePanelComponent DesktopPanelPage AppRoutes VoiceSettings desktopOpacity"` answered from the main checkout's older index (v1.6.2, pre-feature): it showed the 8 callers of `VoiceSettingsService.update` (VoiceGpuService, VoiceModelsService, models and acceleration components, tests), the old 2-item `build_tray` / `quit_app` / `on_window_event` callers and `AppRoutes` only; new symbols (`tray_labels`, `desktopX`/`desktopOpacity`, `DcfHarnessVoicePanelComponent`, `DesktopPanelPage`, `ShellLine::Voice`) are absent from that index, so the callers of the changed symbols were checked in the worktree files directly (no bypass outside the service; every `update` caller sends a partial patch and the service merges with the stored row).

## Refusing findings

### 1. Blocker - the panel is wider than its window; rows and chevrons are cut off (AC 25, C32)

- Expected: the panel of `captures/panel.png`: two rounded rows inside the card with their
  chevrons drawn at the right; C32's picture `captures/panel.running.png` matches the capture.
- Got at HEAD:
  - `captures/panel.running.png` (committed): both rows run to the right edge of the 324x454
    image, no right rounding, chevron of neither row is drawn.
  - Repro on the built client at HEAD (`build/client/browser`, `/desktop/panel`, 320x420 and
    324x454, API stubbed, script kept outside the repository):
    `root {"x":0,"y":0,"w":360,"h":454}`, `rowHeads [{"x":9,"w":342},{"x":9,"w":342}]`, both
    chevrons `{"x":327,"w":14}` - outside a 320 or 324 px window.
  - Cause: the panel root (`plugins/voice/src/ui/components/panel/theme.ts:43`) uses
    `fixed inset-0`, but it renders inside `ngx-decaf-page` (`contain: layout`, 360 px wide), so
    `fixed` resolves against the page and not the window. The real 320x420 window inherits it.
- `screens.md` therefore reads `diverges` for `captures/panel.running.png` (the implementer's
  self-verified `screens.md` said `matches`).
- Fix: constrain the overlay to the viewport (for example `inset: 0; width: 100vw; height: 100vh`
  on the host/root or render the panel outside the page card), then retake
  `captures/panel.running.png` at 324x454.

### 2. Major - C10's proof passes when AC 9 is false

- Expected: `desktop/tests/orb.spec.ts` "one tap is one recording" fails if a toggle tap starts
  nothing (AC 9: press, release gives one start, next press ends it).
- Got at HEAD: probe with a copy of `orb.html` whose `voice-key` listener is a no-op and the same
  spec:
  `node node_modules/@playwright/test/cli.js test -c playwright.config.ts -g "one tap is one recording"`
  -> `✓ 1 orb.spec.ts:344:3 › microphone orb page › one tap is one recording (113ms)` / `1 passed`.
  The assertions are `micCalls <= 1`, `phase` in a set that includes `idle`, and `<= 1` open
  tracks; zero recordings satisfies all of them.
- Fix: assert `micCalls === 1` for the first tap, one transcription on the second press, and ten
  quick taps leaving exactly one open track and one recording.

## Notes (not refusing)

- C33/AC 26 and C39/AC 32: the real panel component's shell bridge (`?open=`, `panel_ready`
  result, `panel-open` event, Escape and the footer `panel_close`) has no test; the smoke runs a
  fixture `panelHtml`, and `panel.component.spec.ts` only stubs `panel_ready` to `null`. Add
  component tests (finding 3 of `verification.md`).
- C36: display changes are observed on the window; opacity and always-on-top only reach the page
  (`orb-config`), their effect on the window is not read back (finding 4).
- C28/C21: the 2.2 s notice is not pinned (a 500 ms timer passes; finding 5).
- `clean_text` doubles CRLF line breaks for non-terminal targets: `"a\r\nb"` becomes `"a\n\nb"`
  in an editor (`deliver.rs:54-59`; finding 6).
- C42: `app-menu.running.png` and `widget-menu.running.png` are browser renders of the labels, not
  screenshots of the native tray menu; the native spacing and theme were not seen (finding 7).
- `src/frontend/src/assets/desktop/orb.html` duplicates `plugins/voice/src/desktop/orb.html`
  (identical today; finding 8). Decision 1 of `REPORT.md`: acceptable short term if a test or a
  build copy keeps them in step.
- Decision 2 of `REPORT.md` (orb built without `resizable(false)`): acceptable - the window stays
  decoration-less, skipped from the taskbar and resized only by `orb_resize`, and the smoke
  measures 44x44.
- Decision 3 of `REPORT.md` (smoke-linux adjustments: exact `Quit`/`Sair`, `Show window` lookup,
  bright-pixel count for the Home card): acceptable - the rename matches the new tray and the
  card check still requires a bright button in the button rectangle.
- `REPORT.md` claimed `check_proofs.py` wrote `proofs.md`; none was on disk when this review
  started (the reviewer ran it; the builder then committed an earlier copy).
- The new C47 test reads the untracked `build/client/browser`; C09 in the same file already needs
  that build, so this is a pre-existing file prerequisite, not a new failure (same pattern as
  `remote.test.ts`, which skips when the client is missing).

## What was not proven

- Real microphone and engines (for-os, Whisper, Parakeet, remote) and real hardware: no real
  microphone was opened and no key was sent to the person's display (task rule); the smoke uses a
  false microphone and a false transcription server.
- Wayland delivery: unit-tested only (`wayland_only_copies`); no Wayland session run.
- The native panel window's pixels: the geometry (320x420 at 944,56) is proved under Xvfb and the
  rendering defect was reproduced in Chromium on the same built client, but no screenshot of the
  native window was taken.
- The native tray menu's look (C42); the Xvfb session has no tray renderer.
- Two monitors and F8 with the DSH open: unit-tested placement only; the owner's walk remains
  (real microphone in Portuguese, paste in editor/browser/terminal, two monitors, native tray,
  F8 with DSH open).
- `Run mic` / `Run package` / `smoke-linux.sh` ran green at HEAD through `check_proofs.py`; smoke
  timing flakes were not stress-tested.

## Documentation fixed by this review (commit `f32ea8677`)

- DOC FIXED: `AGENTS.md:357` - panel path `src/ui/components/panel/` -> `plugins/voice/src/ui/components/panel/`
- DOC FIXED: `PARITY.md:301` - same panel path
- DOC FIXED: `desktop/server/start.mjs:4-5` - header now names the `voice` line among the JSON lines
- DOC FIXED: `desktop/src-tauri/src/server.rs:3-5` - header now names the `voice` line and its fields
- DOC FIXED: `desktop/src-tauri/src/tray.rs:1-4` - module doc covers the nine items and labels (C41) as well as close-to-tray
- DOC FIXED: `plugins/voice/src/ui/components/panel/README.md:15-17` - the shortcut saves on its Save button, not at once
- DOC FIXED: `plugins/voice/README.md:123` - same wording for the panel controls

## Sensitive data

None found in the diff, `REPORT.md`, `verification.md`, `screens.md`, `proofs.md`, the spec or the
captures (test fixtures use placeholder values such as `https://secret-endpoint.example/v1`).

## Quality gate score (supporting heuristics only)

- `pr_analyzer.py`: complexity 10/10 (large diff), all four "critical/high" hits are heuristic
  false positives (README prose, `format!` in `deliver.rs`, `.catch` in `orb.html`, the documented
  `console.error` override in `start.mjs`).
- `code_quality_checker.py`: `desktop/src-tauri/src` average 82.8 (B), `plugins/voice/.../panel`
  average 90.0 (A). No finding rests on these numbers.

## Tokens

- reviewer: not available (the harness exposes no token counts for this run)

STATUS: DONE

## Re-review (round 1 fix round)

Incremental diff reviewed: `f11955b8d..6c68631e3` (`534fb7029` panel fix, `1df322bc6` C10 test,
`c190c75ee` CRLF, `1e3602160` orb copies test, `6c68631e3` report).

- **Finding 1 (Blocker, panel cut off) - fixed and verified at `6c68631e3`.** `theme.ts` root is
  now `fixed left-0 top-0 h-screen w-screen`. Re-probed on the rebuilt client
  (`build/client/browser`, `/desktop/panel`): 320x420 -> root `{"x":0,"y":0,"w":320,"h":420}`, row
  heads `x=9 w=302`, chevrons `x=287..301`; 324x454 -> root `{"x":0,"y":0,"w":324,"h":454}`, row
  heads `x=9 w=306`, chevrons `x=291..305`. Rows and chevrons inside the window.
  `captures/panel.running.png` retaken at 324x454: both rows complete with right rounding and
  chevrons drawn (pixel check: bright chevron pixels at x=296..299). `screens.md` round 2 at
  `6c68631e3`: `matches` (note: 9 px row margin against the capture's 16 px, card fills the
  window, copy in English).
- **Finding 2 (C10 test passed with AC 9 false) - fixed and verified at `6c68631e3`.** New
  assertion set: one `getUserMedia` call and one open track after the first tap, one
  transcription and zero open tracks after the second press, ten quick taps leaving one new
  recording and one open track. Probe re-run: the same spec against the no-op-key `orb.html`
  copy now fails (`1 failed`, at the `__micCalls === 1` assertion); at HEAD the full
  `desktop/tests/orb.spec.ts` passes (8 passed).
- **Notes closed:** CRLF in `clean_text` (`c190c75ee`, `deliver::tests::cleans_by_target` ok,
  covers `a\r\nb` editor and lone CR) and the duplicated orb page (`1e3602160`, byte comparison
  test; unit run 4 files 53 passed).
- **Still open as notes (non-refusing):** real panel component bridge tests for `?open=` /
  `panel_ready` / `panel-open` / Escape (`panel.component.spec.ts` unchanged); C36 opacity and
  always-on-top not observed on the window; 2.2 s notice not pinned; C42 pictures are label
  renders; owner walk of real microphone, native tray and two monitors.
- **Gate:** `validate_verification.py` reports one error - `proofs.md` was written at
  `f32ea8677` and HEAD is `6c68631e3`; the builder's closing pass must rerun
  `check_proofs.py desktop-microphone` after this docs commit. Incremental proofs of the fix
  commits were re-run here: orb spec 8 passed, settings/desktop unit 53 passed, Rust
  `cleans_by_target` ok, `tsc` and `cargo check` clean for the doc commit `f32ea8677`.

REREVIEW-1: APPROVED
