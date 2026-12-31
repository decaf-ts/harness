# TICKET-31-12-2026-01: git graph stops at 1000 commits; full lint reads build output under .claude/jobs

Found during the git panel polish task, outside its scope.

## 1. Commit graph limit

The Changes graph has an infinite list, but the backend stops at 1000 commits. Done looks like:
the list pages past that limit, or the screen says the history was cut.

## 2. `npm run lint` fails on stray build output

A full `npm run lint` walks build output left under `.claude/jobs` and fails. Done looks like: the
lint configuration ignores that folder (do not delete the folder; it belongs to other sessions).
