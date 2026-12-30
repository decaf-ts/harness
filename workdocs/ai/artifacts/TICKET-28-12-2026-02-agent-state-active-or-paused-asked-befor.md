# Ticket: agent state (active or paused), asked before a task starts

- Date: 2026-12-28
- Status: deferred by the owner ("later"). Not in the teams spec.
- Source: `workdocs/ai/analisys/ANALYSIS-26-12-2026-paperclip-agent-orchestration.md`, section 4.1.

An agent has no state today: the program starts a task on it whatever happens. Possible small step: a field
active/paused with its reason, asked by the engine before a run starts (a pause by money must not be undone as a
pause by a person, and the other way around). Without an engine rule that reads it, the field must not exist
(owner decision of 2026-12-26 in `workdocs/ai/specs/features/agents-plugin/plan.md`). The rest of that analysis
(heartbeat, runs at once, budget per agent, wake queue) stays for a separate study.
