# Reproduction

Surface: a scratch copy of the repository at HEAD, served with `ng serve` on a free port, with only
`src/main.ts` changed to expose the real components to the page. `probe.cjs` mounts them with
`createComponent` inside the running app, with the app styles and no API. It keeps the ports and paths of
this run; adapt them before running it again. Viewports: 1440px and 390px wide, light and dark.

## Steps

1. Mount the scoped integrations component, open its form, and mount the scoped credentials component.
2. Render the 21 class strings of our `theme.ts` files that pair `bg-primary-500` or `bg-primary-600` with
   `text-white`, on plain buttons.
3. Measure the text contrast at rest and on hover.

## Broken state

`before-*`, dark: "Save" has 1.35:1. 11 of the 21 pairs are below 4.5:1 (minimum 1.35, 1.23 on hover).

## Correct state

`after-*`, dark: "Save" has 13.17:1 and the lowest pair 12.46:1, at rest and on hover. Light: 15.12:1 or more
(16.48:1 before).
