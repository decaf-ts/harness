/**
 * The rules of the settings screens of a plugin, over the folder of any plugin. Allow-lists: what is not named here is refused.
 * A screen is made of the settings components of the core and of library controls; its look comes from them.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Elements with no look of their own; a class on them comes only from a name of the core or of `theme.ts`. */
const NATIVE = ["div", "form", "li", "ng-container", "ng-content", "ng-template", "p", "span", "ul"];
/** Library controls. Every `ngx-decaf-harness-settings-*` and the components of the plugin itself are allowed too. */
const LIBRARY = ["ngx-decaf-badge", "ngx-decaf-button", "ngx-decaf-icon", "ngx-decaf-input", "ngx-decaf-renderer", "ngx-decaf-select"];
/** Text only: a component of a plugin has no space, size, surface, line or arrangement of its own. */
const CLASSES = new Set([
  "break-words", "font-medium", "font-semibold", "m-0", "sr-only", "text-sm", "text-xs", "truncate", "whitespace-pre-line",
  "text-[var(--dcf-harness-fg)]", "text-[var(--dcf-harness-fg-muted)]", "text-[var(--dcf-harness-color-text-danger)]",
]);
/** What a class of Tailwind looks like, in a string of a component or a layout. */
const UTILITY =
  /^!?(?:[\w[\]&>:=.*-]+:)?-?(?:flex|grid|block|inline|hidden|absolute|relative|fixed|sticky|rounded|border|shadow|(?:p|m|gap|space|w|h|size|min|max|bg|text|border|rounded|ring|outline|shadow|flex|grid|col|row|items|justify|self|place|inset|top|left|right|bottom|z|opacity|cursor|overflow|font|leading|tracking|line|break|whitespace|sr|not|divide|fill|stroke|from|to|via|transition|animate)[xytrbl]?-[\w[\](),./%#-]+)!?$/;

/** What the application loads at start: it names the other screens of the plugin too, which are not of the settings. */
const SHELL = ["plugin.ts", "panels.ts", "slots.ts", "shell.ts", "public-api.ts"];

const uncommented = (code: string): string => code.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, "").replace(/^\s*\/\/.*$/gm, "");
const strings = (code: string): string[] => [...code.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)].map(([, a, b, c]) => a ?? b ?? c ?? "");
const words = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** Files of the settings screens: the layouts, the components the slots of a settings page get, and all they import in `ui/`. */
export function settingsScreens(ui: string): string[] {
  const read = (file: string): string => readFileSync(join(ui, file), "utf8");
  const found = new Set(
    existsSync(join(ui, "layout")) ? readdirSync(join(ui, "layout")).filter((file) => !file.includes(".spec.")).map((file) => `layout/${file}`) : []
  );
  if (existsSync(join(ui, "panels.ts")))
    for (const [, panel] of read("panels.ts").matchAll(/slot: "settings\.[\s\S]*?import\("\.\/([^"]+)"\)/g)) found.add(`${panel}.ts`);
  for (const file of found) {
    if (!file.endsWith(".ts")) continue;
    const folder = file.split("/").slice(0, -1);
    for (const [, path] of uncommented(read(file)).matchAll(/(?:from|import\(|templateUrl:|styleUrl:)\s*["'](\.[^"']+)["']/g)) {
      const parts = [...folder];
      for (const part of path.split("/")) if (part === "..") parts.pop();
      else if (part !== ".") parts.push(part);
      const target = parts.join("/");
      for (const name of [target, `${target}.ts`, `${target}/index.ts`])
        if (/\.(ts|html|scss)$/.test(name) && !SHELL.includes(name) && !name.startsWith("..") && existsSync(join(ui, name))) found.add(name);
    }
  }
  return [...found].sort();
}

/** What a template has that it must not. */
function templateProblems(html: string, own: string): string[] {
  const code = uncommented(html);
  const problems: string[] = [];
  for (const [, tag] of code.matchAll(/<([a-z][\w-]*)/g))
    if (!NATIVE.includes(tag) && !LIBRARY.includes(tag) && !tag.startsWith("ngx-decaf-harness-settings-") && !tag.startsWith(own))
      problems.push(`<${tag}>`);
  // A failure is told by the handler and shown over the page, once.
  if (/ngx-decaf-harness-settings-failure|role="alert"/.test(code)) problems.push("an alert of its own");
  if (/\[?(?:style|ngStyle)(?:\.[\w.%-]+)?\]?\s*=/.test(code)) problems.push("style");
  if (/\s(?:class|className|baseClassName)="|\[(?:class\.|ngClass)/.test(code)) problems.push("a class written in the template");
  for (const [, value] of code.matchAll(/\[(?:class|className|baseClassName)\]="([^"]*)"/g))
    if (!/^(?:resolvedTheme\(\)\.\w+|className\(\)|\w+Class)$/.test(value)) problems.push(`class ${value}`);
  return problems;
}

/** What a class, a layout or a theme has that it must not. */
function codeProblems(source: string, theme: boolean): string[] {
  const code = uncommented(source);
  const problems: string[] = [];
  if (/^\s*(?:template|styles):/m.test(code)) problems.push("a template or a style in the class");
  if (/getNgxToast|DcfHarnessSettingsSaveQueueService|presentModal(?:Confirm|Alert)|window\.confirm/.test(code))
    problems.push("the toast, the save queue or the confirmation of the library");
  // The class of a template is a name of the core.
  for (const [, name, value] of code.matchAll(/(\w+Class)\s*=\s*([^;\n]+)/g))
    if (!new RegExp(`import \\{[^}]*\\b${value.trim()}\\b[^}]*\\} from "@decaf-ts/harness-core/ui"`).test(code)) problems.push(`class ${name}`);
  const body = theme ? code.slice(code.indexOf("= {")) : code;
  for (const word of strings(body).flatMap(words))
    if ((theme || UTILITY.test(word)) && !CLASSES.has(word)) problems.push(`class ${word}`);
  return problems;
}

/** What the settings screens of a plugin, and its models, have that they must not: `file: what`. */
export function settingsScreenProblems(plugin: string): string[] {
  const src = join(plugin, "src");
  const ui = join(src, "ui");
  const own = `ngx-decaf-harness-${JSON.parse(readFileSync(join(plugin, "package.json"), "utf8")).decaf.plugin.id}-`;
  const problems: string[] = [];
  const add = (file: string, found: string[]): void => void problems.push(...found.map((what) => `${file}: ${what}`));
  for (const file of settingsScreens(ui)) {
    const text = readFileSync(join(ui, file), "utf8");
    if (file.endsWith(".html")) add(file, templateProblems(text, own));
    else if (file.endsWith(".scss")) {
      if (!/^:host\{display:(?:block|contents);?\}$/.test(uncommented(text).replace(/\s+/g, ""))) add(file, ["a rule of style"]);
    } else if (!file.startsWith("transport/")) add(file, codeProblems(text, file.endsWith("theme.ts")));
    // A component asks its handler: it neither reaches the server nor saves by itself.
    if (file.startsWith("components/") && /["'][^"']*transport\/(?!ping\.client)|\.(?:saveSettings|loadSettings)\(/.test(uncommented(text)))
      add(file, ["a request outside a handler"]);
    if (file.startsWith("handlers/") && !/^export class \w+ extends HarnessSettingsHandler\b/m.test(text)) add(file, ["a handler that does not extend the base"]);
  }
  for (const file of readdirSync(ui, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts") && !name.endsWith(".spec.ts"))) {
    const code = uncommented(readFileSync(join(ui, file), "utf8"));
    if (/(?:from|import\()\s*["'][^"']*backend/.test(code)) add(file, ["an import of the server side"]);
    if (/\b(?:interface|class)\s+\w+Settings\b|\btype\s+\w+Settings\s*=/.test(code)) add(file, ["a second definition of the settings"]);
  }
  return problems;
}
