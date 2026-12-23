import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const appRoot = path.resolve(import.meta.dirname);
const appNodeModules = path.resolve(appRoot, '../../node_modules');

export default [
  {
    name: 'keepNames',
    setup(build) {
      build.initialOptions.keepNames = true;
    },
  },
  {
    // Single-copy guarantee for shared peers. The local lib is consumed through a symlink
    // to ../angular/dist/lib, which sits OUTSIDE this app's node_modules tree: Node-style
    // resolution makes the lib's peer imports resolve against the LIB's own node_modules,
    // so production esbuild embeds two copies of everything shared — dual @angular/core
    // crashes boot with NG0203 (inject outside injection context) and dual @decaf-ts
    // splits the UI decorator metadata registry (RenderingError: no ui definitions).
    // The dev server (Vite) dedupes on its own; the production build needs this plugin.
    // Imports originating inside this app resolve normally.
    name: 'peer-dedup',
    setup(build) {
      const anchor = pathToFileURL(path.join(appNodeModules, 'rxjs', 'package.json')).href;
      const peers = /^(@angular|@decaf-ts|@ionic|@ngx-translate|rxjs)(\/|$)/;
      build.onResolve({ filter: peers }, (args) => {
        // Source entries mapped by the TypeScript paths, not installed peers: the shared contracts, the
        // stream reader and the helpers of the SDK and the `ui` entry of a plugin. Plugin sources import them from outside `src/`, and the lookup below would
        // fail or take the package export, whose `./ui` serves the `shared` build without the components.
        if (/^@decaf-ts\/(harness\/shared|harness-plugin-sdk\/(sse|utils)|harness-[^/]+\/ui(\/.*)?)$/.test(args.path)) return undefined;
        if (!args.importer || path.resolve(args.importer).startsWith(path.resolve(appRoot, '..'))) return undefined;
        const file = fileURLToPath(import.meta.resolve(args.path, anchor));
        if (fs.statSync(file).isDirectory()) return undefined;
        return { path: file };
      });
    },
  },
];
