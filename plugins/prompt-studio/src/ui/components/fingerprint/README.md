# Prompt Studio fingerprint (`ngx-decaf-harness-prompt-studio-fingerprint`)

Fingerprint line of the Preview dialog: the "SHA-256" label and the hash of the composed prompt in
the monospace font.

## Consumer API

- Input: `hash` (hex string), plus the component contract inputs.

## Behaviour contracts

- Plain text line (`prompt-studio-fingerprint-hash`); no request, no formatting of the hash.

## Contract spec

`fingerprint.component.spec.ts` proves the line renders label and hash; `preview.component.spec.ts`
proves it inside the dialog (C46, C47). Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fingerprint/*.spec.ts'`.
