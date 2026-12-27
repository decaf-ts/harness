# SPEC: Settings > Agents, drawing to implement

Drawing: `agents.html` (real size, light and dark) and one PNG per state, `NN-name.png` and `NN-name-escuro.png`. Pictures of today: `now/`.
Where the text and the picture differ, this file wins. Paths are relative to the repository; `agents/` means `plugins/agents/src/ui/`, `core/` means `plugins/core/src/ui/`.

## 1. Reference map

| | |
|:--|:--|
| Analog | Settings > Providers with a provider chosen (`now/sis-providers-sel.png`): `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts`, `components/pane`, `components/list`. Its pane has **no card inside the frame**: label over field, fields at the full width of the pane, small muted headings, rows with a line below. Everything here follows that |
| Empty page | Settings > Commands (`now/sis-commands.png`) |
| Row with button or switch | `ngx-decaf-harness-settings-item` with `harnessSettingsRowTheme` (`core/components/settings/item/theme.ts`) |
| Card of rows | `ngx-decaf-harness-settings-group` / `-card` (tab Limits, team run) |
| Window | `ngx-decaf-harness-modal` (`core/components/harness-modal`): `default` 512, `large` 672, `xlarge` 896 px |
| Others | `ngx-decaf-harness-settings-empty`, `-rows`, `-delete-dialog`; `ngx-decaf-harness-menu`; `ngx-decaf-harness-git-artifact-diff`; `ngx-decaf-harness-approval-question`; library `input`, `select`, `text-area`, `label`, `button`, `alert`, `checkbox`, `card-title` |
| Rules | skills `harness-settings`, `harness-ui-components`, `decaf-angular-styling`; `plan.md`, "Screens" and "Accessibility" |

No new component is needed. No new colour, font, radius or shadow. Classes go in each `theme.ts`, tokens only.

## 2. Common measures

Window 1440, side menu 240, content 900 wide (x 390 to 1290). All in px at the 14 px base; write rem or Tailwind steps.

| Part | Value |
|:--|:--|
| Frame | as today: padding 12, radius 8, `harnessSettingsCardSurfaceClass`, 4 columns, divider |
| List column | 201 wide (x 403 to 604) |
| Pane | 649 wide (x 628 to 1277). **Header, fields, headings, rows, graph and buttons share both edges** |
| Two fields side by side | `grid grid-cols-1 gap-4 sm:grid-cols-2`: 316 each, second column at x 961 in every section |
| Field | label 14/20 medium, 6 gap, control 36 high, 6 gap, help 12/16 muted. An error goes between the control and the help |
| Between fields | 16 |
| Section | 24 above; heading 14/20 medium muted, 12 below. Not uppercase |
| Row | text left, control right at its own size, padding 12 0, line below, none after the last row of a section; a row followed by fields keeps it (Memória). `harnessSettingsRowTheme` always draws `border-b`: give the last one a theme with `border-b-0`. Item theme: `harnessSettingsRowTheme` with `px-0 py-3` in place of `px-6 py-4`. It stays on one line at 390 too: use `grid-cols-[minmax(0,1fr)_auto]` at every width |
| Buttons | `size="small"` (28). Only "Adicionar", beside two fields, uses the default size (36), so that it lines up with them |
| Breakpoint | the 640 px one the layout already uses. Below it: one column, no divider, 24 between list and pane |

**What scrolls.** The page scrolls. The list column stays in view: host `sticky top-3 self-start`, its rows in a box `max-h-[calc(100dvh-8rem)] overflow-y-auto` under the fixed search (40 agents). Tried on the live page: with the page 700 px down the list stays at y 12. Below 640: not sticky, `max-h-64`.

**Focus.** As the kit: `focus-visible` outline in `--dcf-harness-color-brand-primary` on buttons, rows and nodes; the border and ring of the library on fields. Order of Tab: tabs, title buttons, search, list (one stop, arrows move), pane header, fields from top to bottom.

