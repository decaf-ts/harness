# src-boundaries

**Approved**: 2026-12-16 - user: "sim, deixa um prompt para o implementador na pasta"

## Problem

O `src/` do `@decaf-ts/harness` não tem fronteira de dependência entre pastas. O
app Angular vive dentro da biblioteca (`src/client`) e importa direto do runtime
Node (`src/core`: 29 imports, dos quais 21 de `core/errors`), o que só funciona
porque os arquivos importados hoje não usam `node:` — nada impede o próximo de
usar. `src/plugins` importa `src/server/env` (2), `src/acp` importa `src/core`
direto (3), `src/cli` importa `src/plugins` (1). O typecheck e o Jest da
biblioteca precisam excluir `src/client` à mão. `src/index.ts` exporta domínios
inteiros (`task`, `project`, `board`, `devops`, `ai`, `scoping`) como API
pública. `apps/cli` é uma casca que só reexporta `src/cli`. Quem paga é quem
mexe no repo: não há regra que diga onde um código pode ir, e uma violação só
aparece quando quebra em runtime no navegador.

Evidência: levantamento de imports em `___planning/estrutura-proposta.md`
(16/12/2026).

Quando isso entrar: cada pasta de `src/` tem uma regra de importação que o
`npm run lint` impõe, o frontend mora em `frontend/` fora da biblioteca e só
importa contratos de `src/shared`, e a API pública do pacote é `shared` + o
contrato de plugin.

## Shape

Reusa o ESLint já configurado (`eslint.config.js`, regra nativa
`no-restricted-imports`) e os testes Jest existentes; nada de dependência nova.
As regras que decidem o resultado são as fronteiras, verificadas por um teste
unitário que roda a API do ESLint sobre arquivos sintéticos em cada pasta.

1. arquivos puros hoje no core (`errors.ts`, `session/models.ts`,
   `session/projections.ts`, `llm/decorators.ts` e os tipos que eles exigem)
   -> `src/shared/` (new) - sem `node:`, Nest ou Angular
2. `src/core` (exists) importa `src/shared` no lugar dos arquivos movidos
3. `src/server/env.ts` (exists) -> `src/core/config.ts`; `src/plugins`, `src/server`, `src/sdk`
   e `src/cli` importam a config de lá
4. `src/acp` (exists) passa a importar só `src/sdk` e `src/shared`
5. `src/cli` (exists) deixa de importar `src/plugins`; `src/bin/cli.ts` vira
   `src/cli/bin.ts`
6. `src/client` -> `frontend/` (door 3), `app/core` -> `app/runtime`; importa só
   `src/shared` (via `@decaf-ts/harness/shared`), `<plugin>/shared`,
   `<plugin>/ui`, `@decaf-ts/harness-plugin-sdk`
7. `eslint.config.js` (exists) - um bloco `no-restricted-imports` por pasta
   (door 4)
8. out: `package.json` `exports` ganha `./shared` (door 1); `src/index.ts`
   reduzido (door 2)

```mermaid
flowchart LR
  cli["7. cli"] --> acp["acp"] --> sdk["sdk"] --> server["server"] --> plugins["3. plugins"] --> core["2. core"] --> shared["1. shared (new)"]
  cli --> server
  frontend["6. frontend (door 3)"] --> shared
  envOld["3. src/server/env.ts"] -.move.-> core
  lint["7. eslint.config.js"] -.impõe.-> cli & acp & sdk & server & plugins & core & shared & frontend
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `src/core/errors.ts` (base `HarnessError`) passa a ser `src/shared/errors.ts`; todo `import` de `core/errors` em `src`, `plugins/*/src` e `tests` muda |
| stored data | nada a migrar: só caminhos de código mudam; models decorados mantêm nome de tabela e campos |
| readers | scripts (`start`, `tsc`, Jest, ESLint), `tests/e2e/*.mjs`, `AGENTS.md`, `src/core/AGENTS.md`, `src/client/AGENTS.md`, `PARITY.md`, `README.md` que citam `src/client` ou `src/bin` |
| readers | consumidores de `@decaf-ts/harness` raiz: nenhum plugin nem teste hoje; só 11 exemplos em doc comments de `src/core` |

Data: none - só organização de código; nenhum dado persistido muda.

## Surface

None - nenhuma rota HTTP muda; a mudança na API de import do pacote (`./shared` novo, raiz reduzida) está nas doors 1 e 2.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. subpath público `shared` | `"./shared": { "import": { "types": "./lib/types/shared/index.d.mts", "default": "./lib/esm/shared/index.js" }, "require": { "types": "./lib/types/shared/index.d.cts", "default": "./lib/cjs/shared/index.cjs" } }` | pacote `@decaf-ts/harness-shared` separado: mais um pacote para versionar e publicar sem ganho de isolamento |
| 2. API raiz reduzida | `src/index.ts` = `export * from "./shared"` + tipos do contexto de plugin + `llmProvider` e seus tipos; versão `0.5.0` | manter os exports de domínio: congela `task`/`board`/... como API pública antes de virarem plugin |
| 3. pasta do frontend | `frontend/` na raiz com `angular.json`, `tsconfig.app.json`, `src/main.ts`, `src/app/`; build continua em `dist/client` | `apps/web/`: um nível vazio com um único app; `app/`: colide com `src/app` do Angular |
| 4. padrão de fronteira | blocos `{ files: ["src/<pasta>/**/*.ts"], rules: { "no-restricted-imports": ["error", { patterns: [...] }] } }` em `eslint.config.js` | `eslint-plugin-boundaries`/`import/no-restricted-paths`: dependência nova para o que a regra nativa já cobre |

