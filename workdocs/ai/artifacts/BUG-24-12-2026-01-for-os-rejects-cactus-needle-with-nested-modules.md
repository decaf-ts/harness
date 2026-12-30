---
author: claude/sonnet-5.6
session: 30e35727-7655-42a1-a4cb-38deacfbfd9a
date: 2026-12-24
---

# A clean install gives a `cactus-needle` that for-os refuses

## Found while

Making `@decaf-ts/for-os` a dependency of `plugins/voice`, proving a clean install outside the checkout.

## Symptom

`cactus-needle@0.3.0` depends on `@ai-sdk/provider@^3.0.18`. The root has `@ai-sdk/provider` 4.0.38, so npm nests 3.0.19
under `cactus-needle/node_modules/`. for-os 1.2.0 hashes the whole package folder, nested modules included
(`lib/esm/voice/integrity-verify.js`, `verifyPackageIntegrity`), and throws:

`Integrity check for "cactus-needle" failed: unlisted file node_modules/@ai-sdk/provider/CHANGELOG.md`

With that nested folder moved away, `loadOptionalModule("cactus-needle")` accepts the package. This checkout has no nested
folder, so it does not show here. The `for-os` health row only imports `@decaf-ts/for-os/voice`, so it still says present
while every dictation with for-os fails.

## Suggested fix

In for-os: skip the `node_modules` folder of the package root in the integrity walk (decide what then pins the nested
dependencies), or declare `cactus-needle` there with a layout it accepts. Publish, then raise the range in the plugin.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Worked around (2026-12-24)

The root `package.json` declares `cactus-needle` `0.3.0` and overrides its `@ai-sdk/provider` to `^4.0.0`, so npm nests nothing and the check of for-os passes, also after a
clean `npm ci --legacy-peer-deps`. Declaring it only in `plugins/voice` leaves the override without effect. The fix in for-os is still open.
