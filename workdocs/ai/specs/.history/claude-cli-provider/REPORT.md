# Report: claude-cli-provider

**Base commit:** e7e010facf26dee5164d35473d4460f192730a40

Each track writes its own `REPORT-<track>.md` in this folder.

## Findings of the base

- `package-lock.json` does not match `package.json` (`npm ci` fails with EUSAGE), so dependencies are copied, never installed.

## Tokens

- implementer, track J: not available
