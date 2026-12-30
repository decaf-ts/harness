#!/usr/bin/env python3
"""Structure gate of workspace-files-tab-parity, amendment 1. Run from the repository root; prints STRUCTURE OK or the mismatches."""
import pathlib
import re
import sys

UI = pathlib.Path("plugins/files/src/ui")
COMPONENTS = [
    "harness-workspace-files-tab",
    "harness-file-editor",
    "harness-file-frame",
    "harness-files-extras",
]
HELPERS = [
    "files-tree",
    "navigator-layout",
    "draft-backup",
    "editor-setup",
    "editor-languages",
    "document-frame",
    "file-buffers",
    "upload-items",
    "markdown-media",
    "search-preferences",
]
UI_TREE = {"index.ts"}
for name in COMPONENTS:
    UI_TREE |= {f"components/{name}/{leaf}" for leaf in (
        "README.md", "theme.ts", f"{name}.component.html", f"{name}.component.scss",
        f"{name}.component.ts", f"{name}.component.spec.ts")}
for name in HELPERS:
    UI_TREE.add(f"helpers/{name}.ts")
    UI_TREE.add(f"helpers/{name}.spec.ts")
UI_TREE |= {f"transport/{leaf}" for leaf in (
    "workspace-files-chat.ts", "workspace-files-tabs.ts", "workspace-files.transport.ts", "workspace-files.client.ts", "workspace-files.client.spec.ts",
    "files-extras.transport.ts", "files-extras.client.ts", "files-extras.client.spec.ts")}
NEW_FILES = [
    "plugins/files/src/shared/workspace-files.ts",
    "plugins/files/src/shared/extras.ts",
    "plugins/files/src/shared/excluded-patterns.ts",
    "plugins/files/src/backend/confined-files.ts",
    "plugins/files/src/backend/text-encoding.ts",
    "plugins/files/src/backend/extra-archive.ts",
    "plugins/files/src/backend/workspace-search.ts",
    "plugins/files/src/backend/http/FilesExtrasController.ts",
    "plugins/files/src/backend/http/FilesWorkspaceController.ts",
    "plugins/files/src/backend/services/FileContentService.ts",
    "plugins/files/src/backend/services/FileMutationService.ts",
    "plugins/files/src/backend/services/FileTreeService.ts",
    "plugins/files/src/backend/services/FileUploadService.ts",
    "plugins/files/src/backend/services/FilesExtrasService.ts",
    "plugins/files/src/backend/services/FileWatchService.ts",
    "src/frontend/src/app/plugins/files-panel.registration.ts",
]
GONE = [
    "src/ui/harness/workspaces/harness-workspace-files-tab",
]
ALLOWED = re.compile(
    r"^(@decaf-ts/harness/shared|@harness/[^/]+|@angular/.+|@ngx-translate/core|@decaf-ts/for-angular(/.+)?|rxjs(/.+)?"
    r"|@decaf-ts/logging|@codemirror/(state|view|commands|language|search|autocomplete|lang-javascript|theme-one-dark)|@lezer/(common|highlight|lr))$"
)
IMPORT = re.compile(r"""(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)["']([^"']+)["']""")
HOST = re.compile(r"WorkspaceService|openTabs|activeTabKey|HarnessRightPanel|rightPanelRequest|HarnessWorkspaceChat|insertAtCursor")
STYLE = re.compile(r"\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\(")
CLASS = re.compile(r"^export (?:abstract )?class (\w+)", re.M)
SAME_ORIGIN = re.compile(r"sandbox[^\n]*allow-same-origin")

bad = []
got = {p.relative_to(UI).as_posix() for p in UI.rglob("*") if p.is_file()}
if got != UI_TREE:
    bad.append(f"ui tree: missing={sorted(UI_TREE - got)} extra={sorted(got - UI_TREE)}")
bad += [f"missing file {f}" for f in NEW_FILES if not pathlib.Path(f).is_file()]
bad += [f"should be gone: {f}" for f in GONE if pathlib.Path(f).exists()]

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
    for rx, label in ((HOST, "knows its host"), (STYLE, "style rule"), (SAME_ORIGIN, "frame shares the origin")):
        hit = rx.search(text)
        if hit:
            bad.append(f"{path}: {label}: {hit.group(0).strip()}")

if "HarnessWorkspaceFilesTab" in pathlib.Path("src/ui/harness/public-api.ts").read_text():
    bad.append("src/ui/harness/public-api.ts still exports HarnessWorkspaceFilesTab")

if bad:
    print("STRUCTURE MISMATCH")
    print("\n".join("- " + b for b in bad))
    sys.exit(1)
print("STRUCTURE OK")
