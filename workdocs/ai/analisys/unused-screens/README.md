# Telas e peças não desenhadas (`undrawn`)

Relatório das peças das pastas `undrawn` que nenhuma rota, slot ou modelo desenha hoje. As pastas são:

- `plugins/core/src/ui/undrawn`
- `plugins/files/src/ui/undrawn`
- `plugins/workspaces/src/ui/undrawn`

Nada aqui é prova por si só: cada afirmação abaixo foi conferida no código desta árvore (importações, rotas, chamadas de API e textos). Onde não foi possível confirmar, está escrito "não confirmado".

## Tabela geral

| Nome | Plugin | Linhas (código / total) | O que substitui hoje | Situação |
| --- | --- | --- | --- | --- |
| `harness-breadcrumb` | core | 221 / 650 | nada ainda | mantido: sem substituto em uso; excluir quando houver trilha em uso ou o proprietário dispensar o breadcrumb |
| `harness-command-palette` | core | 547 / 1326 | nada ainda | mantido: sem substituto em uso; excluir quando o proprietário dispensar a paleta ou uma implementação em uso a substituir |
| `harness-decisions` | core | 456 / 1221 | `plugins/chat/src/ui/components/chat/chat.component.html` (`ngx-decaf-terminal-question`) | mantido: referência para os times de agentes; excluir quando o chat usar um cartão equivalente ou o proprietário dispensar |
| `harness-path-input` | core | 1044 / 2230 | `plugins/workspaces/src/ui/components/folder-browser` (lista de pastas do servidor) | mantido: referência do campo de pasta em construção; excluir quando esse campo entrar em uso ou o proprietário dispensar |
| `harness-rail` | core | 232 / 639 | menu lateral da biblioteca no root shell (`src/frontend/src/app/components/shell/root-shell.component.html`) | mantido: o menu em uso não tem badge por item confirmado; excluir quando o menu lateral cobrir badge e estado ativo |
| `harness-rewind-confirm` | core | 401 / 1074 | `plugins/chat/src/ui/components/rewind-dialog` | apagado: 1cb89e863 (recuperável com `git show`) |
| `harness-scoped-credentials` | core | 894 / 2138 | nada ainda | mantido: não há a mesma tela em uso; excluir quando as telas de projeto/workspace que a importam saírem ou quando uma tela em uso cobrir o contrato |
| `harness-scoped-integrations` | core | 982 / 2009 | nada ainda | mantido: não há a mesma tela em uso; excluir quando as telas que a importam saírem ou quando uma tela em uso cobrir o contrato |
| `harness-shell` | core | 328 / 1012 | `src/frontend/src/app/components/shell/root-shell.component.html` + `ngx-decaf-shell` da biblioteca | apagado: a0c20984f (recuperável com `git show`) |
| `run-graph-mini` | core | 303 / 798 | nada ainda | mantido: referência para os times de agentes (junto com `graph-layout.ts`); excluir quando houver miniatura em uso ou o proprietário dispensar |
| `session-activities` | core | 620 / 1720 | nada ainda | mantido: referência para os times de agentes; excluir quando o painel de sessão desenhar as atividades ou o proprietário dispensar |
| `at-file-composer` | files | 411 / 1044 | `plugins/chat/src/ui/components/composer` + `plugins/chat/src/ui/services/at-file.controller.ts` (parcial) | mantido: referência do plugin de arquivos no composer; excluir quando o composer do chat cobrir o dock de menções e a proteção de colagem |
| `at-file-dock` | files | 174 / 521 | nada ainda | mantido: sem substituto em uso e usado pelo `at-file-composer`; excluir junto com ele |
| `at-file-picker` | files | 275 / 727 | `plugins/chat/src/ui/components/at-file-picker` | mantido: o picker do chat está em uso, mas o `at-file-composer` mantido usa esta peça; excluir junto com ele, migrando o composer |
| `at-file-settings` | files | 550 / 1162 | `plugins/files/src/ui/helpers/settings-section.ts` + `plugins/files/src/shared/settings-form.ts` | apagado: 75c692962 (recuperável com `git show`) |
| `harness-workspace-session` | workspaces | 929 / 1573 | página Workspace (`src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`) (parcial) | mantido: a página em uso não cobre Run graph, Checks nem o inspetor de transcrição; excluir quando essas partes entrarem em uso ou o proprietário dispensar |
| `harness-workspaces-page` | workspaces | 1362 / 3037 | página Home (`src/frontend/src/app/pages/home/HomePageModel.ts`) + menu lateral (parcial) | mantido: a Home cobre lista e diálogo; faltam árvore/prévia, projetos, credenciais/integrações e sessões com arquivamento |

"Linhas (código / total)": código são os arquivos `.ts`, `.html`, `.scss` e `theme.ts` da pasta, sem `*.spec.ts`, `*.stories.ts` e `README.md`; o total soma todos os arquivos da pasta, inclusive specs, stories e README.

Foram apagadas as peças com substituto em uso hoje: `harness-rewind-confirm` (`1cb89e863`), `harness-shell` (`a0c20984f`) e `at-file-settings` (`75c692962`), cada uma com specs, stories, exportações, textos e menções. As demais foram mantidas (ver a condição de exclusão na tabela e em cada seção). A pasta `src/ui/agent` também foi removida, nos commits `c9cabb572`..`0d1c9fd59` (a entrada e o alias `@harness/agent` saíram em `93c34fea1`), e substituída por `plugins/chat` (`@decaf-ts/harness-chat/ui`).

## Como usar este relatório e quando revisar

- Use a tabela para decidir o que apagar e o que guardar como referência. Cada seção abaixo diz o que a peça faz, como ela se parece hoje, o que já a substitui, o que vale aproveitar e quem ainda depende dela.
- As sugestões são: **excluir agora** (há substituto em uso hoje que cobre o que a peça faz), **excluir quando &lt;condição&gt;** e **guardar** (ainda não há substituto em uso ou a peça serve de referência para algo em construção).
- Revise quando uma das condições mudar (por exemplo, quando uma tela passar a desenhar a peça, ou quando um substituto entrar em uso) e quando o proprietário decidir sobre o que foi mantido.
- As imagens foram tiradas do Storybook real, em modo escuro. A de `harness-path-input` veio de uma story temporária (fora do commit), porque o componente não tem story. A de `at-file-composer` veio da story `Default` com `/files/settings` e `/files/search` respondidos por interceptação do navegador, porque a story sozinha mostra o erro de backend ausente.

