# Skills parity — client lane report

Lane: client (slices U1, U2, U3). Workdir `/home/demerson/development/pdm/harness`, branch
`spec/terminal-plugin-owned-ui`. W and F were not started (W waits for commands-parity).

## Slices and commits

| Step | Commit | Summary |
| --- | --- | --- |
| Spec globs (first step) | `635e89b` | `DECAF-895 test(frontend): include the skill and right-panel specs` — added the five spec folders to `src/frontend/angular.json` (`../../ui/...`) and `src/frontend/tsconfig.spec.json` (`../ui/...`). |
| U1 skill row | `3f175e6` | `DECAF-895 feat(skills): skill row with Instructions card and ungrouped skill calls` — C16, C17, C33 + i18n `agent.chat.skill.*`. |
| U2 source preview | `6f516b0` | `DECAF-895 feat(skills): source preview, skill chips and right-panel request` — C18, C19, C34, C35, C36, C38, C39, C40; includes the U3 i18n keys (see deviations) and the C19 `bg-transparent` fix in `chat-skill-row/theme.ts`. |
| U3 Skills settings | `a5112b6` | `DECAF-895 feat(settings): Skills settings section` — C23 (C37 strings landed in the previous commit). |
| Shell request guard | `0d55883` | `DECAF-895 fix(shell): ignore right-panel requests issued before the shell mounted` — a request issued before the shell exists is not treated as new, preventing a stale module-level request from opening the region. |

## What was built

### U1 — skill row (`src/ui/agent/components/chat-skill-row/`)

- One-line dsh-style row: `sparkles` icon, translated `Skill` title, separator and the skill
  name; while running the name carries `theme.highlight` (`animate-pulse` +
  `motion-reduce:animate-none`) and `data-running="true"`. On failure the first error line
  replaces the name with `theme.nameError`; a visually hidden `agent.chat.skill.state.running` /
  `.error` line announces the state.
- Expanding a settled row opens the bounded `Instructions` card (`role="region"`, translated
  header, `max-h-[260px]` card, `<pre>` body with `max-h-72 overflow-auto`) containing the exact
  tool output. The trigger stays the unstyled `ngx-decaf-button` (native Enter/Space and
  `aria-expanded`/`aria-controls`).
- `skill-row.model.ts` untouched.
- `chat-message`: with `groupTools` on, a `skill` part is its own row and ends the running group;
  it is excluded from the group count and renders as the skill row before, between and after
  groups.

### U2 — source preview, chips, right panel

- `src/ui/agent/tokens/agent-skill.tokens.ts`: `AGENT_SKILL_TRANSPORT` (optional
  `SkillTransport`) and `AGENT_SKILL_PREVIEW_OPENER` (`SkillPreviewOpener = (name: string) => void`).
- `src/ui/agent/services/harness-skill-preview.service.ts`: `DcfHarnessSkillPreviewService` —
  catalog read once and shared; an unknown name triggers at most one extra read per name;
  `canPreview(name)` true only for a known catalog skill with a non-empty `path` and both tokens;
  `open(name)` calls the opener; `source(name)` reads through the transport (throws
  `HarnessError('SkillTransportUnavailableError', 503)` without it).
- `src/ui/agent/components/harness-skill-source-preview/` (exactly 6 files):
  `DcfHarnessSkillSourcePreviewComponent`, selector `ngx-decaf-harness-skill-source-preview`,
  `@Dynamic()`, standalone, `OnPush`, `templateUrl`/`styleUrl`, theme
  `IHarnessSkillSourcePreviewTheme`/`harnessSkillSourcePreviewTheme` (`as const satisfies`).
  Reads `name` through the service, renders the exact source with `ngx-decaf-chat-code-block`
  (`highlight=false`, title = skill name), explicit `idle`/`loading`/`ready`/`failed` states and a
  `truncated` status banner.
