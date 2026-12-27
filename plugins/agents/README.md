# @decaf-ts/harness-agents

The agents plugin of the decaf harness. It is on by default and can never be
turned off (`DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS` in
`src/backend/core/config.ts`); an installation that named the old
`@decaf-ts/harness-studio-agents` keeps it on, as the old name is read as this
one (`RENAMED_PLUGINS`).

## What it does

The plugin owns the `/agents` routes and the one settings row of agent limits:

- Agent profiles: `GET`/`POST /agents`, `GET`/`PATCH`/`DELETE /agents/:id`,
  `POST /agents/:id/publish`, `GET /agents/:id/versions`,
  `GET /agents/:id/versions/:revision`,
  `POST /agents/:id/versions/:revision/restore`, `POST /agents/:id/test`.
- Tool roster: `GET /agents/tools` answers `{ name, description }` of every
  registered tool, without the tools of delegation.
- Settings: `GET`/`PUT /agents/settings` reads and saves `AgentsSettings`
  (table `harness_agents_settings`), the limits of a team run (`maxDepth`,
  `maxChildren`, `maxSteps`, `maxTokens`, `maxOutputTokens`) and of the test
  bench (`testCalls`, `testSpend`). The values are handed to
  `AgenticRunService.initialize` and `AgentProfileService.configureTestBenchLimits`
  at the start and after every save. A value over the bounds or over the
  operator ceiling (`HARNESS__AGENTIC__MAX_*`) answers `400` naming the field.

The agent record, its versions, the hierarchy, the run engine and the
`/agents/runs*` routes stay in core. The plugin reaches those services by key
(`Service.get("harness-agent-profiles")`, `Service.get("harness-agentic-runs")`,
`Service.get("harness-tools")`, `Service.get("harness-permissions")`); a built
plugin cannot import the core.

## Build and run

```bash
npm --prefix plugins/agents run build
npm --prefix plugins/agents run test:unit
```

The plugin loads on every server boot; nothing turns it off or removes it. An
admitted remote device keeps what `src/shared/remote/device-routes.ts` gives it
on `/agents`; `tools`, `settings` and `restore` are not on that list and are
refused to a limited device (`403`).

## Prerequisites

- A server boot with the core agent-profile, agentic-run, tool-registry and
  permission-preset services.
- A configured LLM provider for a live team run or test.
