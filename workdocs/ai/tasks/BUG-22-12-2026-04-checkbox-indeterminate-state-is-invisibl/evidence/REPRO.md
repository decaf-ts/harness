# Reproduction

Surface: a scratch copy of the repository at HEAD, served with `ng serve` on a free port, with only
`src/main.ts` changed to expose the real components to the page. `probe.cjs` mounts them with
`createComponent` inside the running app, with the app styles. It keeps the ports and paths of this run;
adapt them before running it again.
The API ran on another free port with an isolated `HARNESS__HOME`, `PERSISTENCE__ROOT` and the mock provider.

## Steps

1. Mount the knowledge base selector with two entries and select none, one, then both.
2. Mount the scoped integrations component and open its form.
3. Repeat at 1440x900 and 390x844, light and dark, and at 1440x900 with forced colours.

## Broken state

`before-*`: with one of two entries, "Select all" is identical to off. The label touches the switch
(gap 0px). With forced colours the switch is not visible in any state.

## Correct state

`after-*`: the partial state is a centred bar on the active track, on and off keep their knob, the gap is
16px, and the three states are visible and distinct with forced colours.
