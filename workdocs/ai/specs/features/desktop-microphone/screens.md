# Screens - microphone in the desktop app

**Verifier**: independent reviewer (author != verifier), acting as the screens judge
**Round**: 2
**HEAD**: `6c68631e3`

Round 1 (`f32ea8677`) judged the pictures saved at `fed39733c` and found `panel.running.png`
diverging (rows cut at the right edge, chevrons not drawn). The fix (`534fb7029`, panel root
`fixed left-0 top-0 h-screen w-screen`) retook `captures/panel.running.png` at 324x454; the rows
marked `differs` are re-judged below, the other rows are unchanged. Each running picture is the
same pixel size as its capture (324x454, 206x249, 224x214).

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/panel.running.png` | `captures/panel.png` | matches | round 1's 3 `differs` rows now same: rows end inside the panel with right rounding and both chevrons drawn; note: row side margin 9 px against the capture's 16 px and the card fills the window (no 8 px outer margin), copy in English |
| `captures/app-menu.running.png` | `captures/app-menu.png` | matches | note: browser render of the labels, not a screenshot of the native tray; spacing differs |
| `captures/widget-menu.running.png` | `captures/widget-menu.png` | matches | note: browser render of the labels; flat list follows the approved one-tray difference |

### `captures/panel.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: brand dot on the left and title | same | purple dot and `DECAF HARNESS` (approved title) |
| voice row: mic icon, label, state dot and state text | same | `Voice capture` and green dot + `Active` (localized; the capture is Portuguese) |
| voice row chevron `>` at the right of the row | same | drawn at x=296..299, inside the row |
| settings row: gear icon, label and chevron `>` | same | chevron drawn inside the row |
| row shape: rounded rows inside the panel with equal side margins | same | rounded both ends, 9 px side margins (note: 16 px in the capture) |
| footer: power button centred on a separated line | same | |
| panel frame: dark card filling the window | same | rounded card filling the window with its border on both sides (note: the capture shows an 8 px gap around the card) |

Re-probed at `6c68631e3` on the rebuilt client (`build/client/browser`, `/desktop/panel`):
320x420 -> root `{"x":0,"y":0,"w":320,"h":420}`, row heads `x=9 w=302`, chevrons `x=287..301`;
324x454 -> root `{"x":0,"y":0,"w":324,"h":454}`, row heads `x=9 w=306`, chevrons `x=291..305`.
Rows and chevrons are inside the window.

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
