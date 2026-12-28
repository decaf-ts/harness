#!/usr/bin/env node
/**
 * @module workdocs/ai/skills/harness-ui/scripts/check
 * @description Checks the harness UI skill and the plugin templates, layout models and README
 * examples against the generated APIs of the harness components (`harness-ui/api.json`) and of the
 * library components (`decaf-angular-ui/api.json`).
 * @summary Reports unknown `ngx-decaf-*` tags, inputs and outputs, unknown decorator-tag inputs,
 * native form controls in plugin templates, stale generated artifacts and missing component
 * guides. Harness and library attribute directives, tooltip and modal projection marks are known
 * names, not unknown inputs. With paths, checks those files only; with no paths, checks the
 * workspace and the generated files.
 * @memberOf module:workdocs/ai/skills/harness-ui/scripts
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import {
  BindingType,
  DomElementSchemaRegistry,
  ParsedEventType,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  TmplAstText,
  parseTemplate,
  tmplAstVisitAll,
} from '@angular/compiler';

const __filename = fileURLToPath(import.meta.url);
const SKILL_DIR = path.resolve(path.dirname(__filename), '..');
const ROOT_DIR = path.resolve(SKILL_DIR, '../../../..');
const CONFIG_PATH = path.join(SKILL_DIR, 'config.json');
const LIBRARY_API_PATH = path.resolve(SKILL_DIR, '../decaf-angular-ui/api.json');

/** Native form controls a plugin template must not draw itself (library components do). */
export const NATIVE_ELEMENTS = new Set(['button', 'input', 'label', 'select', 'textarea']);

const DIRECTIVE_NAME = /^(ng[A-Z]|cdk[A-Z]|dcf[A-Z]|router[A-Z]|form(Control|ControlName|Group|GroupName|ArrayName)$)/;
const ROUTER_EXTRAS = new Set(['queryParams', 'fragment', 'queryParamsHandling', 'state', 'replaceUrl', 'skipLocationChange']);
const PROJECTION_ATTRS = new Set([
  'artifact-actions',
  'graphFloatingControls',
  'menuFooter',
  'menuHeader',
  'offcanvasFooter',
  'offcanvasHeader',
]);
const GLOBAL_ATTRS = new Set(['class', 'style', 'role', 'tabindex', 'slot', 'autocomplete']);
const schema = new DomElementSchemaRegistry();

const NATIVE_EVENTS = new Set([
  'click',
  'dblclick',
  'input',
  'change',
  'blur',
  'focus',
  'focusin',
  'focusout',
  'keydown',
  'keyup',
  'keypress',
  'submit',
  'reset',
  'scroll',
  'wheel',
  'mouseenter',
  'mouseleave',
  'mouseover',
  'mouseout',
  'mousedown',
  'mouseup',
  'mousemove',
  'contextmenu',
  'pointerdown',
  'pointerup',
  'pointermove',
  'pointercancel',
  'pointerenter',
  'pointerleave',
  'touchstart',
  'touchend',
  'touchmove',
  'drag',
  'dragstart',
  'dragend',
  'dragover',
  'dragenter',
  'dragleave',
  'drop',
  'load',
  'error',
  'animationend',
  'transitionend',
  'ngModelChange',
]);

/** Attribute positions of the component tag and of its input properties, per decorator. */
const DECORATOR_TAGS = new Map([
  ['uielement', [0, 1]],
  ['uimodel', [0, 1]],
  ['uilistmodel', [0, 1]],
  ['uisteppedmodel', [0, 1]],
  ['uilayout', [0, 3]],
  ['uichild', [1, 2]],
]);

/** Decorator props the rendering engine consumes itself, not component inputs. */
const ENGINE_PROPS = new Set(['props']);

/**
 * Reads the skill configuration.
 * @param {string} [configPath] Configuration file; defaults to the skill's `config.json`.
 * @returns {object} Parsed configuration.
 */
