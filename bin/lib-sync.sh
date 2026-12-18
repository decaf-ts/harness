#!/usr/bin/env bash
# Builds the library in the for-angular repository, vendors it into angular-lib/ and restores the node_modules link.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
lib="${DECAF_FOR_ANGULAR_DIR:-/home/demerson/development/pdm/decaf/decaf-ts/for-angular}"
link="$root/node_modules/@decaf-ts/for-angular"

if [[ ! -d "$lib" ]]; then
  echo "library folder not found: $lib" >&2
  exit 1
fi

(
  cd "$lib"
  npm run build:lib-css
  npm run build:lib
)

# An incomplete build must never wipe angular-lib through --delete.
if [[ ! -f "$lib/dist/lib/package.json" ]]; then
  echo "refusing to sync, missing: $lib/dist/lib/package.json" >&2
  exit 1
fi
rsync -a --delete "$lib/dist/lib/" "$root/angular-lib/"

# npm may have replaced the link with a real directory.
if [[ -d "$link" && ! -L "$link" ]]; then
  rm -rf "$link"
fi
mkdir -p "$(dirname "$link")"
ln -sfn ../../angular-lib "$link"

# A dev server on port 4210 keeps serving the previous angular-lib build until restarted.
if command -v fuser >/dev/null 2>&1; then
  fuser -k 4210/tcp 2>/dev/null || true
else
  echo "fuser not available; process on port 4210 not stopped" >&2
fi
