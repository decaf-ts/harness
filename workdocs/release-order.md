# decaf-ts release order for the `@decaf-ts/harness` delivery

- **Issue:** SAA-2301 (`SAA-2299-release-order`), parent SAA-2299, ancestor SAA-1741.
- **Pinned revisions:** umbrella `2d9b06c1ef614d14b86a5144dc5edbc212f30a55`, harness `37c4cd6ea8f2a4e74fdfa4f8b24d52eddb5415d7`.
- **Scope:** produce the ordered `@decaf-ts/*` publish list (leaves first, `@decaf-ts/harness` last) for the
  harness delivery. Read-only derivation — **nothing was published, pushed, committed, or branched.**

## TL;DR — what actually needs a release

The harness transitively pulls **21 `@decaf-ts/*` workspace packages** (19 runtime, 2 build-only) plus
`@decaf-ts/harness` itself. Every one of the 21 library packages is **already published on npm at a version
that satisfies the harness's pin** (workspace HEAD version, or the older `for-couchdb@0.19.0` override), so
for *this* delivery the only mandatory new publish is:

| Step | Package | Current (npm) | Target | Action |
| ---- | ------- | ------------- | ------ | ------ |
| 1 | `@decaf-ts/for-angular` | `0.15.4` published; harness consumes local `0.15.3` dist | `^0.15.4` (or a new `0.15.5` if the newer source is required) | **manifest fix**, not necessarily a new publish |
| 2 | `@decaf-ts/harness` | **unpublished** | `0.1.0` | **first publish — must be last** |