export function readConfig(configPath = CONFIG_PATH) {
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function readJson(file) {
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Lists the attribute names the checker accepts besides component inputs: the configured
 * directives, the `[attr]` selectors and `ng-content select="[attr]"` position marks found in the
 * plugin sources, and the library's own directives and projection attributes.
 * @param {object} [config] Parsed configuration.
 * @param {string} [rootDir] Repository root.
 * @returns {{directives: Set<string>, projections: Set<string>}} Known names.
 */
export function learnedNames(config = readConfig(), rootDir = ROOT_DIR) {
  const directives = new Set(
    config.directives || ['harnessInnerAria', 'ngx-decaf-tooltip', 'dcfOverlayPanel', 'visibleWhen', 'dcf-grid', 'ngx-decaf-svg'],
  );
  const projections = new Set([...PROJECTION_ATTRS, ...(config.projectionAttributes || [])]);
  const pluginsDir = path.join(rootDir, 'plugins');
  const roots = [];
  if (fs.existsSync(pluginsDir)) {
    for (const plugin of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
      if (!plugin.isDirectory() || plugin.name === 'dummy') continue;
      const uiDir = path.join(pluginsDir, plugin.name, 'src', 'ui');
      if (fs.existsSync(uiDir)) roots.push(uiDir);
    }
  }
  for (const uiDir of findUiDirs(pluginsDir)) roots.push(uiDir);
  const frontendDir = path.join(rootDir, 'src/frontend/src');
  if (fs.existsSync(frontendDir)) roots.push(frontendDir);
  const seenFiles = new Set();
  for (const root of roots) {
    for (const file of walkFiles(root, (relative, name) => name.endsWith('.ts') || name.endsWith('.html'), (relative, name) => name === 'undrawn' || name === 'testing' || name === 'node_modules')) {
      if (seenFiles.has(file)) continue;
      seenFiles.add(file);
      const text = fs.readFileSync(file, 'utf8');
      if (file.endsWith('.ts')) {
        for (const match of text.matchAll(/@Directive\(\{[\s\S]*?selector:\s*['"]([^'"]+)['"]/g)) {
          for (const selector of match[1].split(',')) {
            const attr = selector.trim().match(/^\[([^\]]+)\]$/);
            if (attr) directives.add(attr[1].replace(/\./g, ''));
          }
        }
      } else {
        for (const match of text.matchAll(/select="([^"]+)"/g)) {
          for (const part of match[1].split(',')) {
            const attr = part.trim().match(/^\[([^\]]+)\]$/);
            if (attr) projections.add(attr[1]);
          }
        }
      }
    }
  }
  return { directives, projections };
}

/**
 * Merges the harness and library API records into one map keyed by selector.
 * @param {object} [harnessApi] Harness API records.
 * @param {object} [libraryApi] Library API records.
 * @returns {Record<string, object>} API records.
 */
export function mergeApi(harnessApi, libraryApi) {
  return { ...libraryApi, ...harnessApi };
}

/**
 * Reads both generated API files and merges them.
 * @returns {Record<string, object>} API records keyed by selector.
 */
export function readApi() {
  return mergeApi(readJson(path.join(SKILL_DIR, 'api.json')), readJson(LIBRARY_API_PATH));
}

function collapse(value) {
  return String(value == null ? '' : value)
    .trim()
    .replace(/\s+/g, ' ');
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return (position) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (starts[mid] <= position) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };
}

function isDirectiveName(name, learned) {
  return DIRECTIVE_NAME.test(name) || ROUTER_EXTRAS.has(name) || PROJECTION_ATTRS.has(name) || learned.projections.has(name) || learned.directives.has(name);
}

function isGlobalName(tag, name) {
  if (GLOBAL_ATTRS.has(name) || name.startsWith('aria-') || name.startsWith('data-') || name.startsWith('xmlns')) return true;
  return schema.hasProperty(tag, schema.getMappedPropName(name), []);
}