## `harness-breadcrumb`

- **O que faz**: trilha de navegação (landmark `nav`, lista ordenada, item atual `aria-current`, separadores decorativos). Recebe os itens do chamador e emite `navigate`; nunca navega nem busca dados.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/), [componente](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/harness-breadcrumb.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/harness-breadcrumb.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/harness-breadcrumb.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/harness-breadcrumb.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-breadcrumb/README.md).
- **Como se parece hoje**:

  ![harness-breadcrumb](prints/harness-breadcrumb.png)

- **O que substitui hoje**: nada ainda. Não há trilha de navegação em uso no root shell (`src/frontend/src/app/components/shell/root-shell.component.html`) nem em outra tela; o `harness-path-input` mantido tem a própria trilha interna, que não substitui a peça.
- **O que vale como referência**: o contrato ARIA de breadcrumb (landmark rotulado, lista ordenada, `aria-current="location"`, separadores com `aria-hidden`) e o modelo de item `HarnessBreadcrumbItem` em [`shell-types.ts`](../../../../plugins/core/src/ui/undrawn/shell-types.ts) (`id`, `label`, `href`, `current`, `disabled`).
- **Quem ainda importa**: a exportação em [`plugins/core/src/ui/public-api.ts`](../../../../plugins/core/src/ui/public-api.ts); a própria spec e a story; o registro de stories em [`src/frontend/src/stories.spec.ts`](../../../../src/frontend/src/stories.spec.ts); a lista `B1_FOLDERS` de [`tests/unit/frontend/harness-ui/b1-standards.test.ts`](../../../../tests/unit/frontend/harness-ui/b1-standards.test.ts); os manifestos de teste `tests/unit/frontend/harness-ui/moved-folders.json` e `tests/unit/structure/stories.moved.json`.
- **O que sai junto**: a pasta inteira, a linha de exportação em `public-api.ts`, as entradas nos testes e manifestos acima, e nenhum texto de i18n (a peça não usa chaves de tradução).
- **Sugestão**: **guardar** — não há substituto em uso. Excluir quando uma tela precisar de trilha de navegação e a peça não for usada, ou quando o proprietário decidir que não haverá breadcrumb no produto.

## `harness-command-palette`

- **O que faz**: diálogo modal com campo de busca (combobox), lista filtrada de comandos com categoria e atalho, e mensagens de vazio. Emite o comando selecionado e o fechamento; não executa comandos nem busca dados.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-command-palette/), [componente](../../../../plugins/core/src/ui/undrawn/harness-command-palette/harness-command-palette.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-command-palette/harness-command-palette.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-command-palette/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-command-palette/harness-command-palette.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/harness-command-palette/harness-command-palette.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-command-palette/README.md).
- **Como se parece hoje**:

  ![harness-command-palette](prints/harness-command-palette.png)

- **O que substitui hoje**: nada ainda. Não existe paleta de comandos em uso no root shell nem em outro plugin; o `ngx-decaf-harness-menu` do core é um menu, não uma paleta de busca global.
- **O que vale como referência**: o contrato de acessibilidade do combobox/listbox (setas, Home/End, Enter, Escape, foco de retorno), o atalho `Cmd/Ctrl+K` no documento, e o modelo `HarnessCommand` / `HarnessCommandCategory` em [`shell-types.ts`](../../../../plugins/core/src/ui/undrawn/shell-types.ts).
- **Quem ainda importa**: a exportação em [`plugins/core/src/ui/public-api.ts`](../../../../plugins/core/src/ui/public-api.ts); a spec e a story; o registro de stories em [`src/frontend/src/stories.spec.ts`](../../../../src/frontend/src/stories.spec.ts); `B1_FOLDERS` de `b1-standards.test.ts`; os manifestos `moved-folders.json` e `stories.moved.json`; e uma cópia usada como fixture em [`tests/fixtures/for-angular/harness-ui/command-palette/harness-command-palette.component.ts`](../../../../tests/fixtures/for-angular/harness-ui/command-palette/harness-command-palette.component.ts) (independente da peça).
- **O que sai junto**: a pasta inteira, a linha de exportação em `public-api.ts`, as entradas nos testes e manifestos; os tipos `HarnessCommand` e `HarnessCommandCategory` saem de `shell-types.ts` quando ninguém mais os usar.
- **Sugestão**: **guardar** — não há substituto em uso. Excluir quando o proprietário decidir que não haverá paleta de comandos, ou quando uma implementação em uso a substituir.

## `harness-decisions`

- **O que faz**: cartões de decisão para o chat, com pergunta, opções (consequência e estimativa), recomendação, escolha registrada e ações de escolher/discutir enquanto pendente. Depois de resolvido fica somente leitura.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-decisions/), [componente](../../../../plugins/core/src/ui/undrawn/harness-decisions/harness-decisions.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-decisions/harness-decisions.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-decisions/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-decisions/harness-decisions.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/harness-decisions/harness-decisions.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-decisions/README.md).
- **Como se parece hoje**:

  ![harness-decisions](prints/harness-decisions.png)

