# Prototype of the Settings route

Run on 2026-12-30 at `cbea049ff`, in Chromium, with the installed Angular Router and `@ionic/angular`: a page with `ion-router-outlet` and three small components, no harness code and no server. `lib` is the `child` shape passed through `provideDecafRoutes` of `@decaf-ts/for-angular`. The number is Settings pages mounted.

| Step | today | derived strategy | parent and children | the same through `lib` |
| --- | --- | --- | --- | --- |
| `/home` to `/settings` | 1 | 1 | 1 | 1 |
| `/settings/general` | 2 | 1 | 1 | 1 |
| `/settings/providers` | 3 | 1 | 1 | 1 |
| `/settings/agents` | 4 | 1 | 1 | 1 |
| back, back | 2 | 1 | 1 | 1 |
| agents, then `/work` | 3 | 1 | 1 | 1 |
| `/settings/git` | 4 | **2** | 1 | 1 |
| back to `/work` | 3 | 1 | 0 | 0 |
| back to Settings | 3 | 1 | 1 | 1 |
| `/work`, `/settings/remote`, `/home` | 0 | **2** | 1 | 1 |
| `/settings/git` | 1 | **3** | 1 | 1 |

Why the derived strategy leaks: Ionic keeps the address a view was created with (`stack-controller.js`). When the strategy reuses the route, the outlet is not told, so the key stays at the first section and a return to another section finds no view. With a parent route the key is always `/settings`.

Library facts read in `angular-lib/fesm2022/decaf-ts-for-angular.mjs` (`transformRoute`): a route with `children` and no component of its own becomes a group and draws nothing, so the parent must state `loadComponent`; the `page` block is copied to the inputs only for the default page, so the parent states `fullscreen`, `card` and `route` in `data`. A child gets the default page as `loadComponent`, which is never drawn because the parent has no outlet.

Not proven here: the real `SettingsPage` with its menu, slots and forms. Checks C1 to C6 do that.

# Hidden WebKitGTK page

`WebKit2 4.1` under Xvfb, web view not shown, 1 s after load: `hidden=true raf=0 timers10ms=7`; once shown: `hidden=false raf=1`. In a hidden window `requestAnimationFrame` never runs and a 10 ms timer ran 7 times in a second. So `page_ready` must follow promises, never a frame, the page time limit may run late there, and the shell keeps its own limit.
