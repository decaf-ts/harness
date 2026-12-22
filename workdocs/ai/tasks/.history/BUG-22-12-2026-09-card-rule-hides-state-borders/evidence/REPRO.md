# Reproduction

Surface: a scratch copy of the repository at HEAD, served with `ng serve` on a free port, with only
`src/main.ts` changed to expose the real components to the page. `probe.cjs` mounts them with
`createComponent` inside the running app, with the app styles and no API. It keeps the ports and paths of
this run; adapt them before running it again. Viewports: 1440px and 390px wide, light and dark.

## Steps

1. Mount a gen-ui card without tone and with each tone, the session recovery card and the workflow block palette.
2. Read the computed border colours and take a screenshot.

## Broken state

`before-*`: every card has the neutral border, whatever its tone. The recovery card and the palette items
have a thick left side in the neutral colour.

## Correct state

`after-*`: each tone has its colour, the recovery card is in the warning colour and the palette items have
their coloured side. The card without tone and the plain palette items are unchanged.
