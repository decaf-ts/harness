# Implementer, desktop slice S3: the opening window

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md`; `DESIGN.md`; in this folder `plan.md` and `checks.md`. Build only this slice. Slice S1 (the packed server) runs at the same time in this checkout, and another session works in `plugins/agents` and `plugins/core`.

## Result

Criteria 28 to 30 of `plan.md`; checks C34 to C39 of `checks.md`. A page of plain HTML, CSS and JavaScript that runs in a browser with a script in the place of the shell. No Rust, no Angular, no framework, no package to install.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md` when the Skill tool does not know the name)

1. `spec-lean`, its `references/build.md`: tests come from the checks.
2. `harness-ui-components` and `decaf-angular-styling`: where the tokens are and what they mean. The page is outside Angular, so their folder and component rules do not apply; colours and contrast do.
3. `frontend-design`, `accessibility-audit`; `playwright-cli` for the pictures.

## Files

Yours: `desktop/splash/**` and `desktop/tests/**`. Nothing else: not `desktop/{scripts,server,isolation}`, `desktop/runtime.json`, `package.json`, `.gitignore`, `eslint.config.js` or a stylesheet of `plugins/core`, which you only read. `desktop/splash/dist` is made by your `prepare.mjs`; S1 adds it to `.gitignore`: do not commit it.

- `index.html`, `splash.css`, `splash.js`, `texts.js` (`en` and `pt`).
- `prepare.mjs`: copies to `dist` those files, `plugins/core/src/ui/styles/tokens.css` and `src/frontend/src/assets/harness/icons/decaf.svg`, so that neither exists twice in the repository. Montserrat too, if the repository already has its file; else the font of the system.
- `desktop/tests/playwright.config.ts` and `splash.spec.ts`: they run `prepare.mjs` and open `dist`. What Playwright writes goes to the temporary folder of the system.

## The contract with the shell, which S2 follows

`splash.js` works with a bridge. The one of Tauri is used when `window.__TAURI__` exists; the tests give theirs before the page loads, as `window.splashBridge`.

- `bridge.onEvent(callback)` gives:
  - `{type:"start", locale:"pt"|"en", dark:boolean, prepares:boolean}`: also after "Try again", and clears the failure; the log stays;
  - `{type:"step", step:"preparing"|"node"|"packages"|"server"|"opening"}`;
  - `{type:"progress", value:0..1}`, only when `prepares`;
  - `{type:"log", lines:[{text, level:"info"|"error"}]}`: already masked, the text of others: `textContent` always, never HTML;
  - `{type:"failed", reason}`: a sentence in the language of the window.
- `bridge.setExpanded(boolean)`, `bridge.copy()` (the shell has the whole log and answers when it is in the clipboard), `bridge.retry()`, `bridge.close()`.

An event that is not known is ignored. Dark is the class `.dcf-palette-dark`, never a media query. A strict `Content-Security-Policy` in the page: nothing from the network, no inline script.

## The look

The owner chose the two references and approved their proportions. Take these numbers; do not look for the references and do not name them.

- Card: 440 px wide, no frame of the system, corners of 20 px, a thin border, the background a soft radial light from the top, the whole card moves the window except its controls. In a column, in the middle: logo 74 px, 18 px, name 25 px weight 600, 26 px, one line with a 13 px spinner, 9 px, status 12 px. Close at the top right: 30 px, 13 px from the edges.
- 300 px high as drawn; "Show details" is new in it, below the status. Grow the card to 340 px at most, and keep the air.
- First start: a thin bar under the status, with one line of what is happening. No percentage beside it.
- Details: the window grows downwards, about 200 px, and the card above does not move. The box has 16 px of margin, corners of 8 px, a thin border, a deeper background, a head with "Startup log" and "Copy", and monospaced lines that wrap. Text of 11 px at least.
- Failure: the reason in the status line, in the danger colour, in up to three lines; no spinner and no bar; "Try again" first and "Close" beside it; the box open.
- Colours only from the tokens, light and dark. One calm surface: no gradient text, no glow, no badge, no icon beside each line. Text at 4.5:1 at least, the dim ones too.

Portuguese texts decided by the owner: "Ver detalhes", "Ocultar detalhes", "Copiar", "Tentar de novo", "Fechar". The others: short and plain, Portuguese of Brazil, no technical word in a status.

## Steps, one commit at least for each

1. The tests of C34 to C39 with a bridge that records what it is asked, red.
2. The card, the texts, the themes; then the log and its rules; then failure and keyboard.
3. The pictures: `workdocs/ai/reports/desktop-s3/<state>-<light|dark>.png`, at the size of the window and scale 2, for `starting`, `first-start`, `details` and `failure`, in Portuguese, plus `starting-en-light.png`. Fill the log with lines like the real ones and no private path. Look at each picture yourself, against the numbers above, and correct before you go on.

The slice is not done when the tests pass: the owner looks at these pictures first. List them in the report as `file://` links, under "For the owner to look at".

## Gates

- See each test fail once for the right reason, before the code.
- `Run window` of `checks.md`, with the exact titles, and `npx eslint desktop/splash desktop/tests`. `Build` once at the end; what is red there and is not yours is said, not fixed.
- C34 compares the logo in `dist` with the file of the frontend, and the colours with the tokens, not with copied values.
- One test run of this repository at a time, by anybody: look with `ps` and wait.

## Working rules

- Commits: exactly `DECAF-895 kind(scope): summary`, by path, `git commit -- <paths>`, with no line that names an AI. No push. Before each commit run `graphify update .` in the foreground. When `.git/index.lock` exists, wait. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`.
- No install: Playwright and its Chromium are already there. Nothing changes in the root `node_modules`, and `node_modules/@decaf-ts/for-angular` must stay a link.
- Never open `.env*`, `.npmtoken` or `.token`.
- Never stop or use the ports 3080, 3480, 4210, 6007 and 3591; a test that needs a server takes a free one. End only the processes you started, by their id.
- No full copy of the repository. Temporary files go to `mktemp -d`, and you remove them with `npx --no-install rimraf <path>`, never `rm -rf`.
- The repository is public: no private name, path or token, and no name of a reference application, in a versioned file or in a picture. English in every file but the Portuguese texts.
- Work found outside the slice becomes a file in `workdocs/ai/artifacts/`. A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything, then write `workdocs/ai/reports/REPORT-desktop-s3.md` (ignored by git): base and commits; each file and why; the output line of each check; the contrast measured for each text in both themes; the pictures; the contract as built, if it changed; the flagged decisions. A gate you could not run is said, never taken as passed. Its last line, and the last of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
