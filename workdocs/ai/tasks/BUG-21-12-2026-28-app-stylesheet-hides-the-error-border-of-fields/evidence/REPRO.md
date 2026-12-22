# Reproduction

Surface: a scratch copy of the repository at HEAD, served with `ng serve` on a free port, with only
`src/main.ts` changed to expose the real components to the page. `probe.cjs` mounts them with
`createComponent` inside the running app, with the app styles. It keeps the ports and paths of this run;
adapt them before running it again.

## Steps

1. Mount input, textarea, select, password, multi-select and pin, once without `className` ("plain") and
   once with the `theme.input` string of `src/ui/harness/providers/theme.ts` ("form").
2. Render each one normal, invalid, success and disabled, in light and dark. Focus an invalid and a valid input.

## Broken state

`before-*`: every invalid or success field has the resting border, except the plain multi-select.

## Correct state

`after-*`: invalid fields have the danger border and success fields the success border, focused or not. The
focus ring of an invalid input is red. Normal, focused valid and disabled fields are unchanged. The
library multi-select has no success style, so its success column stays neutral.
