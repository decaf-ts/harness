/**
 * Jest resolver that pins the Decaf metadata core to the harness copy.
 *
 * `npm run test:integration` runs Jest with `--preserve-symlinks` so the linked
 * `@decaf-ts/for-nest` keeps the harness `@nestjs/*` tree (SAA-3341). A workspace
 * package that also carries a `node_modules` symlink (for example
 * `plugins/workflow/node_modules -> ../../node_modules`) then resolves
 * `@decaf-ts/{core,decoration,db-decorators,decorator-validation}` as a second
 * module instance, so a decorated model's `@pk()` metadata lives in one
 * `Metadata` store while the repository reads another and `Model.pk()` throws
 * `No Id property defined for model ...`; the same split also makes
 * `@decaf-ts/injectable-decorators` register its decoration library twice. Resolve
 * those packages from the harness root so decorators, repositories, and injectable
 * registries always share one instance; the remaining `@decaf-ts` packages keep
 * the symlinked resolution that the linked Nest integration needs.
 *
 * `src/frontend/node_modules` is a symlink to the root one, so the same flag loads
 * `@angular/*` twice: once for a suite under `tests/`, once for the client it
 * imports. An injector from one copy is invisible to `inject()` in the other
 * (NG0203), so `@angular/*` is pinned to the harness root too.
 *
 * Linked workspace packages resolve their `lib` from the sibling repo, so a bare
 * peer dependency that only the harness installs (for example
 * `@aws-sdk/client-s3` for `@decaf-ts/integrations`) is not found from that
 * realpath. Fall back to the harness root for unresolved bare requests.
 */
const DEDUPE =
  /^(@angular\/[^/]+|@decaf-ts\/(core|decoration|db-decorators|decorator-validation|injectable-decorators|ui-decorators))(\/.*)?$/;

module.exports = (request, options) => {
  if (DEDUPE.test(request)) {
    return options.defaultResolver(request, {
      ...options,
      basedir: options.rootDir,
    });
  }
  try {
    return options.defaultResolver(request, options);
  } catch (error) {
    const isBare = !request.startsWith(".") && !request.startsWith("/");
    if (isBare) {
      return options.defaultResolver(request, {
        ...options,
        basedir: options.rootDir,
      });
    }
    throw error;
  }
};
