import "reflect-metadata";

/**
 * @description Environment shape for the harness source checkout location
 * @summary Grouped under `harness.source` and overridden with
 * `HARNESS__SOURCE__ROOT`. It is separate from the tool workspace root because
 * a harness can run against a different workspace while still exposing its own
 * checkout to the model.
 * @interface HarnessSourceEnvironmentShape
 * @category Plugins
 */
export interface HarnessSourceEnvironmentShape {
  harness: {
    source: {
      root: string;
    };
  };
}

/**
 * @description Immutable defaults for the harness source checkout
 * @summary Defaults to `process.cwd()` and is read once at import time. The
 * runtime value is resolved by {@link resolveHarnessSourceRoot}; this object is
 * never merged into the shared `Environment` singleton because doing so would
 * replace its `harness` group and hide the sibling `tools`/`llm` configuration.
 * @const HarnessSourceEnvironment
 * @category Plugins
 */
export const HarnessSourceEnvironment: HarnessSourceEnvironmentShape = {
  harness: {
    source: {
      root: process.cwd(),
    },
  },
};

/**
 * @description Resolve the harness source checkout path
 * @summary Returns the configured `HARNESS__SOURCE__ROOT` value when present,
 * falling back to `process.cwd()` so a harness started from its checkout still
 * exposes the correct location.
 * @return {string} the source root path.
 * @function resolveHarnessSourceRoot
 * @category Plugins
 */
export function resolveHarnessSourceRoot(): string {
  const runtime = (
    globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process;
  const configured: unknown = runtime?.env?.HARNESS__SOURCE__ROOT;
  if (typeof configured === "string" && configured.length > 0) {
    return configured;
  }
  const fallback = HarnessSourceEnvironment.harness.source.root;
  return fallback && fallback.length > 0 ? fallback : process.cwd();
}
