/**
 * @module harness-agents/ui/components/route/theme
 * @description Theme of the provider and model pair.
 */

/**
 * @description Class slots of the provider and model pair
 * @interface IHarnessAgentsRouteTheme
 * @property {string} root - the two fields side by side, stacked when narrow.
 * @property {string} field - one field with its label.
 * @property {string} select - the select of a field.
 */
export interface IHarnessAgentsRouteTheme {
  readonly root: string;
  readonly field: string;
  readonly select: string;
}

export const harnessAgentsRouteTheme = {
  root: "grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2",
  field: "flex min-w-0 flex-1 flex-col gap-1",
  select: "w-full",
} as const satisfies IHarnessAgentsRouteTheme;