function checkElement(element, record, report, learned, snippet = false) {
  const tag = element.name;
  const unknown = (kind, name) => report(element, `unknown ${kind} '${name}' on '${tag}'`, tag, { rule: `unknown-${kind}` , name });
  for (const { name } of element.attributes) {
    if (name.startsWith('i18n') || record.inputs[name] || isDirectiveName(name, learned) || isGlobalName(tag, name)) continue;
    // `...` is the elision placeholder of README examples (`<tag [a]="x" ... />`).
    if (snippet && name.startsWith('...')) continue;
    unknown('input', name);
  }
  for (const binding of element.inputs) {
    const { name, type } = binding;
    if (type === BindingType.TwoWay) {
      if (isDirectiveName(name, learned)) continue;
      if (!record.inputs[name] || !record.outputs[`${name}Change`]) unknown('model binding', name);
      continue;
    }
    // attr., class., style. and animation bindings are never component inputs.
    if (type !== BindingType.Property || name.startsWith('animate.') || name.startsWith('@')) continue;
    if (record.inputs[name] || isDirectiveName(name, learned) || isGlobalName(tag, name)) continue;
    unknown('input', name);
  }
  for (const event of element.outputs) {
    // Two-way events are reported with their binding; animation events and `window:`-style targets are native.
    if (event.type !== ParsedEventType.Regular || event.target) continue;
    const name = event.name;
    if (record.outputs[name] || NATIVE_EVENTS.has(name.split('.')[0]) || isDirectiveName(name, learned)) continue;
    unknown('output', name);
  }
}

function hasTextContent(nodes) {
  return nodes.some((node) => {
    if (node instanceof TmplAstText) return node.value.trim() !== '';
    if (node instanceof TmplAstElement) return node.name !== 'ngx-decaf-icon' && node.name !== 'img';
    return true;
  });
}

function checkIconButton(element, report) {
  const names = new Set([
    ...element.attributes.map((attr) => attr.name),
    ...element.inputs.filter((input) => input.type !== BindingType.Attribute).map((input) => input.name),
  ]);
  const hasIcon =
    names.has('startIcon') ||
    names.has('endIcon') ||
    element.children.some((child) => child instanceof TmplAstElement && child.name === 'ngx-decaf-icon');
  // `[attr.aria-label]` stays on the host element and never reaches the native button.
  const named = ['label', 'ariaLabel', 'aria-label'].some((name) => names.has(name));
  if (hasIcon && !named && !hasTextContent(element.children)) {
    report(element, `icon-only 'ngx-decaf-button' has no ariaLabel`, element.name, { rule: 'icon-button-label', name: 'ariaLabel' });
  }
}

/**
 * Scans HTML/template text parsed by the Angular compiler for unknown library and harness tags,
 * inputs and outputs, icon-only buttons without a name, and (optionally) native form controls.
 * @param {string} source Template text.
 * @param {{file?: string, api: Record<string, object>, learned?: object, lineOffset?: number, snippet?: boolean, native?: boolean}} options Options.
 * @returns {Array<{file: string, line: number, selector: string|null, rule: string, name: string, message: string}>} Issues found.
 */
export function scanHtml(source, { file = '<input>', api, learned = learnedNames(), lineOffset = 0, snippet = false, native = false } = {}) {
  const issues = [];
  const report = (node, message, selector = null, extra = {}) => {
    issues.push({
      file,
      line: lineOffset + node.sourceSpan.start.line + 1,
      selector,
      rule: extra.rule || 'unknown',
      name: extra.name || '',
      message,
    });
  };
  // Angular rejects a comment inside a start tag, which README snippets use to annotate inputs.
  const template = source.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  const parsed = parseTemplate(template, file, { preserveWhitespaces: true });
  for (const parseError of parsed.errors || []) {
    // Markdown snippets elide values (`[items]="..."`): their names are still checked.
    if (snippet && /Parser Error|Empty expressions/.test(parseError.msg)) continue;
    issues.push({
      file,
      line: lineOffset + parseError.span.start.line + 1,
      selector: null,
      rule: 'parse-error',
      name: '',
      message: `template does not parse: ${parseError.msg.split('\n')[0]}`,
    });
  }
  const visitor = new (class extends TmplAstRecursiveVisitor {
    visitElement(element) {
      const tag = element.name;
      if (native && NATIVE_ELEMENTS.has(tag)) {
        report(element, `native element '<${tag}>' in a plugin template`, tag, { rule: 'native-element', name: tag });
      }
      if (api[tag]) {
        checkElement(element, api[tag], report, learned, snippet);
        if (tag === 'ngx-decaf-button') checkIconButton(element, report);
      } else if (tag.startsWith('ngx-decaf-')) {
        report(element, `unknown tag '${tag}'`, tag, { rule: 'unknown-tag', name: tag });
      }
      super.visitElement(element);
    }
  })();
  tmplAstVisitAll(visitor, parsed.nodes);
  return issues;
}

