#!/usr/bin/env node
/**
 * After part 3a, what the table cannot say. Run in the same commit:
 * the styles and the icons in `angular.json`, and the one `@defer` that would keep the whole entry of the core.
 *   node finish-3a.mjs --root <checkout>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
const root = resolve(process.argv[process.argv.indexOf("--root") + 1]);
const edit = (file, change) => { const old = readFileSync(join(root, file), "utf8"), next = change(old); if (next === old) throw new Error(`nothing changed in ${file}`); writeFileSync(join(root, file), next); };

// The icons went to `src/assets`, which the build copies whole: their own entry leaves. An asset outside `src/frontend` is refused.
edit("src/frontend/angular.json", (text) => text
  .replaceAll('"../ui/harness/styles/variables.css"', '"../../plugins/core/src/ui/styles/variables.css"')
  .replace(/,\s*\{\s*"glob": "\*\.svg",\s*"input": "ui\/harness\/assets\/icons",\s*"output": "assets\/harness\/icons"\s*\}/g, ""));

// `@defer` compiles this import to `import("<entry>")`, which keeps every export of the entry. The small entry has the two.
edit("plugins/gen-ui/src/ui/components/node/node.component.ts", (text) => text
  .replace("DcfHarnessGitArtifactDiffComponent } from '@decaf-ts/harness-core/ui';", "DcfHarnessGitArtifactDiffComponent } from '@decaf-ts/harness-core/ui/common';"));
edit("plugins/core/src/ui/common.ts", (text) => `${text.trimEnd()}
export { DcfHarnessGitArtifactDiffComponent } from "./components/artifact-diff/artifact-diff.component";
export { DcfHarnessChatCodeBlockComponent } from "./components/code-block/code-block.component";
`);
