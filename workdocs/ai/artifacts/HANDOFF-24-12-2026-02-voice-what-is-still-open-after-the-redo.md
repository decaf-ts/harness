---
generated_at: 2026-12-24T02:38:20Z
refreshed_at: 2026-12-24
author: claude/opus-5.6
session: a86d4323-27d2-4965-bdf5-3f740d99e2c9
goal: "voice: what is still open after the redo"
---

# Voice: what is still open after the redo

## Goal of next session

Take the points the owner reports from walking the voice screen. Do not start new voice work without his word.

## for-os as an optional dependency: done

- `plugins/voice/package.json` has `@decaf-ts/for-os` `^1.2.0` in `optionalDependencies` and `cactus-needle` `0.3.0` in `dependencies` (the model package for-os loads and does not declare).
- The root `package.json` also has `cactus-needle` `0.3.0`, with an override of its `@ai-sdk/provider` to `^4.0.0`. Without both, npm puts a second provider inside
  the folder of `cactus-needle` and the integrity check of for-os refuses it. The override does not apply when only the plugin declares the package.
- `.npmrc` has `legacy-peer-deps=true`, so plain `npm install` and `npm ci` work: Ionic 9 against the peer `^8` of the published `for-angular`. `--force` ran out of memory.
  After an install, run `npm run lib:sync`: npm replaces the link of `for-angular`. The script stops the server on port 4210.
- The lock was old, so its diff also has changes that are not of voice.
- Passed: clean `npm ci --legacy-peer-deps`, for-os loads `cactus-needle` with its check, 101 voice tests, both type checks, structure tests except usage C48.
- The `postinstall` of for-os fails where it has no tray binary (Alpine, Windows arm64, FreeBSD). npm then skips for-os and goes on: proven with a simulated
  architecture, not with the Docker image.

## State of play

- The voice redo (specs `voice-5a` to `voice-5e`) is built, reviewed and merged into `refactoring`: microphones as in the DSH, one engine chosen by the user
  with the browser as the only fallback, a rule for each engine in the code, the test under the language, badges of engines and of language,
  replacement of Whisper models, cards by engine with health first, and `npm start` that builds what is old. What was decided and why: AD-083 to AD-087.
- **Never tried for real**: the screen in a browser, a real microphone, a real download, a transcription with a real engine. Every test uses fakes. The owner
  validates in the browser; he asked for the merge without saying that the walk passed.
- Small things left on purpose, each one in the `verification.md` of its spec: "Cancelar" shows on a new Whisper model while the old ones are being removed
  (`voice-5d`); `VOICE_ENGINE_LANGUAGES` counts Parakeet as knowing every language, and it knows 25 (`voice-5e`, not reachable with the languages of today).
- A recording is lost when a local engine fails in the middle: the reason shows, and the next one uses the browser.
- Structure rules: voice still has pending entries in `tests/unit/structure/plugin-structure.test.ts` (eight older components with no export and no spec of
  their own, the capture bar with no `@Dynamic`). The handoff of the other plugins leaves voice out.
- Red on `refactoring` without this work, not of voice: usage C48; three unhandled errors of the spec of the core settings section; four client tests (`harness-path-input`
  C1, C40 and C27, and `chat-message-editor`): the clear button is not found, seen on 2026-12-23 on `88a5f661`. The other 4208 pass.
- On hold until Thiago is back, by the owner: the desktop companion over for-os. Do not start it.

## Open decisions

1. Is the ticket about FFmpeg having no consumer still true? for-os now needs it to be used (`voice-5c`, C2): close it or say what is left.

## Skills to use

- `harness-plugin` - structure rules and the pending table of voice.
- `harness-settings` - the voice section and its save handler, compared with the new handler of the core.
- `decaf-angular-testing` - specs of the components still pending.
- `runner` - the owner wants the work sent to Claude B first; with no credit, note when it comes back and use Claude P.
- `dmc-orchestrator` - the mode he works in: short answers in Portuguese, no narration, agents never open the browser.

## Artifacts

- `workdocs/ai/artifacts/BUG-24-12-2026-01-for-os-rejects-cactus-needle-with-nested-modules.md` (worked around here, the fix belongs in for-os)
- `workdocs/ai/artifacts/BUG-21-12-2026-23-merged-refactoring-needs-unpublished-for.md`
- `workdocs/ai/specs/.history/voice-5a-microphone/`, `voice-5b-engine-rules/`, `voice-5c-one-engine/`, `voice-5d-replace-models/`, `voice-5e-cards-and-start/`
- `workdocs/ai/specs/.history/voice-5-one-engine/plan.md` (never approved, source of the others)
- `workdocs/ai/specs/STATE.md`, AD-083 to AD-087
- `workdocs/ai/artifacts/TICKET-24-12-2026-01-desktop-companion-over-for-os-with-dicta.md`
- `workdocs/ai/artifacts/TICKET-23-12-2026-16-voice-settings-routes-stop-with-the-plugin.md`
- `workdocs/ai/artifacts/TICKET-23-12-2026-21-voice-ffmpeg-has-no-consumer-in-dictation.md`
- `workdocs/ai/artifacts/BUG-23-12-2026-19-usage-plugin-structure-spec-fails-on-cla.md`
- `workdocs/ai/artifacts/HANDOFF-24-12-2026-01-bring-every-plugin-but-voice-to-the-stru.md`
- Start: `PLUGINS__ENABLED__0=@decaf-ts/harness-voice npm start`