- Nothing else in this change is hard to reverse

## Criteria

### S1: `src/shared` existe e é puro (P1)

Os contratos que frontend, core e plugins compartilham ficam numa pasta sem
runtime Node.

**Acceptance Criteria**

1. The harness SHALL contain `src/shared/index.ts` exportando `HarnessError`,
   `SessionNotFoundError`, `ToolExecutionError`, `LlmServiceError`,
   `PluginLoadError`, `asHarnessError`, os models de `session/models.ts`, as
   projeções de `session/projections.ts` e `llmProvider`
2. The harness SHALL NOT contain `src/core/errors.ts`, `src/core/session/models.ts`,
   `src/core/session/projections.ts` nem `src/core/llm/decorators.ts` (sem shim)
3. IF um arquivo em `src/shared/` importa `node:*`/`@nestjs/*`/`@angular/*` THEN `npm run lint` SHALL falhar
   (vale também para caminho relativo fora de `src/shared/`)
   - `import { readFile } from "node:fs"` em `src/shared/x.ts` → erro;
     `import { Model } from "@decaf-ts/decorator-validation"` → aceito
4. WHEN `npm run build` termina THEN `require('@decaf-ts/harness/shared')` SHALL expor `HarnessError`
   (comando `node -e`, código 0)

### S2: fronteiras por pasta impostas pelo lint (P1)

**Acceptance Criteria**

5. IF um arquivo em `src/core/` importa outra pasta de `src/` THEN `npm run lint` SHALL falhar
   (exceto `src/shared`; `@decaf-ts/harness-*` também falha)
6. IF um arquivo em `src/plugins/` importa `src/server` THEN `npm run lint` SHALL falhar
   (idem para `src/sdk`, `src/acp`, `src/cli`)
   - `import { env } from "../server/env"` em `src/plugins/x.ts` → erro
7. IF um arquivo em `src/server/` importa `src/sdk` THEN `npm run lint` SHALL falhar
   (idem para `src/acp`, `src/cli`)
8. IF um arquivo em `src/sdk/` importa `src/acp` THEN `npm run lint` SHALL falhar
   (idem para `src/cli`)
9. IF um arquivo em `src/acp/` importa `src/core` THEN `npm run lint` SHALL falhar
   (idem para `src/server`, `src/plugins`)
10. IF um arquivo em `src/cli/` importa `src/plugins` THEN `npm run lint` SHALL falhar
    (idem para `src/core`; `src/server`, `src/sdk`, `src/acp`, `src/shared` aceitos)
11. IF um arquivo em `frontend/src/` importa `src/core` THEN `npm run lint` SHALL falhar
    (idem para `src/plugins`, `src/server`, `src/sdk`, `src/acp`, `src/cli`, `@decaf-ts/harness-*/backend`)
    - `import "../../../src/core/agent/Agent"` → erro;
      `import { HarnessError } from "@decaf-ts/harness/shared"` → aceito;
      `import "@decaf-ts/harness-genui/ui"` → aceito
12. The repository SHALL pass `npm run lint` with exit code 0 at `HEAD`
    (as violações atuais `plugins → server/env` ×2, `acp → core` ×3,
    `cli → plugins` ×1 e `client → core` ×29 corrigidas)
13. The harness SHALL NOT contain `src/server/env.ts`; SHALL contain `src/core/config.ts`
    exportando `env` e os helpers que `env.ts` exportava

### S3: frontend fora da biblioteca (P1)

**Acceptance Criteria**

14. The repository SHALL NOT contain `src/client/`; SHALL contain `frontend/angular.json`,
    `frontend/tsconfig.app.json`, `frontend/src/main.ts` e `frontend/src/app/runtime/`
    (ex-`app/core`), e SHALL NOT contain `frontend/src/app/core/`
15. WHEN `cd frontend && npx tsc -p tsconfig.app.json --noEmit` roda THEN SHALL
    sair com código 0
