export type HarnessRunnerHealthState = "healthy" | "degraded" | "unavailable";

export type HarnessRunnerAuthState =
  | "authenticated"
  | "missing"
  | "not-required"
  | "unknown";

export interface HarnessRunnerCredentialRequirement {
  provider: string;
  key: string;
}

export interface HarnessRunnerHealthStatus {
  state: HarnessRunnerHealthState;
  reasons: readonly string[];
}

export interface HarnessRunnerAuthStatus {
  state: HarnessRunnerAuthState;
  required: readonly HarnessRunnerCredentialRequirement[];
  present: readonly string[];
  missing: readonly string[];
}

export interface HarnessRunnerRegistrationStatus {
  registered: boolean;
  registeredAt: string | null;
}

export interface HarnessRunnerAssignmentStatus {
  assigned: boolean;
  assignedAt: string | null;
}

export interface HarnessRunnerPluginStatus {
  installed: boolean;
  id: string | null;
  name: string | null;
  enabled: boolean;
  error: string | null;
}

export interface HarnessRunnerView {
  id: string;
  label: string;
  description: string | null;
  capabilities: readonly string[];
  order: number | null;
  pluginId: string | null;
  plugin: HarnessRunnerPluginStatus;
  health: HarnessRunnerHealthStatus;
  auth: HarnessRunnerAuthStatus;
  registration: HarnessRunnerRegistrationStatus;
  assignment: HarnessRunnerAssignmentStatus;
}

export interface HarnessRunnerCatalogView {
  catalogRevision: number;
  assignedRunnerId: string | null;
  runners: readonly HarnessRunnerView[];
}

export type HarnessRunnerPendingAction = "register" | "assign" | "unassign";

export interface HarnessRunnerPending {
  runnerId: string;
  action: HarnessRunnerPendingAction;
}

export interface HarnessRunnerAssignmentIntent {
  id: string;
  assigned: boolean;
}

export function mergeRunnerView(
  snapshot: HarnessRunnerCatalogView,
  view: HarnessRunnerView,
): HarnessRunnerCatalogView {
  const runners = snapshot.runners.map((runner) => {
    if (runner.id === view.id) return view;
    if (view.assignment.assigned && runner.assignment.assigned) {
      return {
        ...runner,
        assignment: { assigned: false, assignedAt: null },
      };
    }
    return runner;
  });
  const assignedRunnerId = view.assignment.assigned
    ? view.id
    : snapshot.assignedRunnerId === view.id
      ? null
      : snapshot.assignedRunnerId;
  return { ...snapshot, runners, assignedRunnerId };
}
