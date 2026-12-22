# Probe: recursive `fs.watch` on this repository (door 2)

Date: 2026-12-21. Node v24.18.1, Linux. `fs.watch(<repository root>, { recursive: true })`, process measured after 20 s.

| Measure | Value |
| --- | --- |
| time `fs.watch` blocked the event loop | 2923 ms |
| inotify watches held by the process | 233535 |
| `fs.inotify.max_user_watches` on this machine | 2097152 |
| resident memory of the probe process | 630 MB |
| user CPU | 3651 ms |

The same call on a two-folder temporary directory reported a nested file at once. The harness server is one
process, so the 2.9 s would stop every other request, once per watched workspace.

dsh watches the direct entries of each open directory (upstream `ui-sidebar-files/README.md`, "The tree"); the
owner's build does the same with at most 64 watches (`dsh/src/web-sidebar/extended/services/fs-watch.ts`).
