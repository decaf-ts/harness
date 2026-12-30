# Plano: uma skill de componentes para o harness

**Recomendação:** criar a skill `harness-ui`, só para este repositório, com o gerador da biblioteca. A ficha de cada componente é o README que ele já tem. Só entram no índice os cerca de 42 componentes compartilhados, não os 199 em uso.

Já testei a ideia: com quatro trechos trocados numa cópia temporária, o gerador da biblioteca leu 220 componentes daqui (17 não desenhados) e conferiu todas as telas de plugins em cerca de 3 s.

## 1. O que falta hoje

- **Opção que não existe.** `body: "blank"` está em 16 modelos de tela e em 3 exemplos das nossas skills. `ngx-decaf-section` não tem essa entrada (tem `cardBody`) e não achei no código quem a leia. O motor só avisa no log de depuração. O mesmo ocorre com `ariaLabel` em 5 campos de `commands`, `hooks` e `skills`. Vi isso lendo o código, não rodando a tela.
- **Elemento nativo.** O commit `af49f859e` desenhou `<label>` e `<input>` na tela de execução de times, e o teste só reprovou depois (`GATES-first-round.md`). O `3f5b33612` fez igual com um `<button>` (`REPORT-push-gates.md`).
- **Peça comum feita tarde, e skill que se contradiz.** A pergunta de aprovação só virou componente comum no `d9e4c3fc1`; antes, o quadro e o canvas de workflow nem a mostravam (`REVIEW-agents-5.md`). E `which-component.md` manda **copiar** o painel do seletor de modelo, enquanto `menus-and-dialogs.md` manda usar o menu comum com busca.

## 2. A proposta

Lugar: `workdocs/ai/skills/harness-ui/`, com `SKILL.md`, `INDEX.md`, `api.json`, `blocks/` e `evals/`.

| Gerado | Escrito à mão |
|:--|:--|
| `api.json`, `INDEX.md` e a tabela de entradas e saídas dentro do README | no README: intenção, palavras em pt e en, "não serve para", exemplo, erros comuns, acessibilidade; os blocos |

- **Gerador: um só, na biblioteca.** Ele passa a receber por configuração os arquivos de entrada, o `tsconfig`, os nomes dos pacotes, o lugar das fichas e os blocos obrigatórios, hoje fixos no código. Sai na pasta `tools/` do pacote, que o `lib:sync` já traz. Copiar só a skill não funciona: o `check.mjs` importa o gerador por caminho relativo.
- **Como acha os componentes:** lê o `public-api.ts` de cada plugin. Primeiro `core` (34), depois os 8 de outros plugins que alguém de fora usa. Os demais entram só no `api.json`, como internos, para a conferência. Ficam fora `undrawn/`, `src/ui/agent` e o `dummy`.
- **Conferência:** precisa aprender nossas diretivas. Dos 73 avisos do teste, 53 são alarme falso (`harnessInnerAria`, dica, marca de posição); 18 são opções de modelo a examinar e 2 são de README.
- **Blocos, nesta ordem:** página de configurações; lista com vazio e carregando; menu de linha; janela com formulário; aba do painel direito; passo do onboarding. Nos títulos de 1.209 commits desde 19/12, configurações aparecem em 112, listas e estados em 75, menus em 46, painéis em 32, janelas em 30 e onboarding em 21.
- **Biblioteca:** botão, campo, seletor, selo e gráfico ficam em `decaf-angular-ui`, que ainda não está aqui e precisa vir junto. O nosso índice só aponta para ela e diz a exceção (por exemplo, vazio é `ngx-decaf-harness-settings-empty`).

## 3. Como continua verdadeira

- `npm run ui-skill` gera. Um teste em `tests/unit/structure` reprova quando a tabela está velha, quando um componente compartilhado não tem ficha, ou quando uma tela usa entrada que não existe.
- **Custo:** cerca de 3 s e 780 MB de memória por rodada. Os dois testes de estrutura de hoje levam 3 s. Este repositório não tem gancho de commit; o teste roda junto com eles, sem gancho novo.

