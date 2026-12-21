# Skills parity with dsh

## Problem

The harness already discovers `SKILL.md` skills (`SkillFsProvider`), merges them by rank
(`SkillRegistryService`), exposes a `skill` loader tool, republishes catalog changes
(`SkillCatalogPublisher`), serves `GET /skills`, and renders a `skill` tool row
(`ngx-decaf-chat-skill-row`). Compared with the dsh reference
(`upstream/packages/skill/*`, `client/ui-skill`, `experimental/skill-badge`,
`experimental/badge-skill-bundle`, `connector/upstream-skills`), these gaps remain:

- No invocation policy: the `disable-model-invocation` and `user-invocable` frontmatter keys are
  ignored, so every skill is both model- and user-invocable.
- No `.agents/skills` roots (project and user) and no configurable custom roots; dsh scans six
  ranked roots.
- No initial session catalog: the model sees `<available_skills>` only after a change event or when
  it calls `skill` with no name. dsh appends a durable catalog before the first request.
- `/name` user invocation is not wired: `parseSkillInvocation` exists but nothing calls it.
- No incomplete-discovery state: a failed root silently disappears instead of publishing a warning.
- No settings: description cap (`catalogDescriptionMaxLength`), excluded skills, custom roots and
  watching cannot be configured, persisted or validated.
- The skill row does not match dsh: title `Skill`, an `Instructions` card, first error line on
  failure, running highlight; a sent `/name` token cannot open its `SKILL.md` preview.
- No size limit, symlink confinement or frontmatter validation on skill files.

When this ships, a user can author a skill in any of the dsh roots, control who may invoke it,
invoke it with `/name`, see the dsh skill row and preview, and configure the skill catalog in
Settings.

## Shape

Reuses `SkillRegistryService`, `SkillFsProvider`, `SkillCatalogPublisher`, `SkillTool`,
`SettingsService` (settings document, `PUT /settings`), `chat-skill-row`, `chat-reference-text`,
and the commands-parity `DcfHarnessCommandDirectoryService` for the `/` menu.

1. `SkillFsProvider` (exists) - scans six ranked roots, parses frontmatter including invocation
   keys, rejects oversized files and symlinks escaping their root, reports `complete`
2. `SkillRegistryService` (exists) - merges by rank, carries `invocation` and `complete`, applies
   `excludedSkills`, returns `SkillCatalogSnapshot`
3. `SkillCatalogPublisher` (exists) - appends the initial `skills/catalog-update` before the first
   request of each agent session, then replacements; descriptions capped by
   `catalogDescriptionMaxLength`; an incomplete snapshot adds a warning line
4. `SkillInvocationService` (new, core) - on `user/message`, resolves a leading `/name` that names a
   user-invocable skill and no host command, and injects its `<skill_content>` into the step
5. `GET /skills` (exists, extended) - summaries with `invocation`; `GET /skills/:name/source` (new) -
   bounded raw `SKILL.md` text for the preview
6. `skills` settings group (new) - shared validator, decorated settings model, Settings section
7. UI - `chat-skill-row` (exists) restyled to dsh; `chat-reference-text` (exists) `/name` click opens the source
   preview in the right sidebar; skill rows feed the commands-parity `/` menu