## 3. Tab Agents

### 3.1 List (`agents/components/list`), pictures 01, 02, 03

- Row: 50 high, padding 6 8, gap 8; initials 32; then two lines: **name** (14 medium, truncated, `title` with the full name) and **state** (12, muted) with a dot of 8 before it. Dot classes: the ones of the Providers list (`harnessProvidersListTheme.dot`): grey draft, orange changes, green published. The text is always there.
- State texts: `Rascunho`, `Mudanças a publicar`, `Versão 3`. The badge goes away: name, role and badge do not fit in 201 px.
- The role leaves the list. It stays as a field, and the search keeps matching it if it does today.
- Department heading: 12/16 medium muted, as the user typed it (remove `uppercase`).
- **Cause of the badge over the form**: the host of `ngx-decaf-button` is a flex box of 201 px, and the plain `div` of the library inside it has an automatic minimum width, so it grows to the text (measured: 280, 252 and 671 px). Put `class="block! w-full"` on the `ngx-decaf-button` host; the `!` is needed because the component sets `display` on its own host. Tried on the live page: every row measures 201. `expand="block"` was tried too and changes nothing (it is still flex).

### 3.2 Pane (`agents/components/pane`), picture 01

Remove the five `ngx-decaf-harness-settings-card`. The body is one column. In this order:

1. **Header** (`top`): initials 36, name 16/24 semibold truncated, state sentence 12 muted; buttons `Publicar` (outline, disabled when published), `Testar` (outline), menu `...`. While saving, the state sentence is replaced by `Salvando…` (same `role="status"`), so the header does not move.
2. **Notices**, right under the header, 12 above: save error with `Tentar novamente` (`ngx-decaf-alert`), action error, and the approval question (PIN or credential). Today the first two are at the foot of a page of 1,860 px, out of sight.
3. **Instructions**: label `Instruções *`, `ngx-decaf-text-area` `[rows]="18"`, full width (649 x 382), dragged taller by its handle, scrolls inside when longer. Help under it. Then two rows: `Notas e handoff` (`Editar`), `Instruções do projeto` (switch). Both add text to the same prompt.
4. **Modelo**: `Provedor` | `Modelo`; `Esforço de raciocínio` | `Limite de saída (tokens)`; row `Se o modelo falhar` (`Escolher`). `agents-route` keeps its component: gap 16 (`gap-4`) and two equal columns, so it lines up with the pair below.
5. **O que pode usar**: rows `Ferramentas`, `Habilidades`, `Memória` (switch); then `Modo de aprovação` | `Estilo de resposta`. The group "Comportamento" had one field and goes away.
6. **Identidade**: `Nome *` | `Departamento`; `Função` full width; `Descrição` full width, text area of 2 rows (today a one-line field in a 175 px box; the window that creates already uses a text area).

The order departs from `plan.md` (identity first): the owner said the text is the centre, and the header already shows the name.

- **Dead space at the end**: the five closed windows are children of the `flex flex-col gap-6` body: 5 x 24 = 120 px. Put them outside that element. Measured on the live page: frame 1,860 to 1,740.
- `footer` of `AgentsDetailModel` (`part: "status"`) goes away with point 2.
- Selects whose empty choice is an option of the list (`Provedor`, `Esforço`, `Modo de aprovação`, `Estilo de resposta`, the tools mode): `[disableClear]="true"`. The X says the same as the first option.
- **Menu**: right edge on the right edge of its button, 4 below. Today it runs to the edge of the window: see section 10.

### 3.3 States

