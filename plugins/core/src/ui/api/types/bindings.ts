/**
 * @description Scope level a credential or integration binding lives at.
 * @summary Resolution walks from the most specific level to the least
 * specific: a project binding beats the assigned workspace, which beats the
 * organization binding.
 * @typedef {("organization"|"project"|"workspace")} BindingScopeType
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BindingScopeType = 'organization' | 'project' | 'workspace';

/**
 * @description Selector that scopes a binding query.
 * @summary A missing field is not an error: the backend walks whatever levels
 * it can derive from the supplied ids.
 * @interface BindingScopeSelector
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BindingScopeSelector {
  organizationId?: string;
  projectId?: string;
  workspaceId?: string;
}

/**
 * @description Plain projection of a credential binding.
 * @summary `secretRef` is a reference token, never the resolved secret value.
 * @interface CredentialBindingView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CredentialBindingView {
  id: string;
  scopeType: BindingScopeType;
  scopeId: string;
  organizationId: string;
  key: string;
  secretRef: string;
  provider?: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Request to create a credential binding at a scope.
 * @interface CreateCredentialBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateCredentialBindingRequest {
  key: string;
  secretRef: string;
  provider?: string;
  description?: string;
  organizationId?: string;
}

/**
 * @description Mutable credential binding fields.
 * @interface UpdateCredentialBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateCredentialBindingRequest {
  key?: string;
  secretRef?: string;
  provider?: string;
  description?: string;
}

/**
 * @description Plain projection of an integration binding.
 * @summary Provider metadata and non-secret configuration only; the referenced
 * credential is exposed separately.
 * @interface IntegrationBindingView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface IntegrationBindingView {
  id: string;
  scopeType: BindingScopeType;
  scopeId: string;
  organizationId: string;
  provider: string;
  config: Record<string, unknown>;
  credentialBindingId?: string;
  description?: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Request to create an integration binding at a scope.
 * @interface CreateIntegrationBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateIntegrationBindingRequest {
  provider: string;
  config?: Record<string, unknown>;
  credentialBindingId?: string;
  description?: string;
  enabled?: boolean;
  organizationId?: string;
}

/**
 * @description Mutable integration binding fields.
 * @interface UpdateIntegrationBindingRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface UpdateIntegrationBindingRequest {
  provider?: string;
  config?: Record<string, unknown>;
  credentialBindingId?: string;
  description?: string;
  enabled?: boolean;
}

/**
 * @description Result of resolving a credential through the scope hierarchy.
 * @interface EffectiveCredentialBinding
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface EffectiveCredentialBinding {
  binding: CredentialBindingView;
  effectiveScope: BindingScopeType;
  sourceId: string;
}

/**
 * @description Result of resolving an integration through the scope hierarchy.
 * @summary `credential` is binding metadata only; no secret value is included.
 * @interface EffectiveIntegrationBinding
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface EffectiveIntegrationBinding {
  binding: IntegrationBindingView;
  effectiveScope: BindingScopeType;
  sourceId: string;
  credential?: CredentialBindingView;
}
