# LIBSYNC branch check — implementer report

Changed `bin/lib-sync.sh`:
- Added `expected_branch="${DECAF_FOR_ANGULAR_BRANCH:-DECAF-26_newForAngular}"` near the top.
- After the resolved library dir is validated and after the `DECAF_LIB_SYNC_RESOLVE_ONLY=1` guard, reads `git -C "$lib" rev-parse --abbrev-ref HEAD` and exits 1 on mismatch, detached HEAD (`HEAD`) or non-git dir (`unknown`), printing the required stderr message. Never switches branches.

## Proof

`bash -n bin/lib-sync.sh` -> OK. `shellcheck` not installed.

Scratch run (shimmed npm/rsync/fuser, scratch repos; real repos untouched):

Wrong branch:
```
for-angular is on branch 'other-branch', expected 'DECAF-26_newForAngular' (/tmp/tmp.KmGdGxYxkS/repo-wrong). Run: git -C /tmp/tmp.KmGdGxYxkS/repo-wrong switch DECAF-26_newForAngular
exit=1
```
(no npm shim call)

Right branch:
```
[shim] npm run build:lib-css
[shim] npm run build:lib
[shim] rsync -a --delete /tmp/tmp.KmGdGxYxkS/repo-right/dist/lib/ /tmp/tmp.KmGdGxYxkS/harness/angular-lib/
[shim] fuser -k 4210/tcp
exit=0
```

Non-git dir:
```
for-angular is on branch 'unknown', expected 'DECAF-26_newForAngular' (/tmp/tmp.KmGdGxYxkS/plain). Run: git -C /tmp/tmp.KmGdGxYxkS/plain switch DECAF-26_newForAngular
exit=1
```

Override `DECAF_FOR_ANGULAR_BRANCH=other-branch` on repo-wrong:
```
[shim] npm run build:lib-css
[shim] npm run build:lib
[shim] rsync -a --delete /tmp/tmp.KmGdGxYxkS/repo-wrong/dist/lib/ /tmp/tmp.KmGdGxYxkS/harness/angular-lib/
[shim] fuser -k 4210/tcp
exit=0
```

Detached HEAD:
```
for-angular is on branch 'HEAD', expected 'DECAF-26_newForAngular' (/tmp/tmp.KmGdGxYxkS/repo-detached). Run: git -C /tmp/tmp.KmGdGxYxkS/repo-detached switch DECAF-26_newForAngular
exit=1
```

Resolve-only on wrong branch:
```
/tmp/tmp.KmGdGxYxkS/repo-wrong
exit=0
```
