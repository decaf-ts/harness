# SAA-2199 benchmark results

Generated 2026-12-02T17:28:47.659Z.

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
| session-append/ram | rust | 1000 | 1522070.0 | 0.0010 | 0.0010 | 0.0020 | 0.0000 | 5.1 |
| session-append/ram | typescript | 1000 | 126.3 | 7.4514 | 13.9850 | 16.7191 | 7.9151 | 241.7 |
| session-append/fs | rust | 1000 | 418410.0 | 0.0020 | 0.0030 | 0.0040 | 0.0020 | 2.3 |
| session-append/fs | typescript | 1000 | 114.3 | 8.6224 | 15.3712 | 17.8328 | 8.7451 | 220.8 |
| session-append/long-run-ram | rust | 4000 | 1329787.2 | 0.0010 | 0.0020 | 0.0030 | 0.0000 | 12.1 |
| session-append/long-run-ram | typescript | 4000 | 41.5 | 24.1860 | 44.5371 | 47.0900 | 24.1167 | 278.2 |
| session-history+derive/1000/ram | rust | 50 | 1708.5 | 0.5960 | 0.8340 | 0.9000 | 0.5850 | 7.3 |
| session-history+derive/1000/ram | typescript | 50 | 84.2 | 11.8394 | 13.3245 | 16.8928 | 11.8786 | 238.9 |
| session-history+derive/1000/fs | rust | 20 | 1075.9 | 0.9160 | 1.0980 | 1.2950 | 0.9290 | 5.0 |
| session-history+derive/1000/fs | typescript | 20 | 80.3 | 12.3127 | 13.8005 | 14.2885 | 12.4589 | 222.2 |
| eventbus/serial/8 | rust | 5000 | 455373.4 | 0.0020 | 0.0030 | 0.0040 | 0.0020 | 2.5 |
| eventbus/serial/8 | typescript | 5000 | 55942.0 | 0.0147 | 0.0221 | 0.0285 | 0.0179 | 139.0 |
| prompt/default | rust | 5000 | 52779.9 | 0.0190 | 0.0210 | 0.0290 | 0.0180 | 2.5 |
| prompt/default | typescript | 5000 | 11381.5 | 0.0798 | 0.1034 | 0.1525 | 0.0879 | 185.5 |
| agent-turn/mock/ram | rust | 200 | 23201.9 | 0.0420 | 0.0600 | 0.0650 | 0.0430 | 5.1 |
| agent-turn/mock/ram | typescript | 200 | 6.7 | 146.9358 | 258.5527 | 262.3938 | 149.3068 | 248.3 |

Raw records: `benchmark-results.json`, `benchmark-results.jsonl`.
