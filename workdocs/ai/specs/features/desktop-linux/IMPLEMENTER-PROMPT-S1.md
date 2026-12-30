# Implementer, desktop slice S1: the packed server runs with no repository, isolated on a clean Ubuntu 24.04

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md` and `checks.md`. Build only this slice. Slice S3 (the opening window) runs at the same time in this checkout, and another session works in `plugins/agents` and `plugins/core`. Query CodeGraph, or `graphify query`, before `grep`, and trust the code over this page.

## Result

Criteria 1 to 7, 9 to 14 and 45 to 48 of `plan.md`; checks C1 to C7, C9 to C17 and C50 to C54 of `checks.md`. C8 is not yours. No Rust and no window here: a script does by hand what the shell will do in S2, reading the same `desktop/runtime.json`.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md` when the Skill tool does not know the name)

1. `spec-lean`, its `references/build.md`: tests come from the checks.
2. `harness-plugin`: `plugins/terminal` and `plugins/sandbox-bwrap` change.
3. `typescript`, `vitest`, `security-check` (the isolation rule and the downloads).
4. `context7-mcp` for any doubt about npm, Node, AppArmor or cloud-init.

## Files

Yours: `desktop/runtime.json`; `desktop/server/**` (`start.mjs`, `package-lock.json`); `desktop/scripts/**`; `desktop/isolation/**`; `src/backend/server/local/**`; `src/backend/server/remote/{client,RemoteEntry}.ts`; `src/backend/server/{bootstrap,index,module}.ts`; `src/backend/server/AGENTS.md`; `src/backend/plugins/PluginLoaderService.ts` (the version only); `plugins/sandbox-bwrap/**`; `plugins/terminal/{package.json,README.md,AGENTS.md}`; `tests/unit/desktop/**`; `tests/integration/server/local-page.test.ts`; in the root `package.json` only the script `desktop:pack`; `.gitignore` (`/desktop/pack`, `/desktop/.cache`, `/desktop/splash/dist`, `/desktop/src-tauri/target`, `/desktop/**/node_modules`); `eslint.config.js` only to leave those folders out.

Never: `desktop/splash/**` and `desktop/tests/**` (S3), `plugins/agents/**`, `plugins/core/**`, `workdocs/ai/specs/STATE.md`. `README.md`, root `AGENTS.md`, `PARITY.md` and the root `package-lock.json`: only when `git status` shows no change of another there; else write the exact lines in the report.

## What is known, measured on 2026-12-27; check it again before you rely on it

- The server started from an empty folder in 1.9 s with `HARNESS__PORT=0`, `HARNESS__HOME`, `PERSISTENCE__ROOT` and `PLUGINS__ROOTS__0`, using the `lib` and `node_modules` of the repository. From a pack nobody proved it.
- It writes `.harness/attachments` under the current folder, and `process.kill(process.pid, "SIGTERM")` at the end of standard input closed it in order through `closeOnSignal`.
- `resolveHarnessVersion` reads `package.json` of the current folder when the code runs as ES modules, and falls back to `0.0.0`.
- `RemoteEntry` accepts writes only from an `https` origin and hides the address of the caller: do not use its listener for the local page. Its page and prefix functions move to `client.ts` and both call them.
- The host guard compares the port of `Host` with the port of the socket, so a second listener in the same process passes it.
- The compiled folders of the plugins hold files whose source was deleted (23 on that day), and an old plugin folder may still be linked in `node_modules`.
- The plugins do not import `@decaf-ts/harness` by its package at run time except where the loader already answers it: find out how before you add anything.
- The trimmed manifest that resolved: the root dependencies the server imports, `node-pty` `1.2.0-beta.19`, `@anthropic-ai/claude-agent-sdk` `0.3.358` and `@decaf-ts/for-os` as normal dependencies, every plugin manifest with no `devDependencies` and no `peerDependencies`; then `npm ci --omit=dev --omit=optional --ignore-scripts`: 278 packages, 62 MB. The optional ones left out hold one binary of 326 MB that the harness does not use. Start the lock from the versions of the root lock.
- `node-pty` `^1.1.0` in the terminal plugin refuses the beta: `^1.1.0 || 1.2.0-beta.19`. Leave the version of the root alone.
- The page needs the production build, in `build/client/browser` (`npm run build:client`). Its folder was empty that day.

## Steps, one commit at least for each

