/**
 * Reads the server and plugin sources and lists every place that starts a process with an
 * environment not built by `childEnvironment()` / `isolatedEnvironment()`. The test holds the
 * accepted places, one entry by call; this file holds only the reading.
 *
 * A value that starts a process is followed inside its file: import, alias, `promisify`, default
 * parameter, destructuring, namespace. Each use of it is a call whose `env` is judged, or a
 * finding. What cannot be read is a finding, never a pass. What is out of reach is listed in
 * `child-environment.test.ts`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import * as ts from "typescript";

export const ROOT = resolve(__dirname, "../../..");
export const BUILDER_FILE = "src/backend/core/tools/childEnvironment.ts";

/** Modules whose functions start a process. */
const START_MODULES = new Set([
  "child_process",
  "node:child_process",
  "cluster",
  "node:cluster",
  "node-pty",
  "worker_threads",
  "node:worker_threads",
]);

/**
 * What `@decaf-ts/integrations` exports that starts a process, from its build: the files that load
 * `child_process` and the classes that use them. All of them spread `env` over `process.env`, or
 * take no `env`. `PtySessionService` is left out: each `.spawn(...)` of it is judged where it is called.
 */
const PACKAGED = new Set([
  "GitService",
  "LocalPtySession",
  "LocalSandboxProvider",
  "LspConnection",
  "LspStdioProvider",
  "McpClient",
  "McpManager",
  "ProcessManager",
  "RipgrepSearch",
  "ShellPtyBackend",
  "StdioTransport",
  "createCommandSpec",
  "createRipgrepSearch",
  "createShellPtyBackend",
  "createTransport",
  "defaultTransportFactory",
  "execWithLogging",
  "runManagedProcess",
]);

/** Without one of these a file has nothing the reading below looks for. */
const MAY_START = new RegExp(
  [...START_MODULES, ...PACKAGED, "\\bspawn", "createCommandJob", "\\brun\\(", "import\\(", "require\\(", "getBuiltinModule"].join("|")
);

const BUILDERS = new Set(["childEnvironment", "isolatedEnvironment"]);

/** One place that needs an accepted entry; `key` is what the entry repeats. */
export interface Finding {
  file: string;
  key: string;
  node: ts.Node;
}

export interface Sources {
  files: ts.SourceFile[];
  checker: ts.TypeChecker;
}

const OPTIONS: ts.CompilerOptions = {
  noLib: true,
  noResolve: true,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
};

/** Parses the given texts, by path relative to the root; no import is followed. */
export function readSources(texts: Readonly<Record<string, string>>): Sources {
  const parsed = new Map(
    Object.entries(texts).map(([file, text]) => [
      file,
      ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true),
    ])
  );
  const program = ts.createProgram([...parsed.keys()], OPTIONS, {
    fileExists: (file) => parsed.has(file),
    getCanonicalFileName: (file) => file,
    getCurrentDirectory: () => "",
    getDefaultLibFileName: () => "lib.d.ts",
    getNewLine: () => "\n",
    getSourceFile: (file) => parsed.get(file),
    readFile: (file) => parsed.get(file)?.text,
    useCaseSensitiveFileNames: () => true,
    writeFile: () => undefined,
  });
  return { files: [...parsed.values()], checker: program.getTypeChecker() };
}

/** Server and plugin sources: everything under `src/backend` and `plugins/*\/src`, without the screens. */
export function scannedTexts(): Record<string, string> {
  const texts: Record<string, string> = {};
  const visit = (folder: string): void => {
    for (const entry of readdirSync(join(ROOT, folder))) {
      const path = `${folder}/${entry}`;
      if (entry === "node_modules" || path === `${folder.split("/src")[0]}/src/ui`) continue;
      if (statSync(join(ROOT, path)).isDirectory()) visit(path);
      else if (/\.[cm]?[jt]s$/.test(entry) && !/\.d\.[cm]?ts$/.test(entry) && path !== BUILDER_FILE) {
        texts[path] = readFileSync(join(ROOT, path), "utf8");
      }
    }
  };
  visit("src/backend");
  for (const plugin of readdirSync(join(ROOT, "plugins"))) {
    if (existsSync(join(ROOT, "plugins", plugin, "src"))) visit(`plugins/${plugin}/src`);
  }
  return texts;
}

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