16. WHEN o frontend é construído THEN o build SHALL gravar em `dist/client/browser/`
    (caminho que o servidor já serve)
17. The `npm start` script SHALL subir o frontend com `cd frontend && ng serve`
18. The root `tsconfig.json` e `jest.config.cjs` SHALL NOT citar `src/client`
19. The frontend SHALL usar as dependências do `package.json` raiz (sem
    `frontend/package.json`)

### S4: CLI sem casca (P2)

**Acceptance Criteria**

20. The repository SHALL NOT contain `apps/cli/` nem `src/bin/`; SHALL contain
    `src/cli/bin.ts`
21. WHEN `npm run build` termina THEN `node bin/harness.cjs --help` SHALL sair com
    código 0

### S5: convenção de testes (P2)

**Acceptance Criteria**

22. The repository SHALL NOT contain `tests/unit/client/`; os testes unitários de código Angular
    (componentes, services, pipes) SHALL ser `*.spec.ts` ao lado do arquivo testado em `frontend/src/`
23. The repository SHALL contain os testes de integração do frontend em `tests/integration/frontend/`
    (ex-`tests/integration/client/`), fora de `frontend/src/`
24. WHEN `npm run test:unit` roda THEN SHALL executar os `*.spec.ts` de
    `frontend/src/` e os `*.test.ts` de `tests/unit/` e sair com código 0
25. The harness SHALL NOT contain arquivos `*.test.ts` ou `*.spec.ts` sob `src/`

### S6: API pública reduzida (P2)

**Acceptance Criteria**

26. The `src/index.ts` SHALL exportar só `./shared`, os tipos do contexto de
    plugin (`BundleContext`, `HarnessBundle`, `HarnessPluginManifest`,
    `PluginStatus`) e `llmProvider` com seus tipos
27. The `package.json` `version` SHALL ser `0.5.0`
28. The doc comments `@example` em `src/` SHALL NOT importar de
    `@decaf-ts/harness` um símbolo que a raiz não exporta mais

### S7: documentação acompanha (P2)

**Acceptance Criteria**

29. The docs `AGENTS.md`, `src/core/AGENTS.md`, `PARITY.md` e `README.md` SHALL descrever
    `src/shared`, `frontend/` e as fronteiras, e SHALL NOT citar `src/client` nem
    `src/bin`; `frontend/AGENTS.md` SHALL existir (ex-`src/client/AGENTS.md`)
30. The `tests/e2e/*.mjs` SHALL NOT citar `src/client`

## Out of scope

| Excluded | Why |
| --- | --- |
| mover domínios de produto do `core` para plugins | etapa seguinte da proposta; esta spec só cria fronteiras |
| `frontend/package.json` próprio (workspace) | usuário: "so mover a pasta, o processo de instalação continua igual" |
| reorganizar `frontend/src/app` em `features/`, fatiar `HarnessApiClient` | conversa da estrutura do app ainda aberta |
| migrar os 26 plugins para o contrato de três faces | spec própria |
| renomear `src/server/host` | expõe `/host/*` e serve o shell estático, não é só "máquina"; nome casa com as rotas |
| pnpm | decisão em aberto, fora desta rodada |
| `PARITY.md` além dos caminhos | o mapa upstream→decaf não muda de conteúdo |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| como o frontend instala | só mover a pasta, deps na raiz | resposta do usuário | y |
| exposição de `shared` | subpath `@decaf-ts/harness/shared` | resposta do usuário | y |
| reduzir `src/index.ts` agora | sim, com quebra de API | resposta do usuário: "Sim, reduz agora" | y |
| severidade das fronteiras | `error` | resposta do usuário | y |
| nome da pasta do app | `frontend/` na raiz | conversa: `frontend` evita colisão com `src/app` | y |
| testes Angular | `*.spec.ts` ao lado do código; resto em `tests/` | resposta do usuário | y |
| `src/server/host` | mantém o nome | usuário: "pode manter" | y |
| testes do frontend | só unitários de código Angular ao lado do código; integração em `tests/integration/frontend/` | usuário: "teste do lado do codigo so para coisas do angular" | y |
| bump de versão | `0.5.0` (em 0.x a quebra vai no minor) | usuário: "sobe" | y |
| config que `src/plugins` lê de `server/env` | `src/server/env.ts` vira `src/core/config.ts` | usuário: "faz 1" (mover para o core); `env.ts` não depende de Nest | y |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- `___planning/estrutura-proposta.md` - binding - árvore, regras de dependência, violações
- `___planning/plugin-structure-contract.md` - non-binding nesta spec - contrato de plugin, migração fora do escopo
- `___planning/estrutura-src.md` - binding - mapa do que é cada pasta hoje