- **O que substitui hoje**: as perguntas do agente são mostradas com `ngx-decaf-terminal-question` na dock de aprovações do chat, em [`plugins/chat/src/ui/components/chat/chat.component.html`](../../../../plugins/chat/src/ui/components/chat/chat.component.html) (linha 269, documentado em [`plugins/chat/src/ui/components/chat/README.md`](../../../../plugins/chat/src/ui/components/chat/README.md)).
- **O que vale como referência**: o modelo `HarnessDecision` (opções com consequência/estimativa, recomendação, escolha registrada, estado pendente x resolvido) e as saídas `choose` e `discuss`; serve como referência de cartão de decisão rica, caso o chat precise ir além da dock atual.
- **Quem ainda importa**: a exportação em [`plugins/core/src/ui/public-api.ts`](../../../../plugins/core/src/ui/public-api.ts); a spec e a story; o registro de stories em `stories.spec.ts`; `B1_FOLDERS` de `b1-standards.test.ts`; os manifestos de teste; e `DECISIONS` em `tests/unit/structure/chat-unused.test.ts` (que sai com `src/ui/agent`).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos, e as chaves `harness.chat.decisions.*` nos catálogos de i18n se ninguém mais as usar.
- **Sugestão**: **guardar** (decisão do proprietário: referência para os times de agentes e para evoluções do chat). Excluir quando o chat passar a usar um cartão equivalente em uso ou quando o proprietário dispensar a referência.

## `harness-path-input`

- **O que faz**: campo de texto para caminho, com lista abaixo para navegar em pastas e escolher pasta ou arquivo. O chamador fornece as fontes (`listEntries`, `createFolder`, `pickPath`); o componente não guarda estado nem conhece endpoint.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-path-input/), [componente](../../../../plugins/core/src/ui/undrawn/harness-path-input/harness-path-input.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-path-input/harness-path-input.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-path-input/theme.ts), [path-input-path.ts](../../../../plugins/core/src/ui/undrawn/harness-path-input/path-input-path.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-path-input/harness-path-input.component.spec.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-path-input/README.md). Não tem `.stories.ts` no repositório; a imagem veio de uma story temporária com os dados da spec.
- **Como se parece hoje**:

  ![harness-path-input](prints/harness-path-input.png)

- **O que substitui hoje**: nada equivalente em uso. O [`folder-browser`](../../../../plugins/workspaces/src/ui/components/folder-browser/) é um navegador de pastas do servidor usado no diálogo de nova workspace e no onboarding; não é um campo com lista embutida e não tem o contrato de `listEntries`/`createFolder`/`pickPath`.
- **O que vale como referência**: o contrato de fontes (`(path?) => Observable<{ path, entries }>`, criação de pasta e seletor do sistema), o comportamento de foco dentro de modal, e os auxiliares de caminho em `path-input-path.ts` (segmentos, normalização, modo relativo a `startDir`).
- **Quem ainda importa**: a exportação em [`plugins/core/src/ui/public-api.ts`](../../../../plugins/core/src/ui/public-api.ts); a spec e `path-input-path.spec.ts`; `tests/unit/frontend/harness-ui/moved-folders.json`; a menção em `PARITY.md`. Não há story registrada em `stories.spec.ts`.
- **O que sai junto**: a pasta inteira, as linhas de exportação (componente e tipos em `/theme`), as entradas em `moved-folders.json` e `PARITY.md`, e as chaves `harness.pathInput.*` (e `harness.breadcrumb.label` se ficar sem dono).
- **Sugestão**: **guardar** (referência para o campo de pasta em construção em outro branch). Excluir quando esse campo entrar em uso com a própria implementação, ou quando o proprietário decidir que não será usado.

## `harness-rail`

- **O que faz**: trilho de navegação principal (landmark `nav`, lista vertical de itens com ícone ou primeira letra, badge e estado ativo). Emite `itemActivated`; não navega.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-rail/), [componente](../../../../plugins/core/src/ui/undrawn/harness-rail/harness-rail.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-rail/harness-rail.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-rail/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-rail/harness-rail.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/harness-rail/harness-rail.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-rail/README.md).
- **Como se parece hoje**:

  ![harness-rail](prints/harness-rail.png)

- **O que substitui hoje**: a navegação principal em uso é o menu lateral da biblioteca `ngx-decaf-shell`, montado em [`src/frontend/src/app/components/shell/root-shell.component.html`](../../../../src/frontend/src/app/components/shell/root-shell.component.html), com o recolhimento e as ações do Workspace (`DcfHarnessWorkspacesActionsComponent`). Badge por item no menu da biblioteca: **não confirmado** (não foi encontrado suporte equivalente no código em uso).
- **O que vale como referência**: o formato do item `HarnessRailItem` (`icon` com fallback para a primeira letra, `badge`, `active`, `disabled`, `ariaLabel`) e o layout que vira horizontal abaixo de 768 px.
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; `B1_FOLDERS` de `b1-standards.test.ts`; os manifestos de teste; e o tipo `HarnessRailItem`/`HarnessRailItemId` em `shell-types.ts` (também usado por `harness-destinations.ts`).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos; o tipo `HarnessRailItem` sai de `shell-types.ts` se ninguém mais o usar.
- **Sugestão**: **guardar** — o menu em uso cobre a navegação, mas o badge por item não foi confirmado; mantém-se como referência. Excluir quando o menu lateral cobrir badge e estado ativo por item, ou quando o proprietário dispensar a referência.

## `harness-rewind-confirm`

- **O que faz**: diálogo modal que confirma o retract de uma mensagem (rewind), mostrando o limite do fork, a sessão filha, a fonte arquivada, o estado do turno, a prévia da mensagem e um erro; emite `accept`/`dismiss`.
- **Arquivos**: `plugins/core/src/ui/undrawn/harness-rewind-confirm/`, `plugins/core/src/ui/undrawn/harness-rewind-confirm/harness-rewind-confirm.component.ts`, `plugins/core/src/ui/undrawn/harness-rewind-confirm/harness-rewind-confirm.component.html`, `plugins/core/src/ui/undrawn/harness-rewind-confirm/theme.ts`, `plugins/core/src/ui/undrawn/harness-rewind-confirm/harness-rewind-confirm.component.spec.ts`, `plugins/core/src/ui/undrawn/harness-rewind-confirm/harness-rewind-confirm.stories.ts`, `plugins/core/src/ui/undrawn/harness-rewind-confirm/README.md`.
- **Como se parece hoje**:

  ![harness-rewind-confirm](prints/harness-rewind-confirm.png)