const textOf = (node: ts.Node): string => node.getText().replace(/\s+/g, " ");

/** Without parentheses, `as`, `satisfies`, `!` and `await`. */
function bare(node: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAwaitExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

/** The outermost expression that is only `node` inside parentheses, `as`, `!` or `await`. */
function wrapped(node: ts.Expression): ts.Expression {
  while (ts.isExpression(node.parent) && node.parent !== node && bare(node.parent) === bare(node)) {
    node = node.parent;
  }
  return node;
}

/** Both sides of `a ? b : c`, `a ?? b` and `a || b`; otherwise the expression itself. */
function branches(node: ts.Expression): ts.Expression[] {
  const inner = bare(node);
  if (ts.isConditionalExpression(inner)) {
    return [...branches(inner.whenTrue), ...branches(inner.whenFalse)];
  }
  if (
    ts.isBinaryExpression(inner) &&
    [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(
      inner.operatorToken.kind
    )
  ) {
    return [...branches(inner.left), ...branches(inner.right)];
  }
  return [inner];
}

function isConst(node: ts.VariableDeclaration): boolean {
  return (ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const) !== 0;
}

function whereIs(node: ts.Node): string {
  const names: string[] = [];
  for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
    if (ts.isConstructorDeclaration(at)) names.unshift("constructor");
    else if (
      (ts.isFunctionDeclaration(at) ||
        ts.isMethodDeclaration(at) ||
        ts.isClassDeclaration(at) ||
        ((ts.isVariableDeclaration(at) || ts.isPropertyAssignment(at)) &&
          at.initializer !== undefined &&
          ts.isFunctionLike(bare(at.initializer)))) &&
      at.name
    ) {
      names.unshift(textOf(at.name));
    }
  }
  return names.join(".") || "top level";
}

/** Every place of one file that starts a process with an environment not built by the builder. */
export function findingsOf(sf: ts.SourceFile, checker: ts.TypeChecker): Finding[] {
  if (!MAY_START.test(sf.text)) return [];
  const found: Finding[] = [];
  const starts = new Set<ts.Symbol>();
  const namespaces = new Set<ts.Symbol>();
  const report = (node: ts.Node, what: string): void => {
    found.push({ file: sf.fileName, key: `${whereIs(node)}: ${what}`, node });
  };
  const symbolOf = (node: ts.Node): ts.Symbol | undefined => {
    if (ts.isIdentifier(node) && ts.isShorthandPropertyAssignment(node.parent)) {
      return checker.getShorthandAssignmentValueSymbol(node.parent);
    }
    return checker.getSymbolAtLocation(node);
  };
  const declarationOf = (node: ts.Node): ts.Declaration | undefined => symbolOf(node)?.declarations?.[0];

  // --- What starts a process -------------------------------------------------------------------

  /** The text of a literal, or of a `const` that holds one. */
  const constantText = (node: ts.Expression): string | undefined => {
    const inner = bare(node);
    if (ts.isStringLiteralLike(inner)) return inner.text;
    const declared = ts.isIdentifier(inner) ? declarationOf(inner) : undefined;
    return declared && ts.isVariableDeclaration(declared) && isConst(declared) && declared.initializer
      ? constantText(declared.initializer)
      : undefined;
  };
  const isLoad = (node: ts.Node): node is ts.CallExpression =>
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require") ||
      (ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "getBuiltinModule"));
  const isStartNamespace = (node: ts.Expression): boolean => {
    const inner = bare(node);
    if (isLoad(inner)) {
      return inner.arguments.length > 0 && START_MODULES.has(constantText(inner.arguments[0]) ?? "");
    }
    const symbol = ts.isIdentifier(inner) ? symbolOf(inner) : undefined;
    return symbol !== undefined && namespaces.has(symbol);
  };
  const isPromisify = (node: ts.Expression): node is ts.CallExpression =>
    ts.isCallExpression(node) && /(^|\.)promisify$/.test(textOf(node.expression));
  const isStart = (node: ts.Expression): boolean =>
    branches(node).some((inner) => {
      if (isPromisify(inner)) return inner.arguments.some(isStart);
      if (ts.isPropertyAccessExpression(inner)) {
        if (isStartNamespace(inner.expression) || PACKAGED.has(inner.name.text)) return true;
      }
      const symbol =
        ts.isIdentifier(inner) || ts.isPropertyAccessExpression(inner)
          ? symbolOf(ts.isIdentifier(inner) ? inner : inner.name)
          : undefined;
      return symbol !== undefined && starts.has(symbol);
    });

  const add = (set: Set<ts.Symbol>, symbols: ReadonlyArray<ts.Symbol | undefined>): boolean => {
    const before = set.size;
    for (const symbol of symbols) if (symbol) set.add(symbol);
    return set.size > before;
  };

  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const from = statement.moduleSpecifier;
    if (!from || !ts.isStringLiteral(from)) continue;
    const every = START_MODULES.has(from.text);
    const startsProcess = (name: string): boolean =>
      every || (from.text.startsWith("@decaf-ts/integrations") && PACKAGED.has(name));
    if (ts.isExportDeclaration(statement)) {
      const names =
        statement.exportClause && ts.isNamedExports(statement.exportClause)
          ? statement.exportClause.elements
              .filter((element) => !element.isTypeOnly)
              .map((element) => (element.propertyName ?? element.name).text)
          : ["*"];
      const direct = names.filter(startsProcess);
      if (!statement.isTypeOnly && direct.length) report(statement, `exports ${direct.join(", ")}`);
      continue;
    }
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    if (clause.name && every) add(namespaces, [symbolOf(clause.name)]);
    if (!clause.namedBindings) continue;
    if (ts.isNamespaceImport(clause.namedBindings)) {
      if (every) add(namespaces, [symbolOf(clause.namedBindings.name)]);
      continue;
    }
    for (const element of clause.namedBindings.elements) {
      const name = (element.propertyName ?? element.name).text;
      if (element.isTypeOnly || !startsProcess(name)) continue;
      add(every && name === "default" ? namespaces : starts, [symbolOf(element.name)]);
    }
  }

  /** The names a declaration gives to its initializer, when the initializer starts a process. */
  const bind = (node: ts.Node): boolean => {
    if (
      !(ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isPropertyDeclaration(node)) ||
      !node.initializer
    ) {
      return false;
    }
    if (ts.isObjectBindingPattern(node.name)) {
      const all = isStartNamespace(node.initializer);
      return add(
        starts,
        node.name.elements
          .filter((element) => all || PACKAGED.has(textOf(element.propertyName ?? element.name)))
          .map((element) => symbolOf(element.name))
      );
    }
    const symbols =
      ts.isParameter(node) && ts.isIdentifier(node.name) && ts.isParameterPropertyDeclaration(node, node.parent)
        ? checker.getSymbolsOfParameterPropertyDeclaration(node, node.name.text)
        : [symbolOf(node.name)];
    if (isStartNamespace(node.initializer)) return add(namespaces, symbols);
    return isStart(node.initializer) && add(starts, symbols);
  };
  for (let changed = true; changed; ) {
    changed = false;
    walk(sf, (node) => {
      if (bind(node)) changed = true;
    });
  }

  // --- What an environment is made of ----------------------------------------------------------

  /** Whether an expression carries the whole `process.env`; one variable read by name does not. */
  const carriesServer = (node: ts.Node, seen = new Set<ts.Node>()): boolean => {
    if (seen.has(node)) return false;
    seen.add(node);
    if (ts.isTypeNode(node)) return false;
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const read = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : constantText(node.argumentExpression);
      if (/(^|\.)process$/.test(textOf(node.expression))) return read === "env" || read === undefined;
      if (/(^|\.)process(\.|\?\.)env$/.test(textOf(node.expression)) && read !== undefined) return false;
      const field = ts.isPropertyAccessExpression(node) ? declarationOf(node.name) : undefined;
      if (field && ts.isPropertyDeclaration(field) && field.initializer) {
        return carriesServer(field.initializer, seen);
      }
    }
    if (ts.isCallExpression(node)) {
      // What the builder takes from `source` it filters; only its explicit entries pass whole.
      if (isBuilder(node.expression)) {
        return node.arguments[0] !== undefined && carriesServer(node.arguments[0], seen);
      }
      const callee = bare(node.expression);
      const called = declarationOf(ts.isPropertyAccessExpression(callee) ? callee.name : callee);
      const body = called && functionOf(called)?.body;
      if (body && returnsOf(body).some((part) => carriesServer(part, seen))) return true;
    }
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false;
      if (ts.isPropertyAssignment(parent) && parent.name === node) return false;
      if (node.text === "process") return true;
      const declared = declarationOf(node);
      if (declared && ts.isImportSpecifier(declared)) {
        const from = declared.parent.parent.parent.moduleSpecifier;
        return ts.isStringLiteral(from) && /^(node:)?process$/.test(from.text);
      }
      if (declared && (ts.isImportClause(declared) || ts.isNamespaceImport(declared))) {
        const statement = ts.isImportClause(declared)
          ? declared.parent
          : declared.parent.parent;
        return (
          ts.isImportDeclaration(statement) &&
          ts.isStringLiteral(statement.moduleSpecifier) &&
          /^(node:)?process$/.test(statement.moduleSpecifier.text)
        );
      }
      let owner: ts.Node | undefined = declared;
      while (owner && (ts.isBindingElement(owner) || ts.isBindingName(owner))) owner = owner.parent;
      if (owner && ts.isVariableDeclaration(owner)) {
        const loop = owner.parent.parent;
        if (owner.initializer) return carriesServer(owner.initializer, seen);
        if (ts.isForOfStatement(loop)) return carriesServer(loop.expression, seen);
      }
      if (owner && ts.isParameter(owner)) {
        return (
          (owner.initializer !== undefined && carriesServer(owner.initializer, seen)) ||
          (argumentsFor(owner) ?? []).some((part) => carriesServer(part, seen))
        );
      }
      return false;
    }
    let carries = false;
    ts.forEachChild(node, (child) => {
      if (!carries) carries = carriesServer(child, seen);
    });
    return carries;
  };

  /** Whether a named object got, after it was made, a value that `matters`. */
  const filledLater = (symbol: ts.Symbol, matters: (value: ts.Expression, name?: string) => boolean): boolean => {
    let filled = false;
    walk(sf, (node) => {
      if (filled || !ts.isIdentifier(node) || symbolOf(node) !== symbol) return;
      const parent = node.parent;
      if (
        (ts.isElementAccessExpression(parent) || ts.isPropertyAccessExpression(parent)) &&
        parent.expression === node &&
        ts.isBinaryExpression(parent.parent) &&
        parent.parent.left === parent
      ) {
        filled = matters(
          parent.parent.right,
          ts.isPropertyAccessExpression(parent) ? parent.name.text : undefined
        );
      } else if (ts.isCallExpression(parent) && parent.arguments[0] === node) {
        filled = parent.arguments.slice(1).some((part) => matters(part));
      }
    });
    return filled;
  };

  const isBuilder = (callee: ts.Expression): string | undefined => {
    const inner = bare(callee);
    if (ts.isPropertyAccessExpression(inner)) {
      return BUILDERS.has(inner.name.text) ? inner.name.text : undefined;
    }
    if (!ts.isIdentifier(inner)) return undefined;
    const declared = declarationOf(inner);
    if (declared && ts.isImportSpecifier(declared)) {
      const from = declared.parent.parent.parent.moduleSpecifier;
      const name = (declared.propertyName ?? declared.name).text;
      return BUILDERS.has(name) && ts.isStringLiteral(from) && from.text.endsWith("/childEnvironment")
        ? name
        : undefined;
    }
    return declared && ts.isVariableDeclaration(declared) && isConst(declared) && declared.initializer
      ? isBuilder(declared.initializer)
      : undefined;
  };

  /**
   * The parts of an `env` value that are not built by the builder, as text. `spreads` is a runner
   * that spreads what it gets over `process.env`: only `isolatedEnvironment()` closes it.
   */
  const unbuilt = (
    value: ts.Expression,
    spreads: boolean,
    seen = new Set<ts.Node>(),
    /** What the call being read gives to the parameters of the function it calls. */
    given = new Map<ts.Node, ts.Expression>()
  ): string[] =>
    branches(value).flatMap((node): string[] => {
      const bad = [textOf(node)];
      if (seen.has(node)) return bad;
      seen.add(node);
      if (ts.isCallExpression(node)) {
        const name = isBuilder(node.expression);
        if (name) {
          const [overrides, options] = node.arguments;
          const inputs =
            options && ts.isObjectLiteralExpression(options)
              ? options.properties.filter((property) => property.name?.getText() !== "source")
              : options
                ? [options]
                : [];
          if ([...(overrides ? [overrides] : []), ...inputs].some((input) => carriesServer(input))) return bad;
          return spreads && name !== "isolatedEnvironment" ? bad : [];
        }
        const callee = bare(node.expression);
        const declared = declarationOf(ts.isPropertyAccessExpression(callee) ? callee.name : callee);
        const made = declared && functionOf(declared);
        // A helper that gets the server environment may copy it in ways not followed here.
        if (!made?.body || spreads || node.arguments.some((part) => carriesServer(part))) return bad;
        const inside = new Map(given);
        made.parameters.forEach((parameter, index) => {
          const argument = node.arguments[index];
          if (argument && !ts.isSpreadElement(argument)) inside.set(parameter, argument);
        });
        const returned = returnsOf(made.body);
        return returned.length
          ? returned.flatMap((part) => unbuilt(part, spreads, seen, inside))
          : bad;
      }
      if (ts.isObjectLiteralExpression(node)) {
        if (spreads) return bad;
        return node.properties.flatMap((property) => {
          if (ts.isSpreadAssignment(property)) return unbuilt(property.expression, spreads, seen, given);
          return carriesServer(property) ? [textOf(property)] : [];
        });
      }
      if (!ts.isIdentifier(node)) return bad;
      const symbol = symbolOf(node);
      const declared = symbol?.declarations?.[0];
      if (!symbol || !declared) return bad;
      if (ts.isVariableDeclaration(declared) && isConst(declared) && declared.initializer) {
        return filledLater(symbol, (part) => carriesServer(part))
          ? [`${node.text}, filled from process.env`]
          : unbuilt(declared.initializer, spreads, seen, given);
      }
      if (!ts.isParameter(declared)) return bad;
      const argument = given.get(declared);
      const all = argument ? [argument] : argumentsFor(declared);
      return all ? all.flatMap((part) => unbuilt(part, spreads, seen)) : bad;
    });

  const functionOf = (declared: ts.Node): ts.FunctionLikeDeclaration | undefined => {
    if (ts.isFunctionDeclaration(declared) || ts.isMethodDeclaration(declared)) return declared;
    const made =
      ts.isVariableDeclaration(declared) && isConst(declared) && declared.initializer
        ? bare(declared.initializer)
        : undefined;
    return made && (ts.isArrowFunction(made) || ts.isFunctionExpression(made)) ? made : undefined;
  };
  const returnsOf = (body: ts.ConciseBody): ts.Expression[] => {
    if (!ts.isBlock(body)) return [body];
    const returned: ts.Expression[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isReturnStatement(node) && node.expression) returned.push(node.expression);
      if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit);
    };
    ts.forEachChild(body, visit);
    return returned;
  };
  /** What every call gives to a parameter, when the function cannot be called from another file. */
  const argumentsFor = (parameter: ts.ParameterDeclaration): ts.Expression[] | undefined => {
    const owner = parameter.parent;
    if (!ts.isFunctionDeclaration(owner) || !owner.name) return undefined;
    if ([...ownExports(sf).values()].includes(owner.name.text)) return undefined;
    const symbol = symbolOf(owner.name);
    const index = owner.parameters.indexOf(parameter);
    const given: ts.Expression[] = [];
    let closed = true;
    walk(sf, (node) => {
      if (!ts.isIdentifier(node) || node === owner.name || symbolOf(node) !== symbol) return;
      const call = node.parent;
      const argument = ts.isCallExpression(call) && call.expression === node ? call.arguments[index] : undefined;
      if (argument && !ts.isSpreadElement(argument)) given.push(argument);
      else closed = false;
    });
    return closed && given.length ? given : undefined;
  };

  // --- The calls -------------------------------------------------------------------------------

  /**
   * The object literals an argument may be, or `undefined` when it cannot be read. `asMade` also
   * gives those that change later: enough to know what the call is, not to judge its `env`.
   */
  const literalsOf = (node: ts.Expression, asMade = false): ts.ObjectLiteralExpression[] | undefined => {
    const all: ts.ObjectLiteralExpression[] = [];
    for (const inner of branches(node)) {
      const declared = ts.isIdentifier(inner) ? declarationOf(inner) : undefined;
      if (ts.isObjectLiteralExpression(inner)) all.push(inner);
      else if (declared && ts.isVariableDeclaration(declared) && isConst(declared) && declared.initializer) {
        const made = literalsOf(declared.initializer, asMade);
        const symbol = symbolOf(inner);
        // Options whose `env` may change after they are made are not read.
        const changes = (_value: ts.Expression, name = "env"): boolean => name === "env";
        if (!made || !symbol || (!asMade && filledLater(symbol, changes))) return undefined;
        all.push(...made);
      } else return undefined;
    }
    return all;
  };
  /** The `env` of an options object: its value, `none`, or why it cannot be read. */
  const envOf = (options: ts.ObjectLiteralExpression): ts.Expression | string => {
    let env: ts.Expression | string = "none";
    for (const property of options.properties) {
      if (ts.isSpreadAssignment(property)) {
        const spread = literalsOf(property.expression);
        if (!spread) {
          // Options of the caller before our own `env` do not matter: ours is the last word.
          env = `of ${textOf(property.expression)}`;
          continue;
        }
        for (const part of spread) {
          const inner = envOf(part);
          if (inner !== "none") env = `of ${textOf(property.expression)}`;
        }
      } else if (property.name && /^["'`]?env["'`]?$/.test(property.name.getText())) {
        if (ts.isPropertyAssignment(property)) env = property.initializer;
        else if (ts.isShorthandPropertyAssignment(property)) env = property.name;
        else env = textOf(property);
      } else if (property.name && ts.isComputedPropertyName(property.name)) {
        env = `of ${textOf(property)}`;
      }
    }
    return env;
  };
  const judge = (call: ts.CallExpression | ts.NewExpression, spreads: boolean): void => {
    const args = [...(call.arguments ?? [])];
    const first = args[0] ? textOf(args[0]) : "";
    const program = args[0] && !ts.isObjectLiteralExpression(args[0]) ? first : "";
    const callee = textOf(bare(call.expression as ts.Expression));
    const label = `${ts.isNewExpression(call) ? "new " : ""}${callee}(${program})`;
    // The argument that carries `env` in one of its branches must carry it in all of them.
    const given = args
      .map((argument) => literalsOf(argument)?.map(envOf) ?? [])
      .find((read) => read.some((env) => env !== "none"));
    const bad = given?.flatMap((env) => (typeof env === "string" ? [env] : unbuilt(env, spreads)));
    if (!bad) report(call, `${label} env not given`);
    else if (bad.length) report(call, `${label} env ${bad.join(" | ")}`);
  };

  const isPackaged = (node: ts.Expression): boolean => {
    const inner = bare(node);
    if (ts.isPropertyAccessExpression(inner)) return PACKAGED.has(inner.name.text);
    const declared = ts.isIdentifier(inner) ? declarationOf(inner) : undefined;
    if (!declared) return false;
    if (ts.isImportSpecifier(declared) || ts.isBindingElement(declared)) {
      return PACKAGED.has(textOf(declared.propertyName ?? declared.name));
    }
    return ts.isVariableDeclaration(declared) && !!declared.initializer && isPackaged(declared.initializer);
  };

  /** One use of a value that starts a process. */
  const use = (node: ts.Expression): void => {
    const outer = wrapped(node);
    const parent = outer.parent;
    if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.expression === outer) {
      judge(parent, isPackaged(node));
      return;
    }
    if (ts.isTypeOfExpression(parent)) return;
    if (ts.isCallExpression(parent) && isPromisify(parent)) return use(parent);
    if (
      (ts.isConditionalExpression(parent) && parent.condition !== outer) ||
      (ts.isBinaryExpression(parent) && branches(parent).some((branch) => branch === bare(outer)))
    ) {
      return use(parent);
    }
    const named =
      (ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isPropertyDeclaration(parent)) &&
      parent.initializer === outer;
    // A name for it is followed: each use of that name comes here too.
    if (named) return;
    report(node, `hands on ${textOf(node)}`);
  };

  walk(sf, (node) => {
    if (ts.isStringLiteralLike(node) && START_MODULES.has(node.text)) {
      const at = node.parent;
      const handled =
        ts.isImportDeclaration(at) || ts.isExportDeclaration(at) || ts.isLiteralTypeNode(at) ||
        ts.isModuleDeclaration(at) || isLoad(at);
      if (!handled) report(node, `names the module ${node.text}`);
    }
    if (isLoad(node)) {
      const specifier = node.arguments[0] && constantText(node.arguments[0]);
      if (specifier === undefined) {
        report(node, `loads a module by a name not readable here: ${textOf(node)}`);
      } else if (START_MODULES.has(specifier)) {
        const outer = wrapped(node);
        const at = outer.parent;
        const read =
          (ts.isVariableDeclaration(at) && at.initializer === outer) ||
          (ts.isPropertyAccessExpression(at) && at.expression === outer);
        if (!read) report(node, `hands on ${textOf(node)}`);
        else if (ts.isPropertyAccessExpression(at)) use(at);
      }
      return;
    }
    if (ts.isPropertyAccessExpression(node)) {
      const symbol = symbolOf(node.name);
      if (
        PACKAGED.has(node.name.text) ||
        (symbol && starts.has(symbol)) ||
        (ts.isIdentifier(node.expression) && isStartNamespace(node.expression))
      ) {
        use(node);
        return;
      }
      const call = node.parent;
      if (!ts.isCallExpression(call) || call.expression !== node) return;
      const name = node.name.text;
      const startsArgv =
        name === "run" &&
        (/(^|\.)subprocess$/.test(textOf(node.expression)) || call.arguments.some((argument) =>
          literalsOf(argument, true)?.some((options) =>
            options.properties.some((property) => property.name?.getText() === "argv")
          )
        ));
      // `run` belongs to the packaged process manager, which spreads; the PTY services do not.
      if (["spawn", "spawnSync", "createCommandJob"].includes(name)) judge(call, false);
      else if (startsArgv) judge(call, true);
      return;
    }
    if (!ts.isIdentifier(node)) return;
    const symbol = symbolOf(node);
    if (!symbol) return;
    const at = node.parent;
    const declares =
      symbol.declarations?.some((declared) => (declared as ts.NamedDeclaration).name === node) ||
      ts.isImportSpecifier(at) ||
      ts.isImportClause(at) ||
      ts.isNamespaceImport(at) ||
      ts.isTypeQueryNode(at) ||
      ts.isTypeReferenceNode(at) ||
      ts.isQualifiedName(at) ||
      (ts.isBindingElement(at) && at.propertyName === node) ||
      (ts.isPropertyAccessExpression(at) && at.name === node);
    if (declares && !ts.isShorthandPropertyAssignment(at)) return;
    if (starts.has(symbol)) use(node);
    else if (namespaces.has(symbol)) {
      const member = ts.isPropertyAccessExpression(at) && at.expression === node;
      const destructured =
        ts.isVariableDeclaration(at) && at.initializer === node;
      if (!member && !destructured) report(node, `hands on ${node.text}`);
    }
  });
  // Two equal calls in one function are two places.
  const times = new Map<string, number>();
  return found.map((finding) => {
    const count = (times.get(finding.key) ?? 0) + 1;
    times.set(finding.key, count);
    return count === 1 ? finding : { ...finding, key: `${finding.key} (${count})` };
  });
}

