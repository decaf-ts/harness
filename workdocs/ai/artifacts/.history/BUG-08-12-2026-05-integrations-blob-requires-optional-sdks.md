---
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "fixed"
resolution_note: "Published @decaf-ts/integrations v1.8.1 blob entry re-exports core only (src/blob/index.ts, commit 4af25ca in tag v1.8.1); boot no longer loads the optional cloud SDKs. Remaining SDK devDependencies are cleanup only."
---

# BUG: harness boot requires optional cloud SDKs

## Symptom
Boot fails with `MODULE_NOT_FOUND` for `@aws-sdk/client-s3` (then Azure and GCP SDKs).

## Cause
`@decaf-ts/integrations/blob` loads `BlobStoreFactory`, which eagerly requires every
provider, although those SDKs are optional peer dependencies.

## Workaround applied
The AWS, Azure and GCP SDKs were added to the harness `devDependencies`.
A production install (without dev dependencies) is expected to fail the same way (not tested).

## Pending
Lazy-load providers upstream (or import a narrower entry point), then remove the SDKs.
