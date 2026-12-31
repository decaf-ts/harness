**Para retomar trabalho entre Claude Code e Codex, vence o ai-memory.** Os hooks registram a atividade e entregam a passagem de sessão ao próximo agente. [A/docs/usage.md:17–36, `ai-memory install-hooks --help`]
**Para controlar o que o agente Decaf lê e grava durante um turno, vence o Harness.** A visão fixa a revisão e limita as ações disponíveis. [PARITY.md:769–772, tests/unit/plugins/memory/view-protocol.test.ts:30–117]
**Recomendo manter os dois com uma fronteira clara.** Use o ai-memory para histórico e decisões de projeto e o Harness para contexto de trabalho e skills do agente. [A/README.md:744–757, plugins/memory/README.md:37–56]
**Evite sincronizar tudo.** A captura automática e a escrita sujeita à aprovação têm regras diferentes. Copie só decisões revisadas quando houver necessidade. [A/README.md:68–71, plugins/memory/AGENTS.md:51–69]
**Se for preciso escolher um só para trabalhar em vários editores, escolha o ai-memory.** A busca atravessa projetos e a passagem de sessão funciona entre clientes. [MCP `memory_query`, A/docs/usage.md:17–41]

## Comparação

A = `<ai-memory>` (A/Cargo.toml:38–43). M = `plugins/memory`. MCP indica a descrição da ferramenta disponível nesta sessão.

| Critério | Harness | ai-memory |
|---|---|---|
| Captura | O gancho antes de cada passo monta contexto a partir das entradas existentes. O agente pode solicitar uma mutação. Não encontrei coleta automática de conversas nesse fluxo. [M/src/backend/bundle.ts:246–255,360–384, M/README.md:47–54] | Hooks registram prompts, chamadas de ferramentas e limites de sessão. O servidor consolida observações em páginas. Captura de trecho da resposta final exige adesão. [A/README.md:68–71,751–757, `ai-memory install-hooks --help`] |
| Armazenamento | Trabalho em RAM por sessão. Projeto e entre sessões em `harness_memory_entries` via ModelService, com arquivos por padrão e opções RAM ou CouchDB. [M/README.md:37–39, M/AGENTS.md:62–64, PARITY.md:767–768] | Markdown versionado em `wiki/` é a fonte principal. Índices SQLite em `db/` são reconstruíveis. `raw/` guarda segmentos higienizados de fluxos gerenciados. [A/README.md:744–754, `ai-memory --help` → reindex] |
| Escopo | O provedor local lê por camada e usa o ID da sessão para trabalho. A leitura persistente consulta a camada. Não atribuir isolamento por repositório ao nome “projeto”. [M/src/backend/services/LayeredMemoryService.ts:197–204,784, M/src/shared/models/MemoryEntry.ts:70–78] | Workspace e projeto, busca global explícita, perfil transversal e observações por sessão. A busca de projeto também pode trazer preferências globais. [MCP `memory_query`, `memory_read_session_observations`, `ai-memory --help` → profile] |
| Busca e ordem | Busca por trecho sem distinguir maiúsculas. `related` procura palavras de mais de três caracteres. `recall` prioriza importância e depois atualização mais recente. [M/src/backend/providers/local.ts:425–459] | Combina posições de busca textual FTS5, entidades e vizinhos do grafo por RRF, com vetores opcionais. Evidência de sessões e autoridade da fonte ajustam a ordem. [A/README.md:751–757] |
| Contexto do agente | O núcleo repassa `useMemory` ao evento `agent/pre-step`. O plugin reutiliza visão e instantâneo no turno. Com a opção desligada, retira seções e ferramentas de memória. [src/backend/core/agent/AgentLoopService.ts:1207–1216, M/src/backend/bundle.ts:287–344, M/README.md:49–54] | O início da sessão pode inserir a passagem de trabalho. O agente consulta páginas sob demanda e pode pedir síntese com modelo. [A/docs/usage.md:17–36, MCP `memory_query`] |
| Custo | Limites padrão de 64 Ki caracteres para projeção e 64 Ki para instantâneo, separados. Reusar a montagem economiza processamento, mas o texto pode voltar ao modelo a cada passo. [M/src/shared/constants.ts:23,52, M/src/backend/bundle.ts:249–255] | Captura, busca e passagem dispensam chamadas extras ao modelo por padrão. Texto inserido ainda ocupa contexto. O painel acompanha tokens por resposta e sessão. [A/README.md:68–71, A/docs/usage.md:1040–1049,1064–1073] |
| Continuidade | Entradas persistentes podem voltar em outra sessão. O perfil também tem texto `memory` e a opção `useMemory`, normalmente verdadeira. [M/README.md:37–39, src/backend/core/studio/AgentProfileService.ts:1540–1556] | Passagem de uso único, automática ao encerrar ou manual com prioridade. Há caixa de mensagens entre projetos e retomada gerenciada entre ferramentas. [A/docs/usage.md:17–41, MCP `memory_handoff_accept`, `ai-memory --help` → message, run] |
| Manutenção | Adição, substituição e remoção de entradas. A evolução automática de skills ficou fora do porte. [PARITY.md:767,774] | Expiração por prazo, limpeza de registros episódicos, detecção de duplicatas e contradições, propostas de melhoria sujeitas a revisão. [MCP `memory_query`, `memory_forget_sweep`, `memory_auto_improve`, `ai-memory --help` → lint, pending-writes] |
| Privacidade | Conteúdo citado com regra contra injeção, permissões de leitura no servidor, aprovação de escrita e referências a segredos. [M/AGENTS.md:51–69] | Higienização antes de armazenar. A captura padrão admite projetos salvo exclusão. Há opção de lista de inclusão, exclusão de prompts do Claude Code e permissões por projeto. [A/README.md:68–71, `ai-memory install-hooks --help`, `ai-memory --help` → project] |
| Uso local e dependências | Plugin TypeScript do workspace npm, provedor local único, sem rede na configuração padrão da memória. [M/README.md:40–42,67–70,106–110, M/AGENTS.md:62–64] | Binário com SQLite incorporado e MCP por stdio ou HTTP. Operação offline documentada. Hooks precisam alcançar o servidor, que pode ser local. [A/Cargo.toml:127,154, A/README.md:192,751, `ai-memory install-hooks --help`] |
| Licença | AGPL-3.0. [M/package.json:152] | MIT no código local. [A/Cargo.toml:41] |
| Testes | Há testes de revisão fixada, limites, recibos e aprovação no servidor. [tests/unit/plugins/memory/view-protocol.test.ts:57–198, tests/integration/server/memory-guard-ask.test.ts:54] | Há testes de passagem entre transportes e isolamento por operador, além de testes de busca. [A/crates/ai-memory-mcp/tests/suite/handoff_identity.rs:197–234, `rg --files crates -g '*search*rs'` em A] |

