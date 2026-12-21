# Component contract audit (decaf-angular-component)

- Date: 2026-12-21
- Scope: every `*.component.ts` under `src/ui/**` and `plugins/*/src/ui/**`
  (120 components: 119 in `src/ui`, 1 in `plugins/browser`).
- Contract: the `decaf-angular-component` skill (file layout, `theme.ts`,
  `@Dynamic`, base directive or `IDecafComponent`, OnPush, signals API,
  `handle*` handlers, README, spec).
- Context: input for
  [ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md](../analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md).
  The move to plugin-owned UI is mechanical; the fixes below are a separate
  track, done plugin by plugin as each one migrates.

## Result

**59 of 120 components pass every checked rule. 61 break at least one.**

| Rule | Failures |
|:--|:-:|
| `theme.ts` exists beside the component and is imported by it | 0 |
| `templateUrl`; no inline `template:` or `styles:`; `.scss` wired when present | 0 |
| No `style=""` attribute in the template; no `dsw-` prefix | 0 |
| `@Dynamic()` | 0 |
| Signals API only (no `@Input`/`@Output`/`@ViewChild`/`@ContentChild`, `EventEmitter`, `ngOnChanges`) | 0 |
| Event handlers named `handle*` (no `on*` method declarations) | 25 |
| `ChangeDetectionStrategy.OnPush` | 20 |
| Spec (beside the component, or any spec/test that names the class) | 13 |
| Extends a `Dcf*Directive` base or implements `IDecafComponent` | 12 |
| README (own folder, or a parent README that names the component) | 5 |
| One component per folder | 2 |

## Failures by component

Paths are relative to `src/ui/` unless they start with `plugins/`.

### `on*` handlers (25)

| Component | Methods |
|:--|:--|
| `agent/components/agent-chat` | `onDraftInput onFilesSelected onKnowledgeSelection onKnowledgeEntries onSelectHistory onNewChat onDeleteHistory onSlashQuery onSlashCommand onModelChange onEffortChange onVisibilityChange onVoteChange onDeleteMessage onMessageAction onDownload` |
| `agent/components/agent-settings-drawer` | `onDocumentKeydown` |
| `agent/components/chat-artifact-console` | `onResize onHandleKeydown` |
| `agent/components/chat-artifact-editor` | `onContentChange` |
| `agent/components/chat-attachment-input` | `onFileInputChange onWindowDragEnter onWindowDragOver onWindowDragLeave onWindowDrop onPaste` |
| `agent/components/chat-composer` | `onInput onInputValue onKeydown onFormSubmit` |
| `agent/components/chat-knowledge-base-selector` | `onDocumentClick onEscape onFilesSelected` |
| `agent/components/chat-model-selector` | `onSearchInput onPanelKeydown onDocumentClick` |
| `agent/components/chat-skill-row` | `onTrigger` |
| `agent/components/chat-slash-commands` | `onKeydown` |
| `agent/components/chat-suggestion-dialog` | `onBackdropClick onBackdropKeydown onDocumentKeydown` |
| `files/components/at-file-composer` | `onValueChange onAtQuery onNavigate onPick onDismiss onPicked onRemove onPaste` |
| `gen-ui/components/genui-gantt` | `onScroll` |
| `gen-ui/components/genui-node` | `onText onNumber onSelect onSegmented onToggle onSwitch onRadio onLink` |
| `harness/board/harness-board-page` | `onAgentPick onWorkflowPick onMoved onMoveRejected` |
| `harness/chat/harness-rewind-confirm` | `onCancel onAccept onTab` |
| `harness/command-palette` | `onQuery onInputKeydown onDocumentKeydown` |
| `harness/graph/graph-canvas` | `onViewportKey onKey` |
| `harness/projects/harness-projects-page` | `onSearchValue onOverlayClick onDialogKey` |
| `harness/projects/harness-workspace-picker` | `onSearchValue onSelectValue` |
| `harness/recovery/harness-recovery-card` | `onResume onDismiss onResumeAll onDismissAll onAcknowledge` |
| `harness/studio/harness-agent-editor` | `onSubmit` |
| `harness/studio/harness-agent-library` | `onSearch` |
| `harness/workflow/harness-workflow-canvas` | `onRunEvent` |
| `harness/workspaces/harness-workspaces-page` | `onOverlayClick onDialogKeydown` |

