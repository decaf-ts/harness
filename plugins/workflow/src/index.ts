/**
 * @module harness-workflow
 * @description Rigorous agent workflows for the decaf harness
 * @summary Ports the audit-required capability surface of the upstream
 * `dsh-pstack` 0.6.0-rc.2 plugin: the three bundled skill filesystems
 * ({@link BundledSkillProvider}), the read-only model route catalogue
 * ({@link WorkflowCatalogueService} + `pstack_models`), the persisted role
 * catalog/service ({@link WorkflowRoleService} + `pstack_roles`), one child per
 * call delegation ({@link WorkflowSubagentService} + `pstack_subagent` /
 * `pstack_interrupt`), the ported child presets, read-only session enforcement
 * ({@link WorkflowReadonlyService}), and the poteto workflow settings and prompt
 * surface ({@link WorkflowPotetoService}). The package is loaded as an
 * allowlist-gated harness plugin through {@link workflowBundle}. Layout is v2:
 * `shared/` holds the decorated models (including the `@panel`-decorated
 * {@link WorkflowSettings}), pure contracts, config, roles, and errors;
 * `backend/` holds the services, tools, skill provider, controller, and bundle
 * registration; `ui/` exposes the decorated models for the client contribution
 * plane.
 */
export * from "./shared/index.js";
export * from "./backend/index.js";
