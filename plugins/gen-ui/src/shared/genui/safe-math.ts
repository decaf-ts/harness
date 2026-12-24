/**
 * SafeMath 为 GenUI plot 和 Computed 提供受限数学表达式解析。
 *
 * 表达式使用白名单函数与常量，不调用 eval 或 new Function。strict 模式拒绝未声明名称，但允许内置常量；plot 模式允许单字母隐式参数。对象属性访问和未允许的函数调用始终会被拒绝。
 *
 * 支持的语法：
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/' | '%') unary)*
 *   unary   := ('-' | '+') unary | power
 *   power   := atom ('^' atom)?
 *   atom    := number | variable | constant | func '(' expr ')' | '(' expr ')'
 *   constant: 'pi' | 'e' | 'tau'
 *   func    : sin cos tan asin acos atan sqrt cbrt exp log ln abs floor ceil round min max pow
 */

/**
 * @description SafeMath options for compiling a GenUI expression
 * @summary `strict` mode (the default) binds declared fields and built-in
 * constants; plot mode allows implicit single-letter parameters and `x`.
 * Object property access and disallowed calls are always rejected.
 * @typedef {Object} SafeMathOptions
 * @property {Record<string, number>} [vars] Field values.
 * @property {boolean} [allowImplicitVariables] Plot mode with implicit `x`.
 * @property {boolean} [allowUnboundVariables] Treat unresolved names as `NaN`.
 * @memberOf module:harness-genui
 */
export interface SafeMathOptions {
  /** 字段值；strict 模式还允许使用未被字段覆盖的内置常量。 */
  vars?: Record<string, number>
  /** 关闭 plot 使用的单字母隐式参数。 */
  allowImplicitVariables?: boolean
  /** 面板上下文确定前解析追加项引用；未绑定的值按 NaN 处理，不提供运行时备用值。 */
  allowUnboundVariables?: boolean
}

/**
 * @description Compiled SafeMath program
 * @typedef {Object} SafeMathProgram
 * @property {function(number): number} evaluate Compiled evaluator; plot mode
 * uses the passed `x` as the sample value.
 * @property {string[]} variables Declared field names referenced by the program.
 * @memberOf module:harness-genui
 */
export interface SafeMathProgram {
  /** 计算编译后的表达式；plot 模式使用传入的 x 作为采样值。 */
  evaluate: (x: number) => number
  /** 表达式引用的已声明字段名称；strict 模式下同名字段可以覆盖内置常量。 */
  variables: string[]
}

/**
 * @description Hard limits enforced by the SafeMath parser
 * @constant
 * @type {{maxExpressionLength: number, maxDepth: number}}
 * @memberOf module:harness-genui
 */
export const SAFE_MATH_LIMITS = {
  maxExpressionLength: 512,
  maxDepth: 32,
} as const

/**
 * @description Parse a decimal input string
 * @summary Rejects the non-decimal forms `Number` accepts (hex, binary,
 * octal, `Infinity`, `NaN`) and returns `undefined` instead.
 * @param {string} value Candidate number string.
 * @returns {number|undefined} The finite number, or `undefined`.
 * @function
 * @memberOf module:harness-genui
 */
export function parseDecimalNumber(value: string): number | undefined {
  const normalized = value.trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return undefined
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
}

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, cbrt: Math.cbrt,
  exp: Math.exp, log: Math.log10, ln: Math.log,
  abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max,
  pow: (a, b) => Math.pow(a, b),
}

class ParseError extends Error {
  constructor(message: string, readonly pos: number) {
    super(`SafeMath parse error at ${pos}: ${message}`)
  }
}

class SafeMathParser {
  private i = 0
  private depth = 0
  private readonly variables = new Set<string>()
  constructor(
    private readonly src: string,
    private readonly vars: Record<string, number>,
    private readonly allowImplicitVariables: boolean,
    private readonly allowUnboundVariables: boolean,
  ) {}

  parse(): SafeMathProgram {
    const node = this.parseExpr()
    this.skipWs()
    if (this.i < this.src.length) throw new ParseError('unexpected trailing input', this.i)
    return { evaluate: this.evalNode(node), variables: [...this.variables] }
  }

  private evalNode(node: number | ((x: number) => number)): (x: number) => number {
    if (typeof node === 'number') return () => node
    return node
  }

  private parseExpr(): number | ((x: number) => number) {
    let left = this.parseTerm()
    for (;;) {
      this.skipWs()
      const c = this.peek()
      if (c === '+' || c === '-') {
        this.i++
        const right = this.parseTerm()
        const op = c
        const prev = left
        left = op === '+'
          ? (x) => this.asNum(prev, x) + this.asNum(right, x)
          : (x) => this.asNum(prev, x) - this.asNum(right, x)
      } else return left
    }
  }

