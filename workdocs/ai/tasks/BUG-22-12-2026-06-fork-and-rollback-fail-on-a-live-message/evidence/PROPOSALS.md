# Proposals

Written by the same session: this delegate may not start a subagent. The owner limited the fix to the client.

- **P1 minimal and local** - before a fork or rewind, read `GET /sessions/:id/events` and find the message. Changes only
  `WorkspaceService`. The match would be by position or text, which is a guess; every new action would repeat it.
- **P2 at the boundary** - the run's stream already carries the durable `session/event` frames, dropped by the
  transport. Read the ids there and keep them on the message as an additional `durableId`. Additive and exact for the
  reply, because the live text comes from the same event. Touches the transport and the agent message types.
- **P3 structural** - rename the live message to its durable id when the turn ends. One id everywhere, but the message
  list tracks by id, so the rendered message and its live GenUI blocks would be recreated (`mergeActionTranscript`
  exists to avoid that).
