#!/usr/bin/env bash
# Temporary until the integrations egress fix is released on npm: builds the local
# @decaf-ts/integrations checkout and replaces node_modules/@decaf-ts/integrations with
# exactly what npm would publish. To go back to the published package, update the
# @decaf-ts/integrations version in package.json, run npm install, and remove this script,
# its npm script and DECAF_INTEGRATIONS_DIR from .env.local.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
env_file="$root/.env.local"
target="$root/node_modules/@decaf-ts/integrations"
expected_branch="${DECAF_INTEGRATIONS_BRANCH:-fix/egress-embedded-ipv4}"

is_repo_dir() {
  local dir="$1"
  [[ -n "$dir" && -d "$dir" && -f "$dir/package.json" ]] || return 1
  node -e 'const p = require(process.argv[1]); process.exit(p && p.name === "@decaf-ts/integrations" ? 0 : 1)' "$dir/package.json" 2>/dev/null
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

resolve_integrations_dir() {
  lib="${DECAF_INTEGRATIONS_DIR:-}"
  if [[ -n "$lib" ]]; then
    if is_repo_dir "$lib"; then
      lib="$(cd "$lib" && pwd -P)"
      return 0
    fi
    echo "DECAF_INTEGRATIONS_DIR is not an integrations repository (missing package.json named @decaf-ts/integrations): $lib" >&2
  fi

  lib="$(read_env_key "$env_file" DECAF_INTEGRATIONS_DIR || true)"
  lib="$(expand_home "$lib")"
  if is_repo_dir "$lib"; then
    lib="$(cd "$lib" && pwd -P)"
    return 0
  fi

  if [[ ! -t 0 ]]; then
    echo "DECAF_INTEGRATIONS_DIR is not set and $env_file has no valid path; set DECAF_INTEGRATIONS_DIR or run on a terminal to store it in .env.local." >&2
    exit 1
  fi

  local answer
  while :; do
    read -r -p "Path to the integrations repository (DECAF_INTEGRATIONS_DIR): " answer || true
    if [[ -z "$answer" ]]; then
      echo "A path is required." >&2
      continue
    fi
    answer="$(expand_home "$answer")"
    if is_repo_dir "$answer"; then
      lib="$(cd "$answer" && pwd -P)"
      write_env_key "$env_file" DECAF_INTEGRATIONS_DIR "$lib"
      return 0
    fi
    echo "Not an integrations repository (missing package.json named @decaf-ts/integrations): $answer" >&2
  done
}

resolve_integrations_dir

if [[ "${DECAF_INTEGRATIONS_SYNC_RESOLVE_ONLY:-}" == "1" ]]; then
  printf '%s\n' "$lib"
  exit 0
fi

if [[ ! -d "$lib" ]]; then
  echo "integrations folder not found: $lib" >&2
  exit 1
fi

current_branch="$(git -C "$lib" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
if [[ -z "$current_branch" ]]; then
  current_branch="unknown"
fi
if [[ "$current_branch" == "HEAD" || "$current_branch" != "$expected_branch" ]]; then
  echo "integrations is on branch '$current_branch', expected '$expected_branch' ($lib). Run: git -C $lib switch $expected_branch" >&2
  exit 1
fi

commit="$(git -C "$lib" rev-parse --short HEAD 2>/dev/null || true)"
if [[ -z "$commit" ]]; then
  commit="unknown"
fi
echo "Integrations checkout: $lib (branch $current_branch, commit $commit)"
if [[ -n "$(git -C "$lib" status --porcelain 2>/dev/null | head -n 1 || true)" ]]; then
  echo "warning: $lib has uncommitted changes; the installed copy includes them" >&2
fi

if [[ -L "$target" ]]; then
  echo "refusing to sync: $target is a symlink; remove it and run again instead of writing through it" >&2
  exit 1
fi

real_root="$(cd "$root" && pwd -P)"
for guarded in "$root/node_modules" "$root/node_modules/@decaf-ts"; do
  if [[ -e "$guarded" || -L "$guarded" ]]; then
    real_guarded="$(cd "$guarded" 2>/dev/null && pwd -P || true)"
    expected_guarded="$real_root/${guarded#"$root/"}"
    if [[ -z "$real_guarded" || "$real_guarded" != "$expected_guarded" ]]; then
      echo "refusing to sync: parent folder $guarded resolves to '${real_guarded:-<missing>}' instead of '$expected_guarded' (a parent is a link); remove the link and run again" >&2
      exit 1
    fi
  fi
done

if ! (cd "$lib" && npm run build:prod); then
  echo "refusing to sync: npm run build:prod failed in $lib. The likely cause is that the dependencies of that checkout are behind its lock file; run: (cd $lib && npm ci)" >&2
  exit 1
fi

# An incomplete build must never replace the installed copy.
main_entry="$(node -e 'const p = require(process.argv[1]); process.stdout.write(typeof p.main === "string" ? p.main : "")' "$lib/package.json")"
if [[ -z "$main_entry" || ! -f "$lib/$main_entry" ]]; then
  echo "refusing to sync, missing main entry '$main_entry' in $lib" >&2
  exit 1
fi
for required_dir in lib dist; do
  if [[ ! -d "$lib/$required_dir" ]] || ! find "$lib/$required_dir" -type f -print -quit | grep -q .; then
    echo "refusing to sync, missing or empty: $lib/$required_dir" >&2
    exit 1
  fi
done

pack_err="$(mktemp)"
if ! pack_json="$(cd "$lib" && npm pack --dry-run --json --ignore-scripts 2>"$pack_err")"; then
  echo "refusing to sync: npm pack --dry-run --json failed in $lib:" >&2
  cat "$pack_err" >&2
  rm -f "$pack_err"
  exit 1
fi
if [[ -z "$pack_json" ]]; then
  echo "refusing to sync: npm pack --dry-run --json returned nothing in $lib" >&2
  if [[ -s "$pack_err" ]]; then cat "$pack_err" >&2; fi
  rm -f "$pack_err"
  exit 1
fi
rm -f "$pack_err"
publish_files="$(printf '%s' "$pack_json" | node -e '
let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => { raw += chunk; });
process.stdin.on("end", () => {
  const parsed = JSON.parse(raw);
  const files = Array.isArray(parsed) && parsed[0] && Array.isArray(parsed[0].files) ? parsed[0].files : null;
  if (!files) process.exit(2);
  process.stdout.write(files.map((entry) => entry.path).join("\n"));
});
')"
if [[ -z "$publish_files" ]]; then
  echo "refusing to sync: npm pack listed no files" >&2
  exit 1