## O que cada um oferece de específico

**Harness.** O agente só executa identificadores oferecidos pela visão atual. Uma escrita precisa de recibo de sucesso com data válida. Skills podem ser catalogadas pela memória e filtradas pela seleção do agente. [M/AGENTS.md:65–69, M/src/backend/services/LayeredMemoryService.ts:61–85, M/README.md:55–56]

**Autoria e estado.** Tiago iniciou o porte em `08592766e` e passou à v2 em `b431cbaaa`. Demersonpdmfc trabalhou no contrato, na interface e na seleção de skills. O histórico registra uma etapa em revisão e alterações posteriores. [`git log --format="%an %h %s" -- plugins/memory` → ef03e28ef, d7f2fc4b7, 9d33bbab0, 8c4bd9761]

O porte tem backend, configurações e testes. Considero-o funcional no escopo declarado, com lacunas explícitas na leitura por ramo, nas fontes de documentos e nos provedores de nuvem. [PARITY.md:738–764,781–783]

**Ativação.** A lista padrão de inicialização exclui memória. O assistente de primeira execução oferece o plugin opcional já marcado. A escolha do usuário pode, portanto, mudar o resultado. [src/backend/core/config.ts:289–303, M/package.json:89–90]

**Tela.** Há formulário de configurações e indicação de estado com link nas informações da sessão. A tela de gestão de skills existe, mas nenhuma rota ou slot a exibe. Os tipos da API descrevem renomeação, fusão e descoberta, sem comprovar acesso pela interface. [src/frontend/src/app/plugins/plugins.generated.ts:35, M/AGENTS.md:25–31, plugins/core/src/ui/api/harness-memory.types.ts:3–10,38–60]

**ai-memory.** A pessoa pode revisar Markdown, recuperar versões e reconstruir índices. O agente pode localizar evidências de sessões anteriores e transferir trabalho entre clientes. Há ferramentas de diagnóstico de cobertura e contaminação entre projetos. [A/README.md:744–757, `ai-memory --help` → doctor, audit-contamination, restore-page, reindex]

**Fronteira entre ferramentas.** Claude Code e Codex têm suporte explícito. A opção `dsh` documenta a ponte do DeepSeek Harness e exige recuperar a passagem via MCP. Não encontrei integração automática equivalente para o Decaf. [A/docs/mcp-install.md:18–20, `ai-memory install-hooks --help` → dsh, M/src/backend/bundle.ts:360–413]

## O que ficou sem verificação

- O binário instalado é 3.7.5 e o checkout local declara 3.4.5. As referências ao código e à documentação local descrevem essa revisão. A leitura MCP de `prompts/memory-compare.md` confirmou acesso à página inteira, sem comprovar a configuração dos hooks. [`ai-memory --version`, A/Cargo.toml:38, MCP `memory_read_page`]
- O README do plugin cita dsh-mnemon 0.5.48. Usei 0.5.59 como referência do porte porque o mapa de paridade e as instruções do pacote registram a atualização. [M/README.md:34–35, M/AGENTS.md:5–8, PARITY.md:738–746]
- A análise foi estática. Não executei testes, abri telas, iniciei serviços ou medi precisão, latência, tokens, isolamento efetivo ou eficácia da higienização.
- Tokens desta análise, entrada e saída indisponíveis.

STATUS: DONE
