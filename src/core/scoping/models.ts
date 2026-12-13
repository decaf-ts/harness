import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { isCredentialReference } from "../credentials";

/**
 * @description Organization id used when a caller does not supply one.
 * @summary The harness is a single-organization deployment by default;
 * callers that operate multiple tenants pass their own id and bindings stay
 * isolated by it.
 * @constant
 * @memberOf module:harness
 */
export const DEFAULT_ORGANIZATION_ID = "organization";

/**
 * @description Prefix accepted for a secret reference that is not a
 * `${credential:...}` token.
 * @summary The value after the prefix is a secret name; the binding never
 * stores the resolved secret value.
 * @constant
 * @memberOf module:harness
 */
export const SECRET_REF_PREFIX = "secretRef:";

/**
 * @description Persistence scope of a binding.
 * @summary A binding lives at exactly one of three levels. Resolution walks
 * from the most specific level to the least specific, so `project` wins over
 * `workspace`, which wins over `organization`.
 * @typedef {("organization"|"project"|"workspace")} BindingScopeType
 * @memberOf module:harness
 */
export type BindingScopeType = "organization" | "project" | "workspace";

/**
 * @description Every valid {@link BindingScopeType}, in specificity order.
 * @constant
 * @memberOf module:harness
 */
export const BINDING_SCOPE_TYPES: readonly BindingScopeType[] = [
  "organization",
  "project",
  "workspace",
];

/**
 * @description Scope selector used to read or resolve bindings.
 * @summary `projectId` and `workspaceId` narrow the search; `organizationId`
 * bounds the tenant and defaults to {@link DEFAULT_ORGANIZATION_ID}. A missing
 * selector field is not an error: the effective resolver walks whatever
 * levels it can derive from the ones supplied.
 * @interface BindingScope
 * @memberOf module:harness
 */
export interface BindingScope {
  /** Tenant that owns the bindings; defaults to the single-organization id. */
  organizationId?: string;
  /** Project whose scope and assigned workspace should be consulted. */
  projectId?: string;
  /** Workspace to consult explicitly, overriding the project's assignment. */
  workspaceId?: string;
}

/**
 * @description One concrete point in a resolved scope chain.
 * @summary The effective resolver emits these in precedence order and uses
 * them to read bindings with an exact `(scopeType, scopeId, organizationId)`
 * match.
 * @interface BindingScopeRef
 * @memberOf module:harness
 */
export interface BindingScopeRef {
  /** Level of this chain entry. */
  scopeType: BindingScopeType;
  /** Identifier at this level; the organization id for organization scope. */
  scopeId: string;
  /** Tenant the entry belongs to. */
  organizationId: string;
}

/**
 * @description Test whether a value is a secret reference rather than a raw
 * secret.
 * @summary Accepts a `${credential:...}` token or a `secretRef:name`
 * reference. It never inspects, resolves, or stores the secret value.
 * @param {unknown} value - candidate value.
 * @returns {boolean} `true` when `value` is a non-empty reference string.
 * @function isSecretReference
 * @memberOf module:harness
 */
export function isSecretReference(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed.length) return false;
  if (isCredentialReference(trimmed)) {
    const name = trimmed.slice("${credential:".length, -1).trim();
    return name.length > 0 && !/\s/.test(name);
  }
  return /^secretRef:[^\s]+$/i.test(trimmed);
}

/**
 * @description Normalize a stored secret reference into the token the secret
 * resolver understands.
 * @summary A `${credential:...}` token is passed through unchanged, while a
 * `secretRef:name` value is rewritten to `${credential:name}` so the existing
 * credential resolver can read it. The value is a reference, never a secret.
 * @param {string} secretRef - stored reference.
 * @returns {string} the normalized credential token, or the trimmed input when
 * it is neither supported form.
 * @function secretReferenceValue
 * @memberOf module:harness
 */
export function secretReferenceValue(secretRef: string): string {
  const trimmed = secretRef.trim();
  if (/^\$\{credential:[^}]*\}$/.test(trimmed)) return trimmed;
  if (/^secretRef:/i.test(trimmed)) {
    return `\${credential:${trimmed.slice(SECRET_REF_PREFIX.length).trim()}}`;
  }
  return trimmed;
}

