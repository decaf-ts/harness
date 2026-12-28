# SPEC: first-run onboarding, drawing to implement

Drawing: `onboarding.html` (real size; the address chooses the state: `#state=08-provider-connected&theme=dark&lang=en`). Pictures: `pictures/<state>[-en]-<width>-<light|dark>.png`, at 1440x900, 1024x768 and 390x844 (touch screen), taller when the content is taller. The approved layout is in `mock/`. The onboarding is always dark (owner, 2026-12-27, 19:35): the `-dark` pictures are the reference and the `-light` ones are no longer states..
Where the text and the picture differ, this file wins. Paths are relative to the repository; `core/` means `plugins/core/src/ui/`.

The drawing uses the compiled styles of the application, its tokens and its Montserrat, and the class strings of the library components. A dot of a key, a caret or a font of the system may differ; nothing else should.

## 1. Reference map

| Part | Component or source |
|:--|:--|
| Wizard, bar, titles, Back, Next | `ngx-decaf-crud-wizard` of the library, by `theme` |
| Buttons | `ngx-decaf-button`: Next `color="primary"`, Back, Test, Choose and "Check again" `fill="outline"`, Skip `fill="clear" color="default"` |
| Fields | `ngx-decaf-input`, `ngx-decaf-password-field`, `ngx-decaf-select` (`[disableClear]="true"`), `ngx-decaf-label` |
| Switch of a plugin | `ngx-decaf-checkbox` with `[switcher]="true"`, as in `core/components/settings/switch` |
| Refused connection | `ngx-decaf-alert color="danger" [closable]="false" [animated]="false"` |
| Waiting | `ngx-decaf-spinner size="small"` |
| Language | `ngx-decaf-harness-menu` (`core/components/menu`) opened by a small clear button; `HarnessPreferencesService.saveGeneral({ language })`. There is no theme selector: the window is always dark and leaves the theme of the person as it was |
| Mark of Claude Code | `resolveProviderMark("claude-cli")` of `@decaf-ts/harness-chat/shared`; the key is the icon `key` |
| Choice between two cards | the pattern of `plugins/providers/src/ui/components/list`: unstyled `ngx-decaf-button` with `harnessInnerAria` (`role="radio"`, `aria-checked`) |
| Folder browser | `plugins/workspaces/src/ui/components/folder-browser`: one box under the folder field, three parts divided by thin lines; the onboarding step and the new-workspace dialog draw it |
| Copy of a command | `plugins/providers/src/ui/helpers/clipboard.ts` |
| Name and logo | `HarnessPreferencesService`: `branding().harnessName`, or `shell.menuActions.brand`; `logoUrl()`, or the icon of the library (`decaf-logo-icon.svg`), as the menu does |
| Rules | skills `harness-ui-components`, `decaf-angular-styling` |

New components, and why the kit does not have them: the window (`core/components/onboarding`), the step of the plugins (`core/components/onboarding-plugins`), the row that reopens it (`core/components/onboarding-row`), the step of each of the two plugins, the folder browser (extracted). No new colour, font, radius or shadow.

## 2. Window

All in px at the 14 px base; write Tailwind steps. Classes go in `theme.ts`.