/** The source of a string literal between its quotes, with `${}` and escapes blanked, so lines keep their place. */
function literalSource(node, sourceFile) {
  const start = node.getStart(sourceFile) + 1;
  let text = sourceFile.text.slice(start, node.getEnd() - 1);
  for (const span of ts.isTemplateExpression(node) ? node.templateSpans : []) {
    const from = span.expression.getFullStart() - 2 - start;
    const to = span.literal.getStart(sourceFile) + 1 - start;
    text = text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, '_') + text.slice(to);
  }
  return text.replace(/\\(['"`])/g, '$1 ');
}

/**
 * Scans TypeScript source for decorator tags (`@uielement`, `@uilayout`, ...) and inline
 * `template:` strings.
 * @param {string} source TypeScript text.
 * @param {{file?: string, api: Record<string, object>, learned?: object, lineOffset?: number, native?: boolean}} options Options.
 * @returns {Array<object>} Issues found.
 */
export function scanTs(source, { file = '<input>', api, learned = learnedNames(), lineOffset = 0, native = false } = {}) {
  const issues = [];
  const report = (line, message, selector = null, extra = {}) => {
    issues.push({
      file,
      line: lineOffset + line,
      selector,
      rule: extra.rule || 'unknown',
      name: extra.name || '',
      message,
    });
  };
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lineOf = (node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line;
  const checkDecorator = (node, [tagIndex, propsIndex]) => {
    const args = node.expression.arguments;
    const tagArg = args[tagIndex];
    if (!tagArg || !ts.isStringLiteralLike(tagArg)) return;
    const tag = tagArg.text;
    const record = api[tag];
    if (!record) {
      if (tag.startsWith('ngx-decaf-')) report(lineOf(node) + 1, `unknown tag '${tag}'`, tag, { rule: 'unknown-tag', name: tag });
      return;
    }
    const propsArg = args[propsIndex];
    if (!propsArg || !ts.isObjectLiteralExpression(propsArg)) return;
    for (const property of propsArg.properties) {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) continue;
      if (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name)) continue;
      const key = property.name.text;
      if (!key.startsWith('_') && !ENGINE_PROPS.has(key) && !record.inputs[key]) {
        report(lineOf(node) + 1, `unknown input '${key}' on '${tag}'`, tag, { rule: 'unknown-model-input', name: key });
      }
    }
  };
  const visit = (node) => {
    if (ts.isDecorator(node) && ts.isCallExpression(node.expression) && ts.isIdentifier(node.expression.expression)) {
      const positions = DECORATOR_TAGS.get(node.expression.expression.text);
      if (positions) checkDecorator(node, positions);
    }
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'template' &&
      (ts.isStringLiteralLike(node.initializer) || ts.isTemplateExpression(node.initializer))
    ) {
      const template = literalSource(node.initializer, sourceFile);
      if (template.includes('<')) {
        issues.push(...scanHtml(template, { file, api, learned, lineOffset: lineOffset + lineOf(node.initializer), native }));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return issues;
}

function scanFences(source, langFilter) {
  const lines = source.split(/\r?\n/);
  const fences = [];
  let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const open = line.match(/^\s*```([\w-]*)\s*$/);
    if (!current) {
      if (open) {
        const lang = open[1].toLowerCase();
        if (langFilter(lang)) current = { lang, startLine: i + 2, lines: [] };
      }
    } else {
      if (/^\s*```\s*$/.test(line)) {
        fences.push({ lang: current.lang, startLine: current.startLine, content: current.lines.join('\n') });
        current = null;
      } else {
        current.lines.push(line);
      }
    }
  }
  if (current) fences.push({ lang: current.lang, startLine: current.startLine, content: current.lines.join('\n') });
  return fences;
}

const HTML_FENCES = new Set(['html', 'angular', 'htm']);
const TS_FENCES = new Set(['ts', 'typescript']);

/**
 * Scans Markdown text's fenced HTML and TypeScript examples.
 * @param {string} source Markdown text.
 * @param {{file?: string, api: Record<string, object>, learned?: object}} options Options.
 * @returns {Array<object>} Issues found.
 */
export function scanMarkdown(source, { file = '<input>', api, learned = learnedNames() } = {}) {
  const issues = [];
  for (const fence of scanFences(source, (lang) => HTML_FENCES.has(lang) || TS_FENCES.has(lang))) {
    const offset = fence.startLine - 1;
    if (HTML_FENCES.has(fence.lang)) {
      issues.push(...scanHtml(fence.content, { file, api, learned, lineOffset: offset, snippet: true }));
    } else if (TS_FENCES.has(fence.lang)) {
      issues.push(...scanTs(fence.content, { file, api, learned, lineOffset: offset }));
    }
  }
  return issues;
}

function walkFiles(dir, accept, skip) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const relative = path.relative(ROOT_DIR, full).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || (skip && skip(relative, entry.name))) continue;
      result.push(...walkFiles(full, accept, skip));
    } else if (entry.isFile() && accept(relative, entry.name)) {
      result.push(full);
    }
  }
  return result;
}

