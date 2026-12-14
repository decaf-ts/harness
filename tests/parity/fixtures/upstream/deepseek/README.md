# Vendored upstream transcript snapshots (parity fixtures)

These fixtures are verbatim copies of upstream `session.v4.jsonl` durable-log
snapshots, vendored so the transcript-parity gate (`npm run parity:transcript`)
runs in a pristine CI checkout that has no `upstream/` directory.

- **Source repo:** <https://github.com/deepseek-ai/deepseek-harness>
- **Pinned commit:** `841f76d3c51966375ebed9b25512ebce4ac02079`
  (the pin recorded in `workdocs/parity/ui/README.md`)
- **License:** MIT, Copyright (c) 2026 DeepSeek (see the upstream `LICENSE`).

The repo `.gitignore` excludes `/upstream/` (line: `/upstream/`), so the reference
checkout only ever exists in a developer workspace. Vendoring the exact bytes
under this **tracked** `tests/parity/fixtures/upstream/` tree keeps the gate
hermetic without unignoring or committing anything under `upstream/`.

## Vendored files

Each file is copied byte-for-byte from
`snapshots/web/<snapshot>/session.v4.jsonl` at the pinned commit:

| Fixture plugin | Upstream snapshot |
|----------------|-------------------|
| files | `mention-path-presence` |
| gen-ui | `present-svg` |
| memory | `present` |
| modlens | `minimal-read-image` |
| terminal | `question-composer-recommended` |
| workflow | `subagent-fork-schedule` |

`tests/parity/fixtures/plugins.json` points each plugin's `transcript.source` at
`tests/parity/fixtures/upstream/deepseek/snapshots/web/<snapshot>/session.v4.jsonl`;
`tests/parity/transcript-parity.mjs` resolves it against the repo root.

## Refreshing

When the upstream pin moves, re-extract the six files at the new commit:

```sh
PIN=<new-commit>
for s in mention-path-presence present-svg present minimal-read-image \
         question-composer-recommended subagent-fork-schedule; do
  git -C upstream/deepseek show "$PIN:snapshots/web/$s/session.v4.jsonl" \
    > "tests/parity/fixtures/upstream/deepseek/snapshots/web/$s/session.v4.jsonl"
done
```

Then update the pinned commit above and re-run `npm run parity:transcript`.