- **O que substitui hoje**: [`plugins/chat/src/ui/components/rewind-dialog`](../../../../plugins/chat/src/ui/components/rewind-dialog/) (`ngx-decaf-harness-chat-rewind-dialog`), montado em [`plugins/chat/src/ui/components/chat/chat.component.html`](../../../../plugins/chat/src/ui/components/chat/chat.component.html) (linha 516). Cobre título, corpo, fatos (fork, sessão filha, fonte, arquivos), prévia da resposta, confirmar/cancelar e `busy`; o erro deixou de ser uma linha no diálogo e virou aviso do chat (`rewind.confirm.changed` em `chat.component.ts`). As chaves `rewind.confirm.*` continuam em uso pelo diálogo do chat.
- **O que vale como referência**: o contrato de foco e teclado do modal e o texto dos fatos; já está coberto pelo `rewind-dialog` em uso.
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; `B1_FOLDERS` de `b1-standards.test.ts`; os manifestos `moved-folders.json` e `stories.moved.json`; o caso `rewind confirm` de [`src/ui/testing/fallback-pipe.spec.ts`](../../../../src/ui/testing/fallback-pipe.spec.ts); e `REWIND_CONFIRM` em `tests/unit/structure/chat-unused.test.ts` (que sai com `src/ui/agent`).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e o caso de `fallback-pipe.spec.ts`. Nenhuma chave de i18n sai: `rewind.confirm.*` continua usado pelo chat.
- **Situação**: **apagado** no commit `1cb89e863` — o `rewind-dialog` do chat está em uso hoje e cobre o que ela fazia.

## `harness-scoped-credentials`

- **O que faz**: painel de credenciais ligadas a um escopo (projeto ou workspace), com leitura das ligações diretas e herdadas (workspace e organização), cálculo da origem efetiva (`projectOverride`, `workspaceOverride`, `inheritedWorkspace`, `inheritedOrganization`, `unresolved`), adição, troca e remoção. Só mostra `secretRef`, nunca valor secreto.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/), [componente](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-credentials.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-credentials.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-credentials.component.spec.ts), [spec de contraste](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-panel-contrast.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-credentials.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/README.md).
- **Como se parece hoje**:

  ![harness-scoped-credentials](prints/harness-scoped-credentials.png)

- **O que substitui hoje**: nada ainda em uso. É importado por telas também não desenhadas: [`plugins/projects/src/ui/components/harness-integrations/harness-integrations.page.html`](../../../../plugins/projects/src/ui/components/harness-integrations/harness-integrations.page.html), [`plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.html`](../../../../plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.html) e [`harness-workspaces-page`](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.component.html). O plugin `projects` não tem rota nem slot que desenhe suas telas (`plugins/projects/src/ui/plugin.ts`).
- **O que vale como referência**: o contrato com o servidor pelo `HarnessUiApi` (`api.credentials({ projectId | workspaceId })` e `api.credentials({})` para a organização) com a derivação da origem efetiva; a regra de nunca renderizar segredo bruto e validar `secretRef`; e a validação em `scoping-validation.ts`.
- **Quem ainda importa**: a exportação em `public-api.ts`; as telas acima; a spec, a spec de contraste e a story; `stories.spec.ts`; os manifestos de teste; e `scoping-validation.ts` (compartilhado com `harness-scoped-integrations`).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `harness.credentials.*` nos catálogos de i18n (se ninguém mais as usar).
- **Sugestão**: **guardar** (não há a mesma tela em uso). Excluir quando as telas de projeto/workspace que a importam forem removidas junto ou quando uma tela em uso cobrir o mesmo contrato de escopo.

## `harness-scoped-integrations`

- **O que faz**: painel de integrações de provedor ligadas a um escopo (projeto ou workspace), com origem efetiva (direta ou herdada), credencial usada e referência de credencial, adição, troca e remoção. O provedor é sugerido por `datalist` a partir de `providerHints`.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/), [componente](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.component.ts), [template](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/README.md).
- **Como se parece hoje**:

  ![harness-scoped-integrations](prints/harness-scoped-integrations.png)

- **O que substitui hoje**: nada ainda em uso. Importado pelas mesmas telas não desenhadas de `plugins/projects` e de `harness-workspaces-page` listadas acima.
- **O que vale como referência**: o contrato com o servidor pelo `HarnessUiApi` (`api.integrations({ projectId | workspaceId })`, `api.integrations({})`, cruzado com `api.credentials(...)` nos mesmos escopos), a origem efetiva e a validação de provedor em `scoping-validation.ts` (`isValidProvider`, `MAX_PROVIDER_LENGTH`).
- **Quem ainda importa**: a exportação em `public-api.ts`; as telas acima; a spec e a story; `stories.spec.ts`; os manifestos de teste; e `scoping-validation.ts`.
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `harness.intBindings.*` nos catálogos de i18n (se ninguém mais as usar).
- **Sugestão**: **guardar** (não há a mesma tela em uso). Excluir quando as telas que a importam forem removidas junto ou quando uma tela em uso cobrir o mesmo contrato.

## `harness-shell`

- **O que faz**: casca de aplicação somente apresentação, com seis regiões projetadas (`harnessRail`, `harnessTopbar`, `harnessSidebar`, `inspector`, `dock` e conteúdo principal), grade que colapsa em telas estreitas e drawer de inspetor no mobile.
- **Arquivos**: `plugins/core/src/ui/undrawn/harness-shell/`, `plugins/core/src/ui/undrawn/harness-shell/harness-shell.component.ts`, `plugins/core/src/ui/undrawn/harness-shell/harness-shell.component.html`, `plugins/core/src/ui/undrawn/harness-shell/theme.ts`, `plugins/core/src/ui/undrawn/harness-shell/harness-shell.component.spec.ts`, `plugins/core/src/ui/undrawn/harness-shell/harness-shell.stories.ts`, `plugins/core/src/ui/undrawn/harness-shell/README.md`.
- **Como se parece hoje**:

  ![harness-shell](prints/harness-shell.png)