/**
 * Scans explicit paths (files or directories) for template, decorator and README binding issues.
 * @param {string[]} inputPaths Files or directories.
 * @param {{api?: Record<string, object>, learned?: object, rootDir?: string}} [options] Options.
 * @returns {Array<object>} Issues found.
 */
export function checkPaths(inputPaths, { api = readApi(), learned, rootDir = ROOT_DIR } = {}) {
  const known = learned || learnedNames(readConfig(), rootDir);
  const files = [];
  const collect = (target, nested = false) => {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(target, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'undrawn') continue;
        collect(path.join(target, entry.name), true);
      }
    } else if (stat.isFile() && !(nested && target.endsWith('.spec.ts'))) {
      files.push(target);
    }
  };
  for (const input of inputPaths) collect(path.resolve(rootDir, input));
  const issues = [];
  for (const file of files) {
    const ext = path.extname(file);
    const display = path.relative(rootDir, file).split(path.sep).join('/') || file;
    const text = fs.readFileSync(file, 'utf8');
    if (ext === '.html') issues.push(...scanHtml(text, { file: display, api, learned: known, native: true }));
    else if (ext === '.ts' && !file.endsWith('.spec.ts')) issues.push(...scanTs(text, { file: display, api, learned: known, native: true }));
    else if (ext === '.md') issues.push(...scanMarkdown(text, { file: display, api, learned: known }));
  }
  return issues;
}

function isSkippedPluginPath(relative) {
  return (
    relative.startsWith('plugins/dummy/') ||
    relative.startsWith('src/ui/agent/') ||
    /\/src\/ui\/undrawn\//.test(relative) ||
    /\/src\/ui\/testing\//.test(relative) ||
    relative.includes('/src/ui/testing/')
  );
}

function findUiDirs(dir) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name === 'tests' || entry.name === 'test' || entry.name === 'testing') continue;
    const full = path.join(dir, entry.name);
    if (entry.name === 'ui') result.push(full);
    else if (entry.name !== 'undrawn') result.push(...findUiDirs(full));
  }
  return result;
}

/**
 * Checks the whole workspace: every plugin UI template, inline template, layout model and README
 * example outside `undrawn/`, `plugins/dummy` and `src/ui/agent`, plus the application pages under
 * `src/frontend/src`.
 * @param {{api?: Record<string, object>, learned?: object, rootDir?: string}} [options] Options.
 * @returns {Array<object>} Issues found.
 */