/** The names a file exports from its own code, with the name each has inside. */
function ownExports(sf: ts.SourceFile): Map<string, string> {
  const names = new Map<string, string>();
  for (const statement of sf.statements) {
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && !statement.isTypeOnly) {
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const { name, propertyName } of statement.exportClause.elements) {
          names.set(name.text, (propertyName ?? name).text);
        }
      }
    } else if (ts.isExportAssignment(statement)) names.set("default", textOf(statement.expression));
    else if (
      ts.canHaveModifiers(statement) &&
      ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      const isDefault = ts
        .getModifiers(statement)
        ?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword);
      for (const name of declaredNames(statement)) names.set(isDefault ? "default" : name, name);
    }
  }
  return names;
}

function declaredNames(statement: ts.Statement): string[] {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.map((declared) => textOf(declared.name));
  }
  return (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name
    ? [statement.name.text]
    : [];
}

/**
 * The exported names of a file that reach one of its findings: a function or class that starts a
 * process for whoever calls it.
 */
export function startingExports(sf: ts.SourceFile, findings: readonly Finding[]): Set<string> {
  const hot = new Set<string>();
  for (let size = -1; size !== hot.size; ) {
    size = hot.size;
    for (const statement of sf.statements) {
      let reaches = findings.some(
        ({ node }) => node.pos >= statement.pos && node.end <= statement.end
      );
      walk(statement, (node) => {
        if (ts.isIdentifier(node) && hot.has(node.text)) reaches = true;
      });
      if (reaches) declaredNames(statement).forEach((name) => hot.add(name));
    }
  }
  return new Set([...ownExports(sf)].filter(([, inside]) => hot.has(inside)).map(([name]) => name));
}