  private parseTerm(): number | ((x: number) => number) {
    let left = this.parseUnary()
    for (;;) {
      this.skipWs()
      const c = this.peek()
      if (c === '*' || c === '/' || c === '%') {
        this.i++
        const right = this.parseUnary()
        const op = c
        const prev = left
        left = op === '*'
          ? (x) => this.asNum(prev, x) * this.asNum(right, x)
          : op === '/'
            ? (x) => this.asNum(prev, x) / this.asNum(right, x)
            : (x) => this.asNum(prev, x) % this.asNum(right, x)
      } else return left
    }
  }

  private parseUnary(): number | ((x: number) => number) {
    this.skipWs()
    const c = this.char()
    if (c === '-' || c === '+') {
      this.i++
      const operand = this.withDepth(() => this.parseUnary())
      return c === '-' ? (x) => -this.asNum(operand, x) : (x) => this.asNum(operand, x)
    }
    return this.parsePower()
  }

  private parsePower(): number | ((x: number) => number) {
    const base = this.parseAtom()
    this.skipWs()
    if (this.peek() === '^') {
      this.i++
      const exp = this.withDepth(() => this.parsePower())
      const prev = base
      return (x) => Math.pow(this.asNum(prev, x), this.asNum(exp, x))
    }
    return base
  }

  private parseAtom(): number | ((x: number) => number) {
    this.skipWs()
    const c = this.char()
    if (c === '(') {
      this.i++
      const inner = this.withDepth(() => this.parseExpr())
      this.skipWs()
      if (this.peek() !== ')') throw new ParseError('expected )', this.i)
      this.i++
      return inner
    }
    if (c >= '0' && c <= '9' || c === '.') return this.parseNumber()
    if (this.isIdentStart(c)) return this.parseIdent()
    throw new ParseError(`unexpected character '${c}'`, this.i)
  }

  private parseNumber(): number {
    const start = this.i
    let sawDigit = false

    while (this.i < this.src.length && /[0-9]/.test(this.src[this.i]!)) {
      sawDigit = true
      this.i++
    }

    if (this.peek() === '.') {
      this.i++
      while (this.i < this.src.length && /[0-9]/.test(this.src[this.i]!)) {
        sawDigit = true
        this.i++
      }
    }

    if (!sawDigit) {
      throw new ParseError(`invalid number '${this.src.slice(start, this.i)}'`, start)
    }

    if (this.peek() === 'e' || this.peek() === 'E') {
      this.i++
      if (this.peek() === '+' || this.peek() === '-') this.i++
      const exponentStart = this.i
      while (this.i < this.src.length && /[0-9]/.test(this.src[this.i]!)) this.i++
      if (this.i === exponentStart) {
        throw new ParseError(`invalid number '${this.src.slice(start, this.i)}'`, start)
      }
    }

    const text = this.src.slice(start, this.i)
    const value = Number(text)
    if (!Number.isFinite(value)) throw new ParseError(`invalid number '${text}'`, start)
    return value
  }

  private parseIdent(): number | ((x: number) => number) {
    const start = this.i
    while (this.i < this.src.length && this.isIdentChar(this.src[this.i]!)) this.i++
    const name = this.src.slice(start, this.i)
    this.skipWs()
    if (this.peek() === '(') {
      // 解析白名单函数调用。
      if (!Object.hasOwn(FUNCTIONS, name)) throw new ParseError(`unknown function '${name}'`, start)
      const fn = FUNCTIONS[name]!
      this.i++
      const args: Array<number | ((x: number) => number)> = []
      this.skipWs()
      if (this.peek() === ')') {
        this.i++
      } else {
        for (;;) {
          args.push(this.withDepth(() => this.parseExpr()))
          this.skipWs()
          const sep = this.peek()
          if (sep === ',') { this.i++; continue }
          if (sep === ')') { this.i++; break }
          throw new ParseError('expected , or ) in call', this.i)
        }
      }
      return (x) => fn(...args.map(a => this.asNum(a, x)))
    }
    // 使用自有属性检查，避免 `constructor` 和 `toString` 等原型名称被当作字段。
    if (!this.allowImplicitVariables && Object.hasOwn(this.vars, name)) {
      this.variables.add(name)
      const captured = this.vars[name]!
      return () => captured
    }
    if (Object.hasOwn(CONSTANTS, name) && this.allowImplicitVariables) return CONSTANTS[name]!
    if (this.allowImplicitVariables && name === 'x') {
      // plot 的采样变量从计算参数读取。
      return (value: number) => value
    }
    if (Object.hasOwn(this.vars, name)) {
      this.variables.add(name)
      // 声明参数使用编译时的值；更新参数时会以新值重新编译。
      const captured = this.vars[name]!
      return () => captured
    }
    // plot 中未声明的单个小写字母参数默认取 1；该规则不接受全局对象名称。
    if (Object.hasOwn(CONSTANTS, name)) return CONSTANTS[name]!
    if (this.allowImplicitVariables && /^[a-z]$/.test(name)) return () => 1
    if (this.allowUnboundVariables) {
      this.variables.add(name)
      return () => NaN
    }
    throw new ParseError(`unknown identifier '${name}'`, start)
  }

