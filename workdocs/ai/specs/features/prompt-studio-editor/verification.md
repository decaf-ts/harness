# Prompt Studio 2: editor verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 9f3d9862f (stale: not regenerated at the re-checked HEAD c588f580b)
**Re-checked**: c588f580b (fixes f3a5d8594, f7679e06b, 1f4ad44d6, d5ba37bf5, 586fe92a0, 29d2851c5)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `message.component.spec.ts` `[C1]` | yes |
| C2 | `message.component.spec.ts` `[C2]` | yes |
| C3 | `block-menu.component.spec.ts`, `block.component.spec.ts` `[C3]` | yes |
| C4 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C4]` | yes - stored since f3a5d8594 |
| C5 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C5]` | yes - order stored |
| C6 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C6]` | yes |
| C7 | `block.component.spec.ts`, `template.test.ts`, `prompt-studio-editor-run.test.ts` `[C7]` | yes |
| C8 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C8]` | yes |
| C9 | `message.component.spec.ts`, `block.component.spec.ts` `[C9]` | yes |
| C10 | `block.component.spec.ts` `[C10]` | yes |
| C11 | `prompt-studio-editor-api.test.ts` `[C11]` | yes |
| C12 | `prompt-studio-editor-run.test.ts` `[C12]` | yes |
| C13 | `text-editor.component.spec.ts` `[C13]` | yes |
| C14 | `variant-bar.component.spec.ts`, `workspace.component.spec.ts` `[C14]` | yes |
| C15 | `variant-bar.component.spec.ts` `[C15]` | yes |
| C16 | `variant-bar.component.spec.ts` `[C16]` | yes |
| C17 | `variant-bar.component.spec.ts`, `prompt-studio-editor-api.test.ts` `[C17]` | yes |
| C18 | `prompt-studio-editor-api.test.ts` `[C18]` | yes |
| C19 | `variant-bar.component.spec.ts` `[C19]` | yes |
| C20 | `prompt-studio-editor-api.test.ts`, `variant-bar.component.spec.ts` `[C20]` | yes |
| C21 | `prompt-studio-editor-api.test.ts` `[C21]` | yes |
| C22 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C22]` | yes |
| C23 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C23]` | yes |
| C24 | `message.component.spec.ts` `[C24]` | yes |
| C25 | `variant-bar.component.spec.ts`, `prompt-studio-editor-api.test.ts` `[C25]` | yes |
| C26 | `prompt-studio-editor-api.test.ts` `[C26]` | yes |
| C27 | `variable-popover.component.spec.ts` `[C27]` | yes - pointer only |
| C28 | `prompt-studio-editor-api.test.ts`, `variables-tab.spec.ts` `[C28]` | yes - literal claim; see F4 |
| C29 | `prompt-studio-editor-api.test.ts` `[C29]` | yes |
| C30 | `variable-popover.component.spec.ts`, `text-editor.component.spec.ts` `[C30]` | yes - but see N2 for a name that got its prompt entry before the project defined it |
| C31 | `variable-popover.component.spec.ts` `[C31]` | yes |
| C32 | `variables.component.spec.ts` `[C32]` | yes |
| C33 | `project-settings.component.spec.ts` `[C33]` | yes |
| C34 | `template.test.ts` `[C34]` | yes |
| C35 | `template.test.ts` `[C35]` | yes |
| C36 | `template.test.ts` `[C36]` | yes |
| C37 | `template.test.ts` `[C37]` | yes - function only; see F4 |
| C38 | `template.test.ts` `[C38]` | yes |
| C39 | `template.test.ts` `[C39]` | yes |
| C40 | `prompt-studio-editor-api.test.ts` `[C40]` | yes |
| C41 | `prompt-studio-editor-api.test.ts` `[C41]` | yes |
| C42 | `prompt-studio-editor-api.test.ts` `[C42]` | yes |
| C43 | `prompt-studio-editor-api.test.ts` `[C43]` | yes |
| C44 | `prompt-studio-editor-api.test.ts` `[C44]` | yes |
| C45 | `prompt-studio-editor-api.test.ts` `[C45]` | yes |
| C46 | `preview.component.spec.ts` `[C46]` | yes |
| C47 | `prompt-studio-editor-run.test.ts`, `preview.component.spec.ts` `[C47]` | yes |
| C48 | `editor.component.spec.ts` `[C48]` | yes |
| C49 | `message.component.spec.ts` `[C49]` | yes |
| C50 | `editor.component.spec.ts` `[C50]` | yes |
| C51 | `editor.component.spec.ts` `[C51]` | yes - precedence itself is held by `tests/unit/core/cost/price-layers.test.ts`, which the proof does not cite |
| C52 | `plugin-structure.test.ts`, `settings-layouts.test.ts`, `tags-held.test.ts` | yes |
| C53 | `own-texts.test.ts` | yes |
| C54 | shell proof (README and grep) | yes |
| C55 | `prompt-studio-editor-api.test.ts` `[C55]` | yes |
| C56 | `prompt-studio-editor-api.test.ts` `[C56]` | yes |
| C57 | `workspace.component.spec.ts` `[C57]` | yes |
| C58 | `block.component.spec.ts`, `workspace.component.spec.ts` `[C58]` | yes |
| C59 | `variable-popover.component.spec.ts` `[C59]` | yes |
| C60 | `variable-popover.component.spec.ts` `[C60]` | yes - measured in the app: 13:1 or more, both themes |
| C61 | `workspace.component.spec.ts` `[C61]` | yes |

