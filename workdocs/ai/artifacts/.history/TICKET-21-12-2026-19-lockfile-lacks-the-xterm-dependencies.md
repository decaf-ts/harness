# TICKET: package-lock.json lacks the xterm dependencies

`@xterm/xterm` and `@xterm/addon-fit` are declared in the root `package.json` but the lockfile was not
regenerated (the packages were copied into `node_modules`; `npm install` overwrites the hand-built
`@decaf-ts/for-nest`, see BUG-21-12-2026-23). `npm ci` will reject the mismatch until the lockfile is
regenerated.
