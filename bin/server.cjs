#!/usr/bin/env node
/**
 * Container/server launcher for `@decaf-ts/harness`.
 *
 * The package boots programmatically: `startHarnessServer()` builds the Nest
 * application, attaches persistence, applies plugin/profile/patch layers and
 * starts listening. This launcher exists so the Docker image (and `npm start`)
 * have a stable entrypoint, exactly like the template's `bin` entry.
 */
"use strict";

const { startHarnessServer } = require("../lib/cjs/backend/server/index.cjs");

startHarnessServer()
  .then((server) => {
    console.log(`harness listening on http://${server.host}:${server.port}`);
    const shutdown = async () => {
      await server.close();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    process.on("SIGHUP", shutdown);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
