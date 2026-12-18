/**
 * @module app/plugins/browser-ui
 * @description Type-check shim for the browser plugin UI entry.
 * @summary The Angular build resolves `@decaf-ts/harness-browser/ui` to the plugin source
 * (see `tsconfig.browser-app.json`); the plain TypeScript gate resolves this declaration so
 * the plugin sources stay outside the frontend `--rootDir src` check.
 */
declare module '@decaf-ts/harness-browser/ui' {
  import type { Model } from '@decaf-ts/decorator-validation';
  import type { Type } from '@angular/core';

  /** Browser panel component class. */
  export class BrowserPanelComponent {
    static ɵcmp?: unknown;
    static ɵfac?: unknown;
  }

  /** Decorated browser settings form model. */
  export class BrowserSettings extends Model {
    constructor(data?: Record<string, unknown>);
  }

  /** Slot component type alias re-exported for registration typing. */
  export type BrowserPanelComponentType = Type<unknown>;
}
