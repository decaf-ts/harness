# Batch B11 — `ngx-decaf-dsw-*` -> `ngx-decaf-agent-*` rename

Owner addition (verbatim, 2026-12-18): "ngx-decaf-dsw- vira ngx-decaf-agent-".

Base `11ac144` (owner commit; the four folders' README/scss edits are committed). The four components under `src/ui/agent/components/`
carry the old DeepSeek-port `dsw` prefix; AGENTS.md says class and selector prefix is `dcf-`,
never `dsw-`. This batch renames the four components to the owner's new selector pattern
`ngx-decaf-agent-<name>`.

## 1. Before/after table (selectors, classes, folders, files, symbols)

Name-collision check (grep over `src/`, `plugins/`, `tests/`, `src/frontend/src/`, and the
read-only `for-angular` agent entry): `ngx-decaf-agent-*` exists only as `ngx-decaf-agent-chat`
(`DcfAgentChatComponent`); no `ngx-decaf-agent-composer-shell`, `-session-header`,
`-settings-drawer`, `-sidebar`, no `DcfAgent{ComposerShell,SessionHeader,SettingsDrawer,Sidebar}Component`,
no `agent-composer-shell`/`agent-session-header`/`agent-settings-drawer`/`agent-sidebar` folder
under `src/ui/agent/components/`. All four proposed names are collision-free.

| Component       | Before (folder / selector / class)                                                         | After (folder / selector / class)                                                                |
| --------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Composer shell  | `dsw-composer-shell/` · `ngx-decaf-dsw-composer-shell` · `DcfDswComposerShellComponent`    | `agent-composer-shell/` · `ngx-decaf-agent-composer-shell` · `DcfAgentComposerShellComponent`    |
| Session header  | `dsw-session-header/` · `ngx-decaf-dsw-session-header` · `DcfDswSessionHeaderComponent`    | `agent-session-header/` · `ngx-decaf-agent-session-header` · `DcfAgentSessionHeaderComponent`    |
| Settings drawer | `dsw-settings-drawer/` · `ngx-decaf-dsw-settings-drawer` · `DcfDswSettingsDrawerComponent` | `agent-settings-drawer/` · `ngx-decaf-agent-settings-drawer` · `DcfAgentSettingsDrawerComponent` |
| Sidebar         | `dsw-sidebar/` · `ngx-decaf-dsw-sidebar` · `DcfDswSidebarComponent`                        | `agent-sidebar/` · `ngx-decaf-agent-sidebar` · `DcfAgentSidebarComponent`                        |

### Files and symbols renamed inside the four folders (`git mv` for file/folder renames)

| Before                                                                                                                                                                                                                                              | After                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dsw-composer-shell/dsw-composer-shell.component.{ts,html,scss,spec.ts}`                                                                                                                                                                            | `agent-composer-shell/agent-composer-shell.component.{ts,html,scss,spec.ts}`                                                                                    |
| `dsw-composer-shell/dsw-composer-slot.directive.ts`                                                                                                                                                                                                 | `agent-composer-shell/agent-composer-slot.directive.ts`                                                                                                         |
| `DswComposerSlotDirective`                                                                                                                                                                                                                          | `AgentComposerSlotDirective`                                                                                                                                    |
| slot selector `[dswComposerAccessory], [dswComposerDock], [dswComposerTools], [dswComposerFooter]` and the same four `dswComposer*` marker attributes in templates/README/specs                                                                     | `[agentComposerAccessory], [agentComposerDock], [agentComposerTools], [agentComposerFooter]` and `agentComposer*` markers                                       |
| `IDswComposerShellTheme`, `dswComposerShellTheme`                                                                                                                                                                                                   | `IAgentComposerShellTheme`, `agentComposerShellTheme`                                                                                                           |
| `dsw-session-header/dsw-session-header.component.{ts,html,scss,spec.ts}`, `DswSessionStatus`, `IDswSessionHeaderTheme`, `dswSessionHeaderTheme`                                                                                                     | `agent-session-header/agent-session-header.component.*`, `AgentSessionStatus`, `IAgentSessionHeaderTheme`, `agentSessionHeaderTheme`                            |
| session-header markers `[dswSessionHeaderLeading]`, `[dswSessionHeaderActions]`                                                                                                                                                                     | `[agentSessionHeaderLeading]`, `[agentSessionHeaderActions]`                                                                                                    |
| `dsw-settings-drawer/dsw-settings-drawer.component.{ts,html,scss,spec.ts}`, `DswSettingsModel`, `IDswSettingsDrawerTheme`, `dswSettingsDrawerTheme`                                                                                                 | `agent-settings-drawer/agent-settings-drawer.component.*`, `AgentSettingsModel`, `IAgentSettingsDrawerTheme`, `agentSettingsDrawerTheme`                        |
| `dsw-sidebar/dsw-sidebar.component.{ts,html,scss,spec.ts}`, `DswSidebarPluginState`, `DswSidebarPluginStatus`, `IDswSidebarTheme`, `dswSidebarTheme`                                                                                                | `agent-sidebar/agent-sidebar.component.*`, `AgentSidebarPluginState`, `AgentSidebarPluginStatus`, `IAgentSidebarTheme`, `agentSidebarTheme`                     |
| sidebar markers `[dswSidebarBrand]`, `[dswSidebarSessions]`, `[dswSidebarFooter]`                                                                                                                                                                   | `[agentSidebarBrand]`, `[agentSidebarSessions]`, `[agentSidebarFooter]`                                                                                         |
| uid prefixes `dcf-dsw-composer-shell-<id>`, `dcf-dsw-session-header-<id>`, `dcf-dsw-settings-drawer-<id>`, `dcf-dsw-sidebar-<id>`                                                                                                                   | `dcf-agent-composer-shell-<id>`, `dcf-agent-session-header-<id>`, `dcf-agent-settings-drawer-<id>`, `dcf-agent-sidebar-<id>`                                    |
| scss class hooks `dcf-dsw-composer-shell*`, `dcf-dsw-session-header*`, `dcf-dsw-settings-drawer*`, `dcf-dsw-sidebar*` (theme.ts `root` + templates + scss + spec selectors; 88 scss occurrences, 75 in spec+theme)                                  | `dcf-agent-composer-shell*`, `dcf-agent-session-header*`, `dcf-agent-settings-drawer*`, `dcf-agent-sidebar*`                                                    |
| keyframe `dsw-settings-drawer-in` (`dsw-settings-drawer.component.scss:27,41`)                                                                                                                                                                      | `agent-settings-drawer-in`                                                                                                                                      |
| i18n keys `agent.dsw.composer.permissions`, `agent.dsw.session.menu`/`status.*`/`title`, `agent.dsw.settings.title`/`empty`/`close`, `agent.dsw.sidebar.*` (component defaults, specs, `src/frontend/src/assets/i18n/en.json:1764`, `pt.json:1669`) | drop the `dsw` segment: `agent.composer.*`, `agent.session.*`, `agent.settings.*`, `agent.sidebar.*` (no collision with existing `agent.chat`/`agent.terminal`) |
| spec files `describe('DcfDsw*')`, test names and imports                                                                                                                                                                                            | `describe('DcfAgent*')`, updated imports/selectors                                                                                                              |
| `README.md` in each folder (component name, selector, uid, markers, i18n keys, test filter path)                                                                                                                                                    | updated to `agent-*` names                                                                                                                                      |
| `src/ui/agent/index.ts:120-128` exports (9 lines)                                                                                                                                                                                                   | new folder/file paths                                                                                                                                           |
| `src/ui/agent/README.md:192,200-201`, `src/ui/agent/components/agent-chat/README.md:43,89` ("DSW shells" prose)                                                                                                                                     | "agent shells" / `ngx-decaf-agent-*` names                                                                                                                      |
| `src/ui/harness/styles/variables.css:731-737` selector `ngx-decaf-dsw-sidebar` + comment `dsw sidebar`                                                                                                                                              | `ngx-decaf-agent-sidebar` + `agent sidebar` (B11 edits this block after S1; S1 does not touch it)                                                               |

`@Dynamic()` registry key: `Dynamic()` reads the Angular component selector and calls
`NgxRenderingEngine.registerComponent(selector, class)`
(`for-angular/src/lib/engine/decorators.ts:44-70`), so the selector rename changes the registry
key automatically; no separate key exists.

## 2. Collision check

- `src/ui/agent/components/`: existing folders are `agent-chat`, `chat-*`, `dsw-*`; no
  `agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar`.
- Existing `ngx-decaf-agent-*` selectors: only `ngx-decaf-agent-chat`
  (`agent-chat.component.ts:93`); no `DcfAgent*` class other than `DcfAgentChatComponent`
  (`agent-chat.component.ts:122`).
- `for-angular` library agent entry: only `ngx-decaf-agent-chat`; its old `dsw-*` copies are
  read-only and untouched.
- All four proposed names are collision-free; no fallback name needed.

## 3. Repo-wide inventory of other remaining `dsw` identifiers

Scope of the grep: `src/ui/**`, `src/frontend/src/**`, `plugins/**`, `tests/**` for the token
`dsw` (case-insensitive, word boundary — `endsWith` matches excluded), current working tree.

### 3.1 Belongs to B11 (not inside the four folders)

| file:line                                            | occurrence                                                                                              | action                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `src/ui/agent/index.ts:120-128`                      | 9 export lines of `dsw-*` folders                                                                       | B11 updates paths                      |
| `src/ui/agent/README.md:192,200-201`                 | DSW shells prose/selectors                                                                              | B11 updates                            |
| `src/ui/agent/components/agent-chat/README.md:43,89` | "DSW shells" prose                                                                                      | B11 updates                            |
| `src/ui/harness/styles/variables.css:731,732,734`    | `dsw sidebar` comment, `src/agent/components/dsw-sidebar/...` comment, `ngx-decaf-dsw-sidebar` selector | B11 updates (after S1; shared file)    |
| `src/frontend/src/assets/i18n/en.json:1764`          | `"dsw": { ... "agent.dsw.*"` keys                                                                       | B11 renames keys to `agent.<suffix>.*` |
| `src/frontend/src/assets/i18n/pt.json:1669`          | same in pt                                                                                              | B11 renames keys                       |

### 3.2 Belongs to TICKET-18-12-2026-03 (token/class/doc debt, out of B11)

77 occurrences, all outside `src/ui/agent` and `src/frontend/src` except doc
drift:

- `src/ui/harness/styles/INVENTORY.md` (35 rows: old `src/ui/agent/components/dsw-*` paths and
  `--dcf-sidebar-*` rows) — already in the ticket as doc drift; the ticket's inventory will
  note those paths move again in B11.
- `src/ui/harness/styles/README.md:40` (`dsw sidebar component tokens`) — doc drift, ticket.
- `plugins/creator/theme/creator.css` (11 hits) and `plugins/creator/skills/creator/harness-theme/SKILL.md`
  (23 hits), `plugins/creator/skills/creator/harness-ui-contrib/SKILL.md:96` (`dsw-notes-panel`),
  `plugins/dummy/theme/dummy.css` (4 hits), `plugins/dummy/README.md:59`,
  `plugins/browser/AGENTS.md:36` — plugin host-token/theme examples still using `--dsw-alias-*`
  / `dsw-` names; legacy naming debt in the ticket, no B11 change.

First 20 ticket rows:

| file:line                                | occurrence                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/ui/harness/styles/INVENTORY.md:336` | `\| `--dcf-sidebar-rail-width`             \|`56px`                                                                   `  |
| `src/ui/harness/styles/INVENTORY.md:337` | `\| `--dcf-sidebar-width`                  \|`260px`                                                                  `  |
| `src/ui/harness/styles/INVENTORY.md:376` | `\| `--ds-ease-in-out`                                     \|`src/ui/agent/components/dsw-settings-drawer/dsw-settings-` |
| `src/ui/harness/styles/INVENTORY.md:377` | `\| `--ds-transition-duration-slow`                        \|`src/ui/agent/components/dsw-settings-drawer/dsw-settings-` |
| `src/ui/harness/styles/INVENTORY.md:415` | `\| `--dcf-alias-bg-layer-1`                              \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:418` | `\| `--dcf-alias-bg-mask-1`                               \|`src/ui/agent/components/dsw-settings-drawer/dsw-settings-`  |
| `src/ui/harness/styles/INVENTORY.md:419` | `\| `--dcf-alias-bg-module-platform`                      \|`src/ui/agent/components/dsw-sidebar/dsw-sidebar.component`  |
| `src/ui/harness/styles/INVENTORY.md:423` | `\| `--dcf-alias-border-l2`                               \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:424` | `\| `--dcf-alias-border-l3`                               \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:427` | `\| `--dcf-alias-brand-primary`                           \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:429` | `\| `--dcf-alias-button-elevated-fill`                    \|`src/ui/agent/components/dsw-sidebar/dsw-sidebar.component`  |
| `src/ui/harness/styles/INVENTORY.md:430` | `\| `--dcf-alias-button-floating-hover`                   \|`src/ui/agent/components/dsw-sidebar/dsw-sidebar.component`  |
| `src/ui/harness/styles/INVENTORY.md:431` | `\| `--dcf-alias-button-primary-hover`                    \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:438` | `\| `--dcf-alias-interactive-bg-hover`                    \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:439` | `\| `--dcf-alias-interactive-bg-hover-danger`             \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:442` | `\| `--dcf-alias-label-primary`                           \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:443` | `\| `--dcf-alias-label-primary-foreground`                \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:445` | `\| `--dcf-alias-label-secondary`                         \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:446` | `\| `--dcf-alias-label-tertiary`                          \|`src/ui/agent/components/dsw-composer-shell/dsw-composer-s`  |
| `src/ui/harness/styles/INVENTORY.md:450` | `\| `--dcf-alias-settings-card-fill`                      \|`src/ui/agent/components/dsw-settings-drawer/dsw-settings-`  |

### 3.3 Prose only in tests (not identifiers; no grep obligation of B11)

- `tests/e2e/at-file-composer.e2e.ts:191` — test name mentions "DSW shell composer".
- `tests/e2e/chat-command-catalogue.e2e.ts:71` — comment mentions "DSW shell fallback".
- `tests/e2e/ui-i18n-screenshots.e2e.ts:15,159` — comments mention `agent.dsw.*` and "DSW
  shell"; update the comment wording in B11 or leave (not an identifier; the e2e only uses
  `harness.*` keys, so the `agent.dsw.*` -> `agent.*` i18n rename does not change its logic).

No `ngx-decaf-dsw-` or `DcfDsw` identifier exists in `plugins/`, `tests/` or
`src/frontend/src/` outside the four folders.

### 3.4 Inside the four folders

315 occurrences (`dcf-dsw-*` class hooks, `DcfDsw*` classes, `Dsw*` types/themes, `dswComposer*`
/ `dswSessionHeader*` / `dswSidebar*` markers, `agent.dsw.*` keys, `dsw-*` file/folder names,
READMEs, specs). All belong to B11.

## 4. Preconditions and mechanics

- The owner's edits in these folders (7 files: README + scss in `dsw-composer-shell`,
  `dsw-session-header`, `dsw-settings-drawer`, and `dsw-sidebar.component.scss` — the `--dcfh-`
  -> `--dcf-` variable rename) are committed at `11ac144`. Verify at B11 start:
  `git status --porcelain src/ui/agent/components/dsw-*` empty and `git log` contains `11ac144`.
- B11 also carries the S3 standards conversion and element swaps for the four folders in the same
  pass (`evidence/STANDARDS.md` R1–R10): after B11 the shells have zero `dcf-dsw-*__*`/`--` BEM
  hooks (`chat-composer__*` in the composer scss included); any hook kept is non-BEM
  `dcf-agent-*` under a documented irreducible scss rule (keyframes/pseudo/third-party DOM).
- Use `git mv` for every folder/file rename in B11 (four folders and their files) so history
  follows the rename.
- B11 edits `src/ui/harness/styles/variables.css` (`ngx-decaf-dsw-sidebar` block, 3 lines);
  S1 also edits that file, so B11 runs AFTER S1 (sequential dependency, not parallel).

## 5. Checks for B11

- No `ngx-decaf-dsw-` and no `DcfDsw` anywhere in `src/`, `plugins/`, `tests/` (greppable).
- No `dswComposer*`/`dswSessionHeader*`/`dswSidebar*` marker, no `dcf-dsw-` class hook, no
  `dsw-settings-drawer-in` keyframe, no `agent.dsw` i18n key remains in `src/ui/agent/**` or
  `src/frontend/src/assets/i18n/*.json`.
- The four new selectors resolve: the four component specs are renamed/updated; the Angular
  test runner has known `NG0203` failures in this checkout (`BUG-17-12-2026-05`), so where the
  specs cannot run, the Angular build (`ng build --configuration development`, strict templates)
  is the acceptance gate; the build exits 0 with 0 errors.
- `npx tsc -p tsconfig.json --noEmit` stays 0.
