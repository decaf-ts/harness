# Live scenario notes (hooks-parity)

Run against a scratch harness server (port 37920, temp HOME/workspace/secret) and
Angular dev server (port 4895), both stopped by PID after the run. Screenshots:
`after-hooks-*.png`, `after-webhooks-*.png`, `after-analog-providers-*.png`.
Machine-readable checks: `live-scenario.json`.

- All checks passed except the four `keyboard focus after removal` entries,
  which were ordering artifacts: the script clicked Save after confirming the
  inline removal and before reading `document.activeElement`, so focus was on
  Save. A separate probe after confirmation (without clicking Save) returned
  `tag: BUTTON`, `testid: hooks-add-source`.
- Webhooks have no untrusted/auth state; their screenshots cover defaults,
  loaded, invalid, empty, loading, failed, plus the providers analog.
- Live signed delivery returned 202; wrong signature returned 401. Rule-created
  session with `source.kind: "webhook"` is covered by integration C34 (the live
  server ships no default webhook rule).
