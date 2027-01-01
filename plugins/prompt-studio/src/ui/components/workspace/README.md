# Prompt Studio workspace (`ngx-decaf-harness-prompt-studio-workspace`)

The Prompt Studio page body: side menu, model bar, editor with tabs and the completions of the open
prompt. It is the component `PromptStudioPage` places with `@uislot`, so the routes
`/studio/prompts` and `/studio/prompts/:promptId` draw it through `ngx-decaf-harness-plugin-host`.

## Inputs

- `promptId` (optional; the route parameter `promptId` is also read from `ActivatedRoute`), plus the
  component contract inputs. Transport comes from `PROMPT_STUDIO_TRANSPORT`; updates from
  `HARNESS_UPDATES` (`PROMPT_STUDIO_UPDATES` = `PromptStudio`, item = prompt id).

## Behaviour contracts

- Loads the projects on start and opens project `default` (`Default`) when none is chosen; prompts
  and datasets are read and new prompts are created in it.
- New Prompt calls `createPrompt(projectId)` without a name (the server generates it), refreshes the
  lists and opens the created prompt; the editor then shows its empty system and user texts.
- Save, notes, model and parameter changes PATCH with the current revision. Saves are serialized
  and coalesced: one PATCH runs at a time and patches queued meanwhile merge into the next one, so
  typing a parameter value fast (e.g. `4096`) sends the final value with the latest revision and
  never races another PATCH with a stale one.
- Text typed while a save is in flight is kept: on success the saved texts are the new base and
  every draft that differs from what was sent stays in the field and stays dirty.
- Opening another prompt, switching project or creating a prompt saves pending typed text first;
  a refused save keeps the open prompt and its text.
- Opening a prompt navigates to `/studio/prompts/:promptId`; a prompt opened from the route keeps
  the address as it is. Deleting the open prompt returns to `/studio/prompts`.
- An unknown or deleted prompt (404 on the route) shows the not-found state
  (`prompt-studio-not-found`) and still loads the default project in the side menu.
- A `409` reloads the prompt and keeps the text typed in the fields (dirty variants win over the
  reloaded texts), showing the stale notice; the refused save is not retried.
- Refusals show the detail or message of the error without internal prefixes
  (`[ClassName][status]`, `[ClassName] status |`).
- Generate saves the drafts first and only calls `POST /prompts/:id/completions` when that save went
  through; a refused save (409 or 422) reloads or reports the error and starts no completion.
- A reload caused by the prompt menu (rename, duplicate) keeps the typed drafts, as a `409` does.
- The update source `PromptStudio` reloads the completions of the open prompt, so a new status is
  shown without reload. Cancel on a queued or running completion card calls
  `POST /prompt-studio/completions/:id/cancel` and reloads the completions.
- Completions are paged 20 at a time through `GET /prompt-studio/prompts/:id/completions?page=&limit=`;
  the Newer/Older pager appears when the prompt has more than one page. The Details tab shows the
  `costs` and the `unpricedCount` the server sums over every completion of the prompt, not the
  values of the loaded page.
- Generation calls `POST /prompts/:id/completions` and reloads the completions. The prompt
  summary of the side menu takes the completion total of the server list after every load of
  completions, so its count is never stale after Generate or Cancel.
- Deleting the open prompt clears the editor and stops observing the update source.

## Gotchas

- A new prompt has a system message with no blocks (`messages[0].blocks = []`). The editor binds
  its System field to the draft id `PROMPT_STUDIO_SYSTEM_DRAFT_ID`; on Save, a non-empty system
  draft adds a text block with a new variant id to the system message and its text to `texts`, so
  the patch stores both. An empty system draft is dropped and no block is created. The system draft
  is removed from the drafts only after a successful save, so a refused save keeps the typed text.
- Below `md` the side menu stacks above the editor instead of clipping it.
- **Do not regress:** only variants typed since the last save or reload (`dirty`) override the
  texts coming from a `409` reload; untyped fields take the reloaded server text. A dirty system
  draft survives a reload while the prompt still has no system block.

## Contract spec

`workspace.component.spec.ts` and `src/frontend/src/app/pages/prompt-studio/PromptStudioPage.spec.ts`
prove C70, C73, C76, C80 and C88. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts' '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`.