If the release is instead run as a full umbrella chain (because any library version is bumped), use the
ordered chain in [§2](#2-ordered-release-chain). `@decaf-ts/harness` is always last.

> The only blocking prerequisite in the harness manifests is the `@decaf-ts/for-angular` pin. Today it is
> `file:../for-angular/dist/lib` in both `dependencies` and `overrides`; a published package cannot carry a
> relative `file:` specifier, so the impl lane must pin a registry version (published `0.15.4` already exists)
> or a freshly cut `0.15.5` before the harness can be published.

## 1. How the list was derived (tooling + evidence)

The umbrella is a multi-module workspace whose release tooling is order-driven by `.gitmodules`:

1. **`.gitmodules` is the release-chain order.** `bin/modules.js` reads `.gitmodules`; the
   `decaf utils release-chain` runner (`utils/src/release-chain/index.ts`) and
   `.github/workflows/multi-module-release-chain.yaml` walk the registered submodules **in `.gitmodules`
   order**, updating each dependent on a released package and rebuilding/republishing it. `harness` is
   registered 39th of 40 — i.e. after everything it depends on.
2. **`bin/bundle.js` / `bin/releases/bundles.json`** only cover the umbrella's aggregate `@decaf-ts/dist-*`
   install bundles (dist-lite → dist-base → adapters → dist-angular). They are **not** harness dependencies
   and are out of scope here.
3. **Dependency closure + topological sort.** Starting from `harness/package.json`
   (`dependencies` + `peerDependencies` + `optionalDependencies` + `devDependencies` + `overrides` concrete
   pins), then following each module's own runtime edges (`dependencies` + `peerDependencies` +
   `optionalDependencies` + concrete `overrides` pins), building the `@decaf-ts/*` DAG and Kahn-sorting it.
   Ties are broken by `.gitmodules` index so the result matches the release-chain walk. The exact script is
   in [§5](#5-derivation-script).

Dependency edges used (trimmed to the closure; `A → B` means *A depends on B, publish B first*):

```
decoration
decorator-validation → decoration
as-zod               → decoration, decorator-validation
injectable-decorators→ decoration, decorator-validation
logging
db-decorators        → decoration, decorator-validation, injectable-decorators, logging
utils                → logging
for-testing          → logging, utils
transactional-decorators → db-decorators, decoration, decorator-validation, injectable-decorators, logging
styles
core                 → db-decorators, decoration, decorator-validation, injectable-decorators, logging, transactional-decorators
crypto               → core, db-decorators, decoration, decorator-validation, injectable-decorators, logging
for-http             → core, db-decorators, decoration, decorator-validation, injectable-decorators, logging, transactional-decorators
for-couchdb          → core, db-decorators, decoration, decorator-validation, injectable-decorators, logging
for-nano             → core, db-decorators, decoration, decorator-validation, for-couchdb, injectable-decorators, logging, transactional-decorators
for-typeorm          → core, db-decorators, decoration, decorator-validation, injectable-decorators, logging, transactional-decorators
ui-decorators        → core, db-decorators, decoration, decorator-validation, logging
for-nest             → core, db-decorators, decoration, decorator-validation, for-http, injectable-decorators, logging, transactional-decorators
integrations         → as-zod, core, crypto, db-decorators, decoration, decorator-validation, for-http,
                       for-nano, for-nest, injectable-decorators, logging, transactional-decorators, ui-decorators
as-graph             → as-zod, core, crypto, db-decorators, decoration, decorator-validation, for-http,
                       for-nest, for-typeorm, injectable-decorators, integrations, logging, ui-decorators
for-angular          → as-graph, core, db-decorators, decoration, decorator-validation, for-http,
                       injectable-decorators, logging, styles, transactional-decorators, ui-decorators
harness              → (all of the above)
```

## 2. Ordered release chain

One valid, dependency-correct topological order. Steps 1–21 are leaf-to-root; `@decaf-ts/harness` is last.
Packages that are only harness `devDependencies` are marked **build-only** (needed to build/test the
harness, not installed by harness consumers). "Current" is the npm `latest`; "Target" is the workspace HEAD
version. All targets are published today, so the **Release action** column shows the one-line truth.

| Step | Package | Current (npm) | Target (workspace) | Role | Release action |
| ---: | ------- | ------------- | ------------------ | ---- | -------------- |
| 1 | `@decaf-ts/logging` | 0.30.3 | 0.30.3 | runtime | skip — published |
| 2 | `@decaf-ts/utils` | 2.3.0 | 2.3.0 | build-only | skip — published |
| 3 | `@decaf-ts/for-testing` | 1.4.0 | 1.4.0 | build-only | skip — published |
| 4 | `@decaf-ts/decoration` | 0.20.2 | 0.20.2 | runtime | skip — published |
| 5 | `@decaf-ts/decorator-validation` | 1.26.0 | 1.26.0 | runtime | skip — published |
| 6 | `@decaf-ts/injectable-decorators` | 1.22.0 | 1.22.0 | runtime | skip — published |
| 7 | `@decaf-ts/as-zod` | 1.17.1 | 1.17.1 | runtime (override) | skip — published |
| 8 | `@decaf-ts/db-decorators` | 0.21.0 | 0.21.0 | runtime | skip — published |
| 9 | `@decaf-ts/transactional-decorators` | 0.15.0 | 0.15.0 | runtime (override) | skip — published |
| 10 | `@decaf-ts/core` | 0.40.0 | 0.40.0 | runtime | skip — published |
| 11 | `@decaf-ts/crypto` | 0.18.0 | 0.18.0 | runtime (override) | skip — published |
| 12 | `@decaf-ts/for-http` | 0.24.0 | 0.24.0 | runtime (override) | skip — published |
| 13 | `@decaf-ts/ui-decorators` | 0.24.0 | 0.24.0 | runtime | skip — published |
| 14 | `@decaf-ts/for-couchdb` | 0.19.2 | 0.19.2 (override pins 0.19.0) | runtime (override) | skip — both published¹ |
| 15 | `@decaf-ts/for-nano` | 0.18.1 | 0.18.1 | runtime (override) | skip — published |
| 16 | `@decaf-ts/for-typeorm` | 0.18.1 | 0.18.1 | runtime (override) | skip — published |
| 17 | `@decaf-ts/for-nest` | 0.20.0 | 0.20.0 | runtime | skip — published |
| 18 | `@decaf-ts/styles` | 0.8.4 | 0.8.4 | runtime (override) | skip — published |
| 19 | `@decaf-ts/integrations` | 0.16.6 | 0.16.6 | runtime | skip — published |
| 20 | `@decaf-ts/as-graph` | 0.11.5 | 0.11.5 | runtime | skip — published |
| 21 | `@decaf-ts/for-angular` | 0.15.4 | 0.15.4 (source `v0.15.4+4`, dist 0.15.3) | runtime | **fix the `file:` pin**; publish `0.15.5` only if the newer source is required |
| 22 | **`@decaf-ts/harness`** | **unpublished (404)** | **0.1.0** | delivery | **publish last** |

¹ `harness/package.json` `overrides` pin `@decaf-ts/for-couchdb` to `0.19.0` while workspace HEAD is `0.19.2`;
both are published, so no release is forced. Bumping the override to `0.19.2` is an optional harness manifest
change (impl lane), not a release-order dependency.

Independent nodes that may be reordered among themselves without violating the DAG:
`logging`, `utils`, `for-testing`, `decoration`, `decorator-validation`, `injectable-decorators`, `as-zod`,
`styles` (each has a strict constraint only against its own dependencies/consumers). The list above keeps the
`.gitmodules` tie-break, so it is also the order the multi-module release-chain will walk.

## 3. Why each package is included / excluded

**Included** — reachable from `harness/package.json` as a runtime dependency, a concrete override pin, or a
build-time (dev) dependency:

- **Runtime (19):** `as-graph`, `core`, `db-decorators`, `decoration`, `decorator-validation`, `for-angular`,
  `for-nest`, `injectable-decorators`, `integrations`, `logging`, `ui-decorators` (direct harness deps) plus
  their transitive runtime edges `as-zod`, `crypto`, `for-couchdb`, `for-http`, `for-nano`, `for-typeorm`,
  `styles`, `transactional-decorators` (also pinned in `overrides`).
- **Build-only (2):** `utils` (`2.3.0`) and `for-testing` (`1.4.0`) are harness `devDependencies` — required
  to build/test the harness, but not installed by consumers. Both are published, so no release is forced.
- **`@decaf-ts/harness` (1):** the delivery target; not yet on npm, so it is the one package that must be
  published.

**Excluded** — present in the umbrella but not in the harness closure:

- `@decaf-ts/for-pouch`, `for-drizzle`, `for-fabric`(→`fabric-weaver`), `for-express`, `for-os`, `for-react`,
  `for-react-native`, `for-nextjs`, `demo`, `web-page`, `docaf`, `scheduler`, `as-infra`, `with-ai`,
  `reusable-actions`, `ts-template`: no runtime/dev/override path from the harness.
- `@decaf-ts/cli`: only a **devDependency of some adapters** (e.g. `for-nest`), not of the harness and not on
  any runtime edge — excluded. (`for-fabric` and `@decaf-ts/fabric-weaver` enter only through `for-nest`'s
  devDependencies, so they are excluded for the same reason; their workspace HEAD is ahead of npm and would
  need their own release only if the adapter test suites are republished.)
- The umbrella aggregate `@decaf-ts/dist-*` bundles: generated by `bin/bundle.js` for convenience installs,
  not harness dependencies.
- Harness **plugins** `@decaf-ts/harness-{files,genui,memory,modlens,terminal,workflow}` are `private: true`
  workspaces built into the harness (`build:plugins`, `files: [lib, dist, skills]`); they ship **inside**
  `@decaf-ts/harness`, so they get no separate npm release.
- `@decaf-ts/harness-plugin-sdk` (moved inside `harness/` by this delivery) is **not published** and is not a
  harness runtime dependency. If it stays a distinct `@decaf-ts/harness-plugin-sdk` package for external
  plugin authors (the skills import that name), publish it at `0.1.0` **before** `@decaf-ts/harness`.

## 4. Release execution notes

1. Land the harness manifest fix: replace `@decaf-ts/for-angular: file:../for-angular/dist/lib` in **both**
   `dependencies` and `overrides` with a registry version. Prefer `^0.15.4` (already published) unless parity
   requires the unreleased `v0.15.4+4` source, in which case cut and publish `0.15.5` first.
2. Optional: bump the `@decaf-ts/for-couchdb` override `0.19.0 → 0.19.2` for consistency with workspace HEAD.
3. Publish the changed library packages in a valid order from §2 (none today), then **`@decaf-ts/harness` last**.
4. Re-run the aggregate `@decaf-ts/dist-*` bundles only if the umbrella itself is being released; they are not
   a harness prerequisite.
5. Out-of-scope working-tree drift observed (foreign, not introduced here; do not revert, do not treat as
   release items): `as-graph` (uncommitted dependency-range bumps, still `0.11.5`) and `for-angular`
   (uncommitted `package.json` dep/license bumps, `v0.15.4+4`). Submodule pointer bumps are SAA-2210/foreign.

## 5. Derivation script

Run from the umbrella root: `python3 release-order.py` (reads `.gitmodules` + workspace manifests, prints the
table in §2 and the npm comparison). It only GETs `registry.npmjs.org`; it never mutates a registry.

```python
#!/usr/bin/env python3
import json, os, re, sys, urllib.request
ROOT = os.getcwd(); HARNESS = "harness"
def load(p):
    with open(os.path.join(ROOT, p)) as f: return json.load(f)
NAME2DIR, META = {}, {}
for d in os.listdir(ROOT):
    fp = os.path.join(ROOT, d, "package.json")
    if not os.path.exists(fp): continue
    try: p = load(os.path.join(d, "package.json"))
    except Exception: continue
    n = p.get("name")
    if n and n.startswith("@decaf-ts/"): NAME2DIR.setdefault(n, d); META[n] = p
pos, order = {}, 0
for m in re.finditer(r'\[submodule "([^"]+)"\]\s*\n\s*path = ([^\n]+)', open(os.path.join(ROOT, ".gitmodules")).read()):
    pos[m.group(2).strip()] = order; order += 1
def fpos(n): return pos.get(NAME2DIR.get(n, ""), 9999)
def runtime_deps(p):
    ds = {k for s in ("dependencies","peerDependencies","optionalDependencies") for k in (p.get(s) or {}) if k.startswith("@decaf-ts/")}
    for k, v in (p.get("overrides") or {}).items():
        if isinstance(k, str) and k.startswith("@decaf-ts/") and isinstance(v, str) and not v.startswith("$"): ds.add(k)
    return ds
h = load(os.path.join(HARNESS, "package.json"))
seed = {k for s in ("dependencies","devDependencies","peerDependencies","optionalDependencies") for k in (h.get(s) or {}) if k.startswith("@decaf-ts/")}
seed |= {k for k, v in (h.get("overrides") or {}).items() if k.startswith("@decaf-ts/") and isinstance(v, str) and not v.startswith("$")}
closure, stack = set(), list(seed)
while stack:
    name = stack.pop()
    if name in closure or name not in NAME2DIR: continue
    closure.add(name)
    stack.extend(d for d in runtime_deps(META[name]) if d not in closure)
deps = {n: {d for d in runtime_deps(META[n]) if d in closure} for n in closure}
remaining, ordered = set(closure), []
while remaining:
    ready = [n for n in remaining if all(d in ordered for d in deps[n])]
    if not ready: sys.exit("cycle: %s" % sorted(remaining))
    ready.sort(key=lambda n: (fpos(n), n)); n = ready[0]; ordered.append(n); remaining.remove(n)
def npm_latest(name):
    try:
        with urllib.request.urlopen("https://registry.npmjs.org/" + name.replace("/", "%2F"), timeout=20) as r:
            return json.load(r).get("dist-tags", {}).get("latest", "?")
    except Exception as e: return "ERR(%s)" % e
for i, n in enumerate(ordered, 1):
    print("%-3d %-40s target=%-9s npm=%-11s" % (i, n, META[n].get("version", "?"), npm_latest(n)))
print("%-3d %-40s target=%-9s npm=%-11s" % (len(ordered)+1, "@decaf-ts/harness", h.get("version"), npm_latest("@decaf-ts/harness")))
```

Cross-check with the repo tooling:

```bash
# release-chain order source (bin/modules.js parses this file; the chain walks it in order)
grep -n 'path = harness\|path = for-angular\|path = as-graph' .gitmodules
# aggregate bundle order (not harness deps)
node -e "console.log(Object.keys(require('./bin/releases/bundles.json')).join(' -> '))"
# registry comparison (read-only)
for p in logging utils for-testing decoration decorator-validation injectable-decorators as-zod \
         db-decorators transactional-decorators core crypto for-http ui-decorators for-couchdb \
         for-nano for-typeorm for-nest styles integrations as-graph for-angular; do
  npm view "@decaf-ts/$p" version; done
npm view @decaf-ts/harness version 2>&1 | head -1   # E404 → unpublished
```

## 6. Proof: nothing published / pushed / committed

- No `npm publish`, `npm version`, `tag-release`, or `git push` was executed. The document was derived with
  read-only `npm view` / `registry.npmjs.org` GETs and local `package.json` reads.
- Umbrella HEAD and harness HEAD are unchanged from the pinned revisions
  (`2d9b06c…` / `37c4cd6…`); no commits were made in either repo by this task.
- The only working-tree change from this task is this file (`harness/workdocs/release-order.md`); the CTO
  lands the single final commit.
