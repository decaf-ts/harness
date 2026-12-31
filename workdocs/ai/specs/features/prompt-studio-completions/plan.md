# Prompt Studio 4 of 7: completions, rating and traceability

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

## Problem

After many runs a person cannot tell which wording produced which answer, which variants do well, or
find an answer again. The list only grows.

After this spec each answer is rated, traced to the exact variants and versions that produced it,
searched, filtered and put away, and each variant shows how its answers were rated.

## Shape

This reuses the frozen `fragments`, `refs` and `rating` of spec 1; nothing is counted into a stored
total. Search, filter, highlight and rating counts decide what a person sees, so they run in the
service over every stored completion, not in the page over one page of rows.

1. List query -> `PromptStudioController` (exists) - rating, text, `ref`, archived, page.
2. `PromptStudioService` (exists) - filters the rows of the prompt and pages them.
3. Rating -> `PromptStudioService` (exists) - stores `rating` on the completion.
4. out: rows, totals and per-variant rating counts; `UpdateSources` (exists) tells other open pages.

```mermaid
sequenceDiagram
    participant C as PromptStudioController
    participant S as PromptStudioService
    participant U as UpdateSources
    C->>S: 1. list(filters, page)
    S-->>C: 2. rows, total
    C->>S: 3. rate(id, rating)
    S->>U: 4. changed()
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a rating belongs to one completion and is shown on every variant in its `refs` |
| stored data | nothing to migrate |
| readers | the variant bar of spec 2 gains rating colours; Details totals count archived completions too |

```mermaid
erDiagram
    PromptStudioCompletion }o--o{ PromptStudioVersion : "froze"
```

New: nothing - fields of spec 1.

**Components** (first built here; `new`, `extend` what exists or `compose` from what exists)

| Component | Class | Folder | Base |
| --- | --- | --- | --- |
| Four-level rating | new | `plugins/prompt-studio/src/ui/components/rating/` | `ngx-decaf-button` `angular-lib/lib/components/button/README.md` |
| Fragments trail with popover | new | `plugins/prompt-studio/src/ui/components/fragments/` | popover analog `plugins/gen-ui/src/ui/components/popover/popover.component.html:25`, which takes plain text only |
| Sent prompt dialog | compose | `plugins/prompt-studio/src/ui/components/prompt-dialog/` | `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts`, `ngx-decaf-harness-chat-code-block` `plugins/core/src/ui/components/code-block/code-block.component.ts` |
| Version history | compose | `plugins/prompt-studio/src/ui/components/version-history/` | `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts`, `ngx-decaf-harness-git-artifact-diff` `plugins/core/src/ui/components/artifact-diff/artifact-diff.component.ts` |

Uses, built earlier: completion card (spec 1), variant bar (spec 2).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /prompt-studio/prompts/:id/completions` | `page`, `limit`, `rating[]`, `search`, `ref`, `archived` | rows, total | `200`, `400`, `401`, `403`, `404` | signed in; else `401`, limited device `403` |
| `GET /prompt-studio/prompts/:id/ratings` | - | counts per ref id | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `GET /prompt-studio/completions/:id` | - | completion with `sent`, `hash` | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `PATCH /prompt-studio/completions/:id` | `rating?` (null clears), `archived?` | completion | `200`, `400`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/completions/:id` | - | - | `204`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/prompts/:id/completions` | - | deleted count | `200`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `GET /prompt-studio/variants/:id/versions` | - | versions | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |

## Landing

None - no new stored shape; `rating` and `archivedAt` are doors of spec 1.

## Criteria

### S1: rating (P1)

A person grades each answer and sees it on the variants.

**Acceptance Criteria**

1. WHEN a person presses "Great", "Good", "Neutral" or "Bad" on a completion THEN the system SHALL store it and draw the card edge in that grade's colour
2. WHEN the pressed grade is already set THEN the system SHALL clear it
3. WHEN a rating changes THEN the system SHALL update, under every variant and item chip in its `refs`, a bar split by the share of each grade across all rated completions of that ref, archived ones included
4. The system SHALL give each of the four grades a name in text beside its colour, in the control's label and tooltip

### S2: traceability (P1)

A person sees what produced an answer.

**Acceptance Criteria**

5. The system SHALL show on each completion one step per fragment, with block name and variant name and "(vN)" above version 1, in message order
6. WHEN a person points at or focuses a step THEN the system SHALL show its message role and the frozen resolved text, variable values marked
7. WHEN a person opens "Completion prompt" THEN the system SHALL show the hash, the frozen system and user text, the output, character and word counts of the output and the input and output tokens, each text with a copy control
8. WHEN the prompt, a block or a dataset item is later changed or deleted THEN the system SHALL show the same trail and texts for that completion
9. WHEN a person chooses "History" on a variant THEN the system SHALL show every version, newest first, the head marked "current", each with a copy control and a text difference to the previous one (`artifact-diff`)

### S3: finding and arranging (P1)

The list is searched, filtered and shaped.

**Acceptance Criteria**

10. WHEN a person presses the highlight control of a block THEN the system SHALL keep only completions whose `refs` hold its active variant or item, until pressed again
11. WHEN a person searches completions THEN the system SHALL keep those whose output contains the text, ignoring case
12. WHEN a person filters by one or more grades THEN the system SHALL keep those with one of them
13. WHEN search, filter, highlight and archive view are combined THEN the system SHALL apply all, page by 20 and show the total
14. WHEN nothing matches THEN the system SHALL say so and offer to clear the filters; with no completion at all it shows "No completions yet"
15. WHEN a person picks the list mode "Minimal", "Details" or "Details + Fragments" THEN the system SHALL show one line, the card without the trail, or the card with the trail
16. WHEN a person picks the format "Text" or "Markdown" THEN the system SHALL draw outputs raw or through `ngx-decaf-harness-markdown`, a JSON output as a code block in both
17. The system SHALL keep mode and format in this browser
18. WHEN a person collapses one completion THEN the system SHALL show only its footer line

### S4: keeping and removing (P1)

Answers are put away or deleted.

**Acceptance Criteria**

19. WHEN a person archives a completion THEN the system SHALL remove it from the list and show it in the archive view, from which it is restored
20. WHEN a person copies a completion THEN the system SHALL put its output on the clipboard
21. WHEN a person deletes one completion or all of a prompt and confirms THEN the system SHALL delete them and keep the cost rows
22. IF a delete includes a queued or running completion THEN the system SHALL answer `409`
23. WHEN the last completion using a version is deleted THEN the system SHALL keep `usedAt`, so the version stays unchanged

## Out of scope

| Excluded | Why |
| --- | --- |
| export of completions, from the menu and the card | spec 6 |
| evaluator badges | spec 5 |
| statistics charts by model and variant | the reference shows colours on variants and counts on the dashboard; no other chart |
| comparing two completions side by side | not seen in the reference |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| grade colours | great green, good light green, neutral grey, bad orange, from tokens | seen on the captured cards and chips | n |
| highlight | filters the list | the video says only the matching completions are seen | n |
| search covers | the output only | the captured field says "Search completions..." and no more | n |

**Open questions:**
- open: does the file adapter answer a text search over `output` and `refs` fast enough with 5000 completions? To be measured in the checks.

## Differences from the source

None - the captures are functional reference only (AD-206).

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | paged queries |
| `harness-ui-components` | card, rating, trail, dialogs |
| `harness-ui` | markdown, code block, artifact diff, menu, modal |
| `decaf-angular` | entry point |
| `decaf-angular-component` | component structure |
| `decaf-angular-styling` | grade colours from tokens |
| `accessibility-audit` | colour is never the only signal |
| `decaf-angular-testing` | component specs |

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - owner decisions
- `workdocs/ai/analisys/assets/promptmetheus/` (`archery/36` to `41`; `docs/completions-01` to `05`; `video/025` to `029`, `034` to `046`) - functional reference (AD-206)
