# Status do planner: um spec para a fila da estrutura dos plugins

Rota: spec. Playbook: `refactoring`. 11 plugins mais o fecho, 75 checks, 17 specs novos, 3 portas sem volta fácil, nota 7. Commit `effb93f6`.
Nenhum código de produto foi escrito. Os dois prompts estão na pasta, mas o git os ignora.

## O que cada fatia faz

1. `workspaces`: escreve o `AGENTS.md`.
2. `memory`: tira o `node:crypto` de `shared/`; duas funções vão para o backend.
3. `skills`: spec do formulário de preferências.
4. `git`: specs das linhas de commit e do lado Session.
5. `core`: specs do formulário e da janela de prévia das settings.
6. `creator`: dois models vão para `src/backend/models/`, com `@expose("never")`.
7. `browser`: `src/ui/index.ts` passa a se chamar `public-api.ts`.
8. `files`: o mesmo, mais o export do componente `frame`.
9. `commands`: 2 exports e 3 specs.
10. `chat`: 4 specs.
11. `providers`: 5 exports e 5 specs, com os da aba CLIs.
12. Fecho: prova que só `voice` ficou na tabela.

## Decisões para o dono ver

- `memory`: `digestJson` e `newMemoryId` saem da entrada pública `/shared` e ficam na raiz e em `/backend`. Alternativa: SHA-256 escrito à mão. Ninguém no repositório as importa de `/shared`.
- `browser` e `files`: renomear o arquivo, sem deixar o antigo. Alternativa: um segundo arquivo que reexporta.
- `creator`: decorator no model e `@decaf-ts/for-nest` como peer opcional, com o `package-lock.json` ajustado à mão, pois não há install. Testado e desfeito: 4 suítes que simulam o Nest precisam de uma linha a mais.
- O reviewer substitui o Verifier e o `check_proofs.py` do `spec-lean`; `prompt-frontend.md` ficou de fora, pois nenhuma tela muda.
- Bug achado por um spec novo vira `BUG-*.md`, sem conserto na fatia. Suspeita já anotada: o duplo clique numa pasta do seletor `@` do chat talvez nunca entre nela.

## Perguntas

1. Bloqueia: o dono aprova o spec? As palavras dele vão na linha Approved do `plan.md`. Recomendo aprovar.
2. Não bloqueia: `CommandsBodyModel` continua com `HarnessLayoutModel` como base? Recomendo trocar por `Model`, como diz o contrato, em commit separado.

## Validadores e base

- `validate_plan.py`: 0 erros, 4 avisos. `validate_checks.py`: 1 erro, só a linha Approved pendente, como esperado.
- Base verde, menos falhas que já existiam: `core` sai com código 1 com os 91 testes passando, `C48` de usage e 3 de `creator-scaffold`. Suíte inteira não rodada.
- Tokens: não disponível.

STATUS: DONE