| State | Picture | What is drawn |
|:--|:--|:--|
| Changes to publish, menu open | 02 | `Publicar` enabled; menu: `Versões`, line, `Excluir` |
| Default model | 02 | `Provedor` = `Padrão (openai/gpt-5)`; `Modelo` disabled = `Definido pelo padrão` |
| Provider or model that no longer exists | - | stays selected, `{name} (não existe mais)`, as today |
| No provider | 03 | sentence and link in place of the pair; effort and limit follow |
| Refused value | 03 | red border, message under the field, what was typed stays |
| Save failed | 03 | notice under the header |
| Long name | 03 | truncated in list and header; whole in the field and in `title` |
| Loading | - | the spinner of today, centred in the full-width frame |
| No agent | 04 | one card, 900 wide: `settings-empty` with icon `robot`, title, text. **No button inside**: the one of the title line is enough |
| List not loaded | 05 | alert at the full width of the frame, with `Tentar novamente` |
| Search with no result | - | `Nenhum agente corresponde à busca.` under the search, 14 muted, left, in the list column; the pane keeps the chosen agent |

**Empty, loading and failure use the whole frame.** The layout is static, so collapse it from the class map, as `harnessSettingsListActionClass` does with `has()`. In `theme.layout` of `main`: when the grid has `[data-testid=agents-empty]`, `agents-loading` or `agents-load-error` **and no row**, the first child takes `w-full!` and the others `hidden!`. Tried on the live page: the empty state measures 874 of 900. The tab Teams does the same with its own ids: `hierarchy-empty` (exists), `hierarchy-loading` and `hierarchy-load-error` (new).

### 3.4 At 1024 and 390, pictures 19 and 20

1024: same as 1440; the menu is behind the top bar. 390: title, then button (as every settings page today); list in a box of 256; pane under it. The buttons of the header go to a second line, right aligned: name and state take the whole first line (today the state breaks in five lines).

## 4. Windows of the agent

Common: header, body with 16 between fields, footer with the secondary button left and **the main one last, at the right**. Escape and X behave as today, with the discard question. Focus starts in the first field and returns to the button that opened it.

| Window | Picture | Size | Change |
|:--|:--|:--|:--|
| New agent | 06 | `default` | gaps of 16; placeholder in `Função`. After `Criar`, select the agent and put the focus in **Instruções** |
| If the model fails | 07 | `default` | heading of each reserve muted, 8 above its pair; short placeholder `Escolha o provedor` (today cut) |
| Notes and handoff | 08 | `large` | help under each field; two text areas of 8 rows |
| Tools | 09 | `large` | see below |
| Skills | 10 | `large` | same as tools; the hint takes the place of the mode |
| Versions | 11 | `xlarge` | see below |
| Test | 12 | `large` | title with the agent; cost as a sentence, not a box; answer under the label `Resposta`; `Fechar`, then `Testar` (after an answer, `Testar de novo`) |
| Delete | - | core dialog | as today |

**Tools and skills** (`agents/components/picker`): one line with two equal columns, mode and search. Rows: name, description of two lines at most (`line-clamp-2`), tick at the right edge (`harnessSettingsRowTheme`, `px-0 py-3`); today the ticks float in the middle, at 70%. The list has a fixed height, `h-[min(30rem,55vh)]`, so the window does not jump while one searches. Number of ticked at the left of the footer. With the mode `Todas as ferramentas` there is nothing to tick: do not draw the list nor the search, write `O agente pode usar todas as ferramentas, também as que forem instaladas depois.` and keep the ticks in memory while the window is open. Loading and no result: centred in the box of the list.

**Versions** (`agents/components/versions`): body in two columns, 240 and the rest, gap 16, height `min(30rem,55vh)`; each column scrolls alone. Row: `Versão 3` over the date and time without seconds, `Em uso` as text at the right; use `[unstyled]="true"` and `class="block! w-full"` on the host (today a button 28 high cuts two lines). Difference: the core component, unchanged. Footer: `Fechar` (outline), `Restaurar versão 2` (primary, disabled on the version equal to the screen). Below 640: list (`max-h-40`), then difference.

## 5. Tab Teams, pictures 13, 14, 15, 21

