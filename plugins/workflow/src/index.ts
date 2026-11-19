/**
 * @module harness-workflow
 * @description Rigorous agent workflows for the decaf harness
 * @summary Ports the audit-required capability surface of the upstream
 * `dsh-pstack` 0.5.0 plugin: the three bundled skill filesystems
 * ({@link BundledSkillProvider}), the read-only model route catalogue
 * ({@link WorkflowCatalogueService} + `pstack_models`), the persisted role
 * catalog/service ({@link WorkflowRoleService} + `pstack_roles`), one child per
 * call delegation ({@link WorkflowSubagentService} + `pstack_subagent` /
 * `pstack_interrupt`), the ported child presets, read-only session enforcement
 * ({@link WorkflowReadonlyService}), and the poteto workflow settings and prompt
 * surface ({@link WorkflowPotetoService}). The package is loaded as an
 * allowlist-gated harness plugin through {@link workflowBundle}.
 */
export * from "./bundle.js";
export * from "./config.js";
export * from "./contracts.js";
export * from "./context.js";
export * from "./errors.js";
export * from "./roles/role-manifest.js";
export * from "./roles/route.js";
export * from "./models/workflow-role.model.js";
export * from "./models/workflow-preferences.model.js";
export * from "./skills/BundledSkillProvider.js";
export * from "./services/WorkflowCatalogueService.js";
export * from "./services/WorkflowPreferencesService.js";
export * from "./services/WorkflowReadonlyService.js";
export * from "./services/WorkflowRoleService.js";
export * from "./services/WorkflowSubagentService.js";
export * from "./services/WorkflowPotetoService.js";
export * from "./tools/base.js";
export * from "./tools/pstack-models.tool.js";
export * from "./tools/pstack-roles.tool.js";
export * from "./tools/pstack-subagent.tool.js";
export * from "./tools/pstack-interrupt.tool.js";
export * from "./http/WorkflowController.js";