- `chat-reference-text`: only a skill token whose exact value is a known skill with a path (and
  both tokens provided) becomes a native `<button>` with the raw token as accessible name,
  `theme.chipAction` and `data-interactive="true"`; clicking calls the opener with the skill name.
  Unknown names, skills without a path, `/Review-pr`, `/review-pr.` and apps without the tokens
  stay the existing plain `<span>` chip. The parser is unchanged.
- `chat-message`: user-role `content` without parts that carries references renders through
  `ngx-decaf-chat-reference-text`; assistant text stays plain.
- Right panel registry: `RightPanelEntry.showInLauncher?: boolean`; `requestRightPanelEntry(id,
  data?)`, `rightPanelRequest`, `pendingRightPanelRequest`, `acknowledgeRightPanelRequest(token)`
  and `RightPanelRequest`. The panel filters hidden entries from the launcher, serves a pending
  request once (open/activate tab, forward `data` as component inputs over static `data`,
  acknowledge), serves requests issued before mount, updates data of an open tab (new `name`
  reloads the preview), and never re-serves a served request on remount.
- Root shell: watches `rightPanelRequest()` and opens the closed right region on wide viewports
  or the drawer at 768 px and below, once per request token.
- App wiring: `src/frontend/src/app/plugins/skill-source-panel.registration.ts` registers
  `skill.source` (`showInLauncher: false`); `WorkspacePageModel.ts` imports it; `app.config.ts`
  binds `AGENT_SKILL_TRANSPORT` to `HarnessApiClient` (`useExisting`) and the opener to
  `requestRightPanelEntry('skill.source', { name })`; `HarnessApiClient` gains `catalog()` and
  `source(name)`; `public-api.ts` exports the request API; `agent/index.ts` exports the tokens,
  service, preview component and its theme.

### U3 — Skills settings section

- `src/frontend/src/app/models/SkillPreferencesSettings.ts`: decorated model
  (`ngx-decaf-crud-form`, class `dcfh-skills-settings-model`) with
  `catalogDescriptionMaxLength` number field (`min: 3`, `max: 2000`, required),
  `excludedSkills` and `customRoots` comma-separated text fields, `watch` switch
  (`ngx-decaf-checkbox`, `switcher: true`), plus `parseSkillListText` / `skillListToText`.
- `plugin-settings.registry.ts`: `skills` entry, label `settings.menu.skills`, loads through
  `api.settings()` + `normalizeSkillPreferences`, saves `api.updateSettings({ skills })` after
  `normalizeSkillPreferences` (second guard; the decorated field shows the inline min/max
  message on its row and blocks submit for an invalid cap).
- i18n keys `settings.menu.skills` and `settings.skills.*` (labels + descriptions) and the
  U2 keys in both `en.json` and `pt.json`.

## Proofs (real output)

### Baseline (first step)

The three untouched agent specs failed to compile under the Angular runner because they used
jest globals without importing from `vitest` (recorded in `CLIENT-baseline-specs.txt`):

```
      6 Cannot find name 'describe'
    193 Cannot find name 'expect'
     61 Cannot find name 'it'
```

`vitest` imports were added when each spec was updated for its slice.

### Earlier component runs (before the neighbour gate broke)

- `CLIENT-U2-run1.txt`: 77 tests, 76 passed, 1 failed — `[C19]` caught
  `chatSkillRowTheme.trigger: bg-transparent`; theme changed to `bg-[var(--dcf-harness-bg)]`.
  Replica of the spec's colour audit over the three themes after the fix:

```
colour audit violations: []
```

- `CLIENT-U3-run3.txt`: `SkillPreferencesSettings.spec.ts` 4 passed (`[C23]` fields, list
  conversion, save payload, invalid cap inline message).

### Script checks

- C37 (`node -e ...` i18n check): `C37 OK`, exit 0.
- C38 (`python3 -c ...` structure check): `C38 OK`.
- C39 (`python3 -c ...` naming/convention check): `C39 OK`; preview folder has exactly its 6
  files.
- C40 (`ng test --list-tests`) and the full `Run fe` gate: **blocked at the final head** by a
  neighbour's half-done move of the files tab into the files plugin (see Difficulties). Output in
  `CLIENT-fe-run.txt`, `CLIENT-fe-run2.txt`, `CLIENT-fe-run3.txt`; no failure in this lane's
  files.

