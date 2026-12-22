# Reproduction

Surface: the running app (API and `ng serve` on free loopback ports, isolated `HARNESS__HOME` and
`PERSISTENCE__ROOT`, mock provider), driven with Playwright in Chrome. The browser's API calls were
rerouted to the isolated API. One run before the fix, one after.

## Steps

1. Open `/settings/providers` at 1440x900 and 390x844, light and dark.
2. In Routing policy, set "Retry on rate limit" on, "Escalate on low confidence" off and "Fallback to
   cheap model on cap" on, without saving.
3. Screenshot the panel. Read the size of each `ngx-decaf-checkbox div > input` and of its parent.

## Broken state

`before-*.png`, `before-measurements.json`: input 20x24 in a 20x20 wrapper. The checked knob moves
20px and lands outside the track. Same result in all four combinations.

## Correct state

`after-*.png`, `after-measurements.json`: input and wrapper 44x24, knob inside the track, control
inside its row, no page overflow. Same result in all four combinations.