/**
 * @description Persisted credential binding.
 * @summary References a secret by token and never stores a resolved secret
 * value. `(scopeType, scopeId, organizationId, key)` is unique, so a key can
 * be bound once per scope while the same key can still exist at other levels.
 * @class CredentialBinding
 * @extends Model
 * @category Scoping
 * @example
 * ```typescript
 * import { CredentialBinding } from "@decaf-ts/harness";
 *
 * const binding = new CredentialBinding({
 *   id: "cb-1",
 *   scopeType: "project",
 *   scopeId: "project-1",
 *   organizationId: "organization",
 *   key: "OPENAI_API_KEY",
 *   secretRef: "secretRef:OPENAI_API_KEY",
 *   createdAt: Date.now(),
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_credential_bindings")
@model()
export class CredentialBinding extends Model {
  constructor(data?: ModelArg<CredentialBinding>) {
    super(data);
  }

  /** Unique binding id. */
  @pk()
  id!: string;

  /** Level this binding belongs to. */
  @required()
  @column()
  scopeType!: BindingScopeType;

  /** Identifier at `scopeType`; the organization id for organization scope. */
  @required()
  @column()
  scopeId!: string;

  /** Tenant this binding belongs to. */
  @required()
  @column()
  organizationId!: string;

  /** Logical credential key, unique within the scope. */
  @required()
  @column()
  key!: string;

  /** Secret reference (a token, never a resolved value). */
  @required()
  @column()
  secretRef!: string;

  /** Optional provider hint such as `openai` or `deepseek`. */
  @prop()
  @column()
  provider?: string;

  /** Free-form human description. */
  @prop()
  @column()
  description?: string;

  /** Creation timestamp in epoch milliseconds. */
  @prop()
  createdAt!: number;

  /** Last-update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;
}

/**
 * @description Plain projection of a credential binding.
 * @summary `secretRef` is a reference token, never the resolved secret value,
 * so the view is safe to return over the REST surface.
 * @interface CredentialBindingView
 * @memberOf module:harness
 */
export interface CredentialBindingView {
  /** Unique binding id. */
  id: string;
  /** Level this binding belongs to. */
  scopeType: BindingScopeType;
  /** Identifier at `scopeType`. */
  scopeId: string;
  /** Tenant this binding belongs to. */
  organizationId: string;
  /** Logical credential key. */
  key: string;
  /** Secret reference (a token, never a resolved value). */
  secretRef: string;
  /** Optional provider hint. */
  provider?: string;
  /** Free-form human description. */
  description?: string;
  /** Creation timestamp in epoch milliseconds. */
  createdAt: number;
  /** Last-update timestamp in epoch milliseconds. */
  updatedAt: number;
}

/**
 * @description Request to create a credential binding.
 * @summary The scope comes from the route or the caller; `organizationId`
 * optionally overrides the single-organization default.
 * @interface CreateCredentialBindingRequest
 * @memberOf module:harness
 */
export interface CreateCredentialBindingRequest {
  /** Logical credential key, unique within the scope. */
  key: string;
  /** Secret reference token (`secretRef:name` or `${credential:name}`). */
  secretRef: string;
  /** Optional provider hint. */
  provider?: string;
  /** Free-form human description. */
  description?: string;
  /** Tenant override; defaults to {@link DEFAULT_ORGANIZATION_ID}. */
  organizationId?: string;
}

/**
 * @description Mutable credential binding fields.
 * @summary Omitted fields keep their current value; the binding's scope can
 * never be changed through an update.
 * @interface UpdateCredentialBindingRequest
 * @memberOf module:harness
 */
export interface UpdateCredentialBindingRequest {
  /** Replacement logical key. */
  key?: string;
  /** Replacement secret reference token. */
  secretRef?: string;
  /** Replacement provider hint. */
  provider?: string;
  /** Replacement description. */
  description?: string;
}

