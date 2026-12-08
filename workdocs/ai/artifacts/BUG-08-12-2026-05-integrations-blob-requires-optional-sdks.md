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