- **O que substitui hoje**: o root shell da aplicação em [`src/frontend/src/app/components/shell/root-shell.component.html`](../../../../src/frontend/src/app/components/shell/root-shell.component.html), que envolve o `ngx-decaf-shell` da biblioteca e cuida das regiões `top`, `main`, `bottom`, `footer`, `right`, `absolute`, do menu lateral, do drawer do inspetor em tela estreita e do layout persistido.
- **O que vale como referência**: as diretivas de projeção por região e a grade responsiva, hoje cobertas pelo root shell e pela biblioteca.
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; `B1_FOLDERS` de `b1-standards.test.ts`; os manifestos `moved-folders.json` e `stories.moved.json`. Nenhum código fora disso importa a peça (as ocorrências de "harness-shell" no backend são o serviço de shell, sem relação).
- **O que sai junto**: a pasta inteira, a linha de exportação e as entradas nos testes e manifestos; nenhuma chave de i18n era usada só por ela.
- **Situação**: **apagado** no commit `a0c20984f` — o root shell está em uso hoje e cobre as regiões e o comportamento responsivo.

## `run-graph-mini`

- **O que faz**: miniatura somente leitura do grafo de tarefas. Recebe um grafo ou busca por `HarnessUiApi.graph(projectId)`, opcionalmente recorta a subárvore de `rootTaskId`, layouta com `graph-layout` e desenha um SVG com resumo acessível traduzido (nós e arestas).
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/run-graph-mini/), [componente](../../../../plugins/core/src/ui/undrawn/run-graph-mini/run-graph-mini.component.ts), [template](../../../../plugins/core/src/ui/undrawn/run-graph-mini/run-graph-mini.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/run-graph-mini/theme.ts), [spec](../../../../plugins/core/src/ui/undrawn/run-graph-mini/run-graph-mini.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/run-graph-mini/harness-run-graph-mini.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/run-graph-mini/README.md).
- **Como se parece hoje**:

  ![run-graph-mini](prints/run-graph-mini.png)

- **O que substitui hoje**: nada em uso. O [`graph-canvas`](../../../../plugins/projects/src/ui/components/graph-canvas/) usa o mesmo `graph-layout`, mas é maior e interativo, e o próprio plugin `projects` não tem tela desenhada.
- **O que vale como referência**: o recorte por subárvore (`subtreeOf`), o resumo acessível do SVG, os estados de carregando/erro/vazio e o uso de `graph-layout.ts` (usado também pelo `graph-canvas`).
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; `tests/unit/frontend/harness-ui/b12-standards.test.ts`; os manifestos de teste; e a página não desenhada `harness-workspace-session` (importa `RunGraphMini` no TypeScript e no template).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `harness.graph.miniTitle`/`miniSummary` (usadas só por ela).
- **Sugestão**: **guardar** (decisão do proprietário: referência para os times de agentes). Excluir quando houver uma miniatura em uso ou quando o proprietário dispensar a referência.

## `session-activities`

- **O que faz**: grupo recolhível "Activities" do painel de sessão. Recebe seções já projetadas das contribuições `session-activity`, mostra em ordem as habilitadas e não vazias, com contagem viva, itens, status e tempo. O arquivo `session-activities-model.ts` faz a projeção e a ordenação das seções.
- **Arquivos**: [pasta](../../../../plugins/core/src/ui/undrawn/session-activities/), [componente](../../../../plugins/core/src/ui/undrawn/session-activities/harness-session-activities.component.ts), [template](../../../../plugins/core/src/ui/undrawn/session-activities/harness-session-activities.component.html), [theme.ts](../../../../plugins/core/src/ui/undrawn/session-activities/theme.ts), [modelo](../../../../plugins/core/src/ui/undrawn/session-activities/session-activities-model.ts), [spec do modelo](../../../../plugins/core/src/ui/undrawn/session-activities/session-activities-model.spec.ts), [spec](../../../../plugins/core/src/ui/undrawn/session-activities/harness-session-activities.component.spec.ts), [stories](../../../../plugins/core/src/ui/undrawn/session-activities/harness-session-activities.stories.ts), [README](../../../../plugins/core/src/ui/undrawn/session-activities/README.md).
- **Como se parece hoje**:

  ![session-activities](prints/session-activities.png)

- **O que substitui hoje**: nada ainda em uso. O backend ainda expõe o contrato `workspace/session-activity` (`src/backend/core/workspace/WorkspaceRegistry.ts`), mas nenhuma tela chama a projeção nem desenha o grupo.
- **O que vale como referência**: o contrato com o servidor (contribuições `session-activity`, estado e tempo dos itens), a ordenação e a contagem das seções no modelo, e o padrão acessível de disclosure recolhível.
- **Quem ainda importa**: as exportações em `public-api.ts`; a spec, a spec do modelo e a story; `stories.spec.ts`; `B1_FOLDERS` de `b1-standards.test.ts`; os manifestos de teste; e o caso `session activities` de [`src/ui/testing/fallback-pipe.spec.ts`](../../../../src/ui/testing/fallback-pipe.spec.ts).
- **O que sai junto**: a pasta inteira, as linhas de exportação, as entradas nos testes e manifestos e a chave `harness.sessionPanel.activities` (se ninguém mais a usar).
- **Sugestão**: **guardar** (decisão do proprietário: referência para os times de agentes). Excluir quando o painel de sessão em uso passar a desenhar as atividades ou quando o proprietário dispensar a referência.

## `at-file-composer`

- **O que faz**: composer que embrulha o `ngx-decaf-harness-chat-composer` da biblioteca com o plugin de arquivos: carrega settings e índice de workspace, abre o picker para a consulta `@` ativa, insere a referência no rascunho, lista no dock os caminhos citados e protege tokens `@` colados.
- **Arquivos**: [pasta](../../../../plugins/files/src/ui/undrawn/at-file-composer/), [componente](../../../../plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.component.ts), [template](../../../../plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.component.html), [theme.ts](../../../../plugins/files/src/ui/undrawn/at-file-composer/theme.ts), [spec](../../../../plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.component.spec.ts), [stories](../../../../plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.stories.ts), [README](../../../../plugins/files/src/ui/undrawn/at-file-composer/README.md).
- **Como se parece hoje** (story `Default` com `/files/settings` e `/files/search` interceptados):

  ![at-file-composer](prints/at-file-composer.png)