| Part | Measure | Classes |
|:--|:--|:--|
| Page | centred across, the card at the same top in the three steps (fix 1: the brand and card do not jump vertically), 16 at the sides, 32 above and below, 16 between card and footer; on a window at least 640 px wide and 900 px tall the column of the tallest step (836 px at the 14 px text, 928 px at the 16 px text from 2400 px wide) is centred, so `top = max(32px, (height - tallest) / 2)` (fix 1b); the page scrolls when taller; always dark (`.dcf-palette-dark` on the page, `[color-scheme:dark]`), whatever the theme of the person | page `dcf-palette-dark fixed inset-0 overflow-y-auto bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] [color-scheme:dark]`, inner `flex min-h-dvh flex-col items-center px-4 py-8 [@media(min-width:640px)_and_(min-height:900px)]:justify-center`, column `flex w-full flex-col items-center gap-4 [@media(min-width:640px)_and_(min-height:900px)]:min-h-[52.25rem] [@media(min-width:2400px)]:min-h-[58rem]!` |
| Brand | inside the card, centred above the step bar (owner, 2026-12-27, 20:20; same look in the three steps, 2026-12-27 fix 1): `h1` with the logo 56 over the name 24 px, 600, line 24, gap 12, margin below 28; no gradient, nothing of the brand outside the card. On a window lower than 880 px (Tailwind height variant `[@media(max-height:880px)]`), one line for all three steps at once, by the size of the window never by the step: logo 32 beside the name, centred, margin below 28 | `m-0 mb-7 flex flex-col items-center justify-center gap-3 [@media(max-height:880px)]:flex-row [@media(max-height:880px)]:gap-2`; logo `size-14 shrink-0 [@media(max-height:880px)]:size-8`; name `text-2xl font-semibold leading-6` |
| Card | 680 wide at most, radius 14, padding 28 (20 below 640). The plugins step takes 20 px from its own spacing (rows and gaps) so the stacked brand fits 900 px without scrolling | `w-full max-w-[42.5rem] rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-card-background)] p-5 sm:p-7 [box-shadow:var(--dcf-harness-shadow-theme-sm)]` |
| Footer | one small clear button (language), 12 muted, chevron 14; "Back to Settings" second when reopened | `flex flex-wrap items-center justify-center gap-1` |

**Theme of the wizard** (only these slots; the others keep the default)

| Slot | Value |
|:--|:--|
| `steps` | `mb-6 flex gap-2` |
| `step` | `min-w-0 flex-1` |
| `stepBadge` | `h-1 overflow-hidden rounded-full text-[0px]` |
| `stepActive`, `stepPassed` | `bg-[var(--dcf-harness-color-primary)] forced-colors:bg-[Highlight]` |
| `stepUpcoming` | `bg-black/15 dark:bg-white/15 forced-colors:bg-[GrayText]` |
| `stepConnector`, `stepConnectorPassed`, `stepDescription` | `hidden` |
| `stepInfo` | `sr-only` |
| `stepTitle` | empty: the names stay for a screen reader |
| `currentStep` | `mb-5 flex flex-col gap-1` |
| `currentStepTitle` | `m-0 text-xl font-semibold text-[var(--dcf-harness-fg)]` |
| `currentStepDescription` | `m-0 text-sm text-[var(--dcf-harness-fg-muted)]` |
| `buttonsContainer` | `mt-6 flex flex-wrap items-center gap-2` |
| `backButton` | `hidden!` on the first page, else `[&_button]:normal-case!` |
| `nextButton` | `ms-auto [&_button]:normal-case!` |

The button of the library writes each word with a capital: every button of the window takes `normal-case!` ("Criar e começar", not "Criar E Começar").

**Region for actions**, between Back and Next: `flex min-w-0 flex-auto flex-wrap items-center gap-3`. It holds, in this order, the extra button of the step (outline), its status line (12, `role="status"`, muted while busy, `--dcf-harness-color-text-success` with a check when good) and Skip. With Skip it takes `justify-end`; with an extra button, `max-sm:basis-full`, so at 390 Test has its own line and Next the one below.

**Content of a step**: `flex flex-col gap-4`. Two fields side by side: `grid grid-cols-1 gap-4 sm:grid-cols-2`, 303 each. Field: label 14/20 medium, 6, control 36 (42 on a touch screen), 4, text 12.

## 3. Step 1, default provider (01 to 09, 17)