### Typecheck

- `npx tsc -p tsconfig.json --noEmit`: exit 0.
- `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .`: 1 error, all from the
  neighbour's working tree: `plugins/files/src/ui/components/harness-workspace-files-tab/...`
  missing moved modules (`../../api/harness-api.service`, `../../api/errors`, `../../api/types`,
  `../harness-file-preview/...`). No error in this lane's files.
- `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .`: errors only in the
  neighbour's `plugins/files/**` specs, `src/ui/agent/components/agent-settings-drawer/...spec.ts`
  (pre-existing) and the neighbour's `public-api.ts` stale line (later fixed in their worktree).
  No error in this lane's files.
- `npx eslint src/ui/agent src/ui/harness/right-panel ...`: 0 errors (warnings only that
  `src/frontend/src` files are ignored by the ESLint config).

### Live scenario (C43)

`not visually verified - check` the workspace chat with a skill call and a sent `/name`, the
skill row states (collapsed, running, failed, expanded), the `/name` chip and right-panel preview
(text, loading, failed, truncated, wide and 390 px drawer), and the Settings → Skills section
(normal and invalid cap). Reasons: the live scenario needs the API lane's A4/A5 commits and a
working frontend build; at the final head A5 (`SkillInvocationService`) is still uncommitted in
the shared worktree and the Angular build is broken by the neighbour's in-flight files-tab move.
The BEFORE shots (required before the first client edit) were also missed because the frontend
build was already blocked when this lane started.

## Deviations and flagged decisions

- `DECISION FLAGGED FOR REVIEW: opener takes the skill name and binds to requestRightPanelEntry('skill.source', { name }) vs a zero-argument opener bound literally to requestRightPanelEntry('skill.source')` — the preview component needs the skill name as its `name` input; the opener signature is `(name: string) => void`.
- `DECISION FLAGGED FOR REVIEW: requestRightPanelEntry(id, data?) takes optional data and RightPanelEntry gains showInLauncher?: boolean vs requestRightPanelEntry(id) only` — the plan named only the id; forwarding the skill name and hiding `skill.source` from the launcher need both.
- `DECISION FLAGGED FOR REVIEW: chat-skill-row trigger background changed from bg-transparent to bg-[var(--dcf-harness-bg)] vs keeping bg-transparent` — keeps the same visual surface as the root and satisfies the C19 rule that every colour utility is a harness token or has a dark pair.
- `DECISION FLAGGED FOR REVIEW: U3 settings i18n keys landed in the U2 commit vs a separate U3 commit` — both slices edited the same shared i18n files in this session and the shared-file rule requires committing them at once; C37 passes at the final head.
- `DECISION FLAGGED FOR REVIEW: the Skills section converts comma-separated text in the registry load/save with helpers exported from SkillPreferencesSettings.ts vs a new list editor` — same pattern as Files settings; the kit has no list editor.
- `DECISION FLAGGED FOR REVIEW: invalid cap is blocked by the decorated model min/max (inline ngx-decaf-field-error on its row) and save() also normalizes with normalizeSkillPreferences` — the client message precedes the server validation; the shared normalizer remains the server-shape guard.
- `skill-row.model.ts` is unchanged, as its README requires.

## Difficulties and neighbour gates

- Shared files were clean when edited; `git commit -- <paths>` was used once per slice. One
  `git commit` hit `.git/index.lock` from another process and was retried after the lock cleared.
- The neighbour task moving the files tab into `plugins/files` (`b9358be` and its later
  uncommitted changes) left `src/ui/harness/public-api.ts` exporting a deleted module and
  `plugins/files/src/ui/**` with broken imports during this lane's final runs. None of those files
  belong to this lane and were not touched. Every Angular build/test run after ~23:35 failed only
  on those neighbour files (`CLIENT-fe-run*.txt`). Rerun `Run fe` and `C40` when that task lands.