## Findings

Walk: real app, temporary `HARNESS__HOME`/`PERSISTENCE__ROOT`, API 3099, web 4210, fake OpenAI-compatible provider on 127.0.0.1:18099, headless Chromium. Held: Preview text and SHA-256 equal the provider body and `node:crypto`; muted and inactive text not sent; used versions stayed frozen, also when edited during a slow run; Alpha-Beta-Alpha with a held save response lost nothing; undo does not cross variants.

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| F1 (blocker) Typed text is lost in a new block or variant | (a) Ctrl+Shift+Enter, save answer held 2 s, type in the new block: text gone when the answer lands, server keeps `""`. (b) Ctrl+Enter, then Add Block or "+" before the answer, type: gone. (c) Stale revision (409), new block typed, Save: block and text gone. `workspace.component.ts:870` and `:967` keep a dirty text only if the server already knows the id; `:1060` reloads with `keepFields: false` | keep drafts of variant ids present in the local messages; keep dirty messages on 409 reload; test typing into a new block during a save and across a 409 | f3a5d8594 |
| F2 (blocker) Block and variant changes are never saved by themselves | Add Block, Mute, Delete (confirmed), Rename, drag, add variant: no PATCH; F5 reverts all, deleted block returns. `workspace.component.ts:222` only marks the draft. AC 5, 8, 6, 7, 10 | queue a PATCH in `handleMessagesChange` | f3a5d8594 |
| F3 (blocker) Leaving the editor does not save (AC 18) | type, click outside: 0 PATCH requests; F5 loses the text. `editor.component.ts` `dirtyVariants` compares `texts()` with `prompt().texts`, and `workspace.component.ts:749` sets both from the same `state.texts` | pass the workspace dirty set to the editor; test through the workspace | f3a5d8594 |
| F4 (blocker, owner may need to rule) Project variables stop working once the text is saved | project `place=PROJECT-PLACE`; save `at {{place}}`: prompt variables become `{"place":""}`, prompt wins, Preview and provider body send empty. `PromptStudioService.ts` patchPrompt adds every used name. S3 goal; AC 22 read literally conflicts with AC 29 | do not add (or treat as unset) a name the project defines; amend AC 22 | f7679e06b |
| F5 (blocker) Ctrl/Cmd+Enter writes a newline into the prompt | one Ctrl+Enter on `base D1!` stores `base D1!\n` (new version after a used one, changed hash). CodeMirror default Mod-Enter runs before the host `keydown` in `block.component.ts:310` | bind Mod-Enter and Shift-Mod-Enter in the editor keymap with `preventDefault` | 1f4ad44d6 |
| F6 (blocker) Highlighted variables are unreadable in dark mode; scopes look alike | computed text rgb(244,245,246) on oklch(0.9) background; `{{name}}` is near invisible (dark is the default theme). `variable-popover/theme.ts` `promptMark` uses a token pair that does not resolve for dark; owner rule 4.5:1. In the app every saved variable gets `promptMark` (F4), AC 23 | use tokens with a dark pair; measure contrast | 1f4ad44d6 |
| F7 (not blocking) `{{` completion has no keyboard pick | offers open; ArrowDown, Enter inserts a newline | editor keymap for arrows, Enter, Escape while offers are open | 1f4ad44d6 |
| F8 (not blocking, goes with F2) Clear on a just added variant fails | "+" then Clear: `400 Unknown variant ... in texts`, alert shown. `workspace.component.ts:277` patches texts without messages | send messages with texts | f3a5d8594 |
| F9 (not blocking) `{{__proto__}}` matches the name syntax but is dropped | PATCH with `x {{__proto__}} y` answers `variables: {}` | use null-prototype objects or `Object.defineProperty`, or exclude the name | f7679e06b |
| F10 (not blocking) Walk claimed by the build did not cover this | no model call was made; F1 to F6 all show in a few minutes of use | walk Generate and F5 after each structural edit | a7317bd8b (no code: real-app walk recorded in REPORT.md) |
| N1 (blocker, new with f3a5d8594) After a 409, the stale tab overwrites the whole document and destroys blocks another tab saved | two tabs: A adds a block, types `FROM-TAB-A`, saved (rev 4). B (stale) mutes a block: notice "your text is kept", B does not show A's block. B presses Save: server has one block, A's block and its unused versions are deleted. `workspace.component.ts` `mergeServerView` keeps the local messages whenever they differ from the saved ones | merge blocks by id (keep blocks the other client added), or reload the server structure and re-apply only the local edits; ask before overwriting | 29d2851c5, C57 |
| N2 (blocker) Preview differs from what Generate sends (AC 31, AC 22) | save `city={{city9}}` (prompt gets `city9: ""`), then define project `city9=LISBON`. Open the prompt: Preview shows `city=`, Generate sends `city=LISBON` (it saves first, which drops the entry). A direct API run before a save sends `city=`. `shared/compose.ts` `resolveVariables` lets the empty prompt entry win | treat an empty prompt value as unset when the project defines the name, in `resolveVariables` | 586fe92a0, C55 |
| N3 (not blocking) A structural edit refused with 409 is not retried | mute on a stale tab: screen shows muted, F5 shows it unmuted; the notice says the text is kept | queue the document again after the reload (after N1) | 586fe92a0 |
| N4 (not blocking) Duplicate prompt while a save is pending copies the old server state | PATCH held 3 s, add block and type, Duplicate: the copy lacks the new block; the original keeps it | wait for the queue before duplicating | d39cd09c8 |
| N5 (not blocking) Alpha, Beta, Alpha clicked within the save latency ends on Beta | PATCH answer held 2.5 s, type, click B, click A 300 ms later: title and address stay on B; no text lost | let the last click win in `openPrompt` | d39cd09c8 |
| N6 (not blocking) A name the project defines can no longer get a prompt override from the screen | no prompt entry is created and the popover edit writes the project value for every prompt; AC 22 says an explicit prompt value still wins | offer an override action, or say in the plan that it is not offered | d39cd09c8 |
| N7 (blocker, what remains of N1 after 586fe92a0) A queued edit built before the merge deletes the other client's saved block | A saves a new block `SAVED-BY-A`. Stale B clicks Mute then Unmute (or Add Block) while its first PATCH is held 1.5 s: server ends with B's document only, A's block and text gone. `workspace.component.ts` `flushQueue`: the 409 retry rebuilds only the request in flight; `queue.queued` keeps the snapshot taken before the merge and is then sent with the new revision | build `documentPatch` when the request is sent, not when it is queued; test two edits behind a 409 | 29d2851c5, C57 |
| N8 (not blocking) Text typed in a block the other tab deleted is dropped | A deletes a block; stale B types in it and leaves: the block and the typed text vanish, the notice says the text is kept. The reverse (B deletes a block A edited) removes A's saved edit. `merge.ts` `mergeBlock` judges the block object only, not its texts | treat a changed variant text as a change of its block | 29d2851c5, C57 |
| N9 (not blocking) Text typed on a stale tab is not sent again after the 409 | A deletes a block; stale B types in it and leaves: the block and text stay on screen, the server has no change until B presses Save (then it is stored and survives F5). Closing or reloading B before that loses the text | retry text saves once after the 409, as structural saves are | d39cd09c8 |

