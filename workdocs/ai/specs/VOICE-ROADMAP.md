# Voice roadmap (2026-12-23)

Base commit: `f99f4470`, branch `spec/voice-dsh-parity`. The steps run one after the other: each one uses the code of the one before,
and they share `VoiceSettings`, `bundle.ts`, the texts and the guides. One implementer at a time.

**Nothing merges into `refactoring` before step 4 closes.** Between step 2 and step 4 the chat microphone still records by the old way: it
refuses the new engines, and with the light model a limit over 29 seconds is refused by the model.

| Step | What | Folder | Score |
| --- | --- | --- | --- |
| 0 | Independent review of `3ad52bd6`, already in `origin/refactoring` and never reviewed | `workdocs/ai/tasks/voice-mic-disabled` | - |
| 1 | Core installer, `externals`, `pkexec`, FFmpeg, health routes | `features/voice-1-installer-and-health` | 6 |
| 2 | Whisper, Parakeet, models, graphics card, cuts of long recordings, "Automatic" | `features/voice-2-local-engines` | 8 |
| 3 | Settings screen, capture of the browser, capture test | `features/voice-3-settings-screen` | 7 |
| 4 | Chat microphone, capture bar, text at the caret, old recording routes out, guides | `features/voice-4-chat-microphone` | 6 |

The handoff of the long recording (`HANDOFF-23-12-2026-04`) is step 2 (cuts, AC 19 to 22) and step 3 (`DictationRun`). It moves to
`artifacts/.history` when step 4 closes. Nobody opens a browser in this round; the owner walks the screens after step 3 and after step 4.

## Before step 1

1. **Approval.** No plan has an `**Approved**` line: the owner has not read them. `validate_checks.py` stays red on that one line until he
   approves, and his words are then written there. An agent never writes it for him.
2. **Answers.** Q1 blocks steps 2, 3 and 4; Q6 should be known before step 2.
3. **Dependencies of the worktree.** It has no `node_modules`, and `npm ci` was recorded as failing on the lock file
   (`specs/.history/usage-accounts/REPORT.md`). Who creates the worktree makes them available; a delegate installs nothing.
4. `.specs` is `workdocs/ai/specs` here: link it from the root for the scripts of `spec-lean`, and do not commit the link.

## Questions for the owner

| Id | Question | Default used in the specs | Blocks |
| --- | --- | --- | --- |
| Q1 | Is the sound captured by the browser, as in the DSH, with the recording through the FFmpeg of the machine leaving? | yes | steps 2, 3 and 4 |
| Q2 | With "Compatível com OpenAI", do duration, silence and noise leave the screen? | no: they stay, as in his print | - |
| Q3 | May "Automático" send audio to the configured server when no local engine works? | yes, only with address and key saved | - |
| Q4 | Is the card "Voz no Desktop" of the second print wanted? | no | - |
| Q5 | May an agent read `node_modules/@decaf-ts/for-os` once, to see whether its model can go to `externals/models`? | no: it stays where it is | - |
| Q6 | Native engines downloaded into `externals` with a fixed hash, or npm dependencies? | downloaded | step 2 going live |
| Q7 | Does the text go to the caret, and not under the mouse arrow? | the caret, where it was when the recording began | - |
| Q8 | Does holding the mouse on the button and letting it go also end the recording? | no: a press begins, a press ends; the key works held | - |
| Q9 | What does "mais ou menos" mean in the use of today? | nothing assumed | - |
| Q10 | Is the text made only after the recording ends, and not while the person speaks, as the handoff wanted? | yes, as he dictated; a long recording waits longer | - |

With Q1 as the default, FFmpeg is needed only by the light model of for-os, whose check refuses to work without it. The install is
still made, as he asked. If the answer to Q1 is no, step 1 stays, step 2 keeps only catalogue, installs, engines and
graphics card, and the rest is planned again.

## Found in the DSH, not copied

| What | Where |
| --- | --- |
| The fallback is not reachable: the code acts only on `auto`, which neither the schema nor the list has; only "Restaurar padrões" writes it | `tools/voice/client/MicButton.tsx:54`, `host/config.ts:26`, `client/SettingsSection.tsx:43,337` |
| Parakeet exists there, as a model of "Whisper local"; what is missing is the engine in the list | `tools/voice/host/catalog.ts:37` |
| The 60 seconds of `pkexec` also count the install, and would kill a long one | `core/self-install/host.ts:107` |
| The server receives the name of the local model (`tiny`) as the remote model | `tools/voice/host/voice.ts:372` |
| Losing the focus of the window cancels the recording; a draft changed meanwhile loses the text | `tools/voice/client/MicButton.tsx:216,118` |

## Baseline, measured at `f99f4470` in the main checkout (same commit; the worktree has no dependencies)

| Gate | Result |
| --- | --- |
| `npm --prefix plugins/voice run typecheck` | exit 0, 1 s |
| `npm --prefix plugins/voice run test:unit` | 83 passed, 4 suites, 1.5 s |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 3 s |
| `npx eslint plugins/voice src/backend/core/config.ts` | exit 0, 1 s |
| `src/frontend` typecheck without TS6059 | 0 errors |
| `tests/unit/structure` | 89 passed, 16 suites |
| `npm run test:frontend` (mic button, chat) | not measured: it writes `plugins.generated.ts`, outside the planner's scope |
