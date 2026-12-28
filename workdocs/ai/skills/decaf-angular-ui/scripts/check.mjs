#!/usr/bin/env node
/**
 * @module skills/decaf-angular-ui/scripts/check
 * @description Validates the `decaf-angular-ui` skill and checks templates, decorator tags and
 * README examples against the generated `api.json`.
 * @summary Two modes: with paths, reports unknown `ngx-decaf-*` tags, inputs and outputs (and
 * icon-only buttons without an accessible name); with no paths (or `--skill`), checks skill
 * coverage, front matter, generated artifacts, blocks, README coverage and eval prompts.
 * @memberOf module:skills/decaf-angular-ui
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import {
  DEFAULT_SKILL_DIR,
  REPO_ROOT,
  entryRoot,
  extractComponents,
  readBlocks,
  readGuides,
  renderSkill,
  splitFrontMatter,
} from '../../../bin/build-ui-skill.mjs';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_SCRIPT_SKILL_DIR = path.resolve(path.dirname(__filename), '..');

/** Block slugs the skill must ship. */
export const REQUIRED_BLOCKS = [
  'list-with-filters',
  'form-in-modal',
  'dashboard',
  'detail-with-tabs',
  'empty-and-loading-states',
  'confirm-destructive-action',
];

const SKILL_LINE_LIMIT = 120;
const GUIDELINES_TOPICS = [
  { label: 'heading order', pattern: /heading/i },
  { label: 'translated text', pattern: /translat|i18n/i },
  { label: 'contrast', pattern: /contrast/i },
  { label: 'focus', pattern: /\bfocus\b/i },
  { label: 'not colour alone', pattern: /colou?r/i },
  { label: 'control size tokens', pattern: /size token|control size|--dcf-control-height/i },
  { label: 'spacing', pattern: /spacing/i },
];

const PROJECTION_ATTRS = new Set([
  'artifact-actions',
  'graphFloatingControls',
  'menuFooter',
  'menuHeader',
  'offcanvasFooter',
  'offcanvasHeader',
]);

/**
 * What a component tag accepts besides its own inputs and outputs:
 * - anything Angular's DOM schema has on an unknown element (`id`, `title`, `hidden`, `innerHTML`...);
 * - `class`, `style`, `role`, `aria-*`, `data-*`, `attr.`/`class.`/`style.` and animation bindings;
 * - native DOM events (with key filters), global targets and projection attributes;
 * - directive attributes recognised by prefix: `ng*`, `cdk*`, `dcf*`, router and reactive forms.
 * It cannot know which directives a component imports, so a misspelled name with one of those
 * prefixes passes, and an application directive with another prefix is reported.
 */
const DIRECTIVE_NAME = /^(ng[A-Z]|cdk[A-Z]|dcf[A-Z]|router[A-Z]|form(Control|ControlName|Group|GroupName|ArrayName)$)/;
const ROUTER_EXTRAS = new Set(['queryParams', 'fragment', 'queryParamsHandling', 'state', 'replaceUrl', 'skipLocationChange']);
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

function collapse(value) {
  return String(value == null ? '' : value)
    .trim()
    .replace(/\s+/g, ' ');
}

function error(file, message, extra = {}) {
  return { file, line: extra.line || null, selector: extra.selector || null, message };
}

/**
 * Reads `api.json` from a skill folder.
 * @param {string} skillDir Skill folder.
 * @returns {Record<string, object>} API records keyed by selector.
 */