## Re-check at a7317bd8b

Fixed in the real app: F1 to F9. Held: text typed in new blocks and variants during a held save and across a 409; structural edits survive F5; blur saves; mute/unmute/add/delete churn during held saves ends right; duplicate variant keeps its text; delete prompt with a pending save leaves nothing behind; an offline save recovers on Save; Preview equals the provider body when the prompt is freshly saved.

Ruling on AC 22 (project-defined name creates no prompt variable): right direction, accept; incomplete without N2, see also N6.

## Re-check at ce5123f38

Held: one stale edit after a 409 keeps the other tab's block and is stored by the retry; reorder in both tabs keeps every block; undo after a merge does not bring back old text; Preview equals the provider body with an empty prompt entry and a project value. Open blocker: N7. N1 stays open with it.

## Re-check at c588f580b

Held in the real app: two quick edits by a stale tab keep the other tab's block (`n.mjs`, S2b); edit against delete keeps the edit in both directions, for blocks (M1, M2 after Save) and variants; reorder, undo after merge, duplicate variant, and typing during held saves are unchanged. No blocker and no new automatic data loss found. N4, N5, N6 and N9 stay open, not blocking.

## Builder decisions

- C51 price layers through `priceFor`: accept. Precedence is held by `tests/unit/core/cost/price-layers.test.ts:27`; C51 should cite it.
- Project panel as a side-menu modal: accept. Link from the Variables tab, save of variables and 390 px work.
- Spec 1 prompt tab adapted to four tabs: accept the layout and the adapted assertions (the removed test names have successors, the 409 tests remain). They cover only existing variants, so F1 passed unseen.

## Acceptance review

Approval delegated by the owner. An independent reviewer walked the real app in four rounds, each "changes required"; all blockers were closed by a commit.

- a6ba4fd2d: text lost on leaving, silent overwrite between two tabs, duplicated block after move against edit, project variable deleted, faint highlight in dark, minor notes.
- 018ea7f5e: unload lost large prompts and stale-tab text (local backup added).
- c9eea9b63: old backups replayed over newer text; another tab removed the only copy.
- 1f6b3792d: two backups on the same revision, the second replaced the first (reproduced by a spec that fails without the fix; not re-walked in the app).

Left open (minor): recovery on a moved server restores block texts only, so unsaved variable or structural edits are dropped; alternating edits from two tabs can add a conflict variant per round.
