/**
 * Preload for the built server child process in tests: hide a real `claude` or `codex`
 * installed on the host from the CLI provider discovery's usual-folders lookup, so the tests
 * see the clean host they set up with their fake programs. Only those names in the system
 * install folders are hidden; `PATH` discovery and every other file are untouched.
 */
const fs = require("node:fs");
const path = require("node:path");
const { syncBuiltinESMExports } = require("node:module");

const HIDDEN = new Set(["claude", "codex"]);
const FOLDERS = new Set(["/usr/local/bin", "/opt/homebrew/bin"]);

function hidden(candidate) {
  if (typeof candidate !== "string") return false;
  if (!HIDDEN.has(path.basename(candidate))) return false;
  return FOLDERS.has(path.dirname(path.resolve(candidate)));
}

function missing(candidate, call) {
  const error = new Error(`ENOENT: no such file or directory, ${call} '${candidate}'`);
  error.code = "ENOENT";
  error.errno = -2;
  error.path = candidate;
  return error;
}

const statSync = fs.statSync;
fs.statSync = function (candidate, ...rest) {
  if (hidden(candidate)) throw missing(candidate, "stat");
  return statSync.call(this, candidate, ...rest);
};

const accessSync = fs.accessSync;
fs.accessSync = function (candidate, ...rest) {
  if (hidden(candidate)) throw missing(candidate, "access");
  return accessSync.call(this, candidate, ...rest);
};

syncBuiltinESMExports();