- C38 was initially missing `src/core/skills/SkillInvocationService.ts` (API lane A5); it appeared
  later and C38 now passes.

## Frontend report

### Reference Map

- Targets: `src/ui/agent/components/chat-skill-row/chat-skill-row.component.ts:51` (row),
  `src/ui/agent/components/chat-reference-text/chat-reference-text.component.ts:100` (chip
  button), `src/ui/agent/components/harness-skill-source-preview/harness-skill-source-preview.component.ts:44`
  (new preview), `src/ui/harness/right-panel/harness-right-panel/right-panel.registry.ts:117`
  (request API), `src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.ts:116`
  (serve request), `src/frontend/src/app/components/shell/root-shell.component.ts:561` (open
  region/drawer), `src/frontend/src/app/models/SkillPreferencesSettings.ts:53` and
  `src/frontend/src/app/pages/settings/plugin-settings.registry.ts:195` (settings section).
- Analogs:
  - skill row: the existing `chat-skill-row/` component reshaped to upstream `SkillRow.tsx` /
    `SkillRow.module.css` (reference only) — one plain line (icon, `Skill`, separator, name) and
    a bounded `Instructions` card with header.
  - preview: `src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.ts:189`
    (states, root/surface layout, theme shape); text through
    `src/ui/agent/components/chat-code-block/chat-code-block.component.ts:281`
    (`ngx-decaf-chat-code-block`).
  - right-panel registration: `src/frontend/src/app/plugins/inspector-panel.registration.ts:15`
    and `terminal-panel.registration.ts` for the entry shape.
  - settings section: `src/frontend/src/app/models/FilesSettings.ts:16` + `ignore-rules.ts`
    (lists as text), `BrandingSettings.ts:22` (label/helperText keys),
    `plugin-settings.registry.ts` (`files` entry) and
    `src/frontend/src/app/components/main/main.component.ts:404` (field-scoped validation).
- Kit primitives used: `ngx-decaf-button` (`[unstyled]`), `ngx-decaf-chat-icon`,
  `ngx-decaf-spinner`, `ngx-decaf-chat-code-block`, `ngx-decaf-crud-form`/`ngx-decaf-crud-field`,
  `ngx-decaf-checkbox` (`switcher`), `ngx-decaf-searchbar`, `ngx-decaf-empty-state`,
  `ngx-decaf-card-title`, `ngx-decaf-field-error` (via the form field). No new primitive or
  wrapper stylesheet.
- Styles and tokens: `var(--dcf-harness-*)` tokens from `src/ui/harness/styles/tokens.css:39`
  (`--dcf-harness-bg`, `-bg-2`, `-fg`, `-fg-muted`, `-color-border`, `-color-primary`,
  `-color-success`, `-color-danger`, `-color-warning`, `-color-text-danger`,
  `-alias-border-focus`); no palette colour without a token; no BEM hooks added (existing
  `data-slot`, `dcf-chat-reference-text`, `dcf-chat-message`, `dcf-harness-skill-source-preview`
  hooks kept); no `styles:`/`style=`/hex/rgb/`dsw-`/`prefers-color-scheme`.
- Repository rules applied: agent-owned UI stays in `src/ui/agent` (no plugin owns skills, no
  component under `src/frontend`); `DcfHarness*` naming for new classes; `theme.ts` class map per
  component; owned/local classes `DcfChatSkillRowComponent`, `DcfChatReferenceTextComponent`,
  `HarnessRightPanelComponent` not renamed; tokens bound by the app shell, `src/ui` never imports
  `src/frontend`; every new string in both `en.json` and `pt.json`.
- Gaps: preview needs `ngx-decaf-chat-code-block` with `highlight=false` to show raw text (no
  plain-text code block input in the kit beyond that); the right-panel registry had no external
  request API, so `requestRightPanelEntry`/acknowledge were added there.

### Deviations from the analog

- dsh uses a `TextShimmer`; the row here uses `animate-pulse` + `motion-reduce:animate-none` on
  the name, keeping reduced-motion support.
- dsh hides the status copy for running/error in a visually hidden node; the same pattern is
  used (`theme.status = 'sr-only'`).