Renaming a handler also changes every template and spec that binds it; public
`on*` methods may be called by consumers (`agent-chat`, `chat-composer`), so
check callers before renaming.

### No OnPush (20)

- `gen-ui/components/`: `genui-action-provenance`, `genui-block`,
  `genui-diagram`, `genui-echart`, `genui-fence`, `genui-gantt`, `genui-map`,
  `genui-mermaid`, `genui-node`, `genui-panel-dock`, `genui-plot`,
  `genui-scene3d`, `genui-schedule`, `genui-social-post`, `genui-svg`,
  `genui-visual` (16).
- `files/components/`: `at-file-composer`, `at-file-dock`, `at-file-picker`,
  `at-file-settings` (4).

Switching to OnPush can stop a view from updating where state is plain
(non-signal) and mutated in place; each switch needs its spec to prove the
re-render.

### No spec (13)

- `agent/components/`: `chat-markdown`, `chat-mic-button`, `chat-navigation`.
- `harness/chat/harness-at-file-picker`.
- `harness/right-panel/harness-right-panel-stub`.
- `harness/settings/harness-branding-asset-row`.
- `harness/workspaces/`: `harness-workspace-approval-selector`,
  `harness-workspace-chat`, `harness-workspace-inspector`,
  `harness-workspace-sidebar`, `harness-workspace-topbar`,
  `harness-workspaces-list/harness-workspaces-list`,
  `harness-workspaces-list/harness-workspaces-card`.

### No base directive and no `IDecafComponent` (12)

- `terminal/terminal`
- `harness/open-with/open-with-button`
- `harness/theme/theme-settings/theme-settings`
- `harness/right-panel/harness-right-panel`, `harness-right-panel-stub`
- `harness/settings/harness-branding-asset-row`
- `harness/workspaces/`: `harness-workspace-approval-selector`,
  `harness-workspace-chat`, `harness-workspace-inspector`,
  `harness-workspace-sidebar`, `harness-workspace-topbar`,
  `harness-workspace-topbar-host`.

### No README (5)

- `harness/workspaces/`: `harness-workspace-approval-selector`,
  `harness-workspace-inspector`, `harness-workspace-sidebar`,
  `harness-workspace-topbar`.
- `plugins/browser/src/ui/browser-panel`.

### Shared folder (2)

- `harness/workspaces/harness-workspaces-list/` holds both
  `harness-workspaces-list.component.ts` and
  `harness-workspaces-card.component.ts`.

### Counted as compliant through a fallback

- `agent/components/agent-sidebar`: README is `src/ui/agent/README.md`.
- `harness/settings/harness-branding-asset-row`: README is
  `src/ui/harness/settings/README.md` (it still fails spec and base).
- `harness/right-panel/harness-right-panel`: spec coverage comes from
  `src/frontend/src/app/plugins/terminal-panel.registration.spec.ts`.

## Hotspot

`src/ui/harness/workspaces` concentrates the debt: four components
(`approval-selector`, `inspector`, `sidebar`, `topbar`) fail base, README and
spec at once, and `harness-workspace-chat` fails base and spec.

## Method and limits

- Reproduce: `node workdocs/ai/reports/scripts/component-contract-audit.mjs "$PWD"`
  from the repository root.
- The checks are static (regex over the `.component.ts` and `.component.html`).
  `on*` counts only method declarations at class-member level, with comments
  stripped; calls such as `onCleanup(...)` and JSDoc examples are not counted.
  Flagged cases were confirmed by sampling, not by reading all 120 files.
- A spec is found beside the component or anywhere under `src`, `tests` or
  `plugins` by class name; a spec that names the class without exercising it
  still counts as present.
- Not checked (need reading, not regex): translated strings everywhere
  (i18n), WCAG 2.2 AA contract, colours only from tokens with `dark:` pairs,
  OOCSS/utility-only styling, `Dcf` naming and the `components/<name>/` layout
  preference (existing `<area>/<name>/` and flat entries are accepted by the
  skill).