Same skeleton as Agents, by the layout contract, in `AgentsTeamLayoutModel.ts`: `top` = heading model with `left` the title `Times`, `main` the outline button `Executar sem time` (opens `/studio/team-run` with no team, the only way to it today), `right` the primary `Novo time`; `main` = framed body of 4 columns with the team list (`left`) and the team (`main`); `bottom` = the window. The list and the pane read one state: move the signals of `tree.component.ts` to a service `providedIn: "root"`, as `DcfHarnessAgentsService`.

- **List**: search, rows of two lines: name, `{n} agentes`. Same class map and same host class as 3.1, no initials.
- **Header**: name, `5 de 32 agentes, em 3 níveis`; `Executar` (outline, to `/studio/team-run?team=`), menu `...` with `Excluir time`.
- **Quem chama quem**: **one** graph, the editable one, at the whole width of the pane. The second graph ("Árvore resolvida") drew the same tree and goes away. Constants of `agents/helpers/tree.ts`: `NODE_WIDTH` 176, `NODE_HEIGHT` 56, `COLUMN_PITCH` 212, `ROW_PITCH` 72, `PAD` 16, `MIN_HEIGHT` 0: three levels take 632 px and fit. Beyond that the box scrolls sideways; height up to `32rem`, then scrolls. After selecting, scroll the node into view.
- **Node**: line 1 the name in this team; line 2 the model, or `Principal, {model}` for the root, or `Com instruções do time` when it has them. No uppercase badge.
- **Add**: `Agente` | `Chamado por` | `Adicionar`: `grid-cols-[1fr_1fr_auto] gap-4 items-end`. `Chamado por` follows the chosen node.
- **Chosen agent**: under the graph, not beside it (today `xl:` looks at the window, not at the 584 px of the column, and cuts the graph after the root). Name, `Agente escolhido, no nível 2`; buttons up, down (`ngx-decaf-icon` `arrow-up`, `arrow-down`, with names), `Remover`; none of the three for the root. Facts from `resolveHierarchy`, matched by `nodeId` = `id` of the node (compared on the demo server: equal): provider, model, tools. A fact with no value is not drawn. Then `Nome neste time`, `Instruções neste time` (4 rows), `Salvar`, always open: the button "Instruções" that opened them goes away.
- The tree is resolved again after each change, so `Atualizar` goes away. If it fails: its message under the graph with `Tentar novamente`.
- **Dados do time**: `Nome *` | `Agente principal *`; `Descrição`; `Níveis de delegação` | `Máximo de agentes`; `Alterações não salvas` and `Salvar` at the right.
- Success goes to `role="status"` for screen readers and to the state of the buttons, not to a green line on top that pushes the page. Errors and refused changes (`issues`): `ngx-decaf-alert` under the header, one message per line; the `code` goes to `data-issue-code` only.
- **New team** is a window (15), `default`, not a form in the pane. No agents at all: the window says `Crie um agente primeiro.` and `Criar` is disabled.
- 390 (21): graph scrolls sideways; the add button goes under the fields, at the right.

**Kept as it is**: a team is saved by its button and asks before discarding, while an agent saves by itself. The server refuses a team that does not close (root, levels), so single-field saving is another task.

## 6. Tab Limits, picture 18

The layout is right and stays. Changes: texts (section 7) and no `*`: every field always has a value. If the asterisk comes from the `@required()` of the model, keep the rule and hide the mark through the props of the field.

## 7. Team run, `/studio/team-run`, pictures 16 and 17

Width 1072 (x 304 to 1376); remove `p-4` of the component.

