# Run C8: one finding and three notes of verification round 3

Commits on `tmp/genui-slots-core` (no push):

- `622eb7c9` DECAF-895 fix(gen-ui): close the findings of verification round 3
- `8a6ac1d7` DECAF-895 docs(gen-ui): say when a drawn fence asks for a repair

## Changes

1. Held `progress`: `fenceFailures` returns one failure per fence drawn with a value held at 0 or 100.
   Detail: `error=value_out_of_range`, `rendered=true`, one `diagnostic` per node (path and range).
   `fenceCorrectionText` says `status=rendered_with_held_values` when every reported fence was drawn,
   else `render_failed`. New `heldProgressErrors` in `shared/genui/guard.ts`; the repair and the
   feedback share the private `heldProgress`, so they cannot disagree.
   Tests in `fence-feedback.test.ts`: 150, -1, nested in `card`, mixed with a broken fence, valid values.
2. `scene3d` `background`: unparsable or `transparent` leaves the engine default. Both tested.
3. The colour case now asserts the light colour and is indented like its neighbours.
4. `echart` datum without a label: empty label (`chart-view.ts`). Tested in `chart-presets.test.ts`
   for bar, line, pie and a table preset, with `data` and `series`.

Files: `backend/fences/feedback.ts`, `backend/services/GenuiFenceFeedbackService.ts` (log message),
`shared/genui/guard.ts`, `ui/components/scene3d/scene3d.component{,.spec}.ts`,
`ui/helpers/chart-view.ts`, `tests/unit/plugins/gen-ui/{fence-feedback,chart-presets}.test.ts`,
`PARITY.md`, `plugins/gen-ui/README.md`.

Documented symbols: `heldProgressErrors`, `heldProgress`, `FenceFailure`, `fenceFailures`,
`fenceCorrectionText`, `engineColor`, `datums`, `chartView`.

## Proofs

- jest `unit/plugins/gen-ui|structure/`: 499 passed, 1 failed (`usage plugin structure › C48`,
  `BUG-23-12-2026-19`, usage plugin not touched).
- jest `Run genui` pattern (at `8a6ac1d7`): 571 passed, 1 failed (`GU37`, Gantt).
- `npm run test:frontend` (`Run genuife` pattern): 61 files, 922 passed.
- `eslint . --ignore-pattern 'angular-lib/**'`: exit 0. `tsc --noEmit` on the three projects: exit 0.
- `check_proofs.py` at `622eb7c9`, clean tree: 57 pass, 7 fail (C22, C24 to C27 no test ran, C37 fail),
  `Run genui` exit 1. Gantt rows only. The later commit changes two Markdown files.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: a held `progress` reuses the repair turn, with its own `status` and the
  same `next=resend_corrected_fence_only`, vs telling the agent without asking for a resend. It is the
  channel the agent had before; the resent fence may show the block twice in the conversation.
- DECISION FLAGGED FOR REVIEW: edited `PARITY.md`, `plugins/gen-ui/README.md` and one log message in
  `GenuiFenceFeedbackService.ts`, not asked by the prompt. The repository requires `PARITY.md` to
  follow each change, and the old texts had become wrong.

## Not done

S5 (Gantt) left alone. Nothing installed. No browser or server, so not visually verified.
`verification.md` not edited.

## Tokens

not available

STATUS: DONE
