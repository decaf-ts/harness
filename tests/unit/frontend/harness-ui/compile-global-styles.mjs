/**
 * Compiles the global stylesheets listed in `src/frontend/angular.json`, in order, and prints the
 * CSS. It runs the same steps as the Angular build on those entries (esbuild bundling, Sass, the
 * Tailwind PostCSS plugin) without compiling the application, so no `ng build` output is needed.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";

const FRONTEND = path.resolve(import.meta.dirname, "../../../../src/frontend");
const { options } = JSON.parse(readFileSync(path.join(FRONTEND, "angular.json"), "utf8")).projects[
  "harness-client"
].architect.build;

const require = createRequire(import.meta.url);
const tailwindcss = require("@tailwindcss/postcss");
// esbuild, Sass and PostCSS are the copies the Angular builder and the Tailwind plugin use.
const fromBuilder = createRequire(require.resolve("@angular/build/package.json"));
const esbuild = fromBuilder("esbuild");
const sass = fromBuilder("sass");
const postcss = createRequire(require.resolve("@tailwindcss/postcss"))("postcss");

const loadPaths = options.stylePreprocessorOptions.includePaths.map((dir) => path.resolve(FRONTEND, dir));

const styles = {
  name: "styles",
  setup(build) {
    build.onLoad({ filter: /\.(css|scss)$/ }, async ({ path: from }) => {
      const css = from.endsWith(".scss")
        ? sass.compile(from, { loadPaths, logger: sass.Logger.silent }).css
        : readFileSync(from, "utf8");
      const result = await postcss([tailwindcss({ base: FRONTEND, optimize: false })]).process(css, { from });
      return { contents: result.css, loader: "css", resolveDir: path.dirname(from) };
    });
  },
};

for (const entry of options.styles) {
  const { outputFiles } = await esbuild.build({
    entryPoints: [path.resolve(FRONTEND, entry)],
    absWorkingDir: FRONTEND,
    bundle: true,
    write: false,
    conditions: ["style", "sass", "less"],
    external: ["*.woff", "*.woff2", "*.ttf", "*.svg", "*.png"],
    logLevel: "error",
    plugins: [styles],
  });
  process.stdout.write(outputFiles[0].text);
}
