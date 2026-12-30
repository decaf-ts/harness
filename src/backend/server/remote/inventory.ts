import "reflect-metadata";

/** One route the running server matched, as its router declares it. */
export interface ServerRoute {
  readonly method: string;
  readonly path: string;
}

function joinPaths(prefix: string, sub: string): string {
  const parts = [prefix, sub]
    .flatMap((part) => String(part ?? "").split("/"))
    .map((part) => part.trim())
    .filter(Boolean);
  return `/${parts.join("/")}`;
}

/**
 * Routes mounted in the Express/Nest router, including generated model controllers.
 * The walk reads the live router stack after the application initialized, so it reflects
 * the running server instead of a source-file snapshot.
 */
export function listExpressRoutes(app: any, prefix = ""): ServerRoute[] {
  const out: ServerRoute[] = [];
  const router = app?.router ?? app?._router ?? app;
  const stack = Array.isArray(router?.stack) ? router.stack : [];
  const walk = (layers: any[], base: string): void => {
    for (const layer of layers) {
      if (layer?.route) {
        const declared = Array.isArray(layer.route.path)
          ? layer.route.path
          : [layer.route.path];
        const methods = Object.keys(layer.route.methods ?? {}).filter(
          (method) => method !== "_all"
        );
        for (const path of declared) {
          if (typeof path !== "string") continue;
          for (const method of methods) {
            out.push({
              method: method.toUpperCase(),
              path: joinPaths(base, path),
            });
          }
        }
        continue;
      }
      const child = layer?.handle;
      if (child && Array.isArray(child.stack)) {
        const name = typeof layer.name === "string" ? layer.name : "";
        const mount =
          typeof child.mountpath === "string"
            ? child.mountpath
            : name === "router"
              ? ""
              : "";
        walk(child.stack, joinPaths(base, mount));
      }
    }
  };
  walk(stack, prefix);
  return [...new Map(out.map((route) => [`${route.method} ${route.path}`, route])).values()].sort(
    (left, right) =>
      left.path.localeCompare(right.path) || left.method.localeCompare(right.method)
  );
}
