#!/usr/bin/env bash
# Every test title of the panel at a commit is still in the copy. Usage, from the root: titles.sh [commit]
set -euo pipefail
OLD=src/ui/harness/right-panel
at=${1:-HEAD}
titles() { grep -oE "^ *it\(.*" | sed -E 's/^ *//' | sort; }
old=$(for f in harness-right-panel/harness-right-panel.component harness-right-panel/harness-right-panel.hooks harness-right-panel/split-tree right-panel-state.service; do git show "$at:$OLD/$f.spec.ts"; done | titles)
new=$(find plugins/side-panel/src/ui -name '*.spec.ts' -exec cat {} + | titles)
lost=$(comm -23 <(echo "$old") <(echo "$new"))
echo "old: $(echo "$old" | wc -l), new: $(echo "$new" | wc -l)"
[ -z "$lost" ] || { echo "lost:"; echo "$lost"; exit 1; }
