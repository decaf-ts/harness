/**
 * @module shared/environment
 * @description Names of the harness's own environment variables.
 */

/**
 * Prefixes of the environment groups owned by the harness and its plugins.
 * Only these groups are internal; another program's `A__B` names are its own.
 */
const INTERNAL_ENVIRONMENT_PREFIXES: readonly string[] = [
  "PERSISTENCE__",
  "LOGGING__",
  "PLUGINS__",
  "LLM__",
  "CRYPTO__",
  "DECAF__",
  "BROWSER__",
  "CREATOR__",
  "FILES__",
  "GENUI__",
  "MEMORY__",
  "MODLENS__",
  "OFFICE__",
  "TERMINAL__",
  "WORKFLOW__",
  "SESSION_AUTO_RESUME__",
];

/**
 * @description Whether an environment variable name is internal to the harness
 * @summary True for every `HARNESS_*` name, the known `Environment.accumulate`
 * groups of the harness and its plugins, and `ENCRYPTION_KEY`. Another
 * program's double-underscore names (for example `AIRFLOW__CORE__DAGS_FOLDER`
 * or `ConnectionStrings__Default`) are not internal.
 * @param {string} name - environment variable name.
 * @return {boolean} `true` when the name is internal to the harness.
 * @function isInternalEnvironmentName
 * @category Shared
 */
export function isInternalEnvironmentName(name: string): boolean {
  const upper = name.toUpperCase();
  return (
    upper.startsWith("HARNESS_") ||
    upper === "ENCRYPTION_KEY" ||
    INTERNAL_ENVIRONMENT_PREFIXES.some((prefix) => upper.startsWith(prefix))
  );
}
