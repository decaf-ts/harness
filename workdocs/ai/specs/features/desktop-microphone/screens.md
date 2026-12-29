# Screens - microphone in the desktop app

**Verifier**: independent reviewer (author != verifier), acting as the screens judge
**Round**: 1
**HEAD**: `f32ea8677`

The pictures on disk were saved at `fed39733c`; the only commits after that touched
documentation and comments (`75d4d87b1`, `1d9e88416`, `f32ea8677`), so the rendering code is the
one judged. Each running picture is the same pixel size as its capture (324x454, 206x249,
224x214).

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/panel.running.png` | `captures/panel.png` | diverges | 3 rows differ: both rows are cut off at the right edge and their chevrons are not drawn |
| `captures/app-menu.running.png` | `captures/app-menu.png` | matches | note: browser render of the labels, not a screenshot of the native tray; spacing differs |
| `captures/widget-menu.running.png` | `captures/widget-menu.png` | matches | note: browser render of the labels; flat list follows the approved one-tray difference |

### `captures/panel.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: brand dot on the left and title | same | purple dot and `DECAF HARNESS` (approved title) |
| voice row: mic icon, label, state dot and state text | same | `Voice capture` and green dot + `Active` (localized; the capture is Portuguese) |
| voice row chevron `>` at the right of the row | differs | not drawn: the row runs past the right edge of the picture |
| settings row: gear icon, label and chevron `>` | differs | chevron not drawn; the row runs past the right edge of the picture |
| row shape: rounded rows inside the panel with equal side margins | differs | both rows touch the right edge with no right rounding; left margin is 8 px against 16 px in the capture |
| footer: power button centred on a separated line | same | |
| panel frame: dark card filling the window | same | root border on the left edge, no right border visible (the card is wider than the picture) |

Measured at the head of this review on the built client (`/desktop/panel`, 320x420 and
324x454): the panel root is 360 px wide inside a 320/324 px viewport, the row heads are 342 px
wide starting at x=9 (right edge at x=351) and both chevrons sit at x=327..341, outside the
window. The panel component placed inside the route's page container is wider than its window;
the rows and their chevron controls are cut off in the real window as well as in the picture.

### `captures/app-menu.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| vertical list of menu labels, one per line | same | 9 items in `AC 34` order |
| `Show window` | same | |
| `Minimize to tray on close` | same | |
| `Quit on close` | same | |
| `Show logs` | same | |
| `Restart server` | same | capture reads `Restart Host`; approved difference |
| `Restart` | same | |
| `Quit` | same | |
| `Voice capture` and `Settings` between `Show window` and the close items | same | approved addition of AC 34 |

Note: left padding and line spacing are smaller than the capture's; the picture is a browser
render of the installed app's labels, not a screenshot of the tray menu (an Xvfb session has no
tray renderer), so the native spacing and theme were not visually judged.

### `captures/widget-menu.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| vertical list of menu labels in Portuguese | same | 9 items in `AC 34` order |
| `Mostrar janela`, `Captura de Voz`, `Configurações` | same | |
| `Minimizar para a bandeja ao fechar`, `Sair ao fechar` | same | |
| `Mostrar logs`, `Reiniciar servidor`, `Reiniciar`, `Sair` | same | |
| `Conversor`, `Cofre` and the separator before `Sair` | same | absent by the approved differences (one tray with the nine items, no converter/vault/downloader rows) |
| rounded popup card around the list | same | flat list, the app menu's style; approved by the one-tray difference |

Note: as with the app menu, the picture is a browser render of the labels, not a screenshot of
the native tray menu.
