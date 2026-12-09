/*
 * JSDoc pre-parse plugin: lowers TypeScript parameter decorators.
 *
 * better-docs/typescript transpiles each .ts file with `ts.transpileModule`, but
 * without `experimentalDecorators` TypeScript leaves `@Param()`/`@Body()`-style
 * parameter decorators inline. JSDoc's @babel/parser then rejects them with
 * "Decorators cannot be used to decorate parameters". Re-transpiling with
 * `experimentalDecorators` after better-docs has extracted its type comments
 * lowers the parameter decorators to `__param(...)` calls so JSDoc can parse the
 * NestJS controllers. Documentation-only: no source behaviour changes.
 */
const path = require("path");
const ts = require("typescript");

exports.handlers = {
  beforeParse(e) {
    if (![".ts", ".tsx"].includes(path.extname(e.filename))) return;
    if (!/@\w+\(/.test(e.source)) return;
    try {
      e.source = ts.transpileModule(e.source, {
        fileName: e.filename,
        compilerOptions: {
          target: ts.ScriptTarget.ESNext,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          esModuleInterop: true,
        },
      }).outputText;
    } catch (error) {
      process.stderr.write(
        `[ts-decorators] skipping ${e.filename}: ${error && error.message}\n`
      );
    }
  },
};
