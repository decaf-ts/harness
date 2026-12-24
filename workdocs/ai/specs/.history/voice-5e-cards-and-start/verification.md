# Voice 5e verification

**Verdict**: PASS
**Proofs**: `proofs.md` at f44bf9d0; run again at 8c1d1f6c: ui 94, workspaces chat 59, server 101, bin 21 pass; the three typechecks and eslint of the changed sources clean; the fixes d19c6894 and 28823b6a checked at bf5024bc
**Verifier**: independent sub-agent (author != verifier)

"Broken by hand" means that the code was changed so the claim is false, and the test was seen to fail.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `VoiceLayoutModel.spec.ts` `S1 draws health first` | yes - broken by hand (health after recognition) |
| C2 | `VoiceLayoutModel.spec.ts` `S2 shows the cards of the chosen engine` | yes - broken by hand (models of every engine; graphics card with Parakeet) |
| C3 | `VoiceLayoutModel.spec.ts` `S3 shows the health of the chosen engine` | yes - broken by hand (graphics row always shown). The row that stays while a library is missing is held by `C15`, broken by hand too |
| C4 | `VoiceLayoutModel.spec.ts` `S4 leaves no space for a hidden card` | yes - broken by hand (`gap-3`; the host without a card not hidden) |
| C5 | `VoiceLayoutModel.spec.ts` `S5 says that it is reading and that it failed` | yes - broken by hand (error not kept) |
| C6 | `VoiceLayoutModel.spec.ts` `S6 warns that the engine does not know the language` | yes - broken by hand (only Portuguese warns) |
| C7 | `voice-transcription.test.ts` `S7 gives one reason for any unknown language` | yes - broken by hand (only Portuguese refused) |
| C7 | `VoiceLayoutModel.spec.ts` `S7 names the language in the sentence` | yes for the cards - broken by hand (always the language of the application). Since 28823b6a the tooltip of the microphone button too, `mic-button.component.spec.ts` `S7 names the language chosen in the tooltip`, broken by hand |
| C8 | `ng-serve.test.ts` `S8 builds what is older than its source` | yes - broken by hand (`src/ui` counted; plugins before the server). Since d19c6894 also with the newest output in place of the oldest |
| C9 | `ng-serve.test.ts` `S9 does not start on a build that failed` | yes - broken by hand (no exit; `environment.ts` not put back). Since d19c6894 the fake `npm` writes its output before it fails, and `S9 puts environment.ts back and builds again after a cut` was added: both broken by hand (outputs not dated 0; file not put back) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Major: the second `npm start` after a failed build starts the servers on that build, and says nothing (C9). The 12 plugins built with plain `tsc -p tsconfig.json`, voice among them, are affected: without `noEmitOnError`, `tsc` writes `dist` and then ends with an error, so the outputs are newer than the sources. The server, the SDK and the plugins of `build-scripts` check before they write | `bin/stale-builds.mjs` `isStale`, `bin/ng-serve.mjs` `buildStale`. The real `ng-serve.mjs`, `npm`, `tsc` and voice `tsconfig.json` in a temporary root, `concurrently` faked, one type error in the source, two starts. First: `error TS2322`, `the build of plugins/voice failed; nothing was started`, exit 1. Second: no build, `SERVERS STARTED`, exit 0. Required: the second also builds, fails and starts nothing | When a build fails, set the date of the outputs that exist to 0 (`utimesSync`), so the part stays old; or `noEmitOnError` in the 12 `tsconfig.json`. In S9, let the fake `npm` write the output before it fails, and start twice | d19c6894 - S9 (C9) |
| Minor: no test holds the language in the tooltip of the microphone button (C7) | `mic-button.component.ts` `why`: with `languageName("auto", ...)` in place of `this.spoken()` the whole spec stays green, as the button is only read with the application and the language both Portuguese | in S7, read the tooltip with Italian chosen | 28823b6a - S7 of the button (C7) |
| Minor: no test holds that a part is old when only one of its outputs is (C8) | `stale-builds.mjs` `isStale`: with `Math.max` over the outputs S8 stays green | give a part of S8 two outputs, one older than the source | d19c6894 - S8 (C8) |
| Minor: Ctrl-C during the build leaves `environment.ts`, a tracked file, as the build wrote it | SIGINT and SIGTERM to the group, in the same temporary root: the start ends, nothing starts, the file says `left-by-build`. The next start patches it again, except with `--no-patch` | put the file back in a handler, with an asynchronous `spawn`, or accept it in the header of `ng-serve.mjs` | d19c6894 - S9 after a cut (C9) |
| Minor: a language tag with two underscores stops the screen of the settings | `format.ts` `languageName` replaces only the first `_`: `zh_Hant_TW` gives `RangeError: Incorrect locale information provided` in a temporary spec. Not reachable today: the application has only `en` and `pt` | `replaceAll`, and the tag itself when `Intl.DisplayNames` refuses it | 28823b6a - S6 names a language of any tag (C6) |

## Note left open

- The comment of `VOICE_ENGINE_LANGUAGES` says that an engine not listed takes any language; the model of Parakeet has 25, so it gives no badge for Chinese. Not a finding against a check and not fixed: every language of the settings, `en` and `pt` are among the 25. To look at when the application gets another language.

## The fixes, checked at bf5024bc

In a temporary root with the real `ng-serve.mjs`, `npm`, `tsc` and voice `tsconfig.json`, `concurrently` faked, a build that also writes `environment.ts`, and `environment.ts` with a change of the user before:

- One type error, three starts: each one builds, fails with TS2322, exits 1 and starts nothing; the outputs are dated 0.
- SIGINT and SIGTERM, to the group and to the start only, after `tsc` wrote its output: exit 1, "was cut", nothing starts, the next start builds again. Nothing of the cut build is left running to write later.
- `environment.ts` has the change of the user after each of these and after a good build.
- The source corrected: built once, started; the start after it builds nothing.

## Tried by hand, right at HEAD

- Whisper, Parakeet, OpenAI, browser and Whisper again: health, recognition, microphone and shortcut are the same elements, a half-typed keyword stays, the microphone is not opened again. A test that is recording is cancelled by the change of engine, as in 5b (`N10`).
- A download with another engine chosen goes on in the server. Back in Whisper: the row with 40%, or, when it ended meanwhile, the new model active and the old one gone.
- Badge: none for Whisper, the browser and OpenAI. The server and the screen use the same `voiceUnknownLanguage`.
- The staleness check on the real tree: 38 parts, 0 old, 18 ms. A file of `src/shared` touched: only the server. One of the voice back end, or its `package.json`: only voice. One of its `src/ui`: none. Dates put back: 0 old. Every part has the outputs the check looks for.
- Equal dates are not old. Dates changed by `git checkout` build again. `src/index.ts`, the root of the server package, is not among the sources; C8 names only `src/shared` and `src/backend`.
- The list of parts is the `build:plugins` script itself. Nothing outside the repository is written.
- The option "Modelo leve (for-os, sem português)" still names Portuguese; true, and older than this change.

## Flagged decisions

- Graphics row also shown with the acceleration off while a library is missing: right, a failed switch turns the acceleration off and the repair would go with it.
- A rebuilt server or SDK does not rebuild the plugins: right, they load the server when they run; a changed type shows only at the next build of the plugin.
- A source that was only deleted builds nothing: acceptable, and written in the code; the old output is not imported by what was built.
- The build runs before the ports are touched: right, a failed build keeps the server that is running.

## Not verified

- The browser (colours, dark mode, 24 px on the screen): the owner validates it. The badge has text and uses the library component with its `dark:` pair.
- A real `npm start`.
