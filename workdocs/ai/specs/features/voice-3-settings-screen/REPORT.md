# Report: voice-3-settings-screen

**Base commit:** 28529911 (`f99f4470` when planned)

When this step is dispatched, replace the base commit above by the commit that closed `voice-2-local-engines`.

## Playbook

feature

## Data shape

one `VoiceSettings` saved field by field, and `DictationRun` with its phases (idle, recording, transcribing)

## Throughput

- blocking first steps: `voice-2-local-engines` closed and approved
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

A layout with one component for each card, and one capture class shared with the chat. Rejected: the model form, which draws no list of models, no test and no health. Proposals by the planner itself: it runs as a subagent.

## Live scenario

open the section, choose "Compatível com OpenAI", see the three fields; choose Whisper, press "Gravar teste", stop, read the text and the engine (C3, C20). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 7
- Justification: about 45 files with specs, 28 checks, 2 one-way doors, one screen of seven cards; no server change

## Regression test

required: `tests/unit/structure` (C28) and the present spec `plugins/voice/src/ui/plugin.spec.ts`, changed only where the form becomes a layout

## Tokens

- Planner: not available
- Implementer: input not available, output not available

## Built

- Settings, Voice is a layout (`plugins/voice/src/ui/layout/VoiceLayoutModel.ts`) of seven cards, one component each, plus `state` (loading and failure of the reading).
- `services/`: settings store over `DcfHarnessSettingsSaveQueueService`, list of microphones, confirmation token.
- `helpers/`: `DictationRun` (door 2), `VoiceRecorder`, `BrowserSpeech`, poll of installs, capture error, focus keeper.
- `VOICE_SETTINGS_TRANSPORT` and the new routes in `VoiceClient`.
- The form of the model left: `@panel` of `VoiceSettings`, the `settings` block of `package.json`, `VoicePlugin.saveSettings`.

## Reference Map

Written after the edits, not before the first one (deviation).

| What | Where |
| --- | --- |
| target | `plugins/voice/src/ui/plugin.ts`, the form of `VoiceSettings` |
| analog, layout | `plugins/skills/src/ui/layout/SkillsLayoutModel.ts` and its spec |
| analog, rows with progress | `plugins/files/src/ui/components/extras/extras.component.{ts,html}`, `theme.ts` |
| analog, switch that follows the server | `plugins/hooks/src/ui/components/harness-hooks-settings/theme.ts:87` |
| kit | `plugins/core/src/ui/components/settings/{card,item}`, `services/save-queue.service.ts` |
| behaviour and texts | DSH `tools/voice/client/{audio.ts,MicTest.tsx,MicrophonePicker.tsx,SettingsSection.tsx,locales.ts}`, `core/self-install/client/HealthPanel.tsx` |
| rules | skills `harness-settings`, `harness-ui-components`, `decaf-angular*`, `decaf-code-smells`; `workdocs/ai/project/instructions.md` |
| gaps | `VoiceGpuView` had no progress (AC 11); the settings item names no `button[role=switch]` |

## Proofs

`proofs.md`: 32 pass, 0 fail at `8fa6b5d8` (the two untracked `evidence/` folders of steps 1 and 2 are not mine).

| Gate | Output |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | no errors |
| `npm --prefix plugins/voice run typecheck` | no errors |
| `npx eslint plugins/voice` | no issues |
| frontend typecheck without TS6059 | 0 errors |
| `test:frontend` voice `ui`, settings pages, plugin specs | 86 passed, 9 files |
| `jest tests/unit/structure` | 92 passed, 16 suites |
| `npm --prefix plugins/voice run test:unit` | 121 passed, 10 suites |

Not run: full suite, `npm run docs`, lint of `src/frontend` (ignored by the ESLint config).

## Live scenario

Ran on fakes only (C3, C20). **Not visually verified**: no browser, by the owner's decision.

## Quality checklist

| Item | State |
| --- | --- |
| loading, empty, error states; confirmation before remove | verified by specs |
| accessible names of repeated buttons, switch name, focus kept after a button is replaced (models) | verified by specs; health and test focus not asserted |
| state of a health row in words | verified |
| contrast, dark palette, 390 px, keyboard walk, axe | not checked |
| decoration | none added; not looked at |

## Deviations and decisions

- `DECISION FLAGGED FOR REVIEW: progress added to VoiceGpuView (catalog.ts, VoiceGpuService.ts) vs a progress bar with no number - AC 11 and C11 ask for the progress; "no server change" was the estimate.` No server test of the new field. The reviewer of step 2 has to see commit `43a2a077`.
- `DECISION FLAGGED FOR REVIEW: "Restaurar padrões" of Reconhecimento clears the credential, which deletes the saved key vs leaving the credential - AC 6 says the fields of the card, and the DSH does the same.`
- `DECISION FLAGGED FOR REVIEW: choosing "Compatível com OpenAI" with no address is refused by the server; the screen keeps the choice and sends it again after the address is saved vs changing the server rule.`
- `DECISION FLAGGED FOR REVIEW: with the browser engine, silence is counted from the last recognised text vs no silence stop - the browser gives no level.`
- `DECISION FLAGGED FOR REVIEW: without the microphone permission the browser hides the names: the list shows the saved name without "indisponível" and a hint vs calling it missing.`
- `DECISION FLAGGED FOR REVIEW: a confirmation token (VOICE_CONFIRM) vs vi.mock of the library - the mock failed when the specs ran together.`
- One `components/theme.ts` for the eight components, no `.scss`, no per-component spec (the section spec draws them), no `IDecafComponent` members, vs the folder structure of the skill.
- The GPU switch is a native `button[role=switch]`: the library checkbox keeps the clicked state while the server has another.
- C25 in `run capture` proves `cancel()`; Escape and closing are in the screen spec (`C25 releases the microphone on Escape and when the section closes`). Plugin off is the same path as closing: the section is destroyed.
- `plugin.spec.ts`: the save-conversion test left with the form.
- Files outside the list: `components/state/**`, `components/theme.ts`, `helpers/*`, `services/*` (listed by pattern), `VoiceGpuService.ts`, `shared/catalog.ts`, `voice-settings.test.ts` (it asserted the block the plan removes), `plugin-settings.registry.spec.ts` (the menu now has `voice`).
- Seen, not changed: the language select still shows `en`, `pt`, ... as codes (from the model options).

## Documented symbols

`VoiceSettingsTransport`, `VOICE_SETTINGS_TRANSPORT`, `VoiceClient`, `VoiceCaptureError`, `VoiceCaptureFailure`, `assertSecureContext`, `VoiceRecorder`, `VoiceCaptureSettings`, `normalizePeak`, `toPcm16`, `BrowserSpeech`, `DictationRun`, `DictationOptions`, `DictationSettings`, `DictationResult`, `DictationPhase`, `VoicePoll`, `keepFocus`, `formatBytes`, `isInstalling`, `percent`, `textOf`, `DcfHarnessVoiceSettingsService`, `DcfHarnessVoiceDevicesService`, `VOICE_CONFIRM`, the eight components, the layout models.

## Steps for the owner's walk

Settings, Voz, light and dark, wide and 390 px: the order of the cards; each engine and the fields it shows; "Baixar", "Cancelar", "Ativar", "Remover"; the switch of the graphics card; "Gravar teste" with each engine; "Saúde" and the password dialog; the keyboard from the first to the last card. The microphone of the chat still refuses the new engines until step 4: this is expected.
