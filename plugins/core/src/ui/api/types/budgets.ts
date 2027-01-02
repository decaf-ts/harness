/**
 * @description State of a budget limit
 * @typedef {('unset'|'ok'|'warning'|'hard-stop')} BudgetState
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type BudgetState = 'unset' | 'ok' | 'warning' | 'hard-stop';

/**
 * @description Spend and state of one provider cap of a budget layer
 * @interface BudgetProviderUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetProviderUsage {
  provider: string;
  cap: number | null;
  spent: number;
  currency: string;
  usageRatio: number | null;
  state: BudgetState;
}

/**
 * @description Spend and state of one agent cap of a budget layer
 * @interface BudgetAgentUsage
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetAgentUsage {
  agentId: string;
  cap: number | null;
  spent: number;
  state: BudgetState;
}

/**
 * @description Effective budget layer returned by `GET /ai/budget` and inside `GET /ai/budgets`
 * @interface BudgetView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetView {
  scope: 'company' | 'project';
  projectId: string | null;
  limit: number;
  daily: number | null;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  agentCaps: Record<string, number>;
  perRun: number | null;
  perTask: number | null;
  onCap: 'stop' | 'ask';
  askAbove: number | null;
  cheaperAtAlert: boolean;
  spent: number;
  spentToday: number;
  spentCurrency: string;
  warningAt: number;
  hardStopAt: number;
  usageRatio: number;
  state: BudgetState;
  dailyState: BudgetState;
  month: string;
  callsWithoutPrice: number;
  uncounted: { currency: string; amount: number }[];
  providerUsage: BudgetProviderUsage[];
  agentUsage: BudgetAgentUsage[];
  updatedAt: string | null;
}

/**
 * @description One project layer with a limit of any kind
 * @interface BudgetProjectView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetProjectView {
  projectId: string;
  name: string;
  archived: boolean;
  view: BudgetView;
}

/**
 * @description One limit at its alert or at its end
 * @summary `limit` is the key (`limit`, `daily`, `provider:<id>`, `agent:<id>`)
 * and `label` the name of the agent or provider, else empty.
 * @interface BudgetAlertView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetAlertView {
  scope: 'company' | 'project';
  projectId?: string;
  name: string;
  limit: string;
  label: string;
  spent: number;
  cap: number;
  currency: string;
  state: 'warning' | 'hard-stop';
}

/**
 * @description Answer of `GET /ai/budgets`
 * @interface BudgetsView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetsView {
  company: BudgetView;
  projects: BudgetProjectView[];
  alerts: BudgetAlertView[];
}

/**
 * @description Body of `PUT /ai/budget`
 * @summary Every field is optional: `limit`, `daily`, `perRun`, `perTask` and
 * `askAbove` take `null` to be taken out, and `null` limit stores none.
 * @interface BudgetUpdateRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BudgetUpdateRequest {
  scope?: 'company' | 'project';
  projectId?: string;
  scopeId?: string;
  limit?: number | null;
  daily?: number | null;
  currency?: string;
  warningThreshold?: number;
  hardStopThreshold?: number;
  providerCaps?: Record<string, number>;
  agentCaps?: Record<string, number>;
  perRun?: number | null;
  perTask?: number | null;
  onCap?: 'stop' | 'ask';
  askAbove?: number | null;
  cheaperAtAlert?: boolean;
}
