# Codebase Concerns

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files or the scan; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

### 1. Top Risks (Prioritized)

| Severity | Concern | Evidence | Impact | Suggested action |
|----------|---------|----------|--------|------------------|
| high | bootstrap.ts is a boot monolith (>= 1881 lines mixing config, persistence boot, guards/auth, plugin wiring, host config) and the highest-churn file (18x/90d) | bootstrap.ts:1881; scan HIGH-CHURN | any boot/auth/plugin change touches one giant file; regressions hard to isolate | split by concern (config / guards / persistence boot / plugin wiring) with focused tests |
| high | Scan metrics inflated by non-source trees (.claude/worktrees full copy, .angular cache, graphify-out, vendor) — scan counted 67107 files / ~2.0M LOC | scan CODE METRICS (largest files are caches/graph JSON) | metrics/scans mislead | count source-only (src/, tests/, plugins/*/src) |
| med | Auth token empty default = loopback trust; non-loopback forces auth, but empty-token + non-loopback semantics of tokensMatch unverified | bootstrap.ts:1789-1791, :874; .env.template:38 | non-loopback deploy without token: lock-out or trust-all risk | verify tokensMatch empty-expected semantics; document non-loopback requirements |
| med | Multi-instance posture: in-process EventBus + in-memory maps (turnControllers :212) + fs lock dir only | SessionLogService.ts:212; ls .harness/data/fs/locks/ | scale-out assumptions broken | document single-instance posture; [TODO] scale-out design if ever required |
| low | .env.local.bak.* files sit in the tree (gitignored: /.*.env, **/*.bak) | ls; .gitignore:2, 250 | none in git; local hygiene | delete stale backups locally |

### 2. Technical Debt

| Debt item | Why it exists | Where | Risk if ignored | Suggested fix |
|-----------|---------------|-------|-----------------|---------------|
| bootstrap.ts monolith | every surface needs boot wiring | src/backend/server/bootstrap.ts | churn magnet | extract modules |
| Doc drift: AGENTS.md module map omits src/ui and lists 8 plugins vs 27 actual; provider set described differently in AGENTS.md (deepseek/custom/mock), README (deepseek/custom/mock), env (deepseek/custom/mock) vs 4 code classes | docs not kept current | AGENTS.md; README.md:47; .env.template:68-81; src/backend/core/llm/ | agents follow stale map | file BUG (done: BUG-18-12-2026-01) + update docs |
| Scan artifact .codebase-scan.txt sits in tracked dir workdocs/ai/project/ | scan default output path | workdocs/ai/project/.codebase-scan.txt | accidental commit | delete at commit time or ignore it |

### 3. Security Concerns

| Risk | OWASP | Evidence | Current mitigation | Gap |
|------|-------|----------|--------------------|-----|
| Loopback-trust default auth | A07-adjacent | bootstrap.ts:1789-1791; .env.template:38 | non-loopback bind forces auth | [TODO] empty-token non-loopback semantics (tokensMatch bootstrap.ts:874) |
| Keys in repo | A02-adjacent | .gitignore env/token/key rules | envs/tokens/keys/keys ignored | none found; keep .env.template as the only committed env file |

### 4. Performance and Scaling Concerns

| Concern | Evidence | Symptom | Scaling risk | Improvement |
|---------|----------|---------|--------------|-------------|
| Single-process runtime | EventBus in-process; turnControllers Map | N/A local | multi-instance impossible without redesign | [TODO] if scale-out required |
| Tool concurrency default 1 | ToolRegistry.ts:83 maxConcurrent: 1 | serial tool batches | slow many-tool turns | raise per deployment, measure |
| fs adapter file locking | ls .harness/data/fs/locks/ | N/A local | cross-process contention | [TODO] if scale-out required |

### 5. Fragile/High-Churn Areas

| Area | Why fragile | Churn signal | Safe change strategy |
|------|-------------|--------------|----------------------|
| src/backend/server/bootstrap.ts | monolith, highest churn (18x) | scan HIGH-CHURN | split + focused tests first |
| src/backend/server/module.ts | controller/module assembly (15x) | scan HIGH-CHURN | small, tested edits |
| src/backend/plugins/PluginLoaderService.ts + src/backend/plugins/types.ts | loader + manifest contract (14x each) | scan HIGH-CHURN | contract changes need parity gates |
| src/frontend/.../harness-api.client.ts | central client API (13x; HarnessApiClient :795, 15 callers) | scan HIGH-CHURN | keep transport contracts stable |

### 6. [ASK USER] Questions

1. [ASK USER] PERSISTENCE__ADAPTER advertises couchdb (.env.template:42) but bootstrap selects only RamAdapter/HarnessFilesystemAdapter (bootstrap.ts:1487-1488). Is couchdb reachable through another path, or should the template stop advertising it?

### 7. Evidence

- scan output (HIGH-CHURN, CODE METRICS, TODO sections)
- src/backend/server/bootstrap.ts; src/backend/core/session/SessionLogService.ts; src/backend/core/tools/ToolRegistry.ts
- .gitignore; .env.template
