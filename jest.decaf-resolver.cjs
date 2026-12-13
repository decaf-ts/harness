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
 * `No Id property defined for model ...`. Resolve those four packages from the
 * harness root so decorators and the repository always share one instance; the
 * remaining `@decaf-ts` packages keep the symlinked resolution that the linked
 * Nest integration needs.
 */
const DEDUPE =
  /^@decaf-ts\/(core|decoration|db-decorators|decorator-validation)(\/.*)?$/;

module.exports = (request, options) => {
  if (DEDUPE.test(request)) {
    return options.defaultResolver(request, {
      ...options,
      basedir: options.rootDir,
    });
  }
  return options.defaultResolver(request, options);
};