/**
 * @description Persisted integration binding.
 * @summary Records a provider, its non-secret configuration, and an optional
 * credential binding reference. `(scopeType, scopeId, organizationId,
 * provider)` is unique; an optional referenced credential must sit in the same
 * scope or an ancestor scope.
 * @class IntegrationBinding
 * @extends Model
 * @category Scoping
 * @example
 * ```typescript
 * import { IntegrationBinding } from "@decaf-ts/harness";
 *
 * const binding = new IntegrationBinding({
 *   id: "ib-1",
 *   scopeType: "workspace",
 *   scopeId: "workspace-1",
 *   organizationId: "organization",
 *   provider: "jira",
 *   config: { projectKey: "SAA" },
 *   enabled: true,
 *   createdAt: Date.now(),
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_integration_bindings")
@model()
export class IntegrationBinding extends Model {
  constructor(data?: ModelArg<IntegrationBinding>) {
    super(data);
  }

  /** Unique binding id. */
  @pk()
  id!: string;

  /** Level this binding belongs to. */
  @required()
  @column()
  scopeType!: BindingScopeType;

  /** Identifier at `scopeType`; the organization id for organization scope. */
  @required()
  @column()
  scopeId!: string;

  /** Tenant this binding belongs to. */
  @required()
  @column()
  organizationId!: string;

  /** Lowercase provider identifier such as `jira` or `github`. */
  @required()
  @column()
  provider!: string;

  /** Non-secret provider configuration. */
  @required()
  @column()
  config!: Record<string, any>;

  /** Optional credential binding supplying the provider's secret. */
  @prop()
  @column()
  credentialBindingId?: string;

  /** Free-form human description. */
  @prop()
  @column()
  description?: string;

  /** Whether the integration is active. */
  @prop()
  enabled!: boolean;

  /** Creation timestamp in epoch milliseconds. */
  @prop()
  createdAt!: number;

  /** Last-update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;
}

/**
 * @description Plain projection of an integration binding.
 * @summary Contains provider metadata and non-secret configuration only; the
 * referenced credential is exposed separately as {@link CredentialBindingView}.
 * @interface IntegrationBindingView
 * @memberOf module:harness
 */
export interface IntegrationBindingView {
  /** Unique binding id. */
  id: string;
  /** Level this binding belongs to. */
  scopeType: BindingScopeType;
  /** Identifier at `scopeType`. */
  scopeId: string;
  /** Tenant this binding belongs to. */
  organizationId: string;
  /** Lowercase provider identifier. */
  provider: string;
  /** Non-secret provider configuration. */
  config: Record<string, any>;
  /** Optional credential binding supplying the provider's secret. */
  credentialBindingId?: string;
  /** Free-form human description. */
  description?: string;
  /** Whether the integration is active. */
  enabled: boolean;
  /** Creation timestamp in epoch milliseconds. */
  createdAt: number;
  /** Last-update timestamp in epoch milliseconds. */
  updatedAt: number;
}

/**
 * @description Request to create an integration binding.
 * @summary The referenced credential, when supplied, must already exist in the
 * same scope or an ancestor scope of the binding's organization.
 * @interface CreateIntegrationBindingRequest
 * @memberOf module:harness
 */
export interface CreateIntegrationBindingRequest {
  /** Lowercase provider identifier such as `jira`. */
  provider: string;
  /** Non-secret provider configuration. */
  config?: Record<string, any>;
  /** Existing credential binding supplying the secret. */
  credentialBindingId?: string;
  /** Free-form human description. */
  description?: string;
  /** Whether the integration is active; defaults to `true`. */
  enabled?: boolean;
  /** Tenant override; defaults to {@link DEFAULT_ORGANIZATION_ID}. */
  organizationId?: string;
}

/**
 * @description Mutable integration binding fields.
 * @summary Omitted fields keep their current value; the binding's scope can
 * never be changed through an update.
 * @interface UpdateIntegrationBindingRequest
 * @memberOf module:harness
 */
export interface UpdateIntegrationBindingRequest {
  /** Replacement provider identifier. */
  provider?: string;
  /** Replacement non-secret configuration. */
  config?: Record<string, any>;
  /** Replacement credential binding reference. */
  credentialBindingId?: string;
  /** Replacement description. */
  description?: string;
  /** Replacement active flag. */
  enabled?: boolean;
}

/**
 * @description Result of resolving a credential through the scope hierarchy.
 * @interface EffectiveCredentialBinding
 * @memberOf module:harness
 */
export interface EffectiveCredentialBinding {
  /** Binding that won at the effective scope. */
  binding: CredentialBindingView;
  /** Scope level that supplied the binding. */
  effectiveScope: BindingScopeType;
  /** Identifier of the winning scope (organization, project, or workspace). */
  sourceId: string;
}

/**
 * @description Result of resolving an integration through the scope hierarchy.
 * @summary `credential` is binding metadata only; no secret value is ever
 * included.
 * @interface EffectiveIntegrationBinding
 * @memberOf module:harness
 */
export interface EffectiveIntegrationBinding {
  /** Binding that won at the effective scope. */
  binding: IntegrationBindingView;
  /** Scope level that supplied the binding. */
  effectiveScope: BindingScopeType;
  /** Identifier of the winning scope (organization, project, or workspace). */
  sourceId: string;
  /** Credential referenced by the integration, when one is bound. */
  credential?: CredentialBindingView;
}
