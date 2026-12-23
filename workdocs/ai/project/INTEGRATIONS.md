# External Integrations

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

### 1. Integration Inventory

| System | Type | Purpose | Auth model | Criticality | Evidence |
|--------|------|---------|------------|-------------|----------|
| LLM provider APIs | HTTPS streaming API (OpenAI-style frames) | model completions | API key via credential seam; per-request scoped, fail closed | high | LlmService.ts:1851-1919, 1641-1686; bootstrap.ts:1533-1551 |
| DeepSeek | LLM provider | default code provider | API key | high | DeepSeekLlmService.ts:69-116; .env.template:68-81 |
| custom (OpenAI-compatible) | LLM provider | first-class custom provider | API key + base URL | high | OpenAiCompatibleLlmService.ts:27-56; .env.template:68-81 |
| openai | LLM provider | OpenAI direct (code-level service class) | API key | med | OpenAiLlmService.ts:52 |
| mock | in-process provider | deterministic tests | none | med | MockLlmService.ts:27 |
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

- Credential sources: env file (.env.local, gitignored) + harness secret store; ${credential:...} references in provider config resolve at boot or per request scope; unresolved scoped lookups fail closed (bootstrap.ts:1533-1551; LlmService.ts:1641-1686)
- Providers plugin stores submitted API keys encrypted at rest; only credentialRef + hasCredential are returned (README.md:48)
- Hardcoding checks: keys are never logged; base URLs redacted (redactUrl) and hasApiKey boolean only (LlmService.ts:1610-1614); env/token/key patterns gitignored (.gitignore:22-25, 124-143)
- Rotation: [TODO]

### 4. Reliability and Failure Behavior

- Fallback: agent loop streams with provider fallback (streamWithFallback, AgentLoopService.ts:699); routing primary/cheap/fallback documented in README.md:48
- Timeout policy: HARNESS__LLM__TIMEOUT_MS code/README default 60000 (src/backend/core/llm/LlmService.ts:445); `.env.template:77` currently ships 3000000; tool timeouts default 30000 (ToolRegistry.ts:102)
- Circuit-breaker: [TODO]; retry/backoff: [TODO]

### 5. Observability for Integrations

- Logging around external calls: yes — stream/completion logs with model, path, message/tool counts, finishReason, usage (LlmService.ts:1867-1872, 1914-1917)
- Metrics/tracing: none found in production dependencies (package.json) — [TODO] if APM is planned
- Missing visibility: [TODO]

### 6. Evidence

- src/backend/core/llm/ (LlmService.ts, DeepSeekLlmService.ts, OpenAiCompatibleLlmService.ts, OpenAiLlmService.ts, MockLlmService.ts, LlmSelector.ts)
- src/backend/server/bootstrap.ts; .env.template; .github/workflows/; package.json