| Skill atual | Sai para `harness-ui` | Fica |
|:--|:--|:--|
| `harness-ui-components` | `which-component` (tabela) e `menus-and-dialogs` | dono, pasta, nomes, estilo, transporte |
| `harness-settings` | tabela de `references/components.md` | modelo ou layout, contrato, salvar |
| `harness-plugin` | nada | tudo |

O texto que sai é apagado na origem e vira um link.

## 4. Quem usa

**Uma skill só.** Quem escreve plugin fora do repositório não tem tela: a skill `harness-ui-contrib` do `creator` diz isso, e a tela é compilada com a aplicação. Levar um guia para lá ensinaria algo que não funciona. Quando isso mudar, o mesmo gerador faz uma versão para o `creator`.

## 5. Tamanho

Tarefa comum: painel com lista, menu e janela. Conta por tamanho de arquivo, 4 letras por token.

| | Hoje | Com a skill |
|:--|--:|--:|
| Skills do harness | 13,5 mil | 11,2 mil |
| `SKILL.md`, índice e um bloco | 0 | 4,4 mil |
| Três READMEs | 2,9 mil | 2,9 mil |
| **Total** | **16,4 mil** | **18,5 mil** |

A leitura inicial **sobe cerca de 2 mil**. O ganho esperado é procurar menos em telas vizinhas e refazer menos; isso ainda não foi medido, e a entrega 1 mede. Um índice com os 199 custaria cerca de 12 mil sozinho; por isso só os compartilhados.

## 6. Entregas

Estimativas aproximadas de tempo de agente, sem contar a sua revisão.

| # | Entrega | Tempo |
|:--|:--|:--|
| 1 | Medida de antes; gerador com configuração; `decaf-angular-ui` aqui; dez componentes; conferência das telas; medida de depois | 1 a 2 h |
| 2 | Blocos de configurações, lista e menu; limpeza das skills atuais | 40 a 60 min |
| 3 | Blocos de janela, painel e onboarding | 30 a 45 min |
| 4 | Os outros 32 compartilhados; o teste passa a exigir ficha | 40 a 60 min |

**Os dez primeiros**, por número de plugins que os usam (templates e decoradores, sem testes, histórias e não desenhados): `settings-item` (21), `modal` (10), `menu` (10), `settings-empty` (8), `settings-card` (7), `settings-rows` (6), `resize-handle` (5), `modal-section` (4), `approval-question` (4) e `pin` (4).

**Prova.** Os evals da biblioteca só medem a escolha (40 de 40, com 40 das 60 perguntas). Aqui, além de 20 perguntas de escolha, um agente novo faz 4 telas numa cópia descartável, antes e depois, com o mesmo modelo. Contamos componente certo, entradas inexistentes, elementos nativos, arquivos abertos e tokens. Se a entrega 1 não reduzir os erros, paramos ali.

## 7. O que eu não faria, e perguntas

Não faria: ficha para os cerca de 157 componentes internos; uma cópia do gerador; guia separado do README; gancho de commit; reescrever componentes para caberem na skill.

1. **A ficha é o README, ou um guia separado como na biblioteca?** Recomendo o README: 212 de 213 componentes já têm um, e um guia separado diria tudo duas vezes.
2. **Posso mudar o gerador na biblioteca?** Recomendo sim, depois que a outra sessão terminar lá. Sem isso, a saída é uma cópia temporária, com data para acabar.
3. **Entrada inexistente reprova já, ou só avisa?** Recomendo reprovar desde a entrega 1, depois de examinar os 18 casos de hoje e corrigir os que forem erro.

<!-- STATUS: DONE -->

## Respostas do dono (28/12/2026)

- **Aprovado, seguindo o padrão da `for-angular`:** a ficha é o README do componente, o gerador da biblioteca pode ser alterado e uma entrada que não existe reprova, depois de examinar os casos presentes.
- **Modelo de página: `<Nome>Page.ts`**, como na biblioteca. O harness está desatualizado: renomear os `*PageModel.ts`, com as skills e a documentação que os citam.
- Começa depois dos ajustes do ramo `desktop-windows`, que mexem nos mesmos arquivos.
