# commands (S9): implementer

- Commit `1e86bca3`: specs of `form`, `import`, `list`; `form` and `import` exported from `/ui`; README "Spec" lines; `commands` out of `PENDING`.
- No component source changed; `CommandsBodyModel` base left as it is.
- Proofs: struct 111/111 (C35); run commands 20/20 (C36 to C44); outside 125/125; structure folder 284/285 (known `usage > C48`); commands server tests with plugin-ui-exports 23/23.
- Build: root `tsc`, frontend app and spec `tsc`, eslint: 0.
- Can fail: one line broken in each component, C38, C40, C43 red; restored.
- Flagged decisions: none. Bugs filed: none. Tokens: not available.

STATUS: DONE