- The preview replaces the file-preview surface markup with a compact root + code block; no
  markdown rendering (the raw source must stay verbatim).

### Quality checklist

- Decoration: `verified` — no eyebrow caps, no arrow links, no numbered non-sequences, no
  gradient wash; the Instructions card header uses the dsh uppercase caption style only inside the
  card.
- States and feedback: `verified` in component specs — collapsed/running/failed/expanded row,
  loading/failed/truncated/ready preview, empty settings validation (inline `ngx-decaf-field-error`
  on the cap row), request-before-mount and closed-tab outcomes. Live surface states:
  `not checked` (live scenario not run).
- Accessibility: `verified` in specs — native button triggers with `aria-expanded`/
  `aria-controls` (`uid`-derived ids), Enter/Space activation, chip button with the raw token as
  accessible name, `role="status"`/`aria-busy` loading, `role="alert"` failures, `for`/`id`
  library wiring on the settings form; contrast via harness tokens. `not checked` in a live
  browser.
- Localization: `verified` — all new keys non-empty in both `en.json` and `pt.json` (C37).
- Cursor/targets: `verified` in theme classes — `cursor-pointer` on chip button and row trigger,
  disabled cursor default; no new hard-coded spacing sizes where tokens exist.
- No console error: `not checked` in the live app.

### Screenshots

`not visually verified - check` the chat with a skill call (collapsed, running, failed,
expanded), the sent `/name` chip and right-panel preview (text, loading, failed, truncated, wide
and 390 px drawer, light and dark), and Settings → Skills (normal and invalid), plus the BEFORE
shots from the base revision. Blocked by the neighbour build failure and the API lane's
uncommitted A5 work at the final head.

### Kit findings worth a ticket

- `ngx-decaf-crud-field` type `number` exposes `min`/`max` validation on the form control but
  does not forward them as `min`/`max` attributes to the inner `<input>` (the DOM assertion had
  to fall back to the validation message).
- Audit evidence: `src/ui/agent/components/chat-skill-row/chat-skill-row.component.spec.ts` etc.
  all live under the new spec globs; `src/frontend/src/app/components/settings-menu` registry
  labels for core sections depend on `settings.menu.*` keys in i18n (keys added).

## Documented symbols

- New: `DcfHarnessSkillSourcePreviewComponent`, `HarnessSkillSourcePreviewState`,
  `IHarnessSkillSourcePreviewTheme`, `harnessSkillSourcePreviewTheme`,
  `DcfHarnessSkillPreviewService`, `AGENT_SKILL_TRANSPORT`, `AGENT_SKILL_PREVIEW_OPENER`,
  `SkillPreviewOpener`, `RightPanelRequest`, `rightPanelRequest`, `pendingRightPanelRequest`,
  `requestRightPanelEntry`, `acknowledgeRightPanelRequest`, `SkillPreferencesSettings`,
  `parseSkillListText`, `skillListToText`, `HarnessApiClient.catalog`, `HarnessApiClient.source`,
  `showInLauncher` on `RightPanelEntry`.
- Updated JSDoc: `DcfChatSkillRowComponent` (class summary, new `summary` computed; removed the
  dead `statusIcon`), `DcfChatReferenceTextComponent` (class summary, `canPreview`, `openSkill`,
  theme slots `chipAction`), `DcfChatMessageComponent` (`renderedParts`, `isSkill`,
  `hasReferences`), `HarnessRightPanelComponent` (class summary, `filteredEntries`, `inputsFor`,
  `handleOpenEntry`), `RootShellComponent` (class summary), `right-panel.registry.ts` module and
  functions, `chat-skill-row/theme.ts` and `chat-reference-text/theme.ts` slot docs.
- READMEs updated: `chat-skill-row/README.md`, `chat-reference-text/README.md`,
  `chat-message/README.md`, `right-panel/harness-right-panel/README.md`; new
  `harness-skill-source-preview/README.md`.

## Tokens

- client implementer: not available

STATUS: DONE