1. `client.ts` owns the page, the `/api` prefix and the globals; `RemoteEntry` calls it; C15 green before and after.
2. `LocalPage`: C9 to C13, C16. The version of the harness given by the boot: C17.
3. `desktop/runtime.json` (Node 24.24.0 `linux-x64` `.tar.xz` with its SHA-256 from the published `SHASUMS256.txt`, the arguments of `npm ci`, Bubblewrap with address, version and SHA-256 of the binary package and of its three source files), `pack.mjs`, `start.mjs`, the lock: C1 to C4, C53.
4. `check-clean-start.mjs`: downloads checked and kept in `desktop/.cache`, repository and home hidden: C5 to C7, C14, C17. If a plugin needs its CommonJS build, add it for that plugin and flag it.
5. The isolation, below: C50 to C52, C54. Begin it as soon as step 1 is committed if a download makes you wait: it is the other risk of this slice.

## The isolation

- `plugins/sandbox-bwrap` reads `SANDBOX_BWRAP__PROGRAM` the way the other plugins read their configuration; one runner, no second provider, no search for another program.
- `desktop/isolation/decaf-harness-bwrap`: written by us, with `abi <abi/4.0>`, for `/usr/lib/decaf-harness/bwrap` only. Two profiles: the program, with only the capabilities its set-up is proven to need, and the child, with none, no `userns` and no `mount`. Under `no_new_privs` a change of profile must be stacked. Start from nothing and add what the denials of the kernel show; each line has a comment with its reason. Do not copy the text of a rule of the system or of another application.
- `postinst` and `prerm`, plain `sh`, for the package of S2: only the rule. The rule travels in `/usr/share/decaf-harness/apparmor`; `postinst` copies it to `/etc/apparmor.d` and loads it when AppArmor is on, the parser exists and ABI 4.0 is there; else it does nothing and says nothing; a refused rule is removed again. One line of output: what was put and where. `prerm` unloads and deletes it on removal, and leaves it on an update.
- `check-isolation.mjs`: QEMU with `/dev/kvm`, as you, with no root on this computer and no change to it. The image is `ubuntu-24.04-server-cloudimg-amd64.img` (about 608 MB) from the official release folder, checked with its published SHA-256, kept in `desktop/.cache`; each run on a new `qcow2` layer. `genisoimage` is not installed: give the cloud-init data by HTTP on a free loopback port (`-smbios type=1,serial=ds=nocloud;s=http://10.0.2.2:<port>/`), and read the result from the serial console or by SSH on a free forwarded port with a key made for that run. The machine ends with the script, also when it fails. Take `bubblewrap` out of the machine first and say in the output the value of `kernel.apparmor_restrict_unprivileged_userns`.
- Prove first that it is refused without the rule. Never lower a setting of the machine to make it pass. Never touch AppArmor, `/etc` or a package of this computer.
- If it cannot be proven after an honest try, stop that part with the evidence, finish the rest and say so: the fallback of the plan is for the owner.

## Gates

- See each test fail once for the right reason, before the code.
- `Build` and each `Run` line of `checks.md` that this slice names: `pack`, `page`, `clean`, `isolation`, `sandbox`, and C15. The last two scripts print `ok - <title>` with the exact titles.
- `npx vitest run tests/unit/structure plugins/terminal/tests plugins/sandbox-bwrap/tests`.
- One test run of this repository at a time, by anybody: look with `ps` and wait. A failure that was there before you is proven at your base and said, not fixed.

## Working rules

- Commits: exactly `DECAF-895 kind(scope): summary`, by path, `git commit -- <paths>`, with no line that names an AI. No push. Before each commit run `graphify update .` in the foreground. When `.git/index.lock` exists, wait. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`.
- Never a full `npm install` and never a change in the root `node_modules`: `node_modules/@decaf-ts/for-angular` must stay a link; look at it before and after. An install is allowed only inside `desktop/` with its own lock, or in a temporary folder.
- Never open `.env*`, `.npmtoken` or `.token`. Run npm with an empty user configuration.
- Never stop or use the ports 3080, 3480, 4210, 6007 and 3591. End only the processes you started, by their id.
- No full copy of the repository. Temporary files go to `mktemp -d`, and you remove them with `npx --no-install rimraf <path>`, never `rm -rf`. `desktop/.cache` stays, ignored by git.
- The repository is public: no private name, path or token, and no name of a reference application, in a versioned file. A way around the isolation goes to the report, never to a versioned file: say there what holds.
- Failures of the server are `BaseError` subclasses, no raw `Error`, no `console.*` in `src` and `plugins`; services take trailing contextual arguments and `logCtx`. Each new public symbol has its documentation comment. English in every file.
- Work found outside the slice becomes a file in `workdocs/ai/artifacts/`. A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything, then write `workdocs/ai/reports/REPORT-desktop-s1.md` (ignored by git): base and commits; each file and why; the output line of each check, of `Build` and of the area; the sizes measured again; the text of the rule with the reason of each line, what you tried against it and what is left open; the lines other files need; the flagged decisions. A gate you could not run is said, never taken as passed. Its last line, and the last of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