/** Who uses each name of `starting` (file to names) by value, through relative imports and barrels. */
export function usersOf(
  files: readonly ts.SourceFile[],
  starting: ReadonlyMap<string, ReadonlySet<string>>
): Map<string, Set<string>> {
  const byName = new Map(files.map((sf) => [sf.fileName, sf]));
  const target = (from: string, specifier: string): ts.SourceFile | undefined => {
    if (!specifier.startsWith(".")) return undefined;
    const path = join(dirname(from), specifier).replace(/\.[cm]?js$/, "");
    return byName.get(`${path}.ts`) ?? byName.get(`${path}/index.ts`) ?? byName.get(path);
  };
  /** `file#name` of every starting export behind a name of a module; `*` is all of them. */
  const origins = (sf: ts.SourceFile, name: string, seen = new Set<string>()): string[] => {
    if (seen.has(`${sf.fileName}#${name}`)) return [];
    seen.add(`${sf.fileName}#${name}`);
    const own = [...(starting.get(sf.fileName) ?? [])]
      .filter((one) => name === "*" || one === name)
      .map((one) => `${sf.fileName}#${one}`);
    const passed = sf.statements.flatMap((statement) => {
      if (!ts.isExportDeclaration(statement) || statement.isTypeOnly || !statement.moduleSpecifier) return [];
      const next = target(sf.fileName, (statement.moduleSpecifier as ts.StringLiteral).text);
      if (!next) return [];
      const clause = statement.exportClause;
      if (!clause) return origins(next, name, seen);
      if (ts.isNamespaceExport(clause)) return name === "*" || clause.name.text === name ? origins(next, "*", seen) : [];
      return clause.elements
        .filter((element) => !element.isTypeOnly && (name === "*" || element.name.text === name))
        .flatMap((element) => origins(next, (element.propertyName ?? element.name).text, seen));
    });
    return [...own, ...passed];
  };
  const reaches = (sf: ts.SourceFile, specifier: ts.Expression, name: string): boolean => {
    const from = ts.isStringLiteralLike(specifier) ? target(sf.fileName, specifier.text) : undefined;
    return from !== undefined && origins(from, name).length > 0;
  };
  const users = new Map<string, Set<string>>();
  const use = (sf: ts.SourceFile, specifier: ts.Expression, names: readonly string[]): void => {
    const from = ts.isStringLiteralLike(specifier) ? target(sf.fileName, specifier.text) : undefined;
    if (!from) return;
    for (const origin of names.flatMap((name) => origins(from, name))) {
      users.set(origin, (users.get(origin) ?? new Set()).add(sf.fileName));
    }
  };
  for (const sf of files) {
    walk(sf, (node) => {
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (!clause || clause.isTypeOnly) return;
        const bindings = clause.namedBindings;
        const names = clause.name ? ["default"] : [];
        if (bindings && ts.isNamespaceImport(bindings)) names.push("*");
        else if (bindings) {
          for (const element of bindings.elements) {
            // A name used only as a type starts nothing; `emitDecoratorMetadata` types do not either.
            const local = element.name.text;
            const name = (element.propertyName ?? element.name).text;
            if (!element.isTypeOnly && reaches(sf, node.moduleSpecifier, name) && usedByValue(sf, local)) {
              names.push(name);
            }
          }
        }
        use(sf, node.moduleSpecifier, names);
      } else if (
        ts.isCallExpression(node) &&
        node.arguments[0] &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword || textOf(node.expression) === "require")
      ) {
        use(sf, node.arguments[0], ["*"]);
      }
    });
  }
  return users;
}

function usedByValue(sf: ts.SourceFile, name: string): boolean {
  let used = false;
  const visit = (node: ts.Node): void => {
    if (used || ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    // `void Service;` only keeps an import for its decorator.
    if (ts.isVoidExpression(node)) return;
    if (ts.isIdentifier(node) && node.text === name) {
      const parent = node.parent;
      used = !(ts.isPropertyAccessExpression(parent) && parent.name === node);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return used;
}
