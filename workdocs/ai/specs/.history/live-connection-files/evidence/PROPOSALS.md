# Proposals

| | P1 minimal and local | P2 at the boundary (chosen) | P3 structural |
| --- | --- | --- | --- |
| Where | the Files client chooses between the present route and the WebSocket already in the code | one entry in each side built on decaf's observers; Files is a source and a listener | every live stream of the application moves to the entry now |
| Touches | about 6 files | 9 new product files, about 25 changed | more than 60 files |
| For | smallest diff | one place decides; a new type or plugin touches no caller | nothing old remains |
| Against | the choice stays in the caller, and it extends the refused design | needs one server header for the credentials rule of the browser | the owner limited it to Files; conversation and terminal need order and replay, which this entry does not have |
| Risk | the same refusal again | low: path proven in `PROBE.md` | high |