  private asNum(node: number | ((x: number) => number), x: number): number {
    return typeof node === 'number' ? node : node(x)
  }

  /** 在递归解析前限制表达式层数。 */
  private withDepth<T>(read: () => T): T {
    this.depth += 1
    if (this.depth > SAFE_MATH_LIMITS.maxDepth) {
      this.depth -= 1
      throw new ParseError('expression nesting exceeds limit', this.i)
    }
    try {
      return read()
    } finally {
      this.depth -= 1
    }
  }

  private skipWs(): void {
    while (this.i < this.src.length && /\s/.test(this.src[this.i]!)) this.i++
  }

  private peek(): string | undefined {
    return this.src[this.i]
  }

  private char(): string {
    const c = this.peek()
    if (c === undefined) throw new ParseError('unexpected end of input', this.i)
    return c
  }

  private isIdentStart(c: string | undefined): boolean {
    return c !== undefined && /[a-zA-Z_]/.test(c)
  }

  private isIdentChar(c: string): boolean {
    return /[a-zA-Z0-9_]/.test(c)
  }
}

/**
 * @description Compile an expression into an evaluator
 * @summary Strict mode resolves `x` against declared fields; plot mode treats
 * `x` as the sample variable.
 * @param {string} expr The math expression.
 * @param {SafeMathOptions} [options] Field values and binding rules.
 * @returns {function(number): number|null} The evaluator, or `null` when invalid.
 * @function
 * @memberOf module:harness-genui
 */
export function compileMathExpr(expr: string, options: SafeMathOptions = {}): ((x: number) => number) | null {
  return compileMathExprProgram(expr, options)?.evaluate ?? null
}

/**
 * @description Compile a safe math expression and report its referenced fields
 * @summary Enforces the length limit and finite variable values; parsing uses
 * the whitelisted grammar in the file header and never evaluates JavaScript.
 * @param {string} expr Restricted arithmetic expression.
 * @param {SafeMathOptions} [options] Field values and binding rules.
 * @returns {SafeMathProgram|null} The compiled program, or `null` when invalid.
 * @function
 * @memberOf module:harness-genui
 */
export function compileMathExprProgram(expr: string, options: SafeMathOptions = {}): SafeMathProgram | null {
  try {
    // plot 模式保留 `x` 采样变量；strict 模式允许字段使用该名称。
    const vars: Record<string, number> = { ...options.vars }
    if (options.allowImplicitVariables !== false) delete vars['x']
    if (expr.length > SAFE_MATH_LIMITS.maxExpressionLength
      || Object.values(vars).some(value => !Number.isFinite(value))) return null
    return new SafeMathParser(expr, vars, options.allowImplicitVariables !== false, options.allowUnboundVariables === true).parse()
  } catch {
    return null
  }
}

/**
 * @description Sample an expression across an inclusive x range
 * @summary Returns `samples` evenly spaced finite `[x, y]` pairs; an invalid
 * expression or range yields an empty array. Parameters are recompiled into the
 * expression, so changing a parameter changes the samples.
 * @param {string} expr Math expression in `x` plus optional parameters.
 * @param {number} xMin Sampling start.
 * @param {number} xMax Sampling end.
 * @param {number} [samples=200] Number of points, at least 2.
 * @param {Record<string, number>} [params] Parameter values.
 * @returns {Array<[number, number]>} Finite sample points.
 * @function
 * @memberOf module:harness-genui
 */
export function sampleExpr(
  expr: string,
  xMin: number,
  xMax: number,
  samples = 200,
  params: Record<string, number> = {},
): Array<[number, number]> {
  const fn = compileMathExpr(expr, { vars: params })
  if (fn === null) return []
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin || samples < 2) return []
  const points: Array<[number, number]> = []
  const step = (xMax - xMin) / (samples - 1)
  for (let i = 0; i < samples; i++) {
    const x = xMin + step * i
    const y = fn(x)
    if (Number.isFinite(y)) points.push([x, y])
  }
  return points
}
