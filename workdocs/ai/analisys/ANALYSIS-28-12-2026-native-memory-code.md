# Memória nativa do fork: análise do código

**Veredito:** ai-memory pode guardar e recuperar conhecimento, mas não substitui integralmente o plugin do Harness sem integração adicional. [M/src/backend/bundle.ts:247,360; A/crates/ai-memory-mcp/src/server.rs:3216,5922]
A lacuna decisiva é a entrega por passo e o contrato View/ações do Harness, não a falta de busca ou armazenamento. [M/src/backend/services/MemoryViewService.ts:79; M/src/backend/providers/local.ts:358; A/crates/ai-memory-mcp/src/server.rs:3216]
A memória nativa é outro motor: injeta contexto, consolida e tem artefatos de continuidade próprios; está desligada no fork até ser explicitamente ativada. [N/lib/index.js:16948,17059; F/src/memory/shared/native-gate.ts:6]
A substituição exige adaptador, preservação das garantias e migração seletiva; equivalência de todas as funções nativas exige trabalho adicional. [M/src/backend/providers/local.ts:395,478; N/lib/index.js:339]
Não há medição de esforço nesta análise: os custos abaixo são dimensões de implementação e operação, não estimativas de prazo. [M/src/backend/bundle.ts:360; A/crates/ai-memory-mcp/src/server.rs:5037]

N = `<dsh>/src/native/memory`; F = `<dsh>`; M = `plugins/memory`; A = `<ai-memory>`. Referências apontam para o checkout examinado.

## README versus implementação

| Alegação | O código mostra |
|---|---|
| Recuperação automática e sem instruções [N/README.md:134] | Há hook `agent/pre-step` e contexto dinâmico; o texto de orientação também manda o modelo chamar `memory_recall`, portanto a afirmação não descreve todas as modalidades de busca. [N/lib/index.js:16948,17059,339] |
| Consolida toda conversa [N/README.md:136] | Há consolidação no fim do turno, mas desligamento, mínimo de 240 caracteres, intervalo padrão de 30 minutos e teto diário de oito limitam a execução. [N/lib/index.js:679,681,683,694,13270,13279] |
| Skills cristalizam de evidências [N/README.md:137,163] | Há procedimentos e injeção habilitada, mas o próprio código diz que não existe caminho de promoção automática; escrita ou ativação é manual/modelo. [N/lib/index.js:985,991,995,1001] |
| Handoff por limite, ligado por padrão [N/README.md:142,191] | `handoffEnabled` e `waterLevelAutoHandoff` são verdadeiros, mas `autoContinueEnabled` é falso e a cadeia exige ambos; não presume continuação automática com os padrões. [N/lib/index.js:709,768,773,5375,8802] |
| Busca semântica e piso lexical [N/README.md:144] | Implementação tem mecanismo JS e pontuação densa; falha retorna `null` para fallback lexical, e modelo ausente lança erro na inicialização semântica. Disponibilidade efetiva depende de assets. [N/lib/semantic-js.js:245,327,497] |
| Importação de outras memórias [N/README.md:140] | A orientação distingue busca por palavra-chave em sessões externas; a rota de importação exige sessão e workspace vinculados. Não verifiquei todas as fontes. [N/lib/index.js:339,20324] |
| Higiene impede credenciais em prompts [N/README.md:141] | Há orientação para não guardar segredos e controles de escrita; isso não prova ausência universal de credenciais ou eficácia completa dos filtros. [N/lib/index.js:339; N/lib/memory-writer.js:1] |

## As três memórias

