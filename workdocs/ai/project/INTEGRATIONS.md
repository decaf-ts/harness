# External Integrations

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

### 1. Integration Inventory

| System | Type | Purpose | Auth model | Criticality | Evidence |
|--------|------|---------|------------|-------------|----------|
| LLM provider APIs | HTTPS streaming API (protocols `openai-completions`, `openai-responses`, `anthropic-messages`, `google-generative-ai`) | model completions | API key via credential seam; per-request scoped, fail closed | high | `src/backend/core/llm/ChatCompletionsClient.ts`; `src/backend/core/llm/messages.ts`; `plugins/providers/src/backend/adapters.ts`; `plugins/providers/src/backend/llm/sdk-client.ts` |
| registered providers | LLM provider | providers added in Settings, AI providers, or set by `HARNESS__LLM__PROVIDER`, `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL` | API key sent only to that provider address | high | `plugins/providers/src/backend/adapters.ts`; `src/backend/core/llm/LlmSelector.ts`; README.md |
| mock | in-process provider | deterministic tests and offline boot | none | med | `src/backend/core/llm/MockLlmService.ts` |
| Angular client | HTTP/SSE consumer | REST + GET /events/stream + jobs stream | bearer token (loopback-trusted when unset) | high | harness-agent-chat.transport.ts:39-76; events.controller.ts:39-158 |
| ghcr.io | container registry | Docker image publish | CI credentials | low | package.json scripts.docker:* |
| GitHub Actions | CI | jest-coverage, CodeQL, Snyk, Trivy, parity, docker | GitHub auth | low | .github/workflows/ |

### 2. Data Stores

| Store | Role | Access layer | Key risk | Evidence |
|-------|------|--------------|----------|----------|
| fs adapter | durable session/settings/skills data | decaf ModelService over HarnessFilesystemAdapter; root PERSISTENCE__ROOT (default ./.harness/data) | file-level locking only (locks/ dir); single-instance posture | bootstrap.ts:1487-1504; .env.template:42-48; ls .harness/data/fs/ |
| RAM adapter | deterministic tests | RamAdapter (bootstrap selects ram or fs) | none (volatile) | bootstrap.ts:1487-1488 |
| couchdb | [ASK USER] advertised in template; bootstrap implements only ram/fs | [TODO] | divergence | .env.template:42 vs bootstrap.ts:1487-1488 |

### 3. Secrets and Credentials Handling

- Credential sources: env file (.env.local, gitignored) + harness secret store; `${credential:...}` references in provider config resolve at boot or per request scope; unresolved scoped lookups fail closed (`src/backend/core/llm/LlmSelector.ts`; `src/backend/core/llm/config.ts`; `src/backend/core/llm/LlmService.ts`; `src/backend/server/bootstrap.ts`)
- Providers plugin stores submitted API keys encrypted at rest; only credentialRef + hasCredential are returned (`plugins/providers/src/backend/services/`; README.md:47)
- Hardcoding checks: keys are never logged; base URLs redacted (`src/backend/core/llm/redaction.ts`) and hasApiKey boolean only; env/token/key patterns gitignored (.gitignore:22-25, 124-143)
- Rotation: [TODO]

### 4. Reliability and Failure Behavior

- Fallback: agent loop streams with provider fallback (streamWithFallback, AgentLoopService.ts:699); routing primary/cheap/fallback documented in README.md:48
- Timeout policy: HARNESS__LLM__TIMEOUT_MS code/README default 60000 (src/backend/core/llm/constants.ts); `.env.template:77` currently ships 3000000; tool timeouts default 30000 (ToolRegistry.ts:102)
- Circuit-breaker: [TODO]; retry/backoff: [TODO]

### 5. Observability for Integrations

- Logging around external calls: yes — stream/completion logs with model, path, message/tool counts, finishReason, usage (src/backend/core/llm/LlmService.ts)
- Metrics/tracing: none found in production dependencies (package.json) — [TODO] if APM is planned
- Missing visibility: [TODO]

### 6. Evidence

- `src/backend/core/llm/` (LlmService.ts, constants.ts, types.ts, interfaces.ts, config.ts, messages.ts, stream.ts, helpers.ts, ChatCompletionsClient.ts, MockLlmClient.ts, MockLlmService.ts, LlmSelector.ts, LlmRetryPolicy.ts, TokenMeterService.ts, redaction.ts, public.ts)
- `plugins/providers/src/backend/` (adapters.ts, llm/sdk-client.ts, llm/prompt.ts, llm/replay.ts); `plugins/providers/src/shared/address.ts`
- `src/backend/server/bootstrap.ts`; `README.md`; `.github/workflows/`; `package.json`