- **One title.** `TeamRunPageModel` drops `top`; the component draws the line: `ngx-decaf-card-title` level 1 with, under it, the name of the team or the sentence of what the page does; at the right the outline button `Voltar aos times`, which opens the tab Teams (if the tabs take no address today, it opens `/settings/agents` with the label `Voltar aos agentes`).
- **Request**, one card, padding 24: `Agente principal` | `Workspace` (alone, the first keeps its column); `Pedido` at full width, 3 rows; last line with state and tokens at the left, `Parar` (only while running) and `Executar` at the right. Today the grid has three columns and four children: with a workspace, the request falls in the narrow one (`now/run-ws.png`).
- **Approvals**: title over a card, one row each, `Abrir conversa`.
- **Body**, only after a run started: `288px 1fr`, gap 24 (one column below 1024). Left, title `Agentes`: rows as the list (initials, name, state with dot, same host class), 16 more per level. Right, title `Conversa de {name}`: messages divided by a line, who spoke in 12 muted, tool input in a code box; scrolls inside at `32rem`.
- Before the first run: one card with `settings-empty`. No empty tree and conversation, no `Inativo`, no `Sem ligação`.
- The stream is mentioned only when it fails during a run: `A conexão caiu. Reconectando…`. Budget exceeded and warnings: `ngx-decaf-alert` (warning) under the request. Error: same, danger. The id of the agent and the depth leave the rows.

## 8. Every field and action of today, and its place

| Today | Now |
|:--|:--|
| name, role, department, description | Identidade |
| provider, model, effort, output limit, reserves, no provider, missing model | Modelo |
| persona | Instruções, first |
| notes, handoff | row under Instruções, window 08 |
| project instructions | row under Instruções |
| tools, skills, memory, approval mode, reply style | O que pode usar |
| publish, test, versions, delete, PIN or credential | header, menu, notice under the header |
| saving, save error and retry, action error, field errors | header sentence; notice; under the field |
| search, departments, state | list |
| team: name, description, root, levels, maximum, save, discard question | Dados do time; end of the pane |
| add under, child agent | Quem chama quem |
| node: label, instructions, up, down, remove, agent, depth, model, provider, tools | Chosen agent |
| team: new, delete, run, issues | title line and window; menu; header; notice |
| link "Execução em equipa" with no team | `Executar sem time` |
| link "Agentes" inside the tab | gone: the tab is beside it |
| "Atualizar", second graph | gone: resolved after each change |
| run: main agent, workspace, request, run, stop, PIN, approvals, tokens, budget, warnings, error, tree, conversation, stream state | section 7 |

## 9. Texts

One word for each thing. **pt**: time (never equipa, hierarquia), agente (never nó, lugar, subagente), agente principal (never raiz, orquestrador), níveis (never profundidade), instruções (never persona), provedor (never fornecedor). **en**: team, agent, main agent, levels, instructions, provider. All of `agents.tree.*` and `agents.run.*` in pt is European Portuguese: write it again in Brazilian (`salvar`, `excluir`, `aba`, `você`; not `guardar`, `eliminar`, `separador`, `ligação`). Remove the keys no template uses.

