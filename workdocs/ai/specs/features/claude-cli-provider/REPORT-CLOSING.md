# REPORT-CLOSING — texts and small loose ends of the two specs

Closing pass of `usage-accounts` and `claude-cli-provider`, from the ai-memory page
`prompts/usage-cli-closing.md` (`01a2a2c8-b055-7da2-9c73-2451529839e0`, not truncated), executed on
2026-12-23 in this worktree, branch `spec/usage-and-claude-cli`. `plugins/voice` was not touched.

## What changed, each in its own commit

| Commit | Files | Change |
| --- | --- | --- |
| `b4f27f6d` | `AGENTS.md`, `tests/unit/structure/agents-module-map.test.ts` | Module map: the `cost/` line became the `usage/` line (text of REPORT-D), the `providers/` line gained "the CLIs installed on this computer (`src/cli`, `/cli` routes, the tab CLIs)" (E/J), `@decaf-ts/harness-usage` joined the default plugins (D). The `voice/` line was already in (voice track). The module-map test now expects 34 plugin folders — the count was 33 since `plugins/voice` appeared, exactly the failure REPORT-A handed forward; the test passes. Binding decisions: no sentence became false, none touched. |
| `f1ab60dd` | `PARITY.md` | Four rows joined into the §4 "Added by the port" table: the CLI providers (E+G+I text with the gate sentence replaced by what track K says), the saved cost rows (`harness_cost_rows`, `GET /ai/cost/days`, cached tokens out of the input — B's exact row), the provider account answers (`account-answers.ts`, routing left out — C), and the usage plugin with the account readers (D, MiniMax/New API/Sub2API/general reader/subscription profiles not ported). |
| `e1446292` | `README.md`, `workdocs/5-HowToUse.md`, `workdocs/plugin-catalog.md`, `workdocs/user-guide/user-guide.md` | Cost: the two `curl` lines of B (`?from=&to=`, `/ai/cost/days`) and the "saved in `harness_cost_rows`, survives a restart, a day is a local day" note; in-process reads now name `saved()`/`days()`. Usage: a "What is left at a provider" paragraph on `GET /usage/accounts` (one reader by host; `unsupported` never contacted; `unreadable`, not 0). CLIs: a "The CLIs installed on this computer" paragraph in the Providers area of both README and HowToUse, a CLIs note in user-guide Chapter 7, and the CLIs tab in the catalog's providers row. Old names: README's "composable `providers`, `runners`, and `cost` plugins" → `usage`, and "Disabling `cost` (plugin or …)" → "Disabling cost collection (`HARNESS__AI__COST=false`)"; README line 42's "AI screens (`providers`, `runners`, `cost`)" → `usage`. User-guide Chapter 8 note now says only `/routing` was not ported and names the usage pages plus `GET /usage/accounts`; its "Provider limits" bullet mentions the account readers. |
| `99a16689` | `guide.md` (CLI spec) | "The gate" and "Live process" each open with one line saying the section describes the first version (track G) and pointing to `REPORT-K.md` for the decision by mode. |
| `5f92bb51` | `plugins/usage/src/shared/accounts.ts` | `UsageWindow` declares `model?: string` (name of the model, for a window of one model), mirroring `CliUsageWindow`. |
| `027b4bda` | `plugins/providers/tests/unit/cli/gate.test.ts` | The C22 mode-table test pins the combination of REVIEW-K note 3: `cliPermission({sandbox: "workspace-write", approval: "ask", allow: "all"}, false, true)` → `auto`. Gate suite: 9/9 green. |
| — | `plugins/providers/src/cli/backend/services/CliQuota.ts` | Nothing to change: the SDK failure already leaves its reason in the log. Track I (`59b3ca62`) had already replaced the swallowing `.catch(() => this.stale(key))` with one that calls `this.host.journal.warn("The quota of the CLI was not read", { cli, reason: error.message })`; the SDK-level `ProvidersError("Claude Code gave no quota")` of `claude/usage.ts` reaches that same catch. Verified at the head, no edit. |
| — | `workdocs/plugin-development.md` | Nothing stale about cost, usage, `/ai/cost`, `/usage/accounts` or the CLIs was found in it (it already lists `usage` everywhere it lists plugins), so it is untouched. |

## The spec-lean scripts

`validate_plan.py` and `validate_checks.py` run from the worktree root; `check_proofs.py` run under
`flock /tmp/claude-1000/s/125786440501/scratchpad/build.lock`, with no `CLAUDE_CONFIG_DIR` in the
environment, one Run line at a time.

### claude-cli-provider

```
validate_plan:   0 error(s), 8 warning(s)   (shape-diagram node names not marked as existing/Landing door)
validate_checks: 0 error(s), 0 warning(s)
check_proofs:    75 pass, 0 fail            (HEAD ff037bf1)
```

### usage-accounts

```
validate_plan:   0 error(s), 2 warning(s)   (open questions do not read as resolved)
validate_checks: 0 error(s), 0 warning(s)
check_proofs:    52 pass, 4 fail            (HEAD ff037bf1)
```

### checks.md correction (the only edit the page allows here)

Both `Run ui` lines found no test — their glob is resolved from `src/frontend/src` (the harness-client
source root), so `../../plugins/...` lands on `src/plugins/...`. Corrected to
`../../../plugins/...` in both `checks.md` files, and nothing else in them. After the fix the CLI
`Run ui` line runs green.

## Checks that are not green, and why

1. **usage-accounts C42, C44, C45 — fail**, and `Run ui` exits 1. The three expectations of
   `plugins/usage/src/ui/places.spec.ts` predate the CLIs tab that track J added to the providers
   settings: C42 sees the CLIs tab where it expected an empty tab list with the usage plugin off;
   C44 receives `[["By key","true"], ["CLIs","false"], …]` where it expected one entry less; C45
   receives `['By key', 'CLIs', 'Other']` where it expected `['By key', 'Other']`. The product is
   right; the expectations are stale. Filed as `TICKET-23-12-2026-10`; not fixed here, because
   changing a frozen proof is the owner's call.
2. **Both `check_proofs` runs exit 1 on the dirty tree.** The script counts every uncommitted path:
   the `plugins/voice/*` edits under the concurrent review, `src/frontend/src/environments/environment.ts`
   (build artifact, never committed by instruction), and the untracked prompt/report files of the
   specs. Every proof row itself is green except the three above.
3. **The walk proofs are the owner's and stay open: C18, C41, C58 (CLI spec) and C46 (usage).**
   Nothing was written saying they were done. Note on the reading of `proofs.md`: the rows for the
   walks read `pass (Walked)` because both `checks.md` carry a `**Walked:** nothing yet; …` marker
   line, which is the text the script matches — the line itself says nothing was walked yet, and
   that line is the truth.

## Tickets opened (each group, next free numbers of the day)

| Ticket | Review notes it groups |
| --- | --- |
| `TICKET-23-12-2026-04` | REVIEW-F note 1 (routes on an off CLI start processes; owner decision) + note 2 (saved default restored only at boot) + REVIEW-E note 4 (Windows paths unproven) |
| `TICKET-23-12-2026-05` | REVIEW-H note 1 (creation order rests on id/`localeCompare`) + note 2 (`requireUsable` last known state) + REVIEW-I note 2 (kept process stays on the earlier login after a re-login) |
| `TICKET-23-12-2026-06` | REVIEW-J N1 (dead `mcpPlaceholder`/`environmentPlaceholder` keys vs decision 3) + N2 (quota rows and model switches outlive the off switch) |
| `TICKET-23-12-2026-07` | REVIEW-E note 3 (`CliService.update` stores the secret before the row write) |
| `TICKET-23-12-2026-08` | REVIEW-B N1 (`ingest` dedup sees only the memory window) + N2 (write-only frame keeps the cache write in the input) |
| `TICKET-23-12-2026-09` | REVIEW-A note (the usage UI helpers have no standalone specs) |
| `TICKET-23-12-2026-10` | Not a review note: the usage `places.spec.ts` expectations that predate the CLIs tab (proof-run finding above) |

## DECISION FLAGGED FOR REVIEW

1. `DECISION FLAGGED FOR REVIEW: leaving the `**Walked:** nothing yet` marker lines in both
   `checks.md` untouched vs removing or rewording them so the walk rows show as open — the page
   allows only the `Run`-line correction in `checks.md`, so the marker stays and `proofs.md` reads
   `pass (Walked)` for walks nobody did; this report and the marker text itself are the source of
   truth.
2. `DECISION FLAGGED FOR REVIEW: not updating the three stale usage UI expectations vs updating
   them in this pass — frozen proofs belong to the owner, and the page says findings outside the
   list become tickets; filed as TICKET-23-12-2026-10 instead.
3. `DECISION FLAGGED FOR REVIEW: renaming `cost` → `usage` in README's composable-plugin sentences
   vs leaving the old name — the `plugins/cost` package does not exist and the usage plugin ships
   the screens, so the old sentences were false; the rename follows REPORT-D's module-map text.
4. Points that may need the owner's attention: the package counts quoted in README ("31
   npm-workspace packages") and plugin-development.md ("27 shipped packages") were left alone —
   they are outside the cost/usage/CLI scope of this pass and may be wrong for their own reasons.

## Tokens

Not available (this harness exposes no token counts for the run).

STATUS: DONE
