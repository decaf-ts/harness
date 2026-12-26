# What was run to plan steps 2 to 6, 2026-12-26, at `096dd069`

No test suite and no build was run. Only the two small runs below, with nothing written.

## Which Node takes a WebSocket in the server

`typeof http.createServer().shouldUpgradeCallback`, on the versions installed on this computer:

| Node | Answer |
| --- | --- |
| 22.17.0 | `undefined` |
| 22.22.0 | `function` |
| 22.23.2 | `function` |
| 23.11.0 | `undefined` |
| 24.18.1 | `function` |
| 26.11.1 | `function` |

The notes of the releases 22.21.0 and 24.9.0 of Node each list "http: add shouldUpgradeCallback to let servers control HTTP upgrades". So the range is `^22.21.0 || >=24.9.0`. 22.21.0, 24.9.0 and the 25 line were not run.

## What decaf writes for an update by SSE

A `RamAdapter`, one observer, and `normalizeEventResponse` of decaf's Nest module over what the observer received:

| `refresh(name, "update", id, ...)` with | Written |
| --- | --- |
| only the context | `["N","update","id1","{}"]` |
| `{ a: 1, t: "x" }`, then the context | `["N","update","id1","{\"a\":1,\"t\":\"x\"}"]` |
| `"text"`, then the context | `["N","update","id1","text"]` |
| `[{ a: 1 }]`, then the context | `["N","update","id1",["{\"a\":1}"]]` |

In the page decaf tries `JSON.parse` on each text (`ServerEventConnector.parseReceivedEvent`), so a text such as `"123"` becomes a number, and `changed()` alone cannot be told from `changed({})`. That is why a piece always goes inside `{ data }`.