- Two cards, 10 apart, radius 8, padding 16, box of the mark 36, name 14 medium, text 12 muted. Chosen: border `--dcf-harness-color-primary` and `--dcf-harness-interactive-hover`; the other: `--dcf-harness-color-border`.
- Right of the Claude Code card: spinner while asking; "Ready" with a check; or "Check again" (`size="small"`). The button is beside the radio, never inside it. At 390 it goes under the name when the card also has a command.
- Command: a line of 12 muted, then the command in `font-mono!` 12 over `--dcf-harness-alias-code-bg` with the copy button. The `!` is needed: the application sets the font of every element.
- Below the cards, only what the choice needs: with Claude Code, the model; with the key, the four fields, and the model after a passing test. With nothing chosen, nothing.
- The refused test is an alert at the full width under the fields. A field that is missing or wrong has its text under it. While testing, the fields stay as they are and can be changed: a change drops the answer on its way.
- While Next works, the content takes `inert` and does not fade. The words of the status say what is happening.

## 4. Step 2, plugins (10 to 12)

- Heading 14 medium muted, 8, then the information list: 4 columns (2 below 640), gap 6, each 34 high, radius 8, check 14 and name 12, surface `--dcf-harness-interactive-hover`.
- Optional: 2 columns, 24 between them (1 below 640); row with padding 10 0 and a line below, none in the last row (the step's own 20 px so the stacked brand fits 900 px); name 14 medium, text 12 muted, switch at the right.
- Busy: spinner left of the switch, status line "Turning on Browser…". Refused: error text under the text of that row.

## 5. Step 3, workspace (13 to 16)

- Folder: field and "Choose" on one line at every width. "Choose" opens and closes the folder browser below the line, inside the form (not a window); "Use this folder" fills the field and closes it. Escape closes it and gives the focus back to "Choose". Typing an existing folder in the field moves the list.
- Folder picker (state 15; `folder-browser-mock.png`): one bordered, rounded box with a thin line between its three parts:
  - Top line: up icon button (off at the filesystem root), the path in the monospace token font as clickable breadcrumb parts, the last one stronger, `~` for the server home, cut in the middle with `…` when long; at the right the small filled button "Use this folder".
  - List: fixed 200 px height, scrolls. One row per visible folder, the whole row a button: folder icon, name (`folder-code` icon when it is a Git repository, from the server's `git` answer), a small outlined `Git` badge, chevron at the right; hover and focus visible. States: skeleton rows while loading, empty ("No folders here."), refused alert, and a note when the server capped the list (`truncated`).
  - Bottom line: "New folder", which turns into the name field with create and cancel in the same line; Enter in the name creates.
  - A chosen path that does not exist lists the nearest folder that exists, keeps the message of the refused path and lets New folder create the typed folder there.
  - Keyboard: ArrowUp/ArrowDown/Home/End in the list, Enter enters, Backspace goes up, Escape closes.
  - At 390 wide there is no sideways scroll; the breadcrumb cuts its middle.
  - The new-workspace dialog draws the same component under its path field.
- Name and approval mode side by side; under the mode, the text of the chosen one.
- Work folder (owner, 2026-12-27, 19:50): a field under the name and approval mode, full width, label "Pasta de trabalho", filled with the stored `WorkspaceSettings.workFolder` (default `workdocs/ai`), editable; one line below it says what it is ("Onde a IA guarda documentos, planos e especificações, relativo ao workspace. Criado quando a IA escreve ali pela primeira vez."). It stores `workFolder` in the workspace settings together with the approval mode before the workspace is created; a refused value shows its text under the field and creates no workspace.
- Global folder row (owner, 2026-12-27, 19:50; fix 2: 2026-12-27): below the work folder, a row closed by default: label "Pasta global", the current folder path in the monospace token font as text, one line of description, and the button "Alterar" at the right. "Alterar" appears only after the state was read; while the read is on its way the row says "Lendo a pasta global…" and a failed read shows the alert with "Tentar de novo" beside it. "Alterar" opens the row: a full-width folder path field (the full path is typed; the row has no folder browser) and the buttons "Salvar" (primary) and "Cancelar" (clear). An empty path is never sent: "Salvar" with an empty field shows "Informe o caminho da pasta." under the field. A typed folder not saved is not dropped in silence: pressing anything outside the row while the field holds a different path keeps the field open, says "Há uma mudança de pasta não salva. Pressione Salvar ou Cancelar." under it and returns the focus to the field. After Save or Cancel the focus returns to "Alterar". While the environment variable `HARNESS__HOME` sets the folder, the row shows the path and the sentence "Definida pela variável de ambiente HARNESS__HOME; não dá para mudar aqui." with no "Alterar". After a save the row says "Salvo. Passa a valer quando o app reiniciar. A pasta atual continua em uso até lá." and shows both the folder in use and the folder of the next start. A refused path shows its text under the field; the server gives the reason code and the screen writes the text. A failed copy or a stopped start shows an alert under the path with the text of the reason code and the folder or file it names. When the next folder is an earlier folder named by the record, the row adds one line: "Voltando para {path}: o conteúdo antigo dessa pasta é guardado ao lado como {path}.previous-<date>; nada é apagado." (English: "Going back to {path}: the older content of that folder is kept beside it as {path}.previous-<date>; nothing is deleted."). A `401` opens the approval question (PIN or configured credential), then repeats the save. The same row is drawn in Settings > General, in the general tab, under the preferences card (drawing `23` to `28`).

## 6. Texts

Keys start with `onboarding.` and live in the i18n of the plugin that draws them (`plugins/{core,providers,workspaces}/src/ui/i18n`). Do not use the group `harness.onboarding` of the application: it is another text, used by nobody.

| Where | English | Brazilian Portuguese |
|:--|:--|:--|
| Buttons of the wizard | Back · Next · Create and start · Saving… | Voltar · Próximo · Criar e começar · Salvando… |
| Skip, Test, Check again | Skip for now · Test · Check again | Pular por enquanto · Testar · Verificar de novo |
| Footer | language by its own name · Back to Settings (no theme selector) | Voltar às Configurações (sem seletor de tema) |
| Step 1 | Connect an AI | Conecte uma IA |
| | It becomes the default provider of your conversations. You can change it later. | Ela será o provedor padrão das suas conversas. Dá para trocar depois. |
| Group of the two cards | How to connect | Como conectar |
| Claude Code, asking | Looking on this computer… | Procurando neste computador… |
| ready | Installed on this computer and signed in · Ready | Instalado neste computador, com login feito · Pronto |
| absent | Not found on this computer | Não encontrado neste computador |
| | Install it with this command in a terminal, then check again: | Instale com este comando no terminal e verifique de novo: |
| not signed in | Installed, not signed in | Instalado, sem login |
| | Sign in with this command in a terminal, then check again: | Entre na sua conta com este comando no terminal e verifique de novo: |
| login to renew | The login expired. Send it a message in a terminal to renew it, then check again. | O login expirou. Mande uma mensagem a ele no terminal para renovar e verifique de novo. |
| no answer | It did not answer. Check again. | Ele não respondeu. Verifique de novo. |
| reading the models | Reading the models… | Lendo os modelos… |
| no model | It gave no model. Check again, or use a provider with a key. | Ele não informou nenhum modelo. Verifique de novo ou use um provedor com chave. |
| Copy | Copy the command · Copied | Copiar o comando · Copiado |
| Provider with a key | Provider with a key · An API address and your key | Provedor com chave · Um endereço de API e a sua chave |
| Fields | Name · API type · Address · Key · Default model · Model id | Nome · Tipo de API · Endereço · Chave · Modelo padrão · ID do modelo |
| Examples | e.g. OpenRouter · https://api.example.com/v1 · Paste the API key · Choose a model | ex.: OpenRouter · https://api.example.com/v1 · Cole a chave da API · Escolha um modelo |
| Under the model | The others are in Settings, Providers. | Os outros ficam em Configurações, Provedores. |
| Provider with no list | This provider does not list its models. Type the id of one. | Este provedor não lista os modelos. Digite o ID de um. |
| Key kept | A key is stored. Type another to change it. | Há uma chave guardada. Digite outra para trocar. |
| Test | Testing the connection… · Connected, {n} models · Connected, 1 model · Connected | Testando a conexão… · Conectou, {n} modelos · Conectou, 1 modelo · Conectou |
| Next | Saving the provider… · Asking the model… | Salvando o provedor… · Perguntando ao modelo… |
| Step 2 | Plugins | Plugins |
| | What comes with the app and what you can turn on. You can change it in Settings. | O que já vem no app e o que você pode ligar. Dá para mudar nas Configurações. |
| Headings | Already on · Optional | Já vêm ligados · Opcionais |
| Status | Turning on {name}… · Turning off {name}… | Ligando {name}… · Desligando {name}… |
| Step 3 | Your first workspace | Seu primeiro workspace |
| | Choose the folder where the AI will work. | Escolha a pasta onde a IA vai trabalhar. |
| Fields | Folder · Choose · Name · Approval mode | Pasta · Escolher · Nome · Modo de aprovação |
| Examples | /path/to/folder · e.g. My project | /caminho/da/pasta · ex.: Meu projeto |
| Next | Creating the workspace… | Criando o workspace… |
| Row in Settings, General | First-run setup · Opens the three steps of the first start again. · Open | Configuração inicial · Abre de novo os três passos do primeiro uso. · Abrir |
| Work folder field (step 3 and Settings) | Work folder · Where the AI keeps documents, plans and specs, relative to the workspace. Created when the AI first writes there. · `workdocs/ai` | Pasta de trabalho · Onde a IA guarda documentos, planos e especificações, relativo ao workspace. Criado quando a IA escreve ali pela primeira vez. · `workdocs/ai` |
| Global folder row | Global folder · Commands, skills, plugins, downloads and the key of the secrets. Changing it takes effect when the app restarts. · Change · New folder · Save · Cancel | Pasta global · Comandos, habilidades, plugins, downloads e a chave dos segredos. A mudança passa a valer quando o app reiniciar. · Alterar · Nova pasta · Salvar · Cancelar |
| Global folder, read-only | Set by the environment variable HARNESS__HOME; it cannot be changed here. | Definida pela variável de ambiente HARNESS__HOME; não dá para mudar aqui. |
| Global folder, waiting for restart | Saved. It takes effect when the app restarts. The current folder stays in use until then. · In use · After restart | Salvo. Passa a valer quando o app reiniciar. A pasta atual continua em uso até lá. · Em uso · Depois de reiniciar |
| Global folder, loading | Reading the global folder… | Lendo a pasta global… |
| Global folder, read failed | It failed: {reason} · Try again | Falhou: {reason} · Tentar de novo |
| Global folder, unsaved change | There is a folder change not saved. Press Save or Cancel. | Há uma mudança de pasta não salva. Pressione Salvar ou Cancelar. |
| Global folder, earlier folder | Going back to {path}: the older content of that folder is kept beside it as {path}.previous-<date>; nothing is deleted. | Voltando para {path}: o conteúdo antigo dessa pasta é guardado ao lado como {path}.previous-<date>; nada é apagado. |
| Global folder, failed copy | Could not switch to {path}. The current folder stays in use. | Não foi possível mudar para {path}. A pasta atual continua em uso. |

The approval modes and their texts are the keys that exist, `harness.workspace.approval.{mode,description}.*`; those of the folder browser, `harness.workspaces.field.*`. The types of API come from `PROVIDER_PROTOCOLS` and are not translated.

**Plugins**, in the manifests

| Plugin | English | Brazilian Portuguese |
|:--|:--|:--|
| chat, workspaces, side-panel, agents | Chat · Workspaces · Side panel · Agents | Chat · Workspaces · Painel lateral · Agentes |
| files, git, skills, commands | Files · Git · Skills · Commands | Arquivos · Git · Habilidades · Comandos |
| providers, usage, genui, open-in-app | Providers · Usage and costs · AI screens · Open in other app | Provedores · Uso e custos · Telas da IA · Abrir em outro app |
| terminal, ticked | Terminal: A terminal inside the app | Terminal: Terminal dentro do app |
| browser, ticked | Browser: The AI opens and uses pages. Downloads a browser if there is none | Navegador: A IA abre e usa páginas. Baixa um navegador se faltar |
| memory, ticked | Memory: Remembers between conversations | Memória: Lembra entre conversas |
| voice | Voice: Dictate in the chat. May download a voice model | Voz: Ditar no chat. Pode baixar um modelo de voz |
| remote | Remote control: Use it from your phone. May download a program | Controle remoto: Usar pelo celular. Pode baixar um programa |
| office | Office: Word, Excel and PowerPoint. Needs LibreOffice | Office: Word, Excel e PowerPoint. Precisa do LibreOffice |
| modlens | Image reading: For models that cannot see | Leitura de imagens: Para modelos que não enxergam |
| session-auto-resume | Resume conversations: Continues what stopped | Retomar conversas: Continua o que parou |

## 7. What each error says

| When | English | Brazilian Portuguese | Where |
|:--|:--|:--|:--|
| Nothing chosen | Choose how to connect. | Escolha como conectar. | alert |
| Name, address, key, model empty | Give it a name. · Type the address. · Paste the API key. · Choose a model. | Dê um nome. · Informe o endereço. · Cole a chave da API. · Escolha um modelo. | under the field |
| Address not valid | Type an http:// or https:// address, with no user, query or fragment. | Informe um endereço http:// ou https://, sem usuário, query ou fragmento. | under the field |
| 401, 403 | The provider refused the key. Check the key and the address, then test again. | O provedor recusou a chave. Confira a chave e o endereço e teste de novo. | alert |
| No answer in time | The provider took too long. Check the address and your network, then test again. | O provedor demorou demais. Confira o endereço e a sua rede e teste de novo. | alert |
| Not reached | The address did not answer. Check it, then test again. | O endereço não respondeu. Confira e teste de novo. | alert |
| Other status | The provider answered with status {status}. Check the address and the API type. | O provedor respondeu com o status {status}. Confira o endereço e o tipo de API. | alert |
| Empty list | The provider gave no model. Check the address and the API type. | O provedor não deu nenhum modelo. Confira o endereço e o tipo de API. | alert |
| The model refused | {model} did not answer. Choose another model or check your account at the provider. | {model} não respondeu. Escolha outro modelo ou confira a sua conta no provedor. | alert |
| Stored, default failed | The provider was saved, but it could not become the default. Try again. | O provedor foi salvo, mas não virou o padrão. Tente de novo. | alert |
| Plugin refused | It could not be turned on. Try again, or untick it to go on. (turned off: It could not be turned off. Try again, or tick it to go on.) | Não foi possível ligar. Tente de novo ou desmarque para seguir. (Não foi possível desligar. Tente de novo ou marque para seguir.) | under the row |
| Folder empty | Choose a folder. | Escolha uma pasta. | under the field |
| Folder, 403 | This folder is protected. Choose the folder of a project. | Esta pasta é protegida. Escolha a pasta de um projeto. | under the field |
| Folder, 400 | This folder does not exist, or it is a file. | Esta pasta não existe ou é um arquivo. | under the field |
| End not stored | It could not be saved. Try again. | Não foi possível salvar. Tente de novo. | alert |
| Work folder invalid | Use a relative path inside the workspace. | Use um caminho relativo dentro do workspace. | under the field |
| Global folder empty | Type the folder path. | Informe o caminho da pasta. | under the field |
| Global folder relative | Type the full path of the folder. | Informe o caminho completo da pasta. | under the field |
| Global folder not empty | Choose a new or empty folder, or an earlier folder of this record. | Escolha uma pasta nova ou vazia, ou uma pasta anterior deste registro. | under the field |
| Global folder inside a workspace | This folder is inside a workspace, the server folder or the data folder. Choose another folder. | Esta pasta está dentro de um workspace, da pasta do servidor ou da pasta de dados. Escolha outra pasta. | under the field |
| Global folder protected | This folder is protected. Choose another folder. | Esta pasta é protegida. Escolha outra pasta. | under the field |
| Global folder read-only | Set by the environment variable HARNESS__HOME. | Definida pela variável de ambiente HARNESS__HOME. | under the field |
| Global folder failed copy | Could not switch to {path}. The current folder stays in use. | Não foi possível mudar para {path}. A pasta atual continua em uso. | alert |
| Global folder record invalid | The folder record at {path} cannot be read. Restore or mount that file, or start with HARNESS__HOME set to the folder to use. | O registro de pasta em {path} não pode ser lido. Restaure ou monte esse arquivo, ou inicie com HARNESS__HOME apontando para a pasta a usar. | alert |
| Global folder missing | The folder {path} is missing. Mount or restore it, or start with HARNESS__HOME set to the folder to use. | A pasta {path} não existe. Monte ou restaure-a, ou inicie com HARNESS__HOME apontando para a pasta a usar. | alert |
| Global folder in use | Another running server uses the current folder, so the change waits for it to close. | Outro servidor em execução usa a pasta atual; a mudança espera ele fechar. | alert |
| Global folder lock timeout | Another server kept the folder record busy too long. Try again when it finishes. | Outro servidor segurou o registro de pasta por tempo demais. Tente de novo quando ele terminar. | alert |
| Global folder generic failure | Could not change the global folder. | Não foi possível mudar a pasta global. | alert |
| Any other | It failed: {reason} | Falhou: {reason} | alert |

401 or 403 of our own server, on any call, means a credential of the harness and not of the provider: the reason is the one of the server, never "refused the key". The test of the provider always answers 200 with its own `status`.

## 8. Focus, keyboard and names

- Order of Tab: content of the step from top to bottom, Back, the extra button, Skip, Next, language, Back to Settings. The order on the screen is the same at every width.
- The two cards are one stop: a `radiogroup` with a name; arrows move and choose, a card that cannot be chosen has `aria-disabled` and is passed over. "Check again" and "Copy" are stops of their own.
- When a page is shown, the focus goes to the region of the content (`tabindex="-1"`, `role="group"`, named by the title of the step, no outline of its own). The window is the one owner of the focus when the gate refuses: a step asks for a selector through the onboarding service (first field with an error, the alert, the first refused switch, the model field), and when it asks for none the window gives the focus back to Next.
- After "Check again", the focus stays on the button; when the button goes away, it goes to the card.
- Enter in a field presses Next, for the three steps, with the window as its one owner; a button, a text area, a select or a list that is open keeps its own Enter. Escape closes a list, a menu or the folder browser, and never the window.
- Every field is tied to its text and its error by `aria-describedby`; required fields have `aria-required` and the mark of the kit. The switch is named by the name of the plugin and described by its text.
- One `h1` (the brand, inside the card above the step bar), `h2` for the step, `h3` for the two headings of the plugins. The page is a `main`.
- Measured contrast of the drawing: the lowest text has 6.09:1 in light and 5.83:1 in dark. The disabled Back, Test and Next are the ones of the kit (`TICKET-27-12-2026-08`).
- On a touch screen the fields and the buttons of normal size have 42 (`--dcf-control-height`); the small buttons 34; the switches 28 high; no target is under 24 by 24.
- Movement: only the spinner, stopped by the global rule of reduced motion.

## 9. What changed from the approved layout, and why

| Approved picture | Here | Why |
|:--|:--|:--|
| Font, logo, icons | those of the application | the owner said they were provisional |
| Green switch, shadow, radius, greys | those of the kit and the tokens | components of the kit, tokens |
| "Aprovar edições" | "Aceitar edições", with the text the chat has for it | the same option has one name; the text of the mode is the one that exists |
| Texts of Voice, Browser, Remote control and Office | say what they download or need | asked by the owner; read in the code of each plugin |
| Nothing under the model | "The others are in Settings, Providers." | only the chosen one is turned on |
| "Verificar de novo" of normal size, no command | small, with the command and Copy | asked: say what to do |
| "OpenAI Completions" | "OpenAI Chat Completions" | the name the option has in the application |
| Theme selector under the card, light states | no theme selector; the window is always dark, and the dark pictures are the reference (owner, 2026-12-27, 19:35) | the owner asked for dark as the default theme of the application; the window keeps the person's theme untouched when it is left |
| Brand above the card (logo 24, name 18) | inside the card, centred above the bar: logo 56, name 24 px 600; one line of logo 32 beside the name under 880 px of height, all three steps together; no gradient (owner, 2026-12-27, 20:20; same look in the three steps, fix 1) | the owner approved `onboarding-brand-mock.png`; the plugins step gives 20 px of its own spacing so the stacked brand fits 900 px with no step-dependent brand |

## 10. The work folder and the global folder (owner, 2026-12-27, 19:50)

Drawing: `folders.html` in this folder (real size; `?state=<name>&theme=<light|dark>` chooses the state). Pictures: `pictures/18-workspace-work-folder-1440-dark.png` (step 3 with the work folder field and the global folder row closed), `pictures/19-global-folder-open-1440-dark.png`, `pictures/20-global-folder-refused-1440-dark.png`, `pictures/21-global-folder-readonly-1440-dark.png`, `pictures/22-global-folder-restart-1440-dark.png` (the onboarding row in its other states: the onboarding is always dark, so these four are dark only), and `pictures/23-settings-global-folder-closed-1440-light.png`, `23-settings-global-folder-closed-1440-dark.png`, `24-settings-global-folder-open-1440-light.png`, `24-settings-global-folder-open-1440-dark.png`, `25-settings-global-folder-readonly-1440-light.png`, `25-settings-global-folder-readonly-1440-dark.png` (the same row in Settings > General, light and dark). A `-390-` set of the step with the new fields is not drawn: the layout is one column below 640, as the rest of the step.

**Work folder field**: full width under the name and mode row, in the step content column (`flex flex-col gap-4`): label 14/20 medium, input 36 (`--dcf-control-height`, 42 on a touch screen), helper text 12 muted below it, placeholder `workdocs/ai`.

**Global folder row**: a bordered card row of the card surface: radius 8, padding 12, border `--dcf-harness-color-border`, background `--dcf-harness-interactive-hover`; label 14 medium, description 12 muted below it. Closed: the path in `font-mono!` 12 on `--dcf-harness-alias-code-bg` with radius 6, at the left under the description; "Alterar" (outline, small) at the right, aligned with the label. Open: under the label and description a field "Nova pasta" (full path, placeholder `/home/you/harness-home`), then the line of description of the change ("Passa a valer quando o app reiniciar. A pasta atual continua onde está.") as the helper text, then the buttons "Salvar" (primary) and "Cancelar" (clear), at the left below the field; a refusal shows its text under the field. Read-only: the path and the sentence of the environment variable, in muted 12, no button. Waiting for restart: the path in use and the next one in two `font-mono!` lines with their labels "Em uso" and "Depois de reiniciar", and, when the next folder is an earlier folder of the record, one muted line saying its older content is kept beside it as `<folder>.previous-<date>`; a failed copy or a stopped start shows an alert (`ngx-decaf-alert color="danger"`) with the text of the reason code and the folder or file it names under the description. Loading shows the muted line "Lendo a pasta global…" in place of the path; a failed read shows the alert and a "Tentar de novo" button. In Settings > General the row is one more setting item of the first card (General tab, preferences), above the form fields: it uses the card's settings item (`ngx-decaf-harness-settings-item`) with no border, radius or background of its own, the same `px-6 py-4` padding, label 14 medium and helper 12 muted of the other rows, the same divider below and the control column at the right edge of the other controls ("Alterar" ends where the selects end, x=1263 at 1440). The path sits under the helper in the left column in the monospace token font. Open: the "Nova pasta" field, its error and helper sit in the left column under the description, and "Salvar"/"Cancelar" sit right-aligned in the control column; read-only keeps the path and the sentence with no button. The bordered box of the onboarding step is chosen by the `bordered` input of the same component (off by default).