- **O que substitui hoje**: em parte, o chat em uso (`plugins/chat/src/ui/components/chat`, `plugins/chat/src/ui/components/composer` e `plugins/chat/src/ui/services/at-file.controller.ts`, com o picker de `plugins/chat/src/ui/components/at-file-picker`). O chat tem o próprio composer com `@` e o picker; o dock de menções do rascunho (com remoção por trecho) e a proteção de colagem não foram confirmados no chat em uso. **Não confirmado**: cobertura completa pelo chat.
- **O que vale como referência**: a integração do plugin de arquivos com o composer do chat (`AtFileService`, settings `enabled`/`ignorePastedMentions`, índice por `sessionId`, proteção de tokens `@` colados) e o uso conjunto com `at-file-dock` e `at-file-picker`.
- **Quem ainda importa**: a exportação em `plugins/files/src/ui/public-api.ts`; a spec e a story; `stories.spec.ts`; o caso `file composer` de `fallback-pipe.spec.ts`; `tests/unit/frontend/harness-ui/at-file-migration.test.ts`; `tests/unit/structure/chat-move.test.ts` (lista `frozen`) e `tests/unit/structure/chat-unused.test.ts` (`COMPOSER`); os manifestos de teste; e `AtFileService.ts` (importa o componente, ciclo já existente).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `at.file.composer.*` em `at-file-locales.ts` (se ficarem sem dono).
- **Sugestão**: **guardar** (passo 1 do `UNUSED.md`: fica; é referência do plugin de arquivos no composer e o picker e o dock mantidos dependem dele). Excluir quando o composer do chat cobrir o dock de menções e a proteção de colagem, ou quando o proprietário decidir.

## `at-file-dock`

- **O que faz**: dock que lista os tokens `@caminho` do rascunho cujo caminho relativo existe no índice do workspace, e emite o trecho removido (`removeEvent`) ou o caminho aberto (`openEvent`). Não tem estado nem I/O.
- **Arquivos**: [pasta](../../../../plugins/files/src/ui/undrawn/at-file-dock/), [componente](../../../../plugins/files/src/ui/undrawn/at-file-dock/at-file-dock.component.ts), [template](../../../../plugins/files/src/ui/undrawn/at-file-dock/at-file-dock.component.html), [theme.ts](../../../../plugins/files/src/ui/undrawn/at-file-dock/theme.ts), [spec](../../../../plugins/files/src/ui/undrawn/at-file-dock/at-file-dock.component.spec.ts), [stories](../../../../plugins/files/src/ui/undrawn/at-file-dock/at-file-dock.stories.ts), [README](../../../../plugins/files/src/ui/undrawn/at-file-dock/README.md).
- **Como se parece hoje**:

  ![at-file-dock](prints/at-file-dock.png)

- **O que substitui hoje**: nada ainda. O chat em uso tem chips de referência (`plugins/chat/src/ui/components/reference-chip`) e texto com links (`reference-text`), mas não um dock que lista as menções do rascunho.
- **O que vale como referência**: o cálculo dos trechos das menções no rascunho (para remover sem perder o resto do texto), a filtragem pelo índice do workspace e os eventos `removeEvent`/`openEvent`.
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; o caso `file dock` de `fallback-pipe.spec.ts`; `at-file-migration.test.ts`; os manifestos de teste; e o `at-file-composer` mantido (importa o dock no TypeScript e no template).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `at.file.dock.*` em `at-file-locales.ts` (se ficarem sem dono).
- **Sugestão**: **guardar** — não há substituto em uso e o `at-file-composer` mantido depende dela. Excluir junto com `at-file-composer`, quando o chat cobrir o dock de menções.

## `at-file-picker`

- **O que faz**: picker que ordena entradas do workspace contra a consulta `@` do composer, limita a `MAX_CANDIDATES` linhas e acompanha uma linha ativa pelo teclado. Não busca dados nem guarda o índice.
- **Arquivos**: [pasta](../../../../plugins/files/src/ui/undrawn/at-file-picker/), [componente](../../../../plugins/files/src/ui/undrawn/at-file-picker/at-file-picker.component.ts), [template](../../../../plugins/files/src/ui/undrawn/at-file-picker/at-file-picker.component.html), [theme.ts](../../../../plugins/files/src/ui/undrawn/at-file-picker/theme.ts), [spec](../../../../plugins/files/src/ui/undrawn/at-file-picker/at-file-picker.component.spec.ts), [stories](../../../../plugins/files/src/ui/undrawn/at-file-picker/at-file-picker.stories.ts), [README](../../../../plugins/files/src/ui/undrawn/at-file-picker/README.md).
- **Como se parece hoje**:

  ![at-file-picker](prints/at-file-picker.png)

- **O que substitui hoje**: [`plugins/chat/src/ui/components/at-file-picker`](../../../../plugins/chat/src/ui/components/at-file-picker/) (`ngx-decaf-harness-chat-at-file-picker`), usado pelo chat em [`plugins/chat/src/ui/components/chat/chat.component.html`](../../../../plugins/chat/src/ui/components/chat/chat.component.html) e por [`plugins/chat/src/ui/services/at-file.controller.ts`](../../../../plugins/chat/src/ui/services/at-file.controller.ts). O picker do chat cobre a ordenação, o teclado, os estados de carregando/erro/vazio/truncado e ainda agrupa agentes e permite explorar pastas.
- **O que vale como referência**: a ordenação e o contrato de teclado do picker; já cobertos pelo picker do chat.
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; o caso `file picker` de `fallback-pipe.spec.ts`; `at-file-migration.test.ts`; os manifestos de teste; e o `at-file-composer` mantido (importa o picker no TypeScript e no template).
- **O que sai junto**: não sai neste momento: mesmo com o picker do chat em uso, o `at-file-composer` mantido usa esta peça, e trocá-lo pelo picker do chat é outra tarefa (os contratos de entrada diferem).
- **Sugestão**: **guardar** — o substituto está em uso, mas o `at-file-composer` mantido depende desta peça. Excluir junto com `at-file-composer`, migrando o composer para o picker do chat, quando o proprietário decidir.