| Aspecto | Nativa do fork | Plugin Harness | ai-memory |
|---|---|---|---|
| Integração | `skt-memory` monta o motor apenas com `nativeEnabled === true`, depois de obter cinco serviços; exige reinício para mudar a montagem. Teste cobre valores ausente, falso e verdadeiro. [F/src/memory/host.ts:785; F/src/memory/shared/native-gate.ts:6; N/wire.ts:13,29,64; F/src/memory/__tests__/native-default.test.ts:27] | Bundle registra fontes, hooks, ferramentas e skills, conforme ajustes; `useMemory=false` remove contexto de memória. [M/src/backend/bundle.ts:175,181,247,287,360,374,381] | Expõe consulta, leitura e escrita por MCP; para DSH, a instalação documenta ponte de hooks e MCP. O hook DSH deixa handoff para consulta explícita. [A/crates/ai-memory-mcp/src/server.rs:3216,5037,5922; A/docs/mcp-install.md:706; A/hooks/dsh/session-start.sh:2] |
| Estado e recuperação | Notas de usuário/projeto e diário; trechos lexicais e semânticos, contexto inserido pelo host. [N/lib/index.js:339,17059; N/lib/recall-passages.js:29; N/lib/semantic-js.js:497] | Camadas de trabalho, projeto e entre sessões; busca literal, relevância por palavras e recordação ordenada. [M/src/backend/services/LayeredMemoryService.ts:441; M/src/backend/providers/local.ts:425] | Páginas por projeto, consulta e leitura separadas, com precondições opcionais de versão na escrita. [A/crates/ai-memory-mcp/src/server.rs:3216,5037,5166,5922] |
| Escrita e contexto | Consolidação condicionada; quadro versionado e livro de handoff próprios. [N/lib/index.js:13279,3792,4021] | View fixa revisão e autoriza rotas/ações; recibo de mutação e guarda de aprovação. [M/src/backend/services/MemoryViewService.ts:79; M/src/backend/providers/local.ts:358,395,496; tests/integration/server/memory-guard-ask.test.ts:87] | Página pode exigir `expected_page_id`; isso protege a página, mas não demonstra o contrato View nem a entrega por passo do Harness. [A/crates/ai-memory-mcp/src/server.rs:2119,5166; M/src/backend/bundle.ts:360] |
| Continuidade | Handoff e quadro em arquivos; continuação automática desligada nos padrões examinados. [N/lib/index.js:709,773,3792,4021] | Snapshot e entradas persistentes, além de skills filtradas por agente. [M/src/backend/services/LayeredMemoryService.ts:49,441] | Handoff entre sessões e recuperação sob demanda; no DSH o hook não o injeta automaticamente. [A/hooks/dsh/session-start.sh:2; A/crates/ai-memory-mcp/src/server.rs:1302] |

## Lacunas e custo para substituir

- **Entrega ao agente e ciclo de vida:** ai-memory oferece chamadas MCP, mas não há integração equivalente identificada no bundle Decaf que consulte e insira memória em cada passo. Custo: adaptador de ciclo de vida, limites de contexto, desligamento por sessão e testes de indisponibilidade; uma consulta manual não é equivalência. [M/src/backend/bundle.ts:247,287,360; A/crates/ai-memory-mcp/src/server.rs:3216]
- **View, revisão, rotas e recibos:** precondição de página não substitui por si só grants por fonte, orçamento de ações, recibo confirmado e aprovação do Harness. Custo: preservar a camada de protocolo/guarda ou implementá-la sobre o armazenamento remoto e testar concorrência e falhas. [M/src/backend/services/MemoryViewService.ts:79; M/src/backend/providers/local.ts:358,395,478; A/crates/ai-memory-mcp/src/server.rs:5166; tests/integration/server/memory-guard-ask.test.ts:87]
- **Camadas e skills:** transformar entradas de trabalho voláteis e persistentes em páginas requer mapeamento de escopo, descarte da sessão, catálogo e filtro das skills do agente. Custo: migração, compatibilidade e testes de isolamento; não atribuir isolamento por repositório à camada `project` sem validá-lo. [M/src/backend/services/LayeredMemoryService.ts:49,175,441; M/src/backend/bundle.ts:381]
- **Recursos nativos além do plugin atual:** recuperação inserida pelo host, importação de fontes externas, quadro/ledger e controle de água/continuação exigem integração ou porte próprios. O ai-memory tem handoff e busca, mas os contratos e gatilhos observados são diferentes. Custo: adaptação de UI, eventos, importadores e testes; não é necessário portar esses recursos para manter somente a paridade do plugin atual. [N/lib/index.js:339,3792,5375,17059; A/hooks/dsh/session-start.sh:2]
- **Operação:** introduzir servidor/ponte e migração dos dados existentes altera implantação e disponibilidade; custo inclui configuração, recuperação e gestão de falhas. [A/docs/mcp-install.md:706; M/src/backend/bundle.ts:181]

## Limites da verificação

- Leitura estática; nenhum teste executado, tela aberta, servidor iniciado, instalação, rede ou conteúdo de memória alterado. Os testes citados são evidência de intenção, não resultado desta execução. [F/src/memory/__tests__/native-default.test.ts:27; tests/unit/plugins/memory/view-protocol.test.ts:117]
- Não foi verificada exaustivamente a ausência de recursos no ai-memory, nem medidos qualidade de busca, custo de tokens, desempenho, isolamento ou higiene. A conclusão é limitada aos caminhos examinados. [A/crates/ai-memory-mcp/src/server.rs:3216; N/lib/index.js:339]
- O checkout nativo registra cópia vendorizada 3.3.17 com patches; seu VENDOR descreve asset de navegador enquanto o fio atual diz que usa TypeScript da casa. Prevaleceu o fio atual para a descrição de montagem. [N/VENDOR.md:3,18; N/wire.ts:10]
- Página solicitada: ID `01a2be59-dc83-7422-b8bf-281fba262fc2`, `truncated: false`, 1355 caracteres; `ai-memory --help` consultado. Tokens de entrada e saída: not available. Nenhum símbolo de código documentado ou alterado.

STATUS: DONE
