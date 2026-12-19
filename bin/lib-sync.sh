#!/usr/bin/env bash
# Builds the library in the for-angular repository, vendors it into angular-lib/ and restores the node_modules link.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="$root/.env.local"
link="$root/node_modules/@decaf-ts/for-angular"
# The for-angular build only works from this branch; override per environment without editing the script.
expected_branch="${DECAF_FOR_ANGULAR_BRANCH:-DECAF-26_newForAngular}"

is_lib_dir() {
  local dir="$1"
  [[ -n "$dir" && -d "$dir" && -f "$dir/package.json" ]]
}

expand_home() {
  local dir="$1"
  printf '%s\n' "${dir/#\~/$HOME}"
}

read_env_key() {
  local file="$1" key="$2" line value
  [[ -f "$file" ]] || return 1
  line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=" "$file" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 1
  value="${line#*=}"
  value="$(printf '%s' "$value" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
  if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then
    value="${BASH_REMATCH[1]}"
  fi
  printf '%s\n' "$value"
}

write_env_key() {
  local file="$1" key="$2" value="$3" tmp
  tmp="$(mktemp "${file}.XXXXXX")"
  if [[ -f "$file" ]]; then
    awk -v key="$key" -v line="$key=$value" '
      BEGIN { replaced = 0 }
      {
        if ($0 ~ "^[[:space:]]*(export[[:space:]]+)?" key "[[:space:]]*=") {
          if (!replaced) { print line; replaced = 1 }
          next
        }
        print
      }
      END { if (!replaced) print line }
    ' "$file" >"$tmp"
  else
    printf '%s\n' "$key=$value" >"$tmp"
  fi
  mv "$tmp" "$file"
}

resolve_lib_dir() {
  lib="${DECAF_FOR_ANGULAR_DIR:-}"
  if [[ -n "$lib" ]]; then
    if is_lib_dir "$lib"; then
      lib="$(cd "$lib" && pwd -P)"
      return 0
    fi
    echo "DECAF_FOR_ANGULAR_DIR is not a for-angular repository (missing package.json): $lib" >&2
  fi

  lib="$(read_env_key "$env_file" DECAF_FOR_ANGULAR_DIR || true)"
  lib="$(expand_home "$lib")"
  if is_lib_dir "$lib"; then
    lib="$(cd "$lib" && pwd -P)"
    return 0
  fi

  if [[ ! -t 0 ]]; then
    echo "DECAF_FOR_ANGULAR_DIR is not set and $env_file has no valid path; set DECAF_FOR_ANGULAR_DIR or run on a terminal to store it in .env.local." >&2
    exit 1
  fi

  local answer
  while :; do
    read -r -p "Path to the for-angular repository (DECAF_FOR_ANGULAR_DIR): " answer || true
    if [[ -z "$answer" ]]; then
      echo "A path is required." >&2
      continue
    fi
    answer="$(expand_home "$answer")"
    if is_lib_dir "$answer"; then
      lib="$(cd "$answer" && pwd -P)"
      write_env_key "$env_file" DECAF_FOR_ANGULAR_DIR "$lib"
      return 0
    fi
    echo "Not a for-angular repository (missing package.json): $answer" >&2
  done
}

resolve_lib_dir

if [[ "${DECAF_LIB_SYNC_RESOLVE_ONLY:-}" == "1" ]]; then
  printf '%s\n' "$lib"
  exit 0
fi

if [[ ! -d "$lib" ]]; then
  echo "library folder not found: $lib" >&2
  exit 1
fi

current_branch="$(git -C "$lib" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
if [[ -z "$current_branch" ]]; then
  current_branch="unknown"
fi
if [[ "$current_branch" == "HEAD" || "$current_branch" != "$expected_branch" ]]; then
  echo "for-angular is on branch '$current_branch', expected '$expected_branch' ($lib). Run: git -C $lib switch $expected_branch" >&2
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
