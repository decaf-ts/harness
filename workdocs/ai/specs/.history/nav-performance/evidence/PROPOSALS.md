# Proposals

Three lenses for each part with more than one valid shape: P1 minimal and local, P2 at the boundary, P3 structural.

## Settings route

- **P1** - one route `settings/:plugin`, `/settings` redirects, a strategy derived from `IonicRouteStrategy`. About 15 lines. Fails: up to 3 pages mounted after leaving and returning (`route-prototype.md`).
- **P2** - parent route with the page, children that only match the address, default strategy. A change of `AppRoutes.ts` only. 1 page in every step of the prototype.
- **P3** - an outlet inside Settings, one component for each section. Replaces `SettingsMenuService` and `MainComponent`, which already draw a section from the address. Large, no further gain.

Judgement: **P2**.

## Read cache

- **P1** - a map in each client. Seven copies of the same rules; none sees `lost` or `rest`.
- **P2** - `ReadCache` inside `ConnectionAdapter`, reached by `HarnessUpdates.read`. One owner, which already receives `changed`, `lost` and `rest`; no Angular. The owner asked for this place.
- **P3** - a cache on the server, or persisted in the browser. The page still pays the request, or data stays on disk; both were excluded.

Judgement: **P2**. A read before the connection exists goes straight to the network, because the connection itself waits for the preferences.

## Data that changes outside the harness

- **P1** - a time limit on everything. Shows old data inside the limit and repeats reads after it.
- **P2** - `Cli` and `OpenInApp` drop by age when the window is focused, and on Refresh. The Refresh button already exists.
- **P3** - watch the folders of each program. Different for each program and system.

Judgement: **P2**.

## Splash in the desktop application

- **P1** - keep the shell as it is and draw the browser splash there too. Two splashes in a row, refused by the request.
- **P2** - the shell keeps its splash until the page says `page_ready`, with a time limit in Rust.
- **P3** - drop the Tauri splash and draw all in the page. Impossible: it covers the installation, before any server exists.

Judgement: **P2**.
