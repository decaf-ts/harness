# Merge of `refactoring` (chat plugin) into `spec/voice-dsh-parity`

## Where each piece of the voice work went

| Piece | Now in |
|:--|:--|
| Insert at a captured caret, consume-once, `registerCaret` | `plugins/chat/src/ui/components/chat/chat.component.ts` |
| `insertionPoint()` / `insertAtCursor(text, at)` | `plugins/chat/src/ui/components/composer/composer.component.ts` (merged by git) |
| Capture composer theme | `plugins/chat/src/ui/components/chat/theme.ts` |
| Full-row state while recording | new host signal `HarnessChatHost.composerEndExpanded` (`host.ts`, `testing.ts`) |
| Microphone seat, `micExpanded`, hidden approval selector | `plugins/workspaces/src/ui/components/chat/` |
| Voice mic button | uses `ngx-decaf-harness-chat-mic-button` from `@decaf-ts/harness-chat/ui` |
| `composer-insert.service`, `composer-mic.registry` | stay in `src/ui/harness/workspaces/`; `ComposerInsertionPoint` still exported |
| Specs C1, C5, C6, C7, C17 and the three real-button specs | `plugins/workspaces/src/ui/components/chat/chat.component.spec.ts` |
| README text | chat component README, voice README and AGENTS |
| Old `harness-workspace-chat.component.ts` | removed |

- The duplicate "composer reference" spec block was not ported: `plugins/chat` already has it.
- `STATE.md`: both sides used AD-074 to AD-076. The voice decisions are now AD-080 to AD-082.
- Local only: link `node_modules/@decaf-ts/harness-chat -> ../../plugins/chat`.

## Gates

| Gate | Output |
|:--|:--|
| Typecheck: root, voice, chat, workspaces, frontend app and spec | exit 0 |
| `npm run build:plugins`, `npm run build`, voice build | exit 0 |
| Voice unit | `Tests: 85 passed, 85 total` |
| Voice integration, core externals and gpu | `Tests: 27 passed, 27 total` |
| `tests/unit/structure` | 113 of 115 before the README fix; then `structure/chat*` `Tests: 20 passed, 20 total` |
| Frontend specs: voice, chat, workspaces, files, browser | `Tests 1 failed \| 898 passed (899)` |
| eslint of touched files | exit 0 |

Two failures remain, both in code this merge does not change, both already filed:

- `usage plugin structure › C48`: `BUG-23-12-2026-19-usage-plugin-structure-spec-fails-on-cla.md`.
- `plugins/files/src/ui/helpers/buffers.spec.ts`: `BUG-23-12-2026-21-files-buffers-spec-fails-now-and-then.md`.

Not visually verified: no browser was run, by instruction.
