/**
 * @module harness-client/polyfills
 * @description Polyfills loaded before the application bundle.
 * @summary Sets the Zone.js flags, loads Zone.js and defines the Node-style
 * globals some decaf packages read in the browser.
 * @category Application
 */
import './zone-flags';
import 'zone.js';

((globalThis as any).window as any).global = (globalThis as any).window;
(globalThis as any).global = (globalThis as any).global || globalThis.window;
(globalThis as any).Buffer = (globalThis as any).Buffer || [];
(globalThis as any).process = (globalThis as any).process || {
  env: { DEBUG: undefined },
  version: '',
};
