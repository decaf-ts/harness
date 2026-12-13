/**
 * @description Published when a user-managed provider is added
 * @const PROVIDER_ADDED_EVENT
 * @category Providers
 */
export const PROVIDER_ADDED_EVENT = "provider/added";

/**
 * @description Published when a user-managed provider is updated
 * @const PROVIDER_UPDATED_EVENT
 * @category Providers
 */
export const PROVIDER_UPDATED_EVENT = "provider/updated";

/**
 * @description Published when a user-managed provider is removed
 * @summary The payload carries the provider id and the sessions that were
 * pinned to it; it never carries credential material.
 * @const PROVIDER_REMOVED_EVENT
 * @category Providers
 */
export const PROVIDER_REMOVED_EVENT = "provider/removed";

/**
 * @description Published when the default provider/model selection changes
 * @const PROVIDER_DEFAULT_CHANGED_EVENT
 * @category Providers
 */
export const PROVIDER_DEFAULT_CHANGED_EVENT = "provider/default-changed";

/**
 * @description Published after a provider connection test
 * @summary The payload is secret-safe: id, ok, status, latency, and optional
 * model count only.
 * @const PROVIDER_TESTED_EVENT
 * @category Providers
 */
export const PROVIDER_TESTED_EVENT = "provider/tested";

/**
 * @description Published when the provider catalog changes for any reason
 * @summary A single coarse signal UI consumers can subscribe to without
 * understanding each lifecycle event.
 * @const PROVIDER_CATALOG_CHANGED_EVENT
 * @category Providers
 */
export const PROVIDER_CATALOG_CHANGED_EVENT = "provider/catalog-changed";
