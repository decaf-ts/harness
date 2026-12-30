# Gen UI components used inside `src/ui/harness`

Date: 23-12-2026. Branch: `refactoring`. Static reading of the source; nothing was built or run.

Summary: 16 Gen UI components. 1 used directly, 15 reached indirectly (`GenuiMermaidComponent` is in both), 1 not used.

## 1. Where Gen UI lives

| Item | Fact |
|:--|:--|
| `@harness/gen-ui` | `src/ui/gen-ui/public-api.ts`, which re-exports `./index.ts` (`src/frontend/tsconfig.json:41`, `tsconfig.spec.json:14`) |
| Component source | `src/ui/gen-ui/components/*` (16 components) |
| `plugins/gen-ui/src/ui` | No Angular component: `index.ts`, `shell.ts`, `plugin.ts`, i18n |
| `angular-lib/gen-ui` | Built package (`package.json` points to `../fesm2022`); `node_modules/@decaf-ts/for-angular` links to `angular-lib` |
| `@decaf-ts/for-angular/gen-ui` | No import found in `src` or `plugins` |

Components (selector prefix `ngx-decaf-genui-`): `GenuiActionProvenanceComponent` (`action-provenance`), `GenuiBlockComponent` (`block`), `GenuiDiagramComponent` (`diagram`), `GenuiEchartComponent` (`echart`), `GenuiFenceComponent` (`fence`), `GenuiGanttComponent` (`gantt`), `GenuiMapComponent` (`map`), `GenuiMermaidComponent` (`mermaid`), `GenuiNodeComponent` (`node`), `GenuiPanelDockComponent` (`panel-dock`), `GenuiPlotComponent` (`plot`), `GenuiScene3dComponent` (`scene3d`), `GenuiScheduleComponent` (`schedule`), `GenuiSocialPostComponent` (`social-post`), `GenuiSvgComponent` (`svg`), `GenuiVisualComponent` (`visual`).

## 2. Direct

| Gen UI component | Harness component | `file:line` |
|:--|:--|:--|
| `GenuiMermaidComponent` (`ngx-decaf-genui-mermaid`) | `harness-file-preview` (Markdown code block with language `mermaid`) | `src/ui/harness/workspaces/harness-file-preview/harness-file-preview.component.html:107`; import and `imports`: `harness-file-preview.component.ts:50`, `:206` |

## 3. Indirect

Only one harness component is the entry: `harness-workspace-chat`. All paths below are relative to `src/ui/`.

Common chain:

| Hop | From, to | `file:line` |
|:--|:--|:--|
| A | `harness-workspace-chat` renders `ngx-decaf-chat-message` (`DcfChatMessageComponent`, `@harness/agent`) | `harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:76`; `.component.ts:47`, `:148` |
| B | chat message renders `ngx-decaf-genui-fence` when a text part holds a Gen UI fence | `agent/components/chat-message/chat-message.component.html:114` |
| C | fence renders `ngx-decaf-genui-block` | `gen-ui/components/genui-fence/genui-fence.component.html:10` |
| D | block renders `ngx-decaf-genui-node` | `gen-ui/components/genui-block/genui-block.component.html:23` |

`node.html` = `gen-ui/components/genui-node/genui-node.component.html`.

| Gen UI component (selector `ngx-decaf-genui-…`) | Chain | Last hop `file:line` |
|:--|:--|:--|
| `GenuiFenceComponent` (`fence`) | A, B | `chat-message.component.html:114` |
| `GenuiBlockComponent` (`block`) | A, B, C | `genui-fence.component.html:10` |
| `GenuiActionProvenanceComponent` (`action-provenance`) | A, B, C, block | `genui-block.component.html:28` |
| `GenuiNodeComponent` (`node`) | A, B, C, D | `genui-block.component.html:23` |
| `GenuiSvgComponent` (`svg`) | A, B, C, D, node | `node.html:932` |
| `GenuiMermaidComponent` (`mermaid`) | A, B, C, D, node | `node.html:936` |
| `GenuiVisualComponent` (`visual`) | A, B, C, D, node | `node.html:940` |
| `GenuiPlotComponent` (`plot`) | A, B, C, D, node | `node.html:944` |
| `GenuiEchartComponent` (`echart`) | A, B, C, D, node | `node.html:948` |
| `GenuiScene3dComponent` (`scene3d`) | A, B, C, D, node | `node.html:952` |
| `GenuiMapComponent` (`map`) | A, B, C, D, node | `node.html:956` |
| `GenuiScheduleComponent` (`schedule`) | A, B, C, D, node | `node.html:960` |
| `GenuiGanttComponent` (`gantt`) | A, B, C, D, node | `node.html:964` |
| `GenuiSocialPostComponent` (`social-post`) | A, B, C, D, node | `node.html:968`, `:972` |
| `GenuiDiagramComponent` (`diagram`) | A, B, C, D, node | `node.html:976` |

The chat message has a second `ngx-decaf-genui-block` (`chat-message.component.html:191`, tool presentation spec). It sits in the `@else` of `groupTools()` (`:144`), and the harness passes `[groupTools]="true"`, so the harness does not reach it.

## 4. Not components

| Symbol | `file:line` |
|:--|:--|
| `GenuiActionEvents` (service) | `src/ui/harness/workspaces/workspace.service.ts:17`, `:237` |
| `GenuiActionNotification` (type) | `src/ui/harness/workspaces/workspace.service.ts:20`, `:690` |
| Comment naming the Gen UI palette | `src/ui/harness/styles/variables.css:112-113` |

No spec file under `src/ui/harness` mentions Gen UI.

## 5. Not used

| Component | Evidence |
|:--|:--|
| `GenuiPanelDockComponent` (`ngx-decaf-genui-panel-dock`) | Class and selector searched in `src` and `plugins`: only its own folder, `index.ts:39`, `genui.module.ts` and Gen UI specs. `GenuiModule` is imported nowhere else. |

## 6. Not verified

- Runtime behaviour: which node types a real conversation produces was not exercised.
- Creation by tag at runtime: every Gen UI component is `@Dynamic()`, so a tag built from data could render one. No such tag was found in `src/ui/harness`.
- Plugin components mounted through `ngComponentOutlet` (bottom panel, chat seats, top bar, right panel): no Gen UI selector or component class was found in `plugins/*/src/ui`; each mounted component was not traced one by one.
- Library chains: the built `for-angular`, `kanban` and `terminal` bundles hold no `genui` text; their typings were not opened.

STATUS: DONE
