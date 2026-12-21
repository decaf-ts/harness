# REPRO — internal router host and stray root screenshot

## Steps

1. From the worktree root at base
   `9b9020824e161469fdb0394b0bed188a0f2abe9a`, derive the internal router hostname from
   `README.md:644` in the base commit so the value is not stored in this file:

   ```bash
   BASE=9b9020824e161469fdb0394b0bed188a0f2abe9a
   INTERNAL_HOST=$(git show "$BASE:README.md" | sed -n '644p' | sed -E 's#.*https://([^/`"]+).*#\1#')
   test -n "$INTERNAL_HOST" || { echo "could not derive internal host"; exit 1; }
   ```

2. Search every tracked and untracked file under the repository, excluding `upstream/`, for
   the derived value (redact the value from displayed output):

   ```bash
   git grep --untracked -n -I -F -e "$INTERNAL_HOST" -- ':!upstream' \
     | sed -E 's#(https://)[^/`"]+#\1<redacted: internal host>#g'
   git grep -a -l -F -e "$INTERNAL_HOST" -- ':!upstream' | sort
   ```

3. Check the stray root screenshot and the absence of generated/derived copies:

   ```bash
   ls -l settings-imenu-1440.png
   git ls-files --error-unmatch settings-imenu-1440.png
   test -d graphify-out && echo graphify-out:present || echo graphify-out:absent
   test -d .codegraph && echo .codegraph:present || echo .codegraph:absent
   ```

4. For the post-fix check, use the same derivation and require zero matches and no screenshot:

   ```bash
   BASE=9b9020824e161469fdb0394b0bed188a0f2abe9a
   INTERNAL_HOST=$(git show "$BASE:README.md" | sed -n '644p' | sed -E 's#.*https://([^/`"]+).*#\1#')
   COUNT=$(git grep --untracked -n -I -F -e "$INTERNAL_HOST" -- ':!upstream' | wc -l)
   echo "matches=$COUNT"
   test "$COUNT" -eq 0
   if test -e settings-imenu-1440.png || git ls-files --error-unmatch settings-imenu-1440.png >/dev/null 2>&1; then
     echo "stray screenshot:present"
     exit 1
   fi
   echo "stray screenshot:absent"
   ```

## Correct state

`matches=0` from the runtime-derived search; `stray screenshot:absent`; the test fixture and
documentation URLs use the neutral placeholder `router.example.com/v1`. No new file in the
change contains the old hostname.

## Broken state

13 matches in 7 tracked text files at base `9b90208`; the tracked screenshot
`settings-imenu-1440.png` exists at the repository root (94,800 bytes). See
`before-host-grep.log`, `before-host-files.log`, `before-stray-file.log` and
`before-derived-check.log` (all values redacted).

## Runs

One run at base `9b90208` with the deterministic commands above. The commands read only
tracked files and filesystem metadata, carry no state between runs, and produce the same
result on repeat; one run is therefore sufficient. Output: `before-host-grep.log` (13
matches), `before-host-files.log` (7 files), `before-stray-file.log` (tracked PNG),
`before-derived-check.log` (`graphify-out:absent`, `.codegraph:absent`, 7 files).

## Cross-check

The real line values at all 13 locations were inspected before redaction: each embeds the
same `https://…/v1` base URL; the list of paths and line numbers in `before-host-grep.log`
matches the independent per-file counts in `before-host-files.log`. `git ls-files
--error-unmatch settings-imenu-1440.png` exited 0 and confirms the screenshot is tracked, not
untracked local noise.

## Attempts

None needed: reproduced deterministically on the first command run.
