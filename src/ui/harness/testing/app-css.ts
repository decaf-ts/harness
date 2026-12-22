import { execFileSync } from 'node:child_process';

let css: string | undefined;

/**
 * Compiled global stylesheet of the application, with the utilities the UI templates use.
 * The library `core.css` holds only the utilities of the library templates.
 * @return {string} The CSS text, compiled once per spec file.
 */
export function appCss(): string {
  css ??= execFileSync('node', ['../../tests/unit/frontend/harness-ui/compile-global-styles.mjs'], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  return css;
}

/**
 * Whether the application stylesheet carries the rule of a Tailwind class.
 * @param {string} token One class name, variants included (`dark:hover:bg-gray-50`).
 * @return {boolean} `true` when its selector is compiled.
 */
export function hasUtility(token: string): boolean {
  const selector = `.${token.replace(/[^\w-]/g, (char) => `\\${char}`)}`;
  const start = appCss().indexOf(selector);
  return start >= 0 && !/[\w\\-]/.test(appCss()[start + selector.length] ?? '');
}