| Key | pt | en |
|:--|:--|:--|
| `agents.tabs.team`, title | Times | Teams |
| `agents.emptyHint` | Um agente tem instruções, um modelo e as ferramentas que pode usar. | An agent has instructions, a model and the tools it may use. |
| `agents.loadError` (new) | Não foi possível carregar os agentes: {reason} | The agents could not be loaded: {reason} |
| `agents.saveError` (new) | Não foi possível salvar: {reason} O que você digitou continua na tela. | It could not be saved: {reason} What you typed is still on the screen. |
| `agents.field.persona` | Instruções | Instructions |
| `agents.field.personaHelp` | O texto que o agente recebe em cada execução, em Markdown. | The text the agent receives in every run, in Markdown. |
| `agents.field.projectInstructionsHelp` | Acrescenta os arquivos de instrução da pasta da conversa. | Adds the instruction files of the folder of the conversation. |
| `agents.field.descriptionHelp` | Outros agentes leem este texto para decidir quando chamar este. | Other agents read this text to decide when to call this one. |
| `agents.field.departmentHelp` (new) | Agrupa os agentes na lista. | Groups the agents in the list. |
| `agents.field.rolePlaceholder` (new) | Por exemplo, revisa código | For example, reviews code |
| `agents.field.useMemory` | Memória | Memory |
| `agents.field.useMemoryHelp` | Acrescenta o que foi guardado para este agente e oferece as ferramentas de memória. | Adds what was kept for this agent and offers the memory tools. |
| `agents.field.replyStyleHelp` | Conversacional mantém as respostas curtas. | Conversational keeps answers short. |
| `agents.field.memoryHelp` | Fatos que o agente deve lembrar. Entram depois das instruções. | Facts the agent must remember. They go after the instructions. |
| `agents.field.handoffHelp` | O que o agente deve devolver ao terminar. Entra depois das notas. | What the agent must give back at the end. It goes after the notes. |
| `agents.model.default` | Padrão ({model}) | Default ({model}) |
| `agents.model.defaultNone` | Padrão da aplicação | Default of the application |
| `agents.model.byDefault` (new) | Definido pelo padrão | Set by the default |
| `agents.model.providerFirst` | Escolha o provedor | Choose the provider |
| `agents.model.maxTokensHelp` | Vazio usa o limite do servidor. | Empty uses the limit of the server. |
| `agents.model.noProvider` | Nenhum provedor está configurado, então este agente não roda. | No provider is configured, so this agent does not run. |
| `agents.model.configure` | Abrir Configurações > Provedores | Open Settings > Providers |
| `agents.reserves.hint` | Estes modelos são tentados nesta ordem quando o principal falha. Se os dois ficarem vazios, nenhum outro é tentado. | These models are tried in this order when the main one fails. If both are empty, no other is tried. |
| `agents.use.toolsExceptCount` | Todas, exceto {n} | All, except {n} |
| `agents.tools.all` / `except` / `only` | Todas as ferramentas / Todas, exceto as marcadas / Somente as marcadas | Every tool / All, except the ticked / Only the ticked |
| `agents.tools.allHint` (new) | O agente pode usar todas as ferramentas, também as que forem instaladas depois. | The agent may use every tool, also those installed later. |
| `agents.picker.searchTools` / `searchSkills` (new) | Buscar ferramentas / Buscar habilidades | Search tools / Search skills |
| `agents.picker.skillsHint` | Nenhuma marcada: pode usar todas. | None ticked: it may use all. |
| `agents.picker.count` (new) | {n} marcadas | {n} ticked |
| `agents.versions.hint` (new) | Compara a versão escolhida com o que está na tela. | Compares the chosen version with what is on the screen. |
| `agents.versions.restore` | Restaurar versão {n} | Restore version {n} |
| `agents.bench.title` | Testar {name} | Test {name} |
| `agents.bench.cost` | O teste chama o modelo e tem custo. O agente não usa ferramentas nele. | The test calls the model and has a cost. The agent uses no tools in it. |
| `agents.bench.answer` (new) | Resposta | Answer |
| `agents.bench.run` / `again` (new) | Testar / Testar de novo | Test / Test again |
| `agents.bench.meta` | {model}, pelo {provider}. {tokens} tokens, {cost} {currency}. | {model}, by {provider}. {tokens} tokens, {cost} {currency}. |
| `agents.tree.action.new` / window | Novo time | New team |
| `agents.tree.action.runAlone` (new) | Executar sem time | Run without a team |
| `agents.tree.action.delete` | Excluir time | Delete team |
| `agents.tree.search` (new) | Buscar times | Search teams |
| `agents.tree.empty.title` / `text` | Nenhum time ainda / Um time tem um agente principal e os agentes que ele pode chamar. | No teams yet / A team has a main agent and the agents it may call. |
| `agents.tree.summary` (new) | {n} de {max} agentes, em {levels} níveis | {n} of {max} agents, in {levels} levels |
| `agents.tree.tree.title` | Quem chama quem | Who calls whom |
| `agents.tree.add.agent` / `parent` / `button` | Agente / Chamado por / Adicionar | Agent / Called by / Add |
| `agents.tree.node.level` (new) | Agente escolhido, no nível {n} | Chosen agent, on level {n} |
| `agents.tree.node.root` / `ownText` (new) | Principal / Com instruções do time | Main / With team instructions |
| `agents.tree.field.label` | Nome neste time | Name in this team |
| `agents.tree.field.instructions` + help | Instruções neste time / Entram depois das instruções do agente quando este time roda. | Instructions in this team / They go after the instructions of the agent when this team runs. |
| `agents.tree.field.root` + help | Agente principal / Recebe o pedido e chama os outros. | Main agent / Receives the request and calls the others. |
| `agents.tree.field.maxDepth` / `maxNodes` | Níveis de delegação / Máximo de agentes | Levels of delegation / Most agents |
| `agents.tree.data` (new) | Dados do time | Team details |
| `agents.tree.metadata.unsaved` | Alterações não salvas | Changes not saved |
| `agents.tree.remove.title` / `text` | Remover agente do time / Os agentes que ele chama também saem do time. Os agentes não são excluídos. | Remove agent from the team / The agents it calls leave the team too. The agents are not deleted. |
| `agents.settings.maxDepth` | Níveis de delegação / Quantos níveis abaixo do agente principal podem ser chamados. | Levels of delegation / How many levels under the main agent may be called. |
| `agents.settings.maxChildren` | Chamadas por agente / Quantos agentes cada agente pode chamar. | Calls per agent / How many agents each agent may call. |
| `agents.settings.maxSteps` (help) | Quantos turnos cada agente pode dar. | How many turns each agent may take. |
| `agents.settings.maxTokens` (help) | Total de tokens que uma execução pode gastar. | Tokens one run may spend in total. |
| `agents.settings.maxOutputTokens` | Limite de saída (tokens) / Tokens de uma resposta quando o agente não define o seu. | Output limit (tokens) / Tokens of one answer when the agent sets none. |
| `agents.settings.testCalls` | Testes por minuto / Quantos testes de um agente cabem em um minuto. | Tests each minute / How many tests of one agent fit in a minute. |
| `agents.settings.testSpend` (help) | Quanto os testes de um agente podem custar em um minuto, na moeda do provedor. | What the tests of one agent may cost in a minute, in the currency of the provider. |
| `agents.run.title` / `subtitle` | Execução de time / Faça um pedido ao agente principal; ele chama os outros agentes do time. | Team run / Make a request to the main agent; it calls the other agents of the team. |
| `agents.run.back` | Voltar aos times | Back to teams |
| `agents.run.empty.title` / `text` (new) | Nenhuma execução ainda / Escreva o pedido e clique em Executar. Os agentes chamados e a conversa de cada um aparecem aqui. | No run yet / Write the request and click Run. The agents called and the conversation of each show here. |
| `agents.run.approvals.title` | Esperando aprovação | Waiting for approval |
| `agents.run.conversation.of` (new) | Conversa de {name} | Conversation of {name} |
| `agents.run.usage.line` (new) | {input} tokens de entrada e {output} de saída | {input} tokens in and {output} out |
| `agents.run.stream.lost` (new) | A conexão caiu. Reconectando… | The connection dropped. Reconnecting… |

