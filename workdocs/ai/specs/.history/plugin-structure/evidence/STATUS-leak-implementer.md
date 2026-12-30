# Leak: NG0205 after the delivery

- Cause: `preferences.component.spec.ts` (skills) let its saves call the real `getNgxToast()`. Queued toasts were drawn after TestBed destroyed the injector kept by the engine (stack: `NgxToast.create` > `createHostComponent`, not `renderSources`).
- Evidence: one worker, `preferences` + core `item.component.spec.ts`: 20 tests pass, 3 NG0205. Settling before destroy and resetting the engine environment did not help.
- Fix: stub `success`/`error` toast in that spec, as other specs do; restore after each test. 0c9f0ac9. Voice specs not involved.
- DECISION FLAGGED FOR REVIEW: toast stub vs waiting for the real toast (queued behind Ionic present, no handle to await). No assertion changed, no error filtered.
- Proofs: same pair, 0 errors. Full command: runs 1 and 3 = 162 files, 1435 tests pass, 3 known errors only.
- Full run 2: 0 NG0205, 1 failure in files `buffers.spec.ts`, already filed: BUG-23-12-2026-21 (not touched).
- Gates: eslint clean; structure tests 111/111. Product code unchanged, no new BUG. Tokens: not available.
- Documented symbols: none. `environment.ts` left as it was.

STATUS: DONE
