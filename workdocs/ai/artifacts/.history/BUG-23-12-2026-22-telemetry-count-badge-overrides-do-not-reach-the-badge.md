# The class of the telemetry count badge does not reach the badge

Found on 2026-12-23 while drawing the skill chip with `ngx-decaf-badge`, by reading the library template. Not
checked in a browser.

`ngx-decaf-badge` puts `className` on its wrapper `div`; the colours and the padding are on the inner `span`.
`turnCount` (`plugins/chat/src/ui/components/telemetry/theme.ts`) passes `bg-[...]!`, `px-1.5!`, `py-0!` and
`text-[...]!` as `className`, so they paint the wrapper and the pill keeps the colours and padding of
`color="light"`.

Fix: target the span (`*:` variants), or drop the overrides and keep the look of the library.

Resolved 2026-12-23: the counter is a `size="small" color="light" shape="rounded"` badge and `turnCount` keeps only `shrink-0` on the wrapper.