Numbers and dates follow the language (`12.400`). The library button writes each word with a capital ("Novo Agente"): the drawing copies it, the text stays as above.

## 10. Faults found

The six of the request: (1) `now/list-1024-b.png`; (2) `now/list-1440.png`; (3) `now/team-list.png`; (4) `now/empty-1440.png`; (5) `now/arq-1440.png`; (6) root cause in 3.2.

| # | Fault | Picture |
|:--|:--|:--|
| 7 | The long name and role run 470 px under the form, and off the screen at 390; the row under the form cannot be clicked there | `list-1440`, `list-390-b` |
| 8 | "Mudanças a publicar" leaves 5 letters of the name | `arq-1440` |
| 9 | The `...` menu runs to the edge of the window, 163 px out of its card | `w-menu` |
| 10 | Cards inside the card: three left edges (628, 653, 1077) | `list-1440` |
| 11 | "Escolher" and "Editar" start at x 1077, the switches end at 1252: no common edge | `model-1440` |
| 12 | No line between the provider pair and the effort; "Padrão da aplicação (openai/gpt…" cut | `model-1440` |
| 13 | Saving and its error are drawn at the foot of 1,860 px | code, `part === "status"` |
| 14 | Header at 390: the state in five lines | `list-390` |
| 15 | List not loaded: raw "Failed to fetch" in the narrow column, half the frame empty | `load-error-1440` |
| 16 | Tools: ticks at 70% of the row; ticks active although "Todas as ferramentas" is chosen; X that clears a required choice | `w-tools` |
| 17 | Versions: row 28 high cuts the date and "Em Uso"; difference in 300 px | `w-versions` |
| 18 | Test: main button at the left of "Fechar", the opposite of the other windows; Versions has "Fechar" as the main one | `w-bench`, `w-versions` |
| 19 | Teams: the graph shows only the root of four agents, because the detail stands beside it | `team-y600` |
| 20 | Teams: the same tree and the same hint twice; "Arquiteto ·" with nothing after; empty "Modelo" row | `team-y1200` |
| 21 | Team row cut, and the name of the user's team changed to "Time De Entrega" | `team-1` |
| 22 | Teams: content 16 px inside the edges of the tabs; "Adicionar" 8 px lower than its fields | `team-1` |
| 23 | "Substituição de instruções" is false: the server **adds** the text (`AgentProfileService.runtimeOf`) | code |
| 24 | Team run: two titles, at x 304 and 320 | `run-1440` |
| 25 | Team run: fields that do not line up; with a workspace, the request goes to the narrowest column and the buttons to another line | `run-ws` |
| 26 | Team run: delegation rows overlap and leave the card; ids of agents on the screen | `run-live` |
| 27 | "Persona", "Handoff:", "Memory:", "nós", "Inativo", "Sem ligação": internal words | `w-notes`, `run-1440` |

