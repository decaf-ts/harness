# SAA-2199 benchmark results

Generated 2026-12-02T19:02:47.655Z.

| field | value |
| --- | --- |
| OS | Linux 7.0.0-38-generic |
| CPU | Intel(R) Core(TM) i9-14900HX |
| Cores | 32 |
| Memory | 62Gi |
| Node | v24.22.2 |
| Rust | rustc 1.100.0 (0ef1bc386 2026-11-09) |
| Cargo | cargo 1.100.0 (3acc79c0c 2026-11-05) |

All runs use the same workload parameters. `ram`/`memory` is the in-process store; `fs`/`file` is one JSONL file per session. Node process baseline RSS is included in its figure, so compare throughput and per-op latency, not absolute RSS across runtimes.

| workload | runtime | iters | ops/sec | p50 ms | p95 ms | p99 ms | mean ms | RSS MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| session-append/ram | rust | 1000 | 510986.2 | 0.0020 | 0.0040 | 0.0070 | 0.0010 | 4.9 |
| session-append/ram | typescript | 1000 | 3286.8 | 0.2625 | 0.4556 | 1.2435 | 0.3042 | 165.5 |
| session-append/fs | rust | 1000 | 309023.5 | 0.0030 | 0.0040 | 0.0060 | 0.0030 | 2.2 |
| session-append/fs | typescript | 1000 | 858.1 | 1.0407 | 1.9247 | 2.8969 | 1.1654 | 162.2 |
| session-append/long-run-ram | rust | 4000 | 1361007.1 | 0.0010 | 0.0020 | 0.0030 | 0.0000 | 12.1 |
| session-append/long-run-ram | typescript | 4000 | 3360.2 | 0.2487 | 0.5219 | 0.7321 | 0.2976 | 255.8 |
| session-history+derive/1000/ram | rust | 50 | 1945.0 | 0.5250 | 0.5880 | 0.5950 | 0.5140 | 7.3 |
| session-history+derive/1000/ram | typescript | 50 | 66.5 | 13.6270 | 23.2934 | 38.4658 | 15.0279 | 229.9 |
| session-history+derive/1000/fs | rust | 20 | 978.7 | 0.9120 | 1.2730 | 1.5440 | 1.0210 | 5.0 |
| session-history+derive/1000/fs | typescript | 20 | 66.0 | 14.0341 | 19.0509 | 19.5574 | 15.1519 | 222.3 |
| eventbus/serial/8 | rust | 5000 | 301786.6 | 0.0030 | 0.0050 | 0.0060 | 0.0030 | 2.2 |
| eventbus/serial/8 | typescript | 5000 | 46474.9 | 0.0175 | 0.0262 | 0.0363 | 0.0215 | 141.6 |
| prompt/default | rust | 5000 | 29957.2 | 0.0360 | 0.0390 | 0.0410 | 0.0330 | 2.5 |
| prompt/default | typescript | 5000 | 7475.2 | 0.1093 | 0.1995 | 0.2557 | 0.1338 | 193.9 |
| agent-turn/mock/ram | rust | 200 | 21242.7 | 0.0450 | 0.0610 | 0.0790 | 0.0470 | 4.9 |
| agent-turn/mock/ram | typescript | 200 | 14.3 | 67.2684 | 115.9692 | 141.3867 | 69.7918 | 250.1 |

Raw records: `benchmark-results.json`, `benchmark-results.jsonl`.