## `at-file-settings`

- **O que faz**: painel autônomo de configurações de menções de arquivo (`enabled`, `ignorePastedMentions` e regras de filtro globais ou de uma workspace), com validação de regra exata/regex e um `PUT` por ação.
- **Arquivos**: `plugins/files/src/ui/undrawn/at-file-settings/`, `plugins/files/src/ui/undrawn/at-file-settings/at-file-settings.component.ts`, `plugins/files/src/ui/undrawn/at-file-settings/at-file-settings.component.html`, `plugins/files/src/ui/undrawn/at-file-settings/theme.ts`, `plugins/files/src/ui/undrawn/at-file-settings/at-file-settings.component.spec.ts`, `plugins/files/src/ui/undrawn/at-file-settings/at-file-settings.stories.ts`, `plugins/files/src/ui/undrawn/at-file-settings/README.md`.
- **Como se parece hoje**:

  ![at-file-settings](prints/at-file-settings.png)

- **O que substitui hoje**: o grupo "File mentions" de Configurações > Geral, em [`plugins/files/src/ui/helpers/settings-section.ts`](../../../../plugins/files/src/ui/helpers/settings-section.ts) com [`plugins/files/src/shared/settings-form.ts`](../../../../plugins/files/src/shared/settings-form.ts) e [`plugins/files/src/shared/ignore-rules.ts`](../../../../plugins/files/src/shared/ignore-rules.ts) (modelo `FilesSettings`). Em uso, cobre os mesmos campos (`enabled`, `ignorePastedMentions`, `ignoreFiles`, `workspaceIgnoreFiles` e `excludedPatterns`) pelas mesmas rotas (`/files/settings`) e valida as mesmas regras antes de salvar.
- **O que vale como referência**: a validação de regra (separador em regra exata, regex que compila, duplicata) e a preservação das outras workspaces ao editar uma; ambas estão cobertas pela implementação em uso.
- **Quem ainda importa**: a exportação em `public-api.ts`; a spec e a story; `stories.spec.ts`; o caso `file settings` de `fallback-pipe.spec.ts`; `at-file-migration.test.ts`; os manifestos de teste; e a story de `at-file-composer` (`at-file-composer.stories.ts`, cujo caso `Settings` a renderiza; a menção sai junto).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos, o caso `Settings` e o import em `at-file-composer.stories.ts`, e as chaves `at.file.settings.*` em [`at-file-locales.ts`](../../../../plugins/files/src/ui/undrawn/at-file-locales.ts) e nos catálogos de i18n da aplicação (o teste de dicionário `tests/integration/frontend/files-i18n-dictionary.test.ts` foi ajustado).
- **Situação**: **apagado** no commit `75c692962` — o grupo de Configurações está em uso hoje e cobre os mesmos campos e regras.

## `harness-workspace-session`

- **O que faz**: página de detalhe `/workspaces/:workspaceId`, com lista de sessões, transcrição somente leitura (texto, raciocínio, ferramentas, diffs) e inspetor com abas Run graph, Files, Usage e Checks. Lê `workspaces()`, `workspaceProjects()`, `sessions()`, `sessionEvents(id)` e `aiCostRows(id)` pelo `HarnessUiApi`.
- **Arquivos**: [pasta](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/), [página](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.ts), [template](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.html), [theme.ts](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/theme.ts), [spec](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.spec.ts), [stories](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session-page.stories.ts), [README](../../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/README.md).
- **Como se parece hoje**:

  ![harness-workspace-session](prints/harness-workspace-session.png)

- **O que substitui hoje**: em parte, a página Workspace em uso ([`src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`](../../../../src/frontend/src/app/pages/workspace/WorkspacePageModel.ts), `DcfHarnessWorkspacesPanesComponent` com o chat, o menu lateral e o painel direito com as abas Files e Browser). Sem substituto em uso: aba Run graph, aba Checks e a visão de transcrição somente leitura com as abas de inspeção lado a lado. A página de uso tem o custo no `/usage`, mas não na sessão.
- **O que vale como referência**: a leitura de eventos da sessão (`sessionEvents(id)`), a extração de diffs e checagens dos eventos de ferramenta, a aba Usage com `aiCostRows(id)` e o layout de três colunas (sessões, transcrição, inspetor).
- **Quem ainda importa**: a exportação em `plugins/workspaces/src/ui/public-api.ts`; a spec e a story; `stories.spec.ts`; `B1_FOLDERS`/`B1_SCOPED_FILES` de `b1-standards.test.ts`; `tests/unit/structure/ui-homes.test.ts` (exige o arquivo) e `tests/unit/structure/own-texts.test.ts` (lê as abas do arquivo); os manifestos de teste; e menções em `AGENTS.md`, `plugins/workspaces/AGENTS.md`, `plugins/workspaces/README.md` (documentação, não código).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `harness.workspaces.session.*` nos catálogos de i18n (se ninguém mais as usar).
- **Sugestão**: **guardar** — a página Workspace em uso não cobre Run graph, Checks nem o inspetor de transcrição. Excluir quando essas partes forem implementadas na página Workspace em uso, ou quando o proprietário decidir que não serão.

## `harness-workspaces-page`

- **O que faz**: página de workspaces com lista de workspaces registradas, árvore de arquivos somente leitura com prévia, projetos atribuídos, seções de credenciais e integrações do escopo, sessões ativas e arquivadas (com arquivar/restaurar) e a ação de nova workspace pelo diálogo existente.
- **Arquivos**: [pasta](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/), [componente](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.component.ts), [template](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.component.html), [theme.ts](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/theme.ts), [spec](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.component.spec.ts), [stories](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.stories.ts), [README](../../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/README.md).
- **Como se parece hoje**:

  ![harness-workspaces-page](prints/harness-workspaces-page.png)