export function checkWorkspace({ api = readApi(), learned, rootDir = ROOT_DIR } = {}) {
  const known = learned || learnedNames(readConfig(), rootDir);
  const pluginsDir = path.join(rootDir, 'plugins');
  const issues = [];
  const accept = (relative, name) =>
    !isSkippedPluginPath(relative) &&
    !relative.endsWith('.spec.ts') &&
    !relative.endsWith('.stories.ts') &&
    (name.endsWith('.html') || name.endsWith('.ts') || name === 'README.md');
  const skip = (relative, name) => name === 'undrawn' || name === 'testing' || relative === 'plugins/dummy';
  const files = [];
  if (fs.existsSync(pluginsDir)) {
    for (const plugin of fs.readdirSync(pluginsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!plugin.isDirectory() || plugin.name === 'dummy') continue;
      for (const uiDir of findUiDirs(path.join(pluginsDir, plugin.name, 'src'))) {
        files.push(...walkFiles(uiDir, accept, skip));
      }
    }
  }
  const frontendDir = path.join(rootDir, 'src/frontend/src');
  if (fs.existsSync(frontendDir)) {
    files.push(
      ...walkFiles(
        frontendDir,
        (relative, name) => !relative.endsWith('.spec.ts') && !relative.endsWith('.stories.ts') && (name.endsWith('.html') || name.endsWith('.ts')),
        (relative, name) => name === 'node_modules' || name === 'assets',
      ),
    );
  }
  for (const file of files) {
    const relative = path.relative(rootDir, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    if (file.endsWith('.html')) issues.push(...scanHtml(text, { file: relative, api, learned: known, native: true }));
    else if (file.endsWith('.ts')) issues.push(...scanTs(text, { file: relative, api, learned: known, native: true }));
    else if (file.endsWith('README.md')) issues.push(...scanMarkdown(text, { file: relative, api, learned: known }));
  }
  return issues;
}

function displayPath(file) {
  return path.isAbsolute(file) ? path.relative(ROOT_DIR, file).split(path.sep).join('/') : file;
}

function issue(file, message, extra = {}) {
  return { file, line: extra.line || null, selector: extra.selector || null, rule: extra.rule || 'skill', name: extra.name || '', message };
}

const REQUIRED_GUIDE_SECTIONS = [
  ['intent', /^##\s+When to use it\s*$/m],
  ['words', /^##\s+Words\s*$/m],
  ['not-for', /^##\s+Not for\s*$/m],
  ['example', /^##\s+Example\s*$/m],
  ['mistakes', /^##\s+Common mistakes\s*$/m],
  ['accessibility', /^##\s+Accessibility\s*$/m],
];

/**
 * Validates the generated artifacts (`api.json`, `INDEX.md`, the generated table of every guide)
 * and that each configured shared component has its README guide with the hand-written sections.
 * @param {{rootDir?: string, configPath?: string, generator?: string}} [options] Options.
 * @returns {Promise<{errors: Array<object>, issues: Array<object>}>} Validation result.
 */
export async function validateGenerated({ rootDir = ROOT_DIR, configPath = CONFIG_PATH, generator } = {}) {
  const errors = [];
  const config = readConfig(configPath);
  let generatorPath = generator;
  if (!generatorPath) {
    const runner = await import(pathToFileURL(path.join(rootDir, 'bin/ui-skill.mjs')).href);
    generatorPath = runner.resolveGenerator(config);
  }
  const module = await import(pathToFileURL(generatorPath).href);
  const rendered = module.renderSkill({ rootDir, configPath });
  const cfg = rendered.config;
  const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

  const apiActual = readText(rendered.apiPath);
  if (apiActual === null) errors.push(issue(displayPath(rendered.apiPath), 'api.json is missing; run npm run ui-skill', { rule: 'stale-api' }));
  else if (apiActual !== rendered.apiText) errors.push(issue(displayPath(rendered.apiPath), 'api.json is stale; run npm run ui-skill', { rule: 'stale-api' }));
  const indexActual = readText(rendered.indexPath);
  if (indexActual === null) errors.push(issue(displayPath(rendered.indexPath), 'INDEX.md is missing; run npm run ui-skill', { rule: 'stale-index' }));
  else if (indexActual !== rendered.indexText) errors.push(issue(displayPath(rendered.indexPath), 'INDEX.md is stale; run npm run ui-skill', { rule: 'stale-index' }));

  const guidesBySelector = new Map();
  for (const guide of rendered.guides) {
    const display = displayPath(guide.file);
    const { start, end } = cfg.guides;
    const startAt = guide.text.indexOf(start);
    const endAt = guide.text.indexOf(end);
    if (startAt === -1 || endAt === -1 || endAt < startAt) {
      errors.push(issue(display, `guide has no ${start}/${end} block; run npm run ui-skill`, { rule: 'missing-guide', selector: guide.name }));
      continue;
    }
    const actualSection = guide.text.slice(startAt, endAt + end.length);
    const expected = rendered.guideSections.get(guide.file);
    if (actualSection !== expected) {
      errors.push(issue(display, 'generated API table is stale; run npm run ui-skill', { rule: 'stale-guide', selector: guide.name }));
    }
    for (const [label, pattern] of REQUIRED_GUIDE_SECTIONS) {
      if (!pattern.test(guide.body)) {
        errors.push(issue(display, `guide for '${guide.name}' is missing the ${label} section`, { rule: 'missing-guide-section', selector: guide.name, name: label }));
      }
    }
    guidesBySelector.set(guide.name, guide);
  }
  for (const selector of cfg.guides.selectors || []) {
    if (!guidesBySelector.has(selector)) {
      errors.push(issue(displayPath(rendered.indexPath), `shared component '${selector}' has no guide`, { rule: 'missing-guide', selector }));
    }
  }
  const skillDir = path.dirname(configPath);
  for (const slug of cfg.requiredBlocks || []) {
    const dir = path.join(skillDir, cfg.blocks.dir, slug);
    const blockFile = path.join(dir, cfg.blocks.file);
    if (!fs.existsSync(blockFile)) {
      errors.push(issue(displayPath(blockFile), `required block '${slug}' is missing`, { rule: 'missing-block', selector: slug }));
      continue;
    }
    const hasCode = fs.existsSync(dir) && fs.readdirSync(dir).some((name) => name.endsWith('.ts'));
    if (!hasCode) errors.push(issue(displayPath(blockFile), `required block '${slug}' has no TypeScript file`, { rule: 'missing-block', selector: slug }));
  }
  return { errors, issues: errors };
}

function formatIssue(entry) {
  return entry.line ? `${entry.file}:${entry.line}: ${entry.message}` : `${entry.file}: ${entry.message}`;
}

async function runCli(argv) {
  const paths = [];
  let rootDir = ROOT_DIR;
  let configPath = CONFIG_PATH;
  let skipWorkspace = false;
  let skipGenerated = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root') rootDir = path.resolve(argv[++i]);
    else if (argv[i] === '--config') configPath = path.resolve(argv[++i]);
    else if (argv[i] === '--no-workspace') skipWorkspace = true;
    else if (argv[i] === '--no-generated') skipGenerated = true;
    else paths.push(argv[i]);
  }
  const api = readApi();
  const learned = learnedNames(readConfig(configPath), rootDir);
  let issues = [];
  if (paths.length > 0) {
    issues = checkPaths(paths, { api, learned, rootDir });
  } else {
    if (!skipWorkspace) issues.push(...checkWorkspace({ api, learned, rootDir }));
    if (!skipGenerated) issues.push(...(await validateGenerated({ rootDir, configPath })).errors);
  }
  for (const entry of issues) console.error(formatIssue(entry));
  if (issues.length === 0) console.log(`harness-ui check passed: ${Object.keys(api).length} components known`);
  else console.error(`harness-ui check failed: ${issues.length} issue(s)`);
  return issues.length === 0 ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === __filename) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
