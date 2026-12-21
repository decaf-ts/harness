/**
 * @module ui/harness/right-panel/harness-right-panel-stub/theme
 * @description Tailwind class map of the Workspace right panel stub.
 */
export interface IHarnessRightPanelStubTheme {
  readonly root: string;
}

export const harnessRightPanelStubTheme = {
  root: 'flex h-full w-full items-center justify-center p-6',
} as const satisfies IHarnessRightPanelStubTheme;
