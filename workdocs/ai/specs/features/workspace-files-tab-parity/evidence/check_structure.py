#!/usr/bin/env python3
"""Structure gate of workspace-files-tab-parity. Run from the repository root; prints STRUCTURE OK or the mismatches."""
import pathlib
import re
import sys

UI = pathlib.Path("plugins/files/src/ui")
TAB = "components/harness-workspace-files-tab/"
UI_TREE = {
    "index.ts",
    TAB + "README.md",
    TAB + "harness-workspace-files-tab.component.html",
    TAB + "harness-workspace-files-tab.component.scss",
    TAB + "harness-workspace-files-tab.component.spec.ts",
    TAB + "harness-workspace-files-tab.component.ts",
    TAB + "theme.ts",
    "helpers/files-tree.spec.ts",
    "helpers/files-tree.ts",
    "helpers/navigator-layout.spec.ts",
    "helpers/navigator-layout.ts",
    "helpers/search-preferences.spec.ts",
    "helpers/search-preferences.ts",
    "transport/workspace-files-chat.ts",
    "transport/workspace-files.client.spec.ts",
    "transport/workspace-files.client.ts",
    "transport/workspace-files.transport.ts",
}
NEW_FILES = [
    "plugins/files/src/shared/search-rules.ts",
    "plugins/files/src/shared/workspace-files.ts",
    "plugins/files/src/backend/workspace-search.ts",
    "plugins/files/src/backend/http/FilesWorkspaceController.ts",
    "plugins/files/src/backend/services/FileWatchService.ts",
    "src/frontend/src/app/plugins/files-panel.registration.ts",
]
GONE = ["src/ui/harness/workspaces/harness-workspace-files-tab"]
ALLOWED = re.compile(
    r"^(@decaf-ts/harness/shared|@harness/[^/]+|@angular/.+|@ngx-translate/core|@decaf-ts/for-angular(/.+)?|rxjs(/.+)?)$"
)
IMPORT = re.compile(r"""(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)["']([^"']+)["']""")
HOST = re.compile(r"WorkspaceService|openTabs|activeTabKey|HarnessRightPanel|rightPanelRequest|HarnessWorkspaceChat|insertAtCursor")
STYLE = re.compile(r"\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\(")
CLASS = re.compile(r"^export (?:abstract )?class (\w+)", re.M)

bad = []
got = {p.relative_to(UI).as_posix() for p in UI.rglob("*") if p.is_file()}
if got != UI_TREE:
    bad.append(f"ui tree: missing={sorted(UI_TREE - got)} extra={sorted(got - UI_TREE)}")
bad += [f"missing file {f}" for f in NEW_FILES if not pathlib.Path(f).is_file()]
bad += [f"old copy still there: {f}" for f in GONE if pathlib.Path(f).exists()]

for path in sorted(UI.rglob("*")):
    if path.suffix not in (".ts", ".html", ".scss") or path.name.endswith(".spec.ts"):
        continue
    text = path.read_text()
    if path.suffix == ".ts":
        for spec in IMPORT.findall(text):
            if spec.startswith("."):
                target = (path.parent / spec).resolve()
                root = pathlib.Path("plugins/files/src").resolve()
                if not any(target.is_relative_to(root / d) for d in ("ui", "shared")):
                    bad.append(f"{path}: import leaves ui/shared: {spec}")
            elif not ALLOWED.match(spec):
                bad.append(f"{path}: import not allowed: {spec}")
        for name in CLASS.findall(text):
            if name != "HarnessWorkspaceFilesTab" and not name.startswith("DcfHarness"):
                bad.append(f"{path}: class {name} lacks the DcfHarness prefix")
    for rx, label in ((HOST, "knows its host"), (STYLE, "style rule")):
        hit = rx.search(text)
        if hit:
            bad.append(f"{path}: {label}: {hit.group(0).strip()}")

stub = pathlib.Path("src/frontend/src/app/plugins/panel-stubs.registration.ts").read_text()
if re.search(r"\[\s*'files'", stub):
    bad.append("panel-stubs.registration.ts still registers stub.files")
if "HarnessWorkspaceFilesTab" in pathlib.Path("src/ui/harness/public-api.ts").read_text():
    bad.append("src/ui/harness/public-api.ts still exports HarnessWorkspaceFilesTab")

if bad:
    print("STRUCTURE MISMATCH")
    print("\n".join("- " + b for b in bad))
    sys.exit(1)
print("STRUCTURE OK")