- **O que substitui hoje**: em parte, a página Home ([`src/frontend/src/app/pages/home/HomePageModel.ts`](../../../../src/frontend/src/app/pages/home/HomePageModel.ts)) com a lista de workspaces (`plugins/workspaces/src/ui/components/harness-workspaces-list`) e o menu lateral (lista de sessões, filtros e diálogo de nova workspace, `plugins/workspaces/src/ui/components/{actions,sidebar,folder,filter,pinned,conversations,row,archive-dialog,list}`). Sem substituto em uso: árvore e prévia de arquivos (o painel de arquivos da workspace é outra tela), projetos atribuídos, seções de credenciais e integrações do escopo, e a lista de sessões com arquivar/restaurar (a arquivagem existe no `archive-dialog` do menu lateral, verificar a paridade).
- **O que vale como referência**: o fluxo com o servidor (`workspaces()`, `workspaceProjects(id)`, `workspaceFiles`, `workspaceFile`, `workspaceFileBlob`, `sessions()`, `archiveWorkspaceSession`/`unarchiveWorkspaceSession`), o índice limitado de sessões com o selo de indexação e o diálogo de nova workspace.
- **Quem ainda importa**: a exportação em `plugins/workspaces/src/ui/public-api.ts`; a spec e a story; `stories.spec.ts`; `tests/unit/frontend/harness-ui/b2-standards.test.ts`; `tests/unit/structure/ui-homes.test.ts` (exige o arquivo); os manifestos de teste; menções em documentação (`AGENTS.md`, `plugins/workspaces/AGENTS.md`, `plugins/workspaces/README.md`, `PARITY.md`); e `plugins/workspaces/src/backend/bundle.ts` (declara `HarnessWorkspacesPage` no catálogo de componente do plugin).
- **O que sai junto**: a pasta inteira, a linha de exportação, as entradas nos testes e manifestos e as chaves `harness.workspaces.*` que só ela usa (conferir os catálogos e os testes de estrutura `own-texts.test.ts`/`ui-homes.test.ts`).
- **Sugestão**: **guardar** — a Home e o menu lateral cobrem a lista e o diálogo, mas não a árvore/prévia de arquivos, os projetos atribuídos, as seções de credenciais/integrações nem a lista de sessões com arquivamento. Excluir quando essas partes estiverem em uso na Home/menu lateral, ou quando o proprietário dispensar o que falta.

## Arquivos que não são componentes

- [`plugins/core/src/ui/undrawn/graph-layout.ts`](../../../../plugins/core/src/ui/undrawn/graph-layout.ts) (301 linhas): auxiliares puros de layout do grafo de tarefas (`layoutGraph`, `computeLayers`, `subtreeOf`, tamanhos de nó e tipos). Exportado em `public-api.ts`; usado por `run-graph-mini` e pelo `graph-canvas` de `plugins/projects`. **Guardar** (é referência para os times de agentes, junto com `run-graph-mini`).
- [`plugins/core/src/ui/undrawn/harness-destinations.ts`](../../../../plugins/core/src/ui/undrawn/harness-destinations.ts) (203 linhas; spec de 67): destinos de topo do shell antigo (`HARNESS_DESTINATIONS`, `buildHarnessRailItems`, `activeDestinationId`, `isHarnessDestinationEnabled`). Exportado em `public-api.ts`; nenhum código o importa; depende de `shell-types.ts`. Sem substituto em uso. **Guardar** por enquanto; excluir quando o proprietário decidir que não haverá lista declarativa de destinos.
- [`plugins/core/src/ui/undrawn/scoping-validation.ts`](../../../../plugins/core/src/ui/undrawn/scoping-validation.ts) (50 linhas; spec de 142): validação de chave, provedor e referência de segredo usada por `harness-scoped-credentials` e `harness-scoped-integrations`. **Guardar** enquanto essas peças ficarem (as duas READMEs exigem que o arquivo continue idêntico entre as duas).
- [`plugins/core/src/ui/undrawn/session-grouping.ts`](../../../../plugins/core/src/ui/undrawn/session-grouping.ts) (100 linhas; spec de 63): agrupa sessões em hoje/ontem/anteriores (`groupSessionsByRecency`). Exportado em `public-api.ts`; nenhum código o importa. **Guardar** por enquanto; excluir quando o proprietário decidir que não haverá o agrupamento (ou quando a lista de sessões em uso trouxer o próprio).
- [`plugins/core/src/ui/undrawn/shell-types.ts`](../../../../plugins/core/src/ui/undrawn/shell-types.ts) (73 linhas): tipos `HarnessRailItem`, `HarnessRailItemId`, `HarnessBreadcrumbItem`, `HarnessCommand`, `HarnessCommandCategory`. Usado por `harness-breadcrumb`, `harness-rail`, `harness-command-palette`, `harness-destinations` e exportado em `public-api.ts`. **Guardar** enquanto essas peças ficarem.
- [`plugins/files/src/ui/undrawn/at-file-locales.ts`](../../../../plugins/files/src/ui/undrawn/at-file-locales.ts) (147 linhas): dicionários `AT_FILE_EN` e `AT_FILE_PT` e o namespace `at-file` das chaves `at.file.*` do picker, dock e erro do composer (as chaves `at.file.settings.*` saíram com `at-file-settings` em `75c692962`). Exportado em `plugins/files/src/ui/public-api.ts`. **Guardar**.
- [`plugins/files/src/ui/undrawn/AtFileService.ts`](../../../../plugins/files/src/ui/undrawn/AtFileService.ts) (122 linhas; spec de 139): cliente HTTP de `/files/settings` e `/files/search` com cache do índice por sessão (`INDEX_TTL_MS`). Usado por `at-file-composer` e `at-file-picker` (via composer); exportado em `plugins/files/src/ui/public-api.ts`. **Guardar** junto com o composer. O cliente em uso no chat é o `plugins/chat/src/ui/services/at-file.controller.ts` (rota `GET /files/search`); não é o mesmo contrato.
