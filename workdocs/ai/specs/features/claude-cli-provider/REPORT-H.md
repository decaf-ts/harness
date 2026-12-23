# Report of track H: profiles

Closed: C17 (profile part), C42, C43, C44, C45, C49, C50, C61 (unknown profile), C63. The choice of the profile and its
refusals for C46, C47, C48 and C72 are closed in `CliProfiles`; the turn that uses them is of track G. C60 is of track E and
still passes. Nothing is half done in the files of this track.

## What changed

- `plugins/providers/src/cli/backend/services/CliProfiles.ts`: `list`, `create`, `update`, `remove` (were `501`), and
  `use(cli, conversation?)`, the choice of one message: `{ profile, session?, release() }`.
- `plugins/providers/tests/unit/cli/profiles.test.ts` and `tests/integration/server/cli-provider.profiles.test.ts`: new.
- Not changed: the controller (it already passed what is needed), `CliService.ts`, the models and the fake program.

Commits: `7656859b` (service and unit tests), `f70adbd5` (server tests), and the one of this report.

## Baseline (before any change)

- `npx jest tests/unit/cli` in the plugin: `Tests: 37 passed, 37 total`.
- `tests/integration/server/cli-provider.base`: `1 failed, 8 passed` with `CLAUDE_CONFIG_DIR` set in the shell that runs it,
  `9 passed` without it. The failure (C1) is not of this track: see `## For other tracks`.

## Proofs

Run cli (`cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli/profiles --verbose`):

```
✓ C42 the terminal profile uses the login where it is (59 ms)
✓ C17 leaves an expired login to the next conversation: the profiles (155 ms)
✓ C46 refuses a repeated login (576 ms)
✓ C47 a conversation keeps its profile (250 ms)
✓ C48 never runs on another login (83 ms)
✓ C72 moves the conversation of a removed profile (106 ms)
✓ C49 keeps a profile that is answering a conversation (153 ms)
✓ C49 removes no folder a link leads to (136 ms)
Tests:       18 passed, 18 total
```

Run server (`npm run build`, the two plugin builds, `npx jest tests/integration/server/cli-provider.profiles --verbose`):

```
✓ C43 creates the folder of a profile (2586 ms)
✓ C44 refuses a bad or repeated name (2933 ms)
✓ C45 shows the account of a profile (2773 ms)
✓ C49 removes a profile that is free (4255 ms)
✓ C50 keeps a login token in the encrypted store (3650 ms)
✓ C63 renames a profile and makes it the default (3012 ms)
✓ C61 answers 404 for what does not exist (2723 ms)
Tests:       7 passed, 7 total
```

| Gate (at `f70adbd5`, with what tracks F and G had in the folder) | Result |
| --- | --- |
| `tests/unit/cli`, whole | `Test Suites: 6 passed`, `Tests: 65 passed, 65 total` |
| `cli-provider.base`, without `CLAUDE_CONFIG_DIR` | `Tests: 9 passed, 9 total` |
| `npx tsc -p tsconfig.json --noEmit` | clean |
| typecheck of the plugin | clean under the build lock; without it, `TS2307` while another track built `lib/` |
| `npx eslint` on the three files of this track | clean |

## Proven only with the turn of track G

| Check | Closed here | Left for the turn |
| --- | --- | --- |
| C46 | the second login is marked, and `use` refuses it with `409` | the chat shows that error and no process of the conversation starts |
| C47 | `use` gives the default to a new conversation and keeps the one of `CliSession.profile` | the turn writes `CliSession.profile` with `use.profile` |
| C48 | `use` refuses with the name; only `--version` and `auth status` ran, in the folder of the profile | the chat shows that error |
| C50 | the token is in no answer and no file in clear text, and `auth status` receives it | the process of the conversation receives `CLAUDE_CODE_OAUTH_TOKEN` |
| C72 | `use` gives the default profile and no session | the turn sends the fenced conversation and no `resume` |
| C49 | a held profile answers `409` (service) | `DELETE` answers `409` while a message is being answered |

`CliConversations.turn`, in the folder and not committed by track G at this time, already calls `use`, `config(cli, use.profile)`
and `release`. Not run here: it is track G's.

Windows and macOS were not run: the paths are proven as values, and `0700` does nothing on Windows.

## Decisions

- DECISION FLAGGED FOR REVIEW: the id of a profile is `p<creation time><random>` vs a new field `createdAt` - the list order and
  which of two equal logins is "the second" come from the id, with no change of a stored model.
- DECISION FLAGGED FOR REVIEW: the login of the computer (`terminal`) is the first profile, so a new profile on the same account
  is the repeated one vs `terminal` out of the comparison - criterion 37 says "another profile".
- DECISION FLAGGED FOR REVIEW: each message asks the state of its profile (two short processes) and takes the earlier ones from
  their last known login vs asking all of them, or keeping the answer for a while - a sign-out is seen at once; the time of a
  message pays for it. Marked `ponytail:` in the code.
- DECISION FLAGGED FOR REVIEW: "starts no process" (C48) read as no process of the conversation vs no process at all - to know
  that a profile is signed out the program has to be asked, or a later sign-in would not be seen.
- DECISION FLAGGED FOR REVIEW: a name already taken answers `409` also on `PUT`, whose row in Surface lists `200, 401, 400, 404`
  vs `400` - the note under the table gives `409` to a taken name.
- DECISION FLAGGED FOR REVIEW: names are compared without case, `terminal` is taken, and the `terminal` profile can be renamed
  vs exact comparison and a fixed name.
- DECISION FLAGGED FOR REVIEW: with the program not installed, `POST` still creates the profile and answers no sign-in command
  vs a new method of `CliDriver` for the command - the screen asks to install first (AC 47).
- DECISION FLAGGED FOR REVIEW: `isDefault: false` on the default one, and a token for `terminal`, answer `400`; a token is
  replaced, never taken away (remove the profile) vs an empty token that removes it - nobody asked for it.
- DECISION FLAGGED FOR REVIEW: a repeated profile may be made the default, and its messages fail with the reason vs refusing the
  change - the surface gives no status for it.

## For other tracks

- Conversation (G): an idle live process of a removed profile stays up to its 10 minutes, in a folder that is gone. `use` gives
  another profile to the next message, so compare it with the one of the live process and close that one. To end it at the
  removal, `CliConversations` needs a way to close by profile, and `CliProfiles.remove` one line that calls it.
- Base (E): `cli-provider.base.test.ts` fails C1 when the shell has `CLAUDE_CONFIG_DIR` (the server inherits it, and the fake
  takes it for a profile). Add `delete process.env.CLAUDE_CONFIG_DIR;` at the top of the file, as the profiles test does; any
  other server test of the CLIs needs the same.
- `plugins/providers/README.md`, under the routes of the CLIs: "A profile is a login of the user. `terminal` is the one of this
  computer; each other has a folder `<harness home>/cli/<cli>/<id>/`, mode `0700`, where the user signs in with the command
  answered. A name has 1 to 64 characters and is not repeated. Two profiles on one account: the later one is `repeated` and
  answers no conversation. The default one, `terminal` and one that is answering are not removed."

## Documented symbols

`CliProfiles` (class text, `list`, `create`, `update`, `remove`, `use`, and its private members), `CliProfileUse`.

## Tokens

Not available: the harness exposes none to this run.

STATUS: DONE
