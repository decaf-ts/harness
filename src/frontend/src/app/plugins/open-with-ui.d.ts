/**
 * @module app/plugins/open-with-ui
 * @description Type-check shim for the open-with plugin UI entry.
 * @summary The Angular build resolves `@decaf-ts/harness-open-with/ui` to the plugin source
 * (see `tsconfig.browser-app.json`); the plain TypeScript gate resolves this declaration so
 * the plugin sources stay outside the frontend `--rootDir src` check.
 */
declare module '@decaf-ts/harness-open-with/ui' {
  /** Open-with workspace topbar split button component class. */
  export class OpenWithButtonComponent {
    static ɵcmp?: unknown;
    static ɵfac?: unknown;
  }
}