```mermaid
sequenceDiagram
    participant F as SkillFsProvider
    participant R as SkillRegistryService
    participant P as SkillCatalogPublisher
    participant I as SkillInvocationService
    participant G as GET /skills/:name/source
    participant T as skills settings group
    participant U as chat-reference-text
    participant W as chat-skill-row
    T->>F: 1. customRoots, watch
    F->>R: 2. candidates with invocation, complete
    R->>P: 3. snapshot, excludedSkills applied
    U->>I: 4. user/message "/review-pr now"
    I->>R: 4. get("review-pr") if user-invocable
    U->>G: 5. click /name token
    G->>R: 5. load listed skill
    U->>T: 6. PUT /settings skills
    P-->>W: 7. skill tool row and catalog rendered
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | new term: `SkillInvocationPolicy` `{ modelInvocable, userInvocable }` - every summary carries it, defaults `true`/`true` |
| domain | new term: `SkillCatalogSnapshot` `{ skills, complete }` - `complete` false when any provider or root failed |
| domain | existing term: `SkillLayer` gains `project-agents` and `user-agents` sources; the registry still ranks by number |
| stored data | settings document gains a `skills` group; absent group reads as defaults, so no migration |
| session log | `skills/catalog-update` payload gains `complete` and `initial`; older events without them replay as `complete: true`, `initial: false` |

```mermaid
erDiagram
    SettingsDocument ||--o| SkillPreferences : "skills group"
    SkillSummary ||--|| SkillInvocationPolicy : "invocation"
    SkillCatalogSnapshot ||--o{ SkillSummary : "skills"
    SessionEvent ||--o| SkillCatalogSnapshot : "skills/catalog-update payload"
```

New: `SkillPreferences`, `SkillInvocationPolicy`, `SkillCatalogSnapshot`. One-way constraints: settings group shape (door 3), event payload fields (door 4).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /skills` | - | `SkillSummary[]` with `invocation` | `200`, `403` | the local client passing the server Origin/Host mediation; any other origin gets `403` |
| `GET /skills/:name/source` | kebab-case `name` | `{ name, path, content, truncated }` | `200`, `400` invalid name, `404` unknown or excluded, `403` | same mediation; read-only |
| `GET /settings` / `PUT /settings` | `{ skills: SkillPreferences }` | settings document | `200`, `400` `ValidationError`, `403` | same mediation; a foreign origin gets `403` |

`POST /skills/:name` (save) is unchanged; it gains the same size limit as discovery.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| frontmatter keys | `disable-model-invocation: true` and `user-invocable: false`, exact kebab-case, omitted means invocable | camelCase keys - breaks skills shared with dsh and Claude Code |
| root ranks | `project-harness` 100 `<projectRoot>/.harness/skills`, `project-agents` 200 `<projectRoot>/.agents/skills`, `custom` 300 `skills.customRoots`, `user-harness` 400 `~/.decaf-harness/skills`, `user-agents` 500 `~/.agents/skills`; bundled providers keep their own rank (creator 50) | a separate `.dsh` root - this is not dsh |
| settings group | `skills: { catalogDescriptionMaxLength: number (default 500, min 3, max 2000), excludedSkills: string[] (kebab-case, max 200), customRoots: string[] (absolute, max 20), watch: boolean (default true) }` | per-plugin settings - skills are core |
| `skills/catalog-update` payload | adds `complete: boolean`, `initial: boolean`; existing fields unchanged | a new event type - the client mapping and replay already read this one |
| `GET /skills/:name/source` | returns at most 256 KiB, `truncated: true` past it | returning the absolute path to the client for a generic file read - opens a path read outside the workspace |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Discovery and invocation policy (P1)

Skills come from the dsh-equivalent roots with their invocation policy, inside safe limits.

**Acceptance Criteria**

1. The system SHALL scan the five filesystem roots of the Landing table in rank order, and a name in a lower-rank root SHALL win over the same name in a higher-rank root
   - `review` in `.harness/skills` and in `~/.agents/skills` -> the `.harness` one wins
2. WHEN a skill's frontmatter has `disable-model-invocation: true` THEN its summary SHALL carry `modelInvocable: false`; WHEN it has `user-invocable: false` THEN `userInvocable: false`; omitted keys SHALL default to `true`
3. IF a skill file is larger than 256 KiB, or is a symlink whose real path leaves its root, or its name is not kebab-case THEN the provider SHALL skip it and log one warning, and other skills SHALL still load
4. IF a root cannot be read THEN the snapshot SHALL report `complete: false` and still list the other roots' skills
5. WHEN `excludedSkills` names a skill THEN the catalog, the `skill` tool and `/name` SHALL all treat it as unknown

### S2: Session catalog and loading (P1)

The model receives a durable catalog before its first request and loads only what it may.

**Acceptance Criteria**

6. WHEN an agent session sends its first request and either a model-invocable skill exists or discovery is incomplete THEN the system SHALL append one `skills/catalog-update` with `initial: true` before the request
7. The catalog SHALL list only model-invocable skills, sorted by name, each description normalized to one line and capped at `catalogDescriptionMaxLength` characters with an ellipsis
8. IF the snapshot is incomplete THEN the catalog message SHALL include a warning line that discovery is incomplete
9. WHEN the model calls `skill` with a skill whose `modelInvocable` is false THEN the tool SHALL return an error that the skill is not available for model invocation
10. WHEN discovery is complete with no model-invocable skill and no catalog was ever published THEN no catalog event SHALL be appended

### S3: User `/name` invocation (P1)

A user can invoke a skill directly.

**Acceptance Criteria**

11. WHEN a user message starts with `/name` that names a user-invocable skill and no host command THEN the step input SHALL carry that skill's `<skill_content>` block and the literal user text
12. IF `/name` names a host command THEN the command SHALL run and no skill SHALL be injected
13. IF `/name` names an unknown, excluded or non-user-invocable skill THEN the message SHALL be sent as plain text with no injection
14. The `/` menu SHALL list user-invocable skills as a skills group, and a skill with `modelInvocable: false` SHALL carry the localized user-only prefix in its description

### S4: Skill UI (P2)

The skill row and the `/name` preview match dsh.

**Acceptance Criteria**

15. The collapsed skill row SHALL show the skill icon, the title `Skill` and the requested name; while running it SHALL carry the highlight; on failure it SHALL show the first error line instead of the name
16. WHEN a settled skill row is expanded THEN it SHALL show a card titled `Instructions` with the exact durable tool output, bounded in height with scroll
17. WHEN the user clicks a `/name` token of a known skill in a sent message THEN the right sidebar SHALL show that skill's source text from `GET /skills/:name/source`; a skill without a path SHALL render the token as a plain label
18. The row and the card SHALL be keyboard operable (Enter and Space toggle, `aria-expanded`), use only Tailwind tokens with `dark:` pairs, and keep `dcf-` hooks

### S5: Skill settings (P1)

The skill catalog is configurable and persisted.

**Acceptance Criteria**

19. WHEN the settings document has no `skills` group THEN reads SHALL return `{ catalogDescriptionMaxLength: 500, excludedSkills: [], customRoots: [], watch: true }`
20. IF `PUT /settings` carries `catalogDescriptionMaxLength` under 3 or over 2000, an excluded name that is not kebab-case, a custom root that is not absolute, or more than the list limits THEN the server SHALL return `400` `ValidationError` and persist nothing
21. WHEN valid `skills` settings are saved THEN they SHALL persist, survive a restart, and the next catalog SHALL reflect them without a restart
22. The Settings screen SHALL show a `Skills` section with a number field, two list editors and a toggle, rendered from the decorated settings model, with inline validation messages

### S6: Source preview endpoint (P1)

**Acceptance Criteria**

23. WHEN `GET /skills/:name/source` names a known, non-excluded skill THEN it SHALL return its raw text, at most 256 KiB, with `truncated` set when cut
24. IF the name is not kebab-case THEN it SHALL return `400`; IF unknown or excluded THEN `404`; the response SHALL never read a path the provider did not list

## Out of scope

| Excluded | Why |
| --- | --- |
| `connector/upstream-skills` (GitHub archive download pinned by digest) | PARITY.md already replaces upstream skill-source pinning with static vendoring plus `skills-lock.json`; a network download is a separate trust decision |
| `experimental/skill-badge` and `badge-skill-bundle` ("powered by dsh" badge) | experimental, disabled by default upstream, and the branding is dsh's - open decision OD-2 |
| `skill/skill-office` | covered by `plugins/office` |
| `skill/tool-workspace-dependencies` | dropped per PARITY.md (desktop runtime payload) |
| per-scope registry layers and `change_host` execution hosts | the harness has no preset-scoped plugin layers nor remote execution hosts |
| the `/` menu component, its keyboard model and host-command adjudication | commands-parity spec; this spec only supplies skill rows |
| hook events around skill loading | hooks-parity spec |
| skill editing UI | dsh has none; `POST /skills/:name` stays API-only |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| project root | nearest ancestor of the workspace with `.git`, else the workspace | dsh rule | n |
| harness root names | `.harness/skills` and `~/.decaf-harness/skills` keep rank of `.dsh` roots | existing user content must keep working | n |
| file size limit | 256 KiB per skill file | dsh sets none; prevents a giant file filling the prompt | n |
| user-only prefix text | `[user only]` localized via i18n | dsh shows a localized marker | n |

**Open questions:**

- OD-1: frontmatter parsing stays the current line parser extended for booleans (recommended) vs. adding a YAML dependency - chose the line parser; nested YAML values are not supported.
- OD-2: skill-badge provider - recommended out of scope (dsh branding); owner may want a decaf badge equivalent later.
- OD-3: `GET /skills/:name/source` vs. reusing the workspace file preview - chose the new bounded endpoint because user-root skills sit outside the workspace.
- OD-4: settings take effect live for cap and exclusions; `customRoots` and `watch` re-register the provider live (recommended) vs. on restart.
- OD-5: the component that renders the skill source in the right sidebar (AC 17) is not named. Recommended: new core UI `DcfHarnessSkillSourcePreviewComponent` in `src/ui/agent/components/harness-skill-source-preview/` (no plugin owns skills), fetching through the `src/ui/agent/tokens/` injection token and registered by `src/frontend` through `right-panel.registration.ts`. Also: `src/frontend/tsconfig.spec.json` does not include `../ui/agent/**/*.spec.ts`, so the `Run fe` agent specs need that glob (shared with commands-parity; whichever lands first adds it).

## Sources

- `upstream/packages/skill/README.md`, `docs/subsystems/skills.md` - registry, ranks, invocation policy, snapshot
- `upstream/packages/skill/tool-skill/README.md` - catalog, loader, `/name`, `catalogDescriptionMaxLength`, `excludedSkills`
- `upstream/packages/client/ui-skill/README.md` - `/` suggestions, skill row, `Instructions` card, `/name` preview
- `upstream/packages/experimental/skill-badge/README.md`, `badge-skill-bundle/README.md`, `connector/upstream-skills/README.md` - out-of-scope rationale
- `src/core/skills/*`, `src/core/tools/builtin/skill.tool.ts`, `src/server/controllers/skills.controller.ts`, `src/plugins/builtin/base.bundle.ts`, `src/ui/agent/components/chat-skill-row/`, `src/ui/agent/components/chat-reference-text/` - current state
- `PARITY.md` (skill rows, §3 dropped items) - existing decisions
- Touch points: `workdocs/ai/specs/features/commands-parity/plan.md` (`DcfHarnessCommandDirectoryService` contributed rows, host command wins), `workdocs/ai/specs/features/hooks-parity/plan.md`

## Skills

- `harness-plugin` (repo) - skill providers and base bundle registration.
- `harness-ui-components` (repo) - placement and naming: the skill UI is product core and no plugin owns it, so `chat-skill-row` and `chat-reference-text` are edited where they are, in `src/ui/agent` (existing classes `DcfChatSkillRowComponent` and `DcfChatReferenceTextComponent` keep their names); the `GET /skills/:name/source` preview fetch goes through an injection token in `src/ui/agent/tokens/` (interface in `src/shared`), never through `src/frontend`; any new class is `DcfHarness<Name><Type>`.
- `decaf-angular-consumer` (repo) - Settings section and chat screen, library-first.
- `decaf-angular-component` (repo) - `chat-skill-row` and `chat-reference-text` with `theme.ts`.
- `decaf-angular-styling` (repo) - Tailwind tokens, `dark:` pairs, `dcf-` prefix.
- `decaf-angular-renderer` (repo) - the settings model rendered through the renderer.
- `decaf-angular-testing` (repo) - `*.spec.ts` beside components.
- `frontend-design` (global) - visual pass against the dsh row.
- `angular` (global) - signals, standalone components.
- `accessibility-audit` (global) - disclosure semantics, WCAG 2.2 AA.
- `typescript` (global) - policy and snapshot types.
- `security-check` (global) - untrusted skill content, symlink confinement, new endpoint.
