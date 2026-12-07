#!/usr/bin/env node

import { runCli } from "../cli";

const toStderr: typeof console.log = (...args) => console.error(...args);
console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;

runCli(process.argv)
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`harness: ${message}\n`);
    process.exitCode = 1;
  });