**Outside this screen (kit and shell): not to be fixed here, one ticket each.**

- Menu of core: with a trigger on the right half it uses `right-0`, but the panel is `position: fixed` in the live page, so `right: 0` is the edge of the window. Also in Providers.
- Providers list: same growth of the `div` inside `ngx-decaf-button`; the row does not follow its column (cause in 3.1); its empty state has the same empty half.
- Only the weights 300, 400 and 500 of Montserrat are shipped: every title (600, 700) is a false bold, smeared.
- Title line: at 390 each button takes a line of its own; at 1440 the button is 4 px lower than the title.
- Disabled fields at half opacity are under 4.5:1.
- The side menu says "Fornecedores" and "Controlo remoto"; the pages say "Provedores". The drawing shows the Brazilian words.

## 11. Acceptance

At 1440, 1024 and 390, light and dark, with four agents, one with a name of 68 letters:

1. No row of a list is wider than its column; nothing of the list crosses the divider.
2. In the pane, the left edges of header, label, text area, headings and rows are equal, and so are the right edges of text area, buttons and switches (1 px).
3. The text area of the instructions is as wide as the pane and at least 360 high.
4. The frame ends 12 px after the last help text.
5. With no agent there is one "Novo agente" on the page, and one card 900 wide.
6. The menu is inside the frame (depends on the ticket of the menu of core).
7. `document.scrollingElement` has no sideways scroll at 390.
8. The structure tests of `AGENTS.md` pass, and the specs follow what moved.

The drawing was measured the same way by script: 42 frames, 3,142 texts, no overlap, nothing out of its parent, lowest contrast 4.76:1 (disabled controls left out). Not checked: the keyboard and a screen reader, which need the real page; `disableClear` on the live select.
