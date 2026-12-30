---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: a test server with an isolated HOME can open the owner's real harness data

- Severity: high (real data reachable by tests)
- Found by: reviewer of the commands lane, 2026-12-22. Predates that lane.

## Done (2026-12-22)

The server and the CLI refuse to start when a `HARNESS__PERSISTENCE__*` variable is set, and name the
variable that is read. Test: `tests/unit/server/env.test.ts`.

## What is left

The persistence root still defaults to `./.harness/data`, relative to the working directory
(`src/core/config.ts`, `persistence.root`). `HOME` and `HARNESS__HOME` do not move it. So a server started
from the repository, or from a full copy of it (the copy carries `.harness/`), with no
`PERSISTENCE__ROOT` opens the real workspace registry and sessions, and can read and write files inside
the real projects they name.

Moving the default is a decision of the owner. Until then, test runs set `PERSISTENCE__ROOT` and copy the
repository without `.harness/`.
