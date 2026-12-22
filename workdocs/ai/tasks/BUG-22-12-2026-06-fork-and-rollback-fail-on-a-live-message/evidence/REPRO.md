# Reproduction

## Steps

1. API with the mock provider and `@decaf-ts/harness-rewind`, isolated `HARNESS__HOME` and `PERSISTENCE__ROOT`, on a
   free port; `HARNESS__CORS__ORIGINS` set to the web origin. Angular dev server on another free port.
2. From the repository root: `node <this folder>/repro.cjs <before|after> <api url> <web url>`. For each of the four
   actions the script opens a new conversation, sends three messages and acts **without a reload**.
3. Stopped and failed turns: start the API with an OpenAI-compatible stub (a text with "slow" streams for some seconds,
   "fail" answers 400) and run `node <this folder>/stopped-failed.cjs <api url> <web url>`.

## Correct state

Fork and Roll back answer 200 and the view moves to the child session.

## Broken state

Fork answers 400 and Roll back answers 409. The view stays on the source and an error shows at the top.

## Runs

- Before: 2 runs, the 4 actions fail in both (`before-repro.txt`).
- After: 2 runs, the 4 actions work in both (`after-repro.txt`); stopped and failed turns: `after-stopped-failed.txt`.

## Cross-check

The ids of the requests: `harness:<session>:<time>:<n>:assistant` (made by the transport) and `hhELpKWg9ZopMvk1` (made
by the AI SDK) before; `<session>:27` and `user-<time>-<random>` after, which are the ids of the session log.

## Attempts

Reproduced on the first attempt.
