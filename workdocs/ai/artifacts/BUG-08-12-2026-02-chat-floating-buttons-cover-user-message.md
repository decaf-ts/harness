# BUG: floating chat buttons cover the first user message

## Symptom
On the chat page, the "Workflow" and "Session panel" floating buttons overlap the
first user message bubble (timestamp and text are partly hidden).

## Reproduce
`npm start`, open http://127.0.0.1:4210, create a session, send one message.

## Status
Pre-existing layout, seen while smoke-testing. Not investigated, not fixed.