export function readApiJson(skillDir = DEFAULT_SCRIPT_SKILL_DIR) {
  const file = path.join(skillDir, 'api.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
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

function isDirectiveName(name) {
  return DIRECTIVE_NAME.test(name) || ROUTER_EXTRAS.has(name) || PROJECTION_ATTRS.has(name);
}

function isGlobalName(tag, name) {
  if (GLOBAL_ATTRS.has(name) || name.startsWith('aria-') || name.startsWith('data-') || name.startsWith('xmlns')) return true;
  return schema.hasProperty(tag, schema.getMappedPropName(name), []);
}

function checkElement(element, record, report) {
  const tag = element.name;
  const unknown = (kind, name) => report(element, `unknown ${kind} '${name}' on '${tag}'`, tag);
  for (const { name } of element.attributes) {
    if (name.startsWith('i18n') || record.inputs[name] || isDirectiveName(name) || isGlobalName(tag, name)) continue;
    unknown('input', name);
  }
  for (const binding of element.inputs) {
    const { name, type } = binding;
    if (type === BindingType.TwoWay) {
      if (isDirectiveName(name)) continue;
      if (!record.inputs[name] || !record.outputs[`${name}Change`]) unknown('model binding', name);
      continue;
    }
    // attr., class., style. and animation bindings are never component inputs.
    if (type !== BindingType.Property || name.startsWith('animate.') || name.startsWith('@')) continue;
    if (record.inputs[name] || isDirectiveName(name) || isGlobalName(tag, name)) continue;
    unknown('input', name);
  }
  for (const event of element.outputs) {
    // Two-way events are reported with their binding; animation events and `window:`-style targets are native.
    if (event.type !== ParsedEventType.Regular || event.target) continue;
    const name = event.name;
    if (record.outputs[name] || NATIVE_EVENTS.has(name.split('.')[0]) || isDirectiveName(name)) continue;
    unknown('output', name);
  }
}

/** Whether a node tree renders text or content other than icons, which names a button. */
function hasTextContent(nodes) {
  return nodes.some((node) => {
    if (node instanceof TmplAstText) return node.value.trim() !== '';
    if (node instanceof TmplAstElement) return node.name !== 'ngx-decaf-icon' && node.name !== 'img';
    return true; // interpolation, control flow and projected templates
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
    report(element, `icon-only 'ngx-decaf-button' has no ariaLabel`, element.name);
  }
}

/**
 * Scans HTML/template text, parsed by the Angular compiler, for unknown library tags, inputs and
 * outputs, and for an icon-only `ngx-decaf-button` without an accessible name. It checks names,
 * never values or types: `npm run check:ui-blocks` does that for the skill blocks and guides.
 * @param {string} source Template text.
 * @param {{file?: string, api: Record<string, object>, lineOffset?: number}} options Options.
 * @returns {Array<{file: string, line: number, selector: string|null, message: string}>} Errors found.
 */
export function scanHtml(source, { file = '<input>', api, lineOffset = 0, snippet = false } = {}) {
  const errors = [];
  const report = (node, message, selector = null) => {
    errors.push({ file, line: lineOffset + node.sourceSpan.start.line + 1, selector, message });
  };
  // Angular rejects a comment inside a start tag, which README snippets use to annotate inputs.
  const template = source.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  const parsed = parseTemplate(template, file, { preserveWhitespaces: true });
  for (const parseError of parsed.errors || []) {
    // Markdown snippets elide values (`[items]="..."`): their names are still checked.
    if (snippet && /Parser Error|Empty expressions/.test(parseError.msg)) continue;
    errors.push({
      file,
      line: lineOffset + parseError.span.start.line + 1,
      selector: null,
      message: `template does not parse: ${parseError.msg.split('\n')[0]}`,
    });
  }
  const visitor = new (class extends TmplAstRecursiveVisitor {
    visitElement(element) {
      const tag = element.name;
      if (api[tag]) {
        checkElement(element, api[tag], report);
        if (tag === 'ngx-decaf-button') checkIconButton(element, report);
      } else if (tag.startsWith('ngx-decaf-')) {
        report(element, `unknown tag '${tag}'`, tag);
      }
      super.visitElement(element);
    }
  })();
  tmplAstVisitAll(visitor, parsed.nodes);
  return errors;
}

/** Argument positions of the component tag and of its input properties, per decorator. */
const DECORATOR_TAGS = new Map([
  ['uielement', [0, 1]],
  ['uimodel', [0, 1]],
  ['uilistmodel', [0, 1]],
  ['uisteppedmodel', [0, 1]],
  ['uilayout', [0, 3]],
  ['uichild', [1, 2]],
]);

/** The source of a string literal between its quotes, with `${}` and escapes blanked, so lines keep their place. */
function literalSource(node, sourceFile) {
  const start = node.getStart(sourceFile) + 1;
  let text = sourceFile.text.slice(start, node.getEnd() - 1);
  for (const span of ts.isTemplateExpression(node) ? node.templateSpans : []) {
    // `${` ... `}`: from two characters before the expression to the closing brace that opens the literal part.
    const from = span.expression.getFullStart() - 2 - start;
    const to = span.literal.getStart(sourceFile) + 1 - start;
    text = text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, '_') + text.slice(to);
  }
  return text.replace(/\\(['"`])/g, '$1 ');
}

/**
 * Scans TypeScript source for decorator tags (`@uielement`, `@uichild`, ...), validating the tag
 * and its input properties, and for inline `template:` strings (components and stories).
 * @param {string} source TypeScript text.
 * @param {{file?: string, api: Record<string, object>, lineOffset?: number}} options Options.
 * @returns {Array<{file: string, line: number, selector: string|null, message: string}>} Errors found.
 */
export function scanTs(source, { file = '<input>', api, lineOffset = 0 } = {}) {
  const errors = [];
  const report = (line, message, selector = null) => {
    errors.push({ file, line: lineOffset + line, selector, message });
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
      if (tag.startsWith('ngx-decaf-')) report(lineOf(node) + 1, `unknown tag '${tag}'`, tag);
      return;
    }
    const propsArg = args[propsIndex];
    if (!propsArg || !ts.isObjectLiteralExpression(propsArg)) return;
    for (const property of propsArg.properties) {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) continue;
      if (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name)) continue;
      const key = property.name.text;
      if (!key.startsWith('_') && !record.inputs[key]) report(lineOf(node) + 1, `unknown input '${key}' on '${tag}'`, tag);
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
        errors.push(...scanHtml(template, { file, api, lineOffset: lineOffset + lineOf(node.initializer) }));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return errors;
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
 * @param {{file?: string, api: Record<string, object>}} options Options.
 * @returns {Array<{file: string, line: number, selector: string|null, message: string}>} Errors found.
 */
export function scanMarkdown(source, { file = '<input>', api } = {}) {
  const errors = [];
  for (const fence of scanFences(source, (lang) => HTML_FENCES.has(lang) || TS_FENCES.has(lang))) {
    const offset = fence.startLine - 1;
    if (HTML_FENCES.has(fence.lang)) {
      errors.push(...scanHtml(fence.content, { file, api, lineOffset: offset, snippet: true }));
    } else if (TS_FENCES.has(fence.lang)) {
      errors.push(...scanTs(fence.content, { file, api, lineOffset: offset }));
    }
  }
  return errors;
}

/**
 * Component selectors declared under `src`, with how many classes declare each. The library's own
 * templates also use components no entry point exports, and a selector declared twice
 * (`ngx-decaf-model-builder`) cannot be resolved by name, so neither is checked there.
 */
function declaredSelectors(rootDir) {
  const count = new Map();
  const srcDir = path.join(rootDir, 'src');
  if (!fs.existsSync(srcDir)) return count;
  for (const relative of fs.readdirSync(srcDir, { recursive: true })) {
    if (!String(relative).endsWith('.ts') || String(relative).endsWith('.spec.ts')) continue;
    const text = fs.readFileSync(path.join(srcDir, String(relative)), 'utf8');
    for (const [, selector] of text.matchAll(/^\s{0,4}selector:\s*['"]([\w-]+)['"]/gm)) {
      count.set(selector, (count.get(selector) || 0) + 1);
    }
  }
  return count;
}

/** The API as `src` sees it: unexported and ambiguous selectors accept any binding. */
function libraryApi(records, rootDir) {
  const open = { inputs: new Proxy({}, { get: () => true }), outputs: new Proxy({}, { get: () => true }) };
  const api = { ...records };
  for (const [selector, count] of declaredSelectors(rootDir)) {
    if (!api[selector] || count > 1) api[selector] = open;
  }
  return api;
}

/**
 * Scans a file or directory tree for template, decorator and README binding problems. Spec files
 * are skipped when a folder is scanned: they declare fake components on purpose.
 * @param {string[]} inputPaths Files or directories.
 * @param {{api?: Record<string, object>, rootDir?: string}} [options] Options.
 * @returns {Array<{file: string, line: number, selector: string|null, message: string}>} Errors found.
 */
export function checkPaths(inputPaths, { api, rootDir = process.cwd() } = {}) {
  const records = api || readApiJson(DEFAULT_SCRIPT_SKILL_DIR);
  const files = [];
  const srcDir = path.join(rootDir, 'src') + path.sep;
  let local;
  const collect = (target, nested = false) => {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(target, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        collect(path.join(target, entry.name), true);
      }
    } else if (stat.isFile() && !(nested && target.endsWith('.spec.ts'))) {
      files.push(target);
    }
  };
  for (const input of inputPaths) collect(path.resolve(rootDir, input));
  const errors = [];
  for (const file of files) {
    const ext = path.extname(file);
    const display = path.relative(rootDir, file).split(path.sep).join('/') || file;
    const text = fs.readFileSync(file, 'utf8');
    const known = file.startsWith(srcDir) ? (local ??= libraryApi(records, rootDir)) : records;
    if (ext === '.html') errors.push(...scanHtml(text, { file: display, api: known }));
    else if (ext === '.ts') errors.push(...scanTs(text, { file: display, api: known }));
    else if (ext === '.md') errors.push(...scanMarkdown(text, { file: display, api: known }));
  }
  return errors;
}

function listMarkdownFiles(dir, skip = new Set()) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const relative = path.relative(dir, full).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || skip.has(entry.name)) continue;
      result.push(...listMarkdownFiles(full, skip));
    } else if (entry.isFile() && entry.name === 'README.md') {
      result.push(full);
    }
  }
  return result;
}

function isInEntry(file, entry) {
  const root = entryRoot(entry);
  return file === root || file.startsWith(`${root}/`);
}

/**
 * Finds the README that documents a component: the nearest README walking up from the component
 * file, inside its entry point, that names the selector.
 * @param {string} rootDir Repository root.
 * @param {{file: string, selector: string, entry: string}} record Component record.
 * @returns {{readme: string|null, nearest: string|null}} Chosen README and nearest existing README.
 */
export function findComponentReadme(rootDir, record) {
  const root = entryRoot(record.entry);
  let dir = path.posix.dirname(record.file);
  let nearest = null;
  while (isInEntry(dir, record.entry)) {
    const candidate = path.posix.join(dir, 'README.md');
    if (fs.existsSync(path.join(rootDir, candidate))) {
      if (!nearest) nearest = candidate;
      const content = fs.readFileSync(path.join(rootDir, candidate), 'utf8');
      if (content.includes(record.selector)) return { readme: candidate, nearest };
    }
    if (dir === root) break;
    const parent = path.posix.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return { readme: null, nearest };
}

/** Lower case, no accents, single spaces: how a trigger is compared with a prompt. */
function fold(text) {
  return collapse(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function containsPhrase(text, phrase) {
  const escaped = fold(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped !== '' && new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(fold(text));
}

/**
 * Validates the eval prompts file against the counts of criterion 23.
 * @param {string} skillDir Absolute skill folder.
 * @param {string} indexText Expected INDEX.md text.
 * @param {Map<string, string[]>} [triggers] Triggers by expected value; a prompt may not contain one of its own.
 * @returns {Array<{file: string, line: number, selector: string|null, message: string}>} Errors found.
 */
export function validatePrompts(skillDir, indexText, triggers = new Map()) {
  const errors = [];
  const file = path.join(skillDir, 'evals/prompts.json');
  const display = path.relative(process.cwd(), file).split(path.sep).join('/');
  if (!fs.existsSync(file)) {
    return [error(display, 'evals/prompts.json is missing')];
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (parseError) {
    return [error(display, `evals/prompts.json is not valid JSON: ${parseError.message}`)];
  }
  const list = Array.isArray(data) ? data : Array.isArray(data.prompts) ? data.prompts : [];
  if (list.length < 60) errors.push(error(display, `prompts.json has ${list.length} prompts; at least 60 are required`));
  const pt = list.filter((item) => String(item.lang || '').toLowerCase() === 'pt').length;
  if (pt < 30) errors.push(error(display, `prompts.json has ${pt} Portuguese prompts; at least 30 are required`));
  const lookalike = list.filter((item) => item.lookalike === true).length;
  if (lookalike < 15) errors.push(error(display, `prompts.json has ${lookalike} look-alike prompts; at least 15 are required`));
  for (const item of list) {
    const expected = collapse(item.expected);
    if (!expected) {
      errors.push(error(display, `prompt '${item.id || item.prompt}' has no expected value`));
      continue;
    }
    const copied = (triggers.get(expected) || []).find((trigger) => containsPhrase(item.prompt || '', trigger));
    if (copied) {
      errors.push(error(display, `prompt '${item.id || item.prompt}' contains the trigger '${copied}' of '${expected}'`));
    }
    const inIndex =
      indexText.includes(`blocks/${expected}/block.md`) || indexText.includes(`\`${expected}\``);
    if (!inIndex) {
      errors.push(error(display, `prompt '${item.id || item.prompt}' expects '${expected}', which is not in INDEX.md`, { selector: expected }));
    }
  }
  return errors;
}

function readText(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function displayPath(rootDir, file) {
  return path.relative(rootDir, file).split(path.sep).join('/');
}

/**
 * Validates the whole skill folder, its generated artifacts, blocks, README coverage and bindings.
 * @param {{rootDir?: string, skillDir?: string, extracted?: Map<string, object>}} [options] Options.
 * @returns {{errors: Array<{file: string, line: number, selector: string|null, message: string}>, api: Map<string, object>, rendered: object}} Validation result.
 */
export function validateSkill({ rootDir = REPO_ROOT, skillDir = DEFAULT_SKILL_DIR, extracted } = {}) {
  const absoluteSkillDir = path.isAbsolute(skillDir) ? skillDir : path.resolve(rootDir, skillDir);
  const errors = [];
  const components = extracted || extractComponents(rootDir);
  const rendered = renderSkill({ rootDir, skillDir: absoluteSkillDir, extracted: components });
  const api = rendered.api;
  const displaySkill = (file) => displayPath(rootDir, file);

  // C7 - generated artifacts must not be stale; validation writes nothing.
  const apiFile = rendered.apiPath;
  const apiActual = readText(apiFile);
  if (apiActual === null) {
    errors.push(error(displaySkill(apiFile), 'api.json is missing; run npm run build:ui-skill'));
  } else if (apiActual !== rendered.apiText) {
    errors.push(error(displaySkill(apiFile), 'api.json is stale; run npm run build:ui-skill'));
  }
  const indexFile = rendered.indexPath;
  const indexActual = readText(indexFile);
  if (indexActual === null) {
    errors.push(error(displaySkill(indexFile), 'INDEX.md is missing; run npm run build:ui-skill'));
  } else if (indexActual !== rendered.indexText) {
    errors.push(error(displaySkill(indexFile), 'INDEX.md is stale; run npm run build:ui-skill'));
  }
  for (const guide of rendered.guides) {
    const expected = rendered.guideSections.get(guide.file);
    const start = guide.text.indexOf('<!-- api:start -->');
    const end = guide.text.indexOf('<!-- api:end -->');
    if (start === -1 || end === -1 || end < start) {
      errors.push(error(displaySkill(guide.file), 'guide has no api:start/api:end block; run npm run build:ui-skill'));
    } else {
      const actualSection = guide.text.slice(start, end + '<!-- api:end -->'.length);
      if (actualSection !== expected) {
        errors.push(error(displaySkill(guide.file), 'API section is stale; run npm run build:ui-skill'));
      }
    }
  }

  // C5 - every exported component appears in exactly one guide.
  const guidesBySelector = new Map();
  const metaBySelector = new Map();
  for (const guide of rendered.guides) {
    const display = displaySkill(guide.file);
    if (!Array.isArray(guide.frontMatter.components) || guide.frontMatter.components.length === 0) {
      errors.push(error(display, 'guide front matter has no components list'));
      continue;
    }
    for (const entry of guide.components) {
      if (!entry || typeof entry !== 'object' || !entry.selector) {
        errors.push(error(display, 'guide component entry has no selector'));
        continue;
      }
      const selector = String(entry.selector);
      if (!api.has(selector)) {
        // C6 - unknown selector in the guide.
        errors.push(error(display, `unknown selector '${selector}' in guide front matter`, { selector }));
        continue;
      }
      if (!guidesBySelector.has(selector)) guidesBySelector.set(selector, []);
      guidesBySelector.get(selector).push(guide);
      const previous = metaBySelector.get(selector);
      if (!previous) {
        metaBySelector.set(selector, { entry, guide });
      } else if (previous.guide === guide) {
        errors.push(error(display, `selector '${selector}' is listed twice in the same guide`, { selector }));
      }
      // C6 - notFor.use must name a known selector.
      if (Array.isArray(entry.notFor)) {
        for (const item of entry.notFor) {
          if (item && typeof item === 'object' && item.use != null) {
            const use = String(item.use);
            if (!api.has(use)) {
              errors.push(error(display, `unknown selector '${use}' in notFor.use of '${selector}'`, { selector: use }));
            } else if (api.get(use).internal) {
              errors.push(error(display, `internal component '${use}' offered in notFor.use of '${selector}'`, { selector: use }));
            }
          }
        }
      }
    }
  }
  for (const selector of api.keys()) {
    const inGuides = guidesBySelector.get(selector) || [];
    if (inGuides.length === 0) {
      errors.push(error(displaySkill(rendered.indexPath), `component '${selector}' is in no guide`, { selector }));
    } else if (inGuides.length > 1) {
      const files = inGuides.map((guide) => displaySkill(guide.file)).join(', ');
      errors.push(error(displaySkill(inGuides[0].file), `component '${selector}' is in ${inGuides.length} guides: ${files}`, { selector }));
    }
  }

  // C8 - non-internal guides need intent, two triggers, Example and Accessibility.
  for (const [selector, record] of api) {
    const meta = metaBySelector.get(selector);
    if (!meta) continue;
    if (record.internal) continue;
    const display = displaySkill(meta.guide.file);
    if (!collapse(meta.entry.intent)) {
      errors.push(error(display, `missing intent for '${selector}'`, { selector }));
    }
    const triggers = Array.isArray(meta.entry.triggers)
      ? meta.entry.triggers.map((item) => collapse(item)).filter(Boolean)
      : [];
    if (triggers.length < 2) {
      errors.push(error(display, `'${selector}' has fewer than 2 triggers (${triggers.length})`, { selector }));
    }
    if (!/^##\s+Example\s*$/m.test(meta.guide.body)) {
      errors.push(error(display, `guide for '${selector}' is missing the Example section`, { selector }));
    }
    if (!/^##\s+Accessibility\s*$/m.test(meta.guide.body)) {
      errors.push(error(display, `guide for '${selector}' is missing the Accessibility section`, { selector }));
    }
  }

  // C14 - a shared trigger requires mutual notFor declarations.
  const triggerOwners = new Map();
  for (const [selector, meta] of metaBySelector) {
    if (api.get(selector).internal) continue;
    const triggers = Array.isArray(meta.entry.triggers) ? meta.entry.triggers : [];
    for (const raw of triggers) {
      const key = collapse(raw).toLowerCase();
      if (!key) continue;
      if (!triggerOwners.has(key)) triggerOwners.set(key, new Set());
      triggerOwners.get(key).add(selector);
    }
  }
  const notForMap = new Map();
  for (const [selector, meta] of metaBySelector) {
    const set = new Set();
    if (Array.isArray(meta.entry.notFor)) {
      for (const item of meta.entry.notFor) {
        if (item && typeof item === 'object' && item.use != null) set.add(String(item.use));
      }
    }
    notForMap.set(selector, set);
  }
  for (const [trigger, owners] of triggerOwners) {
    if (owners.size < 2) continue;
    const list = [...owners].sort();
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (!notForMap.get(a)?.has(b) || !notForMap.get(b)?.has(a)) {
          errors.push(
            error(
              displaySkill(metaBySelector.get(a).guide.file),
              `trigger '${trigger}' is shared by '${a}' and '${b}' but they do not name each other in notFor`,
              { selector: a },
            ),
          );
        }
      }
    }
  }

  // C6 - block uses must name known selectors; C17 - six required blocks with metadata and code.
  const blocksByName = new Map(rendered.blocks.map((block) => [block.name, block]));
  for (const block of rendered.blocks) {
    const display = displaySkill(block.file);
    if (!block.frontMatter || typeof block.frontMatter !== 'object' || !block.frontMatter.block) {
      errors.push(error(display, `block '${block.name}' has no block.md front matter`));
      continue;
    }
    if (String(block.frontMatter.block) !== block.name) {
      errors.push(error(display, `block front matter name '${block.frontMatter.block}' does not match folder '${block.name}'`));
    }
    const uses = Array.isArray(block.frontMatter.uses) ? block.frontMatter.uses : [];
    if (uses.length === 0) errors.push(error(display, `block '${block.name}' has no uses list`));
    for (const use of uses) {
      const selector = String(use);
      if (!api.has(selector)) {
        errors.push(error(display, `unknown selector '${selector}' in uses of block '${block.name}'`, { selector }));
      }
    }
    if (!collapse(block.frontMatter.intent)) errors.push(error(display, `block '${block.name}' has no intent`));
    const triggers = Array.isArray(block.frontMatter.triggers) ? block.frontMatter.triggers.filter((item) => collapse(item)) : [];
    if (triggers.length < 2) errors.push(error(display, `block '${block.name}' has fewer than 2 triggers`));
  }
  for (const slug of REQUIRED_BLOCKS) {
    const block = blocksByName.get(slug);
    const dir = path.join(absoluteSkillDir, 'blocks', slug);
    if (!block) {
      errors.push(error(displaySkill(path.join(absoluteSkillDir, 'blocks')), `required block '${slug}' is missing`));
      continue;
    }
    const tsFiles = fs.existsSync(dir)
      ? fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      : [];
    if (tsFiles.length === 0) {
      errors.push(error(displaySkill(block.file), `block '${slug}' has no TypeScript file`));
    }
  }

  // C15 - SKILL.md size, name, block-first flow and hand-offs.
  const skillFile = path.join(absoluteSkillDir, 'SKILL.md');
  const skillText = readText(skillFile);
  const displaySkillMd = displaySkill(skillFile);
  if (skillText === null) {
    errors.push(error(displaySkillMd, 'SKILL.md is missing'));
  } else {
    const lines = skillText.split(/\r?\n/);
    if (lines.length > SKILL_LINE_LIMIT) {
      errors.push(error(displaySkillMd, `SKILL.md has ${lines.length} lines; the limit is ${SKILL_LINE_LIMIT}`));
    }
    const { frontMatter } = splitFrontMatter(skillText);
    if (frontMatter.name !== path.basename(absoluteSkillDir)) {
      errors.push(error(displaySkillMd, `SKILL.md name '${frontMatter.name || ''}' does not match folder '${path.basename(absoluteSkillDir)}'`));
    }
    const blocksIndex = skillText.indexOf('blocks/');
    const componentsIndex = skillText.indexOf('components/');
    if (!/block first/i.test(skillText) || blocksIndex === -1 || componentsIndex === -1 || blocksIndex > componentsIndex) {
      errors.push(error(displaySkillMd, 'SKILL.md must tell the agent to look for a block first (blocks/ before components/)'));
    }
    if (!skillText.includes('decaf-angular-component')) {
      errors.push(error(displaySkillMd, 'SKILL.md must hand library component creation/editing to decaf-angular-component'));
    }
    if (
      !/decaf-angular(?![-a-z])/.test(skillText) ||
      !/pages/i.test(skillText) ||
      !/models/i.test(skillText) ||
      !/forms/i.test(skillText) ||
      !/routes/i.test(skillText)
    ) {
      errors.push(error(displaySkillMd, 'SKILL.md must state that pages, models, forms and routes belong to decaf-angular'));
    }
  }

  // C16 - guidelines.md covers the seven topics.
  const guidelinesFile = path.join(absoluteSkillDir, 'guidelines.md');
  const guidelinesText = readText(guidelinesFile);
  if (guidelinesText === null) {
    errors.push(error(displaySkill(guidelinesFile), 'guidelines.md is missing'));
  } else {
    const headings = guidelinesText
      .split(/\r?\n/)
      .filter((line) => /^#{1,6}\s+/.test(line))
      .map((line) => line.replace(/^#{1,6}\s+/, ''));
    for (const topic of GUIDELINES_TOPICS) {
      if (!headings.some((heading) => topic.pattern.test(heading))) {
        errors.push(error(displaySkill(guidelinesFile), `guidelines.md has no section for ${topic.label}`));
      }
    }
  }

  // C20 - every exported component is documented by a README naming its selector.
  for (const [selector, record] of api) {
    const found = findComponentReadme(rootDir, record);
    if (!found.readme) {
      errors.push(
        error(
          record.file,
          found.nearest
            ? `README '${found.nearest}' names neither '${selector}' nor exists inside entry '${record.entry}'`
            : `component '${selector}' has no README in its folder or above it inside entry '${record.entry}'`,
          { selector },
        ),
      );
    }
  }

  // C21 - README examples bind only inputs and outputs the components have.
  const apiPlain = libraryApi(Object.fromEntries(api), rootDir);
  for (const readme of listMarkdownFiles(path.join(rootDir, 'src'), new Set(['app', 'assets']))) {
    const text = fs.readFileSync(readme, 'utf8');
    const display = displayPath(rootDir, readme);
    errors.push(...scanMarkdown(text, { file: display, api: apiPlain }));
  }

  // C23 - eval prompts counts and index coverage.
  const triggers = new Map();
  for (const [selector, meta] of metaBySelector) triggers.set(selector, [meta.entry.triggers || []].flat());
  for (const block of rendered.blocks) triggers.set(block.name, [block.frontMatter.triggers || []].flat());
  errors.push(...validatePrompts(absoluteSkillDir, rendered.indexText, triggers));

  // The harnesses list skills from workdocs/ai/skills, so the skill must be linked there.
  const skillsDir = path.join(rootDir, 'workdocs/ai/skills');
  const link = path.join(skillsDir, path.basename(absoluteSkillDir));
  if (fs.existsSync(skillsDir) && (!fs.existsSync(link) || fs.realpathSync(link) !== fs.realpathSync(absoluteSkillDir))) {
    errors.push(error(displayPath(rootDir, link), 'link to the skill folder is missing or points elsewhere'));
  }

  return { errors, api, rendered };
}

/**
 * Checks a recorded routing eval run (criterion 24).
 * @param {{rootDir?: string, skillDir?: string}} [options] Options.
 * @returns {{errors: Array<{file: string, message: string}>, score: number|null, total: number|null}} Result.
 */
export function validateEvalRun({ rootDir = REPO_ROOT, skillDir = DEFAULT_SKILL_DIR } = {}) {
  const absoluteSkillDir = path.isAbsolute(skillDir) ? skillDir : path.resolve(rootDir, skillDir);
  const errors = [];
  const promptsFile = path.join(absoluteSkillDir, 'evals/prompts.json');
  const runFile = path.join(absoluteSkillDir, 'evals/last-run.json');
  const display = (file) => displayPath(rootDir, file);
  if (!fs.existsSync(promptsFile)) return { errors: [{ file: display(promptsFile), message: 'evals/prompts.json is missing' }], score: null, total: null };
  if (!fs.existsSync(runFile)) return { errors: [{ file: display(runFile), message: 'evals/last-run.json is missing' }], score: null, total: null };
  let prompts;
  let run;
  try {
    prompts = JSON.parse(fs.readFileSync(promptsFile, 'utf8'));
  } catch (parseError) {
    return { errors: [{ file: display(promptsFile), message: `invalid JSON: ${parseError.message}` }], score: null, total: null };
  }
  try {
    run = JSON.parse(fs.readFileSync(runFile, 'utf8'));
  } catch (parseError) {
    return { errors: [{ file: display(runFile), message: `invalid JSON: ${parseError.message}` }], score: null, total: null };
  }
  const promptList = Array.isArray(prompts) ? prompts : prompts.prompts || [];
  const byId = new Map(promptList.map((item) => [String(item.id), item]));
  const answers = Array.isArray(run.answers) ? run.answers : [];
  if (answers.length !== 40) {
    errors.push({ file: display(runFile), message: `last-run.json has ${answers.length} answers; 40 are required` });
  }
  let matches = 0;
  const normalize = (value) => collapse(value).toLowerCase();
  for (const answer of answers) {
    const prompt = byId.get(String(answer.id));
    if (!prompt) {
      errors.push({ file: display(runFile), message: `answer '${answer.id}' has no matching prompt id` });
      continue;
    }
    if (normalize(answer.expected) !== normalize(prompt.expected)) {
      errors.push({ file: display(runFile), message: `answer '${answer.id}' expected value does not match prompts.json` });
    }
    const got = normalize(answer.answer);
    const expected = normalize(answer.expected);
    const cleanGot = got.replace(/^`|`$/g, '').trim();
    if (cleanGot === expected) matches += 1;
  }
  if (matches < 36) {
    errors.push({ file: display(runFile), message: `recorded run matches ${matches} of ${answers.length}; at least 36 are required` });
  }
  if (typeof run.matches === 'number' && run.matches !== matches) {
    errors.push({ file: display(runFile), message: `recorded matches (${run.matches}) do not match the computed score (${matches})` });
  }
  return { errors, score: matches, total: answers.length };
}

function formatError(entry) {
  return entry.line ? `${entry.file}:${entry.line}: ${entry.message}` : `${entry.file}: ${entry.message}`;
}

function runCli(argv) {
  let rootDir = REPO_ROOT;
  let skillDir = null;
  const paths = [];
  let evalRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') rootDir = path.resolve(argv[++i]);
    else if (arg === '--skill') skillDir = argv[++i];
    else if (arg === '--eval-run') evalRun = true;
    else paths.push(arg);
  }
  const resolvedSkill = skillDir || (paths.length === 0 ? DEFAULT_SKILL_DIR : null);
  if (evalRun) {
    const result = validateEvalRun({ rootDir, skillDir: resolvedSkill || DEFAULT_SKILL_DIR });
    for (const entry of result.errors) console.error(formatError(entry));
    if (result.errors.length === 0) console.log(`eval run: ${result.score}/${result.total} matches`);
    return result.errors.length === 0 ? 0 : 1;
  }
  if (paths.length > 0) {
    const api = resolvedSkill ? readApiJson(path.isAbsolute(resolvedSkill) ? resolvedSkill : path.resolve(rootDir, resolvedSkill)) : readApiJson(DEFAULT_SCRIPT_SKILL_DIR);
    const errors = checkPaths(paths, { api, rootDir });
    for (const entry of errors) console.error(formatError(entry));
    if (errors.length === 0) console.log(`checked ${paths.join(', ')}: no unknown tags, inputs or outputs`);
    return errors.length === 0 ? 0 : 1;
  }
  const result = validateSkill({ rootDir, skillDir: resolvedSkill });
  for (const entry of result.errors) console.error(formatError(entry));
  if (result.errors.length === 0) {
    console.log(`ui-skill check passed: ${result.api.size} components covered`);
  } else {
    console.error(`ui-skill check failed: ${result.errors.length} error(s)`);
  }
  return result.errors.length === 0 ? 0 : 1;
}

// realpath: the skill is also reached through the workdocs/ai/skills link.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === __filename) {
  process.exitCode = runCli(process.argv.slice(2));
}
