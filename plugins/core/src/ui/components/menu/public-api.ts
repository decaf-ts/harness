/**
 * @module harness-core/ui/menu
 * @description Public API for the `@decaf-ts/harness-core/ui/menu` entry: the menu of the harness.
 * @summary An entry of its own, which imports no `@harness/*`: `src/ui` uses the menu, and `@decaf-ts/harness-core/ui`
 * imports `src/ui`.
 */
export { DcfHarnessMenuComponent, harnessMenuPoint } from './menu.component';
export { harnessMenuTheme } from './theme';
export type { HarnessMenuPlacement, IHarnessMenuAction, IHarnessMenuItem, IHarnessMenuPoint, IHarnessMenuTheme } from './theme';