fi

parent="$(dirname "$target")"
mkdir -p "$parent"
stage="$(mktemp -d "$parent/.integrations-sync.XXXXXX")"
backup=""
cleanup() {
  if [[ -n "$stage" && -d "$stage" ]]; then rm -r -- "$stage" 2>/dev/null || true; fi
  if [[ -n "$backup" && -d "$backup" && ! -e "$target" ]]; then mv "$backup" "$target" || true; fi
}
trap cleanup EXIT

while IFS= read -r rel; do
  [[ -n "$rel" ]] || continue
  if [[ ! -f "$lib/$rel" ]]; then
    echo "refusing to sync, published file missing from build: $lib/$rel" >&2
    exit 1
  fi
  mkdir -p "$stage/$(dirname "$rel")"
  cp -p "$lib/$rel" "$stage/$rel"
done <<<"$publish_files"

chmod 755 "$stage"
if [[ -e "$target" ]]; then
  backup="$parent/.integrations-old.$$"
  mv "$target" "$backup"
fi
mv "$stage" "$target"
stage=""
if [[ -n "$backup" ]]; then rm -r -- "$backup" || true; fi
backup=""
trap - EXIT

echo "Synced $lib (npm run build:prod, commit $commit) into $target. Restart the harness server to load the new copy."
