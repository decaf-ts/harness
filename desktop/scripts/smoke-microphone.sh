#!/usr/bin/env bash
# Smoke checks of the desktop microphone (criteria 1 to 40): Xvfb with a
# private session bus, the folders of the app in a temporary place, a simulated
# microphone in the orb page and a fixture server in the place of the harness.
# It never opens a real microphone and never sends a key to the person's screen.
#
# Usage: bash desktop/scripts/smoke-microphone.sh all
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DESKTOP="$ROOT/desktop"
CACHE="$DESKTOP/.cache"

if [ -x /usr/bin/python3 ] && /usr/bin/python3 -c 'import dbus, PIL, gi' >/dev/null 2>&1; then
  case "$PATH" in
    /usr/bin:*) ;;
    *) PATH="/usr/bin:$PATH" ;;
  esac
  export PATH
fi

if [ "${SMOKE_INNER:-0}" != "1" ]; then
  mkdir -p "$CACHE"
  BUSCONF="$(mktemp "$CACHE/minimal-bus.XXXXXX")"
  cat > "$BUSCONF" <<'EOF'
<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig>
  <type>session</type>
  <listen>unix:tmpdir=/tmp</listen>
  <auth>EXTERNAL</auth>
  <policy context="default">
    <allow send_destination="*" eavesdrop="true"/>
    <allow eavesdrop="true"/>
    <allow own="*"/>
    <allow user="*"/>
  </policy>
</busconfig>
EOF
  SMOKE_BUSCONF="$BUSCONF" exec xvfb-run -a -s "-screen 0 1280x1024x24" \
    dbus-run-session --config-file="$BUSCONF" -- \
    env SMOKE_INNER=1 SMOKE_BUSCONF="$BUSCONF" bash "${BASH_SOURCE[0]}" "$@"
fi

RUN="$(mktemp -d "$CACHE/smoke-mic.XXXXXX")"
TOOLS="$RUN/tools"
mkdir -p "$TOOLS"
APP=""
TRAY=""
TARGET_PID=""
HOLDKEY_PID=""
EXTRA_PIDS=""

cleanup() {
  for pid in ${APP:-} ${TARGET_PID:-} ${HOLDKEY_PID:-} ${EXTRA_PIDS:-}; do
    kill -9 "$pid" 2>/dev/null || true
  done
  [ -n "${TRAY:-}" ] && kill -9 "$TRAY" 2>/dev/null || true
  if [ -n "${SMOKE_KEEP:-}" ]; then
    echo "kept smoke folder $RUN" >&2
  else
    find "$RUN" -depth \( -type f -o -type l \) -delete 2>/dev/null || true
    find "$RUN" -depth -type d -exec rmdir {} \; 2>/dev/null || true
  fi
  [ -n "${SMOKE_BUSCONF:-}" ] && [ -f "$SMOKE_BUSCONF" ] && unlink "$SMOKE_BUSCONF" 2>/dev/null || true
}
trap cleanup EXIT

TITLE=""
ok() {
  echo "ok - $1"
  TITLE=""
}
fail() {
  echo "not ok - ${TITLE:-setup}: $*" >&2
  exit 1
}

REAL_NODE="$(command -v node)"
[ -n "$REAL_NODE" ] || fail "node not found"
DEB="$(ls -1 "$DESKTOP"/decaf-harness_*_amd64.deb 2>/dev/null | head -1)"
[ -n "$DEB" ] || fail "run npm run desktop:deb first"
ROOTFS="$RUN/root"
mkdir -p "$ROOTFS"
dpkg-deb -x "$DEB" "$ROOTFS" || fail "cannot extract $DEB"
BIN="$ROOTFS/usr/bin/decaf-harness"
RES="$ROOTFS/usr/lib/decaf-harness"
[ -x "$BIN" ] || fail "binary missing in package"

# --- helper tools -----------------------------------------------------------
cat > "$TOOLS/traystand.py" <<'EOF'
import dbus, dbus.service, os
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib
DBusGMainLoop(set_as_default=True)
bus = dbus.SessionBus()
name = dbus.service.BusName("org.kde.StatusNotifierWatcher", bus)
log = os.environ["TRAY_LOG"]
class Watcher(dbus.service.Object):
    @dbus.service.method("org.kde.StatusNotifierWatcher", in_signature="s", out_signature="", sender_keyword="sender")
    def RegisterStatusNotifierItem(self, service, sender=None):
        with open(log, "a") as f: f.write("item:%s|%s\n" % (sender, service))
    @dbus.service.method("org.kde.StatusNotifierWatcher", in_signature="s", out_signature="", sender_keyword="sender")
    def RegisterStatusNotifierHost(self, service, sender=None):
        with open(log, "a") as f: f.write("host:%s\n" % service)
    @dbus.service.method(dbus.PROPERTIES_IFACE, in_signature="ss", out_signature="v")
    def Get(self, iface, prop):
        if prop == "IsStatusNotifierHostRegistered": return dbus.Boolean(True)
        if prop == "ProtocolVersion": return dbus.Int32(0)
        return dbus.String("")
    @dbus.service.method(dbus.PROPERTIES_IFACE, in_signature="s", out_signature="a{sv}")
    def GetAll(self, iface):
        return {"IsStatusNotifierHostRegistered": dbus.Boolean(True), "ProtocolVersion": dbus.Int32(0)}
obj = Watcher(bus, "/StatusNotifierWatcher")
with open(log, "a") as f: f.write("ready\n")
GLib.MainLoop().run()
EOF

cat > "$TOOLS/traymenu.py" <<'EOF'
import dbus, sys
log = sys.argv[1]
sender = path = None
for line in open(log):
    if line.startswith("item:"):
        sender, path = line.strip()[5:].split("|", 1)
if not sender:
    print("no tray item registered", file=sys.stderr); sys.exit(1)
bus = dbus.SessionBus()
obj = bus.get_object(sender, path)
props = dbus.Interface(obj, dbus.PROPERTIES_IFACE)
menu_path = props.Get("org.kde.StatusNotifierItem", "Menu")
menu = bus.get_object(sender, menu_path)
dm = dbus.Interface(menu, "com.canonical.dbusmenu")
layout = dm.GetLayout(0, -1, [])
def walk(node):
    id_, data, children = node
    label = str(data.get("label", ""))
    if label:
        print("%s|%s|%s|%s" % (label, data.get("toggle-type", ""), data.get("toggle-state", ""), id_))
    for child in children:
        walk(child)
walk(layout[1])
EOF

cat > "$TOOLS/trayclick.py" <<'EOF'
import dbus, sys
log, wanted = sys.argv[1], sys.argv[2]
sender = path = None
for line in open(log):
    if line.startswith("item:"):
        sender, path = line.strip()[5:].split("|", 1)
if not sender:
    print("no tray item registered", file=sys.stderr); sys.exit(1)
bus = dbus.SessionBus()
obj = bus.get_object(sender, path)
props = dbus.Interface(obj, dbus.PROPERTIES_IFACE)
menu_path = props.Get("org.kde.StatusNotifierItem", "Menu")
menu = bus.get_object(sender, menu_path)
dm = dbus.Interface(menu, "com.canonical.dbusmenu")
layout = dm.GetLayout(0, -1, [])
def find(node, contains=False):
    id_, data, children = node
    label = str(data.get("label", ""))
    if (contains and wanted in label) or (not contains and label == wanted):
        return id_
    for child in children:
        found = find(child, contains)
        if found is not None:
            return found
    return None
iid = find(layout[1], False)
if iid is None:
    iid = find(layout[1], True)
if iid is None:
    print("tray item not found: " + wanted, file=sys.stderr); sys.exit(1)
dm.Event(iid, "clicked", dbus.String("", variant_level=1), 0)
EOF

cat > "$TOOLS/xclose.py" <<'EOF'
import ctypes, sys
wid = int(sys.argv[1], 0)
x11 = ctypes.cdll.LoadLibrary("libX11.so.6")
class ClientMessageData(ctypes.Union):
    _fields_ = [("b", ctypes.c_char * 20), ("s", ctypes.c_short * 10), ("l", ctypes.c_long * 5)]
class ClientMessage(ctypes.Structure):
    _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int),
                ("display", ctypes.c_void_p), ("window", ctypes.c_ulong), ("message_type", ctypes.c_ulong),
                ("format", ctypes.c_int), ("data", ClientMessageData)]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XInternAtom.restype = ctypes.c_ulong
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
d = x11.XOpenDisplay(None)
if not d: sys.exit(2)
wm_protocols = x11.XInternAtom(d, b"WM_PROTOCOLS", 0)
wm_delete = x11.XInternAtom(d, b"WM_DELETE_WINDOW", 0)
ev = ClientMessage(); ev.type = 33; ev.window = wid; ev.message_type = wm_protocols
ev.format = 32; ev.data.l[0] = wm_delete
x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.c_void_p]
x11.XSendEvent(d, wid, 0, 0, ctypes.byref(ev)); x11.XFlush(d)
EOF

cat > "$TOOLS/readclip.py" <<'EOF'
import gi, sys
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, Gdk
clip = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)
text = clip.wait_for_text() or ""
sys.stdout.write(text)
EOF

cat > "$TOOLS/target.py" <<'EOF'
import gi, os, sys
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, Gdk
log_path = os.environ["TARGET_LOG"]
title = os.environ.get("TARGET_TITLE", "Smoke Target")
wmclass = os.environ.get("TARGET_CLASS", "code")
def report(line):
    with open(log_path, "a") as f: f.write(line + "\n")
window = Gtk.Window(title=title)
window.set_default_size(360, 120)
window.set_wmclass(wmclass, wmclass)
box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
entry = Gtk.Entry()
entry.set_size_request(320, 32)
box.pack_start(entry, True, True, 4)
window.add(box)
entry.connect("changed", lambda widget: report("text:" + widget.get_text()))
def on_key(widget, event):
    name = Gdk.keyval_name(event.keyval) or str(event.keyval)
    report("key:" + name)
    return False
window.connect("key-press-event", on_key)
window.show_all()
entry.grab_focus()
Gtk.main()
EOF

cat > "$TOOLS/apppids.py" <<'EOF'
import os, sys
prefix = "XDG_DATA_HOME=" + sys.argv[1] + "/data"
needle = sys.argv[2]
for pid in os.listdir("/proc"):
    if not pid.isdigit(): continue
    try:
        env = open("/proc/%s/environ" % pid, "rb").read().decode("utf8", "replace").split("\0")
        raw = open("/proc/%s/cmdline" % pid, "rb").read().decode("utf8", "replace").split("\0")
    except Exception:
        continue
    if prefix in env and raw and raw[0] == needle:
        print(pid)
EOF

cat > "$TOOLS/holdkey.c" <<'EOF'
#include <X11/Xlib.h>
#include <X11/keysym.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
int main(int argc, char **argv) {
    Display *dpy = XOpenDisplay(NULL);
    if (!dpy) return 2;
    KeySym sym = XStringToKeysym(argc > 1 ? argv[1] : "F8");
    KeyCode code = XKeysymToKeycode(dpy, sym);
    XGrabKey(dpy, code, 0, DefaultRootWindow(dpy), True, GrabModeAsync, GrabModeAsync);
    XSync(dpy, False);
    if (argc > 2) { FILE *f = fopen(argv[2], "w"); if (f) { fputs("ready\n", f); fclose(f); } }
    for (;;) pause();
}
EOF
gcc -o "$TOOLS/holdkey" "$TOOLS/holdkey.c" -lX11 2>/dev/null || fail "cannot build holdkey"

cat > "$TOOLS/fixture-start.mjs" <<'EOF'
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const stateFile = process.env.FIXTURE_STATE;
const rowFile = process.env.FIXTURE_ROW_FILE;
const port = Number(process.env.VOICE_FIXTURE_PORT || 17480);
const transcript = process.env.FIXTURE_TRANSCRIPT || "hello from orb";
const append = (line) => fs.appendFileSync(stateFile, line + "\n");
const writeOut = (obj) => { try { process.stdout.write(JSON.stringify(obj) + "\n"); } catch {} };

const defaults = {
  id: "voice", enabled: true, backend: "native", device: "", gain: 1,
  echoCancellation: false, noiseSuppression: false, autoGainControl: true,
  normalize: false, silenceSeconds: 0, noiseGate: 0.01,
  desktopDisplay: "floating", desktopOpacity: 0.9, desktopAlwaysOnTop: true,
  desktopX: null, desktopY: null, shortcut: "F8", shortcutMode: "toggle",
};
let row = { ...defaults };
try { row = { ...defaults, ...JSON.parse(fs.readFileSync(rowFile, "utf8")) }; } catch {}
const saveRow = () => { try { fs.writeFileSync(rowFile, JSON.stringify(row)); } catch {} };
const state = {
  pluginEnabled: process.env.FIXTURE_PLUGIN !== "0",
  closeToTray: process.env.FIXTURE_CLOSE_TO_TRAY !== "false",
  failSettings: false,
  actions: { main: [], panel: [] },
};
const voiceLine = () => ({
  event: "voice", enabled: state.pluginEnabled, shortcut: row.shortcut,
  shortcutMode: row.shortcutMode, display: row.desktopDisplay,
  opacity: row.desktopOpacity, alwaysOnTop: row.desktopAlwaysOnTop,
  x: typeof row.desktopX === "number" ? row.desktopX : null,
  y: typeof row.desktopY === "number" ? row.desktopY : null,
});
const settingsLine = () => ({
  event: "settings", closeToTray: state.closeToTray, startWithComputer: false,
});
const emitVoice = () => writeOut(voiceLine());
const emitSettings = () => writeOut(settingsLine());
const status = () => ({
  enabled: row.enabled !== false, backend: row.backend || "native", resolved: "native",
  engines: [{ id: "native", usable: true }],
  limits: { silenceSeconds: Number(row.silenceSeconds ?? 0), noiseGate: Number(row.noiseGate ?? 0.01) },
  shortcut: row.shortcut, shortcutMode: row.shortcutMode,
});

const mainHtml = `<!doctype html><html><body><h1 id="main">fixture main</h1><script>
const report = (text) => fetch("/report", { method: "POST", body: text }).catch(() => {});
report("main-loaded");
setInterval(async () => {
  try {
    const action = await (await fetch("/api/test/next?window=main")).json();
    if (!action) return;
    if (action.action === "deliver") {
      try {
        await window.__TAURI__.core.invoke("dictation_deliver", { text: action.text || "MAIN_SHOULD_NOT_PASTE" });
        report("main-deliver:allowed");
      } catch (error) { report("main-deliver:refused:" + String(error)); }
    }
  } catch {}
}, 80);
</script></body></html>`;

const panelHtml = `<!doctype html><html><head><style>
body{margin:0;background:#18191a;color:#eee;font-family:sans-serif}
#mic-list{margin:20px;width:180px;height:40px}
#mic-listbox{display:none;margin:0 20px;padding:8px;border:1px solid #555}
</style></head><body>
<button id="mic-list" type="button">Microphone list</button>
<div id="mic-listbox">Fixture Mic</div>
<script>
const report = (text) => fetch("/report", { method: "POST", body: text }).catch(() => {});
report("panel-loaded:" + location.search);
try { window.__TAURI__.event.listen("panel-open", (event) => report("panel-open:" + ((event.payload || {}).row || ""))); } catch {}
window.__TAURI__.core.invoke("panel_ready").then((r) => report("panel-ready:" + (r || ""))).catch(() => {});
window.__TAURI__.core.invoke("voice_state").then((s) => report("panel-state:" + JSON.stringify(s))).catch(() => {});
document.getElementById("mic-list").addEventListener("click", () => {
  const box = document.getElementById("mic-listbox");
  box.style.display = box.style.display === "block" ? "none" : "block";
  report("panel-list-clicked");
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    window.__TAURI__.core.invoke("panel_close").then(() => report("panel-escape")).catch((e) => report("panel-escape-error:" + e));
  }
});
setInterval(async () => {
  try {
    const action = await (await fetch("/api/test/next?window=panel")).json();
    if (!action) return;
    if (action.action === "deliver") {
      try {
        await window.__TAURI__.core.invoke("dictation_deliver", { text: action.text || "PANEL_SHOULD_NOT_PASTE" });
        report("panel-deliver:allowed");
      } catch (error) { report("panel-deliver:refused:" + String(error)); }
    } else if (action.action === "state") {
      const s = await window.__TAURI__.core.invoke("voice_state");
      report("panel-state:" + JSON.stringify(s));
    } else if (action.action === "hide") {
      await window.__TAURI__.core.invoke("orb_show", { visible: false });
      report("panel-hide:ok");
    } else if (action.action === "show") {
      await window.__TAURI__.core.invoke("orb_show", { visible: true });
      report("panel-show:ok");
    }
  } catch (error) { report("panel-action-error:" + String(error)); }
}, 80);
</script></body></html>`;

function json(res, code, body) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const p = url.pathname;
  if (req.method === "POST" && p === "/report") {
    const body = (await readBody(req)).toString("utf8");
    append(body);
    res.end("ok"); return;
  }
  if (p === "/" || p === "/index.html") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(mainHtml); return;
  }
  if (p === "/desktop/panel") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(panelHtml); return;
  }
  if (p === "/desktop/orb.html") {
    try {
      const file = path.resolve(here, "..", "client", "desktop", "orb.html");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(file)); return;
    } catch (error) { res.writeHead(404); res.end("missing orb"); return; }
  }
  if (p === "/api/voice/settings") {
    if (req.method === "GET") { json(res, 200, row); return; }
    const patch = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    row = { ...row, ...patch };
    saveRow();
    append("voice-save:" + JSON.stringify(patch));
    emitVoice();
    json(res, 200, row); return;
  }
  if (p === "/api/voice/status") { json(res, 200, status()); return; }
  if (p === "/api/voice/transcriptions" && req.method === "POST") {
    const body = await readBody(req);
    append("transcribe:" + (body.length % 2 === 0 ? "even" : "odd") + ":" + (url.searchParams.get("locale") || ""));
    json(res, 200, { text: transcript, engine: "native", device: null }); return;
  }
  if (p === "/api/general-settings") {
    if (req.method === "GET") { json(res, 200, { closeToTray: state.closeToTray, startWithComputer: false }); return; }
    if (state.failSettings) { json(res, 400, { message: "settings refused" }); return; }
    const patch = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    if (typeof patch.closeToTray === "boolean") state.closeToTray = patch.closeToTray;
    append("general-save:" + String(state.closeToTray));
    emitSettings();
    json(res, 200, { closeToTray: state.closeToTray, startWithComputer: false }); return;
  }
  if (p === "/api/plugins") {
    json(res, 200, [{ id: "voice", name: "@decaf-ts/harness-voice", enabled: state.pluginEnabled }]); return;
  }
  if (p.startsWith("/api/plugins/voice/") && req.method === "POST") {
    state.pluginEnabled = p.endsWith("/enable");
    append("plugin:" + (state.pluginEnabled ? "on" : "off"));
    emitVoice();
    json(res, 200, { id: "voice", name: "@decaf-ts/harness-voice", enabled: state.pluginEnabled }); return;
  }
  if (p === "/api/test/next") {
    const win = url.searchParams.get("window") || "main";
    const action = (state.actions[win] || []).shift() || null;
    json(res, 200, action); return;
  }
  if (p === "/api/test/control" && req.method === "POST") {
    const message = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    if (message.plugin !== undefined) { state.pluginEnabled = Boolean(message.plugin); emitVoice(); }
    if (message.save) { row = { ...row, ...message.save }; saveRow(); emitVoice(); }
    if (message.failSettings !== undefined) state.failSettings = Boolean(message.failSettings);
    if (message.closeToTray !== undefined) { state.closeToTray = Boolean(message.closeToTray); emitSettings(); }
    if (message.action) { const win = message.window || "panel"; state.actions[win].push(message.action); }
    json(res, 200, { ok: true }); return;
  }
  if (p === "/api/test/exit") {
    res.end("bye");
    setTimeout(() => process.exit(0), 80);
    return;
  }
  json(res, 404, { message: "not found " + p });
});

await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
append("port:" + port);
append("server-start:" + process.pid);
writeOut({ event: "ready", port });
const delay = Number(process.env.FIXTURE_SETTINGS_DELAY_MS || "120");
setTimeout(() => {
  emitSettings();
  setTimeout(emitVoice, 20);
}, delay);
let stopping = false;
process.stdin.resume();
process.stdin.on("end", () => {
  if (stopping) return;
  stopping = true;
  append("server-stop:" + process.pid);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 300);
});
process.on("SIGTERM", () => process.exit(0));
EOF

# --- environment and app helpers --------------------------------------------
free_port() {
  node -e '
    const net = require("net");
    (async () => {
      for (let port = 17480; port <= 17489; port++) {
        const ok = await new Promise((resolve) => {
          const s = net.createServer();
          s.once("error", () => resolve(false));
          s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
        });
        if (ok) { console.log(port); return; }
      }
      process.exit(1);
    })();
  '
}

fresh_env() {
  mkdir -p "$1"/{data,config,cache,state,home,run,bin}
  cat > "$1/bin/xdg-open" <<OPEN
#!/bin/sh
echo "\$@" >> "$1/open.log"
exit 0
OPEN
  chmod +x "$1/bin/xdg-open"
}

inject_orb() {
  local dest="$1"
  mkdir -p "$(dirname "$dest")"
  node - "$ROOT/plugins/voice/src/desktop/orb.html" "$dest" <<'NODE'
const fs = require("fs");
const [source, dest] = process.argv.slice(2);
let html = fs.readFileSync(source, "utf8");
const fake = `<script>
(() => {
  const report = (text) => fetch("/report", { method: "POST", body: text }).catch(() => {});
  const makeStream = () => {
    report("mic-open");
    const track = { label: "Fixture Mic", stop() {}, addEventListener() {} };
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => makeStream(),
      enumerateDevices: async () => [{ kind: "audioinput", deviceId: "fixture", label: "Fixture Mic" }],
    },
  });
  window.AudioContext = class FakeAudioContext {
    constructor() { this.sampleRate = 16000; this.state = "running"; this.destination = {}; }
    resume() { return Promise.resolve(); }
    close() { this.state = "closed"; return Promise.resolve(); }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createGain() {
      return { gain: { value: 1 }, connect(target) { if (target && target._setGain) target._setGain(this); }, disconnect() {} };
    }
    createScriptProcessor() {
      const proc = {
        _fn: null, _gain: null, _emitted: false,
        _setGain(g) { this._gain = g; },
        connect() {
          if (!this._emitted && this._fn) {
            this._emitted = true;
            const data = new Float32Array(4096);
            const gain = proc._gain && proc._gain.gain ? Number(proc._gain.gain.value) : 1;
            data.fill(0.25 * gain);
            this._fn({ inputBuffer: { getChannelData: () => data } });
          }
        },
        disconnect() {},
      };
      Object.defineProperty(proc, "onaudioprocess", { set(v) { proc._fn = v; }, get() { return proc._fn; } });
      return proc;
    }
  };
  window.webkitAudioContext = window.AudioContext;
  setInterval(() => {
    const orb = window.__harnessOrb;
    if (orb && typeof orb.setConfig === "function" && !orb.__smokeWrapped) {
      const original = orb.setConfig.bind(orb);
      orb.setConfig = (config) => {
        report("orb-config:" + JSON.stringify(config));
        return original(config);
      };
      orb.__smokeWrapped = true;
    }
  }, 20);
})();
</script>`;
html = html.replace("</head>", fake + "\n</head>");
fs.writeFileSync(dest, html);
NODE
}

prepare_env() {
  local env="$1"
  fresh_env "$env"
  mkdir -p "$env/resources/pack/server" "$env/resources/pack/client/desktop"
  echo '{"id":"fixtureid","version":"0.5.3"}' > "$env/resources/pack/pack.json"
  echo '<!doctype html>' > "$env/resources/pack/client/index.html"
  cp "$TOOLS/fixture-start.mjs" "$env/resources/pack/server/start.mjs"
  cp "$RES/runtime.json" "$env/resources/runtime.json"
  : > "$env/resources/bwrap"
  chmod +x "$env/resources/bwrap"
  inject_orb "$env/resources/pack/client/desktop/orb.html"
  local app="$env/data/decaf-harness/app/fixtureid"
  mkdir -p "$app/server" "$app/client/desktop" "$env/data/decaf-harness/runtime/node-v24.24.0-linux-x64/bin"
  cp "$env/resources/pack/pack.json" "$app/pack.json"
  cp "$TOOLS/fixture-start.mjs" "$app/server/start.mjs"
  cp "$env/resources/pack/client/index.html" "$app/client/index.html"
  inject_orb "$app/client/desktop/orb.html"
  echo "node-v24.24.0-linux-x64" > "$app/.node-runtime"
  cat > "$env/data/decaf-harness/runtime/node-v24.24.0-linux-x64/bin/node" <<NODE
#!/bin/sh
exec "$REAL_NODE" "\$@"
NODE
  chmod +x "$env/data/decaf-harness/runtime/node-v24.24.0-linux-x64/bin/node"
  : > "$env/fixture-state.txt"
  : > "$env/open.log"
  free_port > "$env/fixture-port"
}

start_fixture_app() {
  local env="$1" out="$2" err="$3"
  shift 3
  local prefix=(env -u LC_ALL -u LC_MESSAGES -u LANGUAGE)
  "${prefix[@]}" \
    XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" \
    HOME="$env/home" LANG=C.UTF-8 \
    PATH="$env/bin:$PATH" \
    DECAF_HARNESS_RESOURCES="$env/resources" \
    FIXTURE_STATE="$env/fixture-state.txt" \
    FIXTURE_ROW_FILE="$env/voice-row.json" \
    VOICE_FIXTURE_PORT="$(cat "$env/fixture-port")" \
    FIXTURE_TRANSCRIPT="${FIXTURE_TRANSCRIPT:-hello from orb}" \
    FIXTURE_PLUGIN="${FIXTURE_PLUGIN:-1}" \
    FIXTURE_CLOSE_TO_TRAY="${FIXTURE_CLOSE_TO_TRAY:-true}" \
    "${EXTRA_VARS[@]}" \
    "$BIN" "$@" >"$out" 2>"$err" &
  APP=$!
}

start_tray() {
  local env="$1"
  TRAY_LOG="$env/tray.log"
  export TRAY_LOG
  python3 "$TOOLS/traystand.py" > "$env/tray.out" 2>&1 &
  TRAY=$!
  wait_until 15 watcher_ready || fail "tray stand-in did not start"
}
watcher_ready() { gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner org.kde.StatusNotifierWatcher 2>/dev/null | grep -q '(true,'; }
stop_tray() { [ -n "${TRAY:-}" ] && kill -9 "$TRAY" 2>/dev/null || true; wait "$TRAY" 2>/dev/null || true; TRAY=""; wait_until 5 watcher_gone || true; }

start_target() {
  local env="$1" title="${2:-Smoke Target}" class="${3:-code}"
  TARGET_LOG="$env/target.log"
  : > "$TARGET_LOG"
  TARGET_TITLE="$title" TARGET_CLASS="$class" TARGET_LOG="$TARGET_LOG" \
    python3 "$TOOLS/target.py" > "$env/target.out" 2>&1 &
  TARGET_PID=$!
  wait_until 10 target_window >/dev/null || fail "target window did not open"
  local wid
  wid="$(target_window)"
  xdotool windowfocus "$wid" 2>/dev/null || true
  xdotool mousemove --window "$wid" 180 60 click 1 2>/dev/null || true
  set_active "$wid"
  sleep 0.2
}
target_window() {
  xwininfo -root -tree 2>/dev/null | grep '"Smoke Target' | head -1 | awk '{print $1}'
}
stop_target() { [ -n "${TARGET_PID:-}" ] && kill -9 "$TARGET_PID" 2>/dev/null || true; wait "$TARGET_PID" 2>/dev/null || true; TARGET_PID=""; }

set_active() {
  local wid="$1"
  local hex
  hex="$(printf '0x%x' "$((wid))" 2>/dev/null || echo "$wid")"
  xprop -root -f _NET_ACTIVE_WINDOW 32x -set _NET_ACTIVE_WINDOW "$hex" 2>/dev/null || true
}

wait_until() {
  local timeout="$1"; shift
  local end=$(($(date +%s) + timeout))
  while [ "$(date +%s)" -lt "$end" ]; do
    if "$@"; then return 0; fi
    sleep 0.15
  done
  return 1
}

state_has() { grep -q -- "$1" "$2/fixture-state.txt" 2>/dev/null; }
file_has() { grep -q -- "$2" "$1" 2>/dev/null; }
state_count() { grep -c -- "$1" "$2/fixture-state.txt" 2>/dev/null || true; }
state_last() { grep -- "$1" "$2/fixture-state.txt" 2>/dev/null | tail -1; }
app_port() { state_last '^port:' "$1" | cut -d: -f2; }
control() {
  local env="$1" json="$2" port
  port="$(app_port "$env")"
  [ -n "$port" ] || fail "server port unknown"
  node -e '
    const [port, json] = process.argv.slice(1);
    fetch("http://127.0.0.1:" + port + "/api/test/control", { method: "POST", headers: { "content-type": "application/json" }, body: json }).then(r => r.text()).catch(() => "");
  ' "$port" "$json" >/dev/null 2>&1
}
api_put() {
  local env="$1" path="$2" body="$3" port
  port="$(app_port "$env")"
  curl -s -X PUT "http://127.0.0.1:$port$path" -H 'content-type: application/json' -d "$body" >/dev/null 2>&1 || true
}
api_get() {
  local env="$1" path="$2" port
  port="$(app_port "$env")"
  curl -s "http://127.0.0.1:$port$path" 2>/dev/null || true
}

window_by_title() {
  xwininfo -root -tree 2>/dev/null | grep "\"$1\"" | head -1 | awk '{print $1}'
}
window_line_by_title() {
  xwininfo -root -tree 2>/dev/null | grep "\"$1\"" | head -1
}
orb_window_id() { window_by_title "Decaf Harness Microphone"; }
main_window_id() {
  xwininfo -root -tree 2>/dev/null | grep '"decaf-harness"' | grep -E '1280x900' | head -1 | awk '{print $1}'
}
panel_window_id() {
  xwininfo -root -tree 2>/dev/null | grep '"decaf-harness"' | grep -E '320x420' | head -1 | awk '{print $1}'
}
splash_window_id() {
  xwininfo -root -tree 2>/dev/null | grep '"decaf-harness"' | grep -E '440x(300|500)' | head -1 | awk '{print $1}'
}
window_mapped() { [ -n "${1:-}" ] && xwininfo -id "$1" 2>/dev/null | grep -q 'Map State: IsViewable'; }
window_unmapped() { [ -n "${1:-}" ] && ! window_mapped "$1"; }
window_gone() { [ -z "${1:-}" ] || ! xwininfo -id "$1" >/dev/null 2>&1; }
geom() {
  local wid="$1" what="$2"
  xwininfo -id "$wid" 2>/dev/null | awk -F: -v key="$what" '{k=$1; gsub(/^[ \t]+|[ \t]+$/, "", k); if (k==key) {v=$2; gsub(/ /,"",v); print v}}'
}
win_x() { geom "$1" "Absolute upper-left X"; }
win_y() { geom "$1" "Absolute upper-left Y"; }
win_w() { geom "$1" "Width"; }
win_h() { geom "$1" "Height"; }

wait_main() { local env="$1"; wait_until 25 main_window_mapped || fail "main window did not open; err: $(tail -5 "$env/app.err" 2>/dev/null)"; }
main_window_mapped() {
  local wid
  wid="$(main_window_id)"
  [ -n "$wid" ] && window_mapped "$wid"
}
wait_orb() {
  local timeout="$1"
  wait_until "$timeout" orb_ready
}
orb_ready() {
  local wid
  wid="$(orb_window_id)"
  [ -n "$wid" ] && window_mapped "$wid"
}
wait_orb_width() {
  local wanted="$1" end=$(($(date +%s) + 12)) wid
  while [ "$(date +%s)" -lt "$end" ]; do
    wid="$(orb_window_id)"
    if [ -n "$wid" ] && [ "$(win_w "$wid")" = "$wanted" ]; then return 0; fi
    sleep 0.15
  done
  return 1
}
orb_gone() { [ -z "$(orb_window_id)" ]; }
panel_gone() { [ -z "$(panel_window_id)" ]; }

tray_labels() { python3 "$TOOLS/traymenu.py" "$1/tray.log" 2>/dev/null || true; }
tray_click() {
  local env="$1" label="$2" out
  out="$(python3 "$TOOLS/trayclick.py" "$env/tray.log" "$label" 2>&1)" || fail "tray item '$label': $out"
}
tray_checked() {
  local env="$1" label="$2"
  tray_labels "$env" | awk -F'|' -v label="$label" '$1==label {print $3; exit}'
}

app_pids() { python3 "$TOOLS/apppids.py" "$1" "$BIN" 2>/dev/null || true; }
server_pids() { pgrep -f "$1/data/decaf-harness/app/.*/server/start\.mjs" 2>/dev/null || true; }
server_count() { server_pids "$1" | grep -c . || true; }
no_servers_in() { [ -z "$(server_pids "$1")" ]; }
no_apps_in() { [ -z "$(app_pids "$1")" ]; }
stop_app() {
  local pids
  pids="$(app_pids "$ENV_DIR")"
  for p in $pids; do kill -TERM "$p" 2>/dev/null || true; done
  wait_until 12 no_apps_in "$ENV_DIR" || { for p in $pids; do kill -9 "$p" 2>/dev/null || true; done; }
  for p in $(server_pids "$ENV_DIR"); do kill -9 "$p" 2>/dev/null || true; done
  APP=""
  wait_until 5 no_servers_in "$ENV_DIR" || true
}

focus_target() {
  local wid
  wid="$(target_window)"
  [ -n "$wid" ] || fail "no target window"
  xdotool windowfocus "$wid" 2>/dev/null || true
  xdotool mousemove --window "$wid" 180 60 click 1 2>/dev/null || true
  set_active "$wid"
  sleep 0.15
}

key_f8() { xdotool key F8; }
press_key() { xdotool key "$1"; }

wait_state() {
  local env="$1" pattern="$2" timeout="${3:-10}"
  wait_until "$timeout" state_has "$pattern" "$env" || fail "state never had '$pattern'; state: $(tail -8 "$env/fixture-state.txt" 2>/dev/null)"
}

# ===========================================================================
# C2, C4, C8: delivery into another program, clipboard owner, orb alone
# ===========================================================================
check_delivery() {
  TITLE="the text arrives in the field in front"
  ENV_DIR="$RUN/delivery"; local env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_target "$env"
  FIXTURE_TRANSCRIPT="hello from orb" start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear"
  focus_target
  press_key F8
  wait_until 8 state_has '^mic-open' "$env" || fail "F8 did not start a recording"
  sleep 0.3
  press_key F8
  wait_state "$env" "^transcribe:even" 12
  wait_until 12 file_has "$env/target.log" '^text:hello from orb' || fail "the transcription did not arrive in the field; target: $(cat "$env/target.log" 2>/dev/null)"
  file_has "$env/target.log" '^key:F8' && fail "the program in front received F8"
  ok "$TITLE"

  TITLE="the clipboard outlives the delivery"
  sleep 5
  local clip
  clip="$(python3 "$TOOLS/readclip.py" 2>/dev/null || true)"
  [ "$clip" = "hello from orb" ] || fail "clipboard is '$clip' five seconds after the delivery"
  ok "$TITLE"

  TITLE="only the orb may deliver"
  : > "$env/target.log"
  control "$env" '{"window":"main","action":{"action":"deliver","text":"MAIN_SHOULD_NOT_PASTE"}}'
  wait_state "$env" "^main-deliver:refused" 8
  sleep 0.4
  [ ! -s "$env/target.log" ] || fail "main delivered a text: $(cat "$env/target.log")"
  tray_click "$env" "Voice capture"
  wait_until 8 panel_window_mapped || fail "panel did not open for the refused delivery"
  control "$env" '{"window":"panel","action":{"action":"deliver","text":"PANEL_SHOULD_NOT_PASTE"}}'
  wait_state "$env" "^panel-deliver:refused" 8
  sleep 0.4
  [ ! -s "$env/target.log" ] || fail "panel delivered a text: $(cat "$env/target.log")"
  ok "$TITLE"
  stop_app; stop_target; stop_tray
}

panel_window_mapped() { local wid; wid="$(panel_window_id)"; [ -n "$wid" ] && window_mapped "$wid"; }

# ===========================================================================
# C9, C13, C14, C15: the global key, change, taken key, plugin switch
# ===========================================================================
check_keys() {
  TITLE="the key works with the window hidden"
  ENV_DIR="$RUN/keys"; local env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_target "$env"
  FIXTURE_TRANSCRIPT="key text" start_fixture_app "$env" "$env/app.out" "$env/app.err" --hidden
  wait_until 15 state_has '^port:' "$env" || fail "hidden app server did not start"
  wait_orb 20 || fail "orb did not appear on a hidden start"
  local main; main="$(main_window_id)"
  if [ -n "$main" ] && window_mapped "$main"; then fail "hidden start showed the main window"; fi
  focus_target
  : > "$env/target.log"
  press_key F8
  wait_until 8 state_has '^mic-open' "$env" || fail "F8 with the main window hidden did not record"
  sleep 0.3
  press_key F8
  wait_state "$env" "^transcribe:" 12
  wait_until 10 file_has "$env/target.log" '^text:key text' || fail "the transcription did not arrive on the hidden start"
  file_has "$env/target.log" '^key:F8' && fail "F8 reached the program in front"
  sleep 2.4
  : > "$env/target.log"
  ok "$TITLE"

  TITLE="a new key without a restart"
  api_put "$env" /api/voice/settings '{"shortcut":"F9"}'
  wait_until 8 state_has 'orb-config:.*"shortcut":"F9"' "$env" || fail "the new key never reached the orb"
  sleep 0.2
  local before; before="$(state_count '^mic-open' "$env")"
  : > "$env/target.log"
  press_key F9
  wait_until 8 mic_open_changed "$env" "$before" || fail "F9 did not start a recording"
  sleep 0.3
  before="$(state_count '^transcribe:' "$env")"
  press_key F9
  wait_until 10 state_count_changed "$env" "^transcribe:" "$before" || fail "F9 did not end a recording"
  sleep 0.3
  file_has "$env/target.log" '^key:F9' && fail "F9 reached the program in front"
  : > "$env/target.log"
  press_key F8
  wait_until 5 file_has "$env/target.log" '^key:F8' || fail "F8 did not reach the program in front after the key moved to F9"
  ok "$TITLE"

  TITLE="the plugin switch owns orb and key"
  control "$env" '{"plugin":false}'
  wait_until 8 orb_gone || fail "orb stayed after the plugin turned off"
  : > "$env/target.log"
  press_key F8
  wait_until 5 file_has "$env/target.log" '^key:F8' || fail "F8 did not return to the program after the plugin turned off"
  control "$env" '{"plugin":true}'
  wait_orb 10 || fail "orb did not come back when the plugin turned on"
  sleep 0.4
  local count; count="$(state_count '^mic-open' "$env")"
  : > "$env/target.log"
  press_key F9
  wait_until 8 mic_open_changed "$env" "$count" || fail "the key did not record after the plugin turned on"
  file_has "$env/target.log" '^key:F9' && fail "the key still reached the program after the plugin turned on"
  press_key F9
  ok "$TITLE"
  stop_app; stop_target; stop_tray

  TITLE="a taken key is told and the orb still records"
  ENV_DIR="$RUN/keys-taken"; env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_target "$env"
  "$TOOLS/holdkey" F8 "$env/holdkey.ready" &
  HOLDKEY_PID=$!
  wait_until 5 test -f "$env/holdkey.ready" || fail "the other program did not take F8"
  FIXTURE_TRANSCRIPT="taken text" start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear with a taken key"
  tray_click "$env" "Voice capture"
  wait_until 8 panel_window_mapped || fail "panel did not open with a taken key"
  wait_state "$env" '"keyTaken":true' 10
  xdotool windowfocus "$(panel_window_id)" 2>/dev/null || true
  sleep 0.15
  focus_target
  wait_until 6 panel_unmapped || fail "panel stayed over the orb"
  local owid before
  owid="$(orb_window_id)"
  before="$(state_count '^mic-open' "$env")"
  xdotool mousemove $(( $(win_x "$owid") + 20 )) $(( $(win_y "$owid") + 20 )) click 1
  wait_until 8 mic_open_changed "$env" "$before" || fail "click on the orb did not record with a taken key"
  sleep 0.2
  xdotool mousemove $(( $(win_x "$owid") + 20 )) $(( $(win_y "$owid") + 20 )) click 1
  ok "$TITLE"
  kill -9 "$HOLDKEY_PID" 2>/dev/null || true; wait "$HOLDKEY_PID" 2>/dev/null || true; HOLDKEY_PID=""
  stop_app; stop_target; stop_tray
}

mic_open_changed() { local env="$1" before="$2"; local now; now="$(state_count '^mic-open' "$env")"; [ "$now" -gt "$before" ]; }
state_count_changed() { local env="$1" pattern="$2" before="$3"; local now; now="$(state_count "$pattern" "$env")"; [ "$now" -gt "$before" ]; }

# ===========================================================================
# C20, C21, C22: the movable microphone
# ===========================================================================
check_orb_window() {
  TITLE="the orb appears also on a hidden start"
  ENV_DIR="$RUN/orb"; local env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_target "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear with the main window open"
  local wid
  wid="$(orb_window_id)"
  [ "$(win_w "$wid")" = "44" ] && [ "$(win_h "$wid")" = "44" ] || fail "orb is $(win_w "$wid")x$(win_h "$wid"), not 44x44"
  stop_app
  ENV_DIR="$RUN/orb-hidden"; env="$ENV_DIR"
  prepare_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" --hidden
  wait_until 15 state_has '^port:' "$env" || fail "hidden server did not start"
  wait_orb 20 || fail "orb did not appear on a hidden start"
  wid="$(orb_window_id)"
  [ "$(win_w "$wid")" = "44" ] && [ "$(win_h "$wid")" = "44" ] || fail "hidden orb is not 44x44"
  ok "$TITLE"

  TITLE="the orb never takes the focus"
  focus_target
  local tw_orig; tw_orig="$(xdotool getwindowfocus)"
  local before; before="$(state_count '^mic-open' "$env")"
  xdotool mousemove $(( $(win_x "$wid") + 20 )) $(( $(win_y "$wid") + 20 )) click 1
  wait_until 8 mic_open_changed "$env" "$before" || fail "click on the orb did not record"
  local tw_now; tw_now="$(xdotool getwindowfocus)"
  [ "$tw_now" = "$tw_orig" ] || fail "orb took the focus: $tw_orig -> $tw_now"
  ok "$TITLE"

  TITLE="the orb stays where it was left"
  local tbefore; tbefore="$(state_count '^transcribe:' "$env")"
  # stop the recording opened by the focus check
  xdotool mousemove $(( $(win_x "$wid") + 20 )) $(( $(win_y "$wid") + 20 )) click 1
  wait_until 10 state_count_changed "$env" "^transcribe:" "$tbefore" || fail "the second click did not stop the recording"
  sleep 3
  local x0 y0 bw
  wid="$(orb_window_id)"
  x0="$(win_x "$wid")"; y0="$(win_y "$wid")"
  bw="$(state_count '^transcribe:' "$env")"
  # drag 60 px: the orb follows the pointer and records nothing
  xdotool mousemove $(( x0 + 20 )) $(( y0 + 20 )) mousedown 1
  sleep 0.05
  xdotool mousemove_relative -- 15 0; sleep 0.05
  xdotool mousemove_relative -- 45 0; sleep 0.15
  xdotool mouseup 1
  sleep 0.4
  local x1 y1
  x1="$(win_x "$wid")"; y1="$(win_y "$wid")"
  local moved=$(( x1 - x0 ))
  [ "$moved" -ge 54 ] && [ "$moved" -le 66 ] || fail "drag of 60 moved the orb by $moved ($x0 -> $x1)"
  [ "$(state_count '^transcribe:' "$env")" = "$bw" ] || fail "a drag recorded something"
  wait_state "$env" '"desktopX":' 8 || true
  # a move of 3 px is a click
  before="$(state_count '^mic-open' "$env")"
  xdotool mousemove $(( x1 + 20 )) $(( y1 + 20 )) mousedown 1 mousemove_relative -- 3 0 mouseup 1
  wait_until 8 mic_open_changed "$env" "$before" || fail "a move of 3 px was not a click"
  # stop recording
  xdotool mousemove $(( x1 + 20 )) $(( y1 + 20 )) click 1
  sleep 0.4
  # restart the app: the orb opens at the place it was left
  stop_app
  wait_until 10 no_servers_in "$env" || fail "fixture server left after restart check"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" --hidden
  wait_until 15 state_has '^port:' "$env" || fail "server did not start for the place check"
  wait_orb 20 || fail "orb did not come back after the app opened again"
  wid="$(orb_window_id)"
  local x2 y2; x2="$(win_x "$wid")"; y2="$(win_y "$wid")"
  [ "$x2" = "$x1" ] && [ "$y2" = "$y1" ] || fail "orb moved after reopening: $x1,$y1 -> $x2,$y2"
  ok "$TITLE"
  stop_app; stop_target; stop_tray
}

# ===========================================================================
# C33, C35, C39: the panel
# ===========================================================================
check_panel() {
  TITLE="the panel opens at the row of the item"
  ENV_DIR="$RUN/panel"; local env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear"
  tray_click "$env" "Voice capture"
  wait_until 8 panel_window_mapped || fail "panel did not open"
  local wid; wid="$(panel_window_id)"
  [ "$(win_w "$wid")" = "320" ] && [ "$(win_h "$wid")" = "420" ] || fail "panel is $(win_w "$wid")x$(win_h "$wid")"
  local x y; x="$(win_x "$wid")"; y="$(win_y "$wid")"
  [ "$x" = "944" ] && [ "$y" = "56" ] || fail "panel at $x,$y, expected 944,56"
  wait_state "$env" "panel-loaded:?open=voice" 8
  wait_state "$env" "panel-ready:voice" 8
  tray_click "$env" "Settings"
  wait_state "$env" "panel-open:settings" 8
  ok "$TITLE"

  TITLE="hide lasts until the next start"
  control "$env" '{"window":"panel","action":{"action":"hide"}}'
  wait_state "$env" "panel-hide:ok" 8
  wait_until 6 orb_unmapped || fail "orb stayed after Hide"
  local before; before="$(state_count '^transcribe:' "$env")"
  press_key F8
  wait_until 8 state_has '^mic-open' "$env" || fail "key did not record with the orb hidden"
  sleep 0.3
  press_key F8
  wait_state "$env" "^transcribe:" 8
  control "$env" '{"window":"panel","action":{"action":"show"}}'
  wait_state "$env" "panel-show:ok" 8
  wait_until 6 orb_ready || fail "orb did not come back after Show"
  stop_app
  wait_until 10 no_servers_in "$env" || fail "server left before reopen"
  start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb stayed hidden after a new start"
  ok "$TITLE"

  TITLE="the panel hides on blur and Escape"
  tray_click "$env" "Voice capture"
  wait_until 8 panel_window_mapped || fail "panel did not open for blur"
  wid="$(panel_window_id)"
  local lx ly
  lx=$(( $(win_x "$wid") + 80 )); ly=$(( $(win_y "$wid") + 40 ))
  xdotool mousemove "$lx" "$ly" click 1
  wait_state "$env" "panel-list-clicked" 5
  sleep 0.8
  panel_window_mapped || fail "opening the microphone list hid the panel"
  local tw; tw="$(target_window)"
  if [ -z "$tw" ]; then start_target "$env"; fi
  xdotool windowfocus "$(panel_window_id)" 2>/dev/null || true
  sleep 0.15
  focus_target
  wait_until 6 panel_unmapped || fail "panel stayed after focus moved away"
  tray_click "$env" "Settings"
  wait_until 8 panel_window_mapped || fail "panel did not reopen for Escape"
  wid="$(panel_window_id)"
  xdotool windowfocus "$wid" 2>/dev/null || true
  xdotool mousemove $(( $(win_x "$wid") + 100 )) $(( $(win_y "$wid") + 100 )) click 1
  sleep 0.2
  xdotool key Escape
  wait_state "$env" "panel-escape" 6
  wait_until 6 panel_unmapped || fail "panel stayed after Escape"
  ok "$TITLE"

  TITLE="display, opacity and on top without a restart"
  wait_orb 8 || fail "orb did not return before the live settings check"
  local owid ox oy
  owid="$(orb_window_id)"; ox="$(win_x "$owid")"; oy="$(win_y "$owid")"
  api_put "$env" /api/voice/settings '{"desktopDisplay":"docked"}'
  wait_state "$env" '"display":"docked"' 8
  wait_until 6 orb_unmapped || fail "docked idle orb stayed visible"
  press_key F8
  wait_until 8 orb_ready || fail "docked orb did not appear while recording"
  wait_state "$env" '^mic-open' 8 || true
  sleep 0.4
  local dx dy
  owid="$(orb_window_id)"; dx="$(win_x "$owid")"; dy="$(win_y "$owid")"
  [ "$dy" -ge 800 ] || fail "docked orb at y=$dy, expected near the bottom"
  press_key F8
  wait_state "$env" "^transcribe:" 10
  wait_until 8 orb_unmapped || fail "docked orb stayed visible after the dictation ended"
  api_put "$env" /api/voice/settings '{"desktopDisplay":"floating"}'
  wait_state "$env" '"display":"floating"' 8
  wait_orb 8 || fail "floating orb did not come back without a restart"
  owid="$(orb_window_id)"
  [ "$(win_x "$owid")" = "$ox" ] && [ "$(win_y "$owid")" = "$oy" ] || fail "floating orb moved after display change: $ox,$oy -> $(win_x "$owid"),$(win_y "$owid")"
  api_put "$env" /api/voice/settings '{"desktopOpacity":0.5,"desktopAlwaysOnTop":false}'
  wait_state "$env" '"opacity":0.5' 8
  wait_state "$env" '"alwaysOnTop":false' 8
  ok "$TITLE"
  stop_app; stop_target; stop_tray
}
panel_unmapped() { local wid; wid="$(panel_window_id)"; [ -z "$wid" ] || window_unmapped "$wid"; }
orb_unmapped() { local wid; wid="$(orb_window_id)"; [ -z "$wid" ] || window_unmapped "$wid"; }

# ===========================================================================
# C43, C44, C45, C46: one tray menu
# ===========================================================================
check_tray() {
  TITLE="the tray never records"
  ENV_DIR="$RUN/tray"; local env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_target "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear with the tray"
  wait_until 8 tray_item_registered "$env" || fail "tray icon was not registered"
  local before; before="$(state_count '^mic-open' "$env")"
  tray_click "$env" "Show window"
  sleep 0.2
  tray_click "$env" "Voice capture"
  wait_until 8 panel_window_mapped || fail "panel did not open from the tray"
  sleep 0.2
  tray_click "$env" "Settings"
  sleep 0.2
  tray_click "$env" "Show logs"
  sleep 0.2
  tray_click "$env" "Minimize to tray on close"
  wait_state "$env" "^general-save:true" 8
  tray_click "$env" "Quit on close"
  wait_state "$env" "^general-save:false" 8
  local after; after="$(state_count '^mic-open' "$env")"
  [ "$after" = "$before" ] || fail "the tray opened a microphone ($before -> $after)"
  ok "$TITLE"

  TITLE="the close items and the settings agree"
  wait_until 5 test "$(tray_checked "$env" "Minimize to tray on close")" = "0" || true
  local qm mm
  mm="$(tray_checked "$env" "Minimize to tray on close")"
  qm="$(tray_checked "$env" "Quit on close")"
  [ "$qm" = "1" ] && [ "$mm" = "0" ] || fail "close items are not marked alone (min=$mm quit=$qm): $(tray_labels "$env")"
  api_put "$env" /api/general-settings '{"closeToTray":true}'
  wait_state "$env" "^general-save:true" 8
  sleep 0.4
  mm="$(tray_checked "$env" "Minimize to tray on close")"; qm="$(tray_checked "$env" "Quit on close")"
  [ "$mm" = "1" ] && [ "$qm" = "0" ] || fail "a PUT of general settings did not move the mark (min=$mm quit=$qm)"
  control "$env" '{"failSettings":true}'
  tray_click "$env" "Quit on close"
  sleep 0.8
  mm="$(tray_checked "$env" "Minimize to tray on close")"; qm="$(tray_checked "$env" "Quit on close")"
  [ "$mm" = "1" ] && [ "$qm" = "0" ] || fail "a failed save moved the mark (min=$mm quit=$qm)"
  control "$env" '{"failSettings":false}'
  ok "$TITLE"

  TITLE="logs and restart of the server"
  local logs; logs="$(grep -c 'desktop\.log' "$env/open.log" 2>/dev/null || true)"
  [ "$logs" = "1" ] || fail "Show logs opened desktop.log $logs times: $(cat "$env/open.log" 2>/dev/null)"
  local old_server; old_server="$(server_pids "$env" | head -1)"
  tray_click "$env" "Restart server"
  wait_until 10 server_pid_changed "$env" "$old_server" || fail "Restart server did not start a new server"
  wait_main "$env"
  [ "$(server_count "$env")" = "1" ] || fail "Restart server left $(server_count "$env") servers"
  ok "$TITLE"

  TITLE="the orb follows the life of the server"
  tray_click "$env" "Voice capture"
  wait_until 8 panel_window_mapped || fail "panel did not open before restart"
  local old_srv; old_srv="$(server_pids "$env" | head -1)"
  tray_click "$env" "Restart server"
  wait_until 10 server_pid_changed "$env" "$old_srv" || fail "Restart server did not restart"
  wait_main "$env"
  wait_orb 15 || fail "orb did not come back after Restart server"
  [ "$(orb_window_id | wc -l)" = "1" ] || fail "more than one orb after Restart server"
  wait_until 6 panel_gone || fail "panel stayed after Restart server"
  # server ends by itself: no orb is left
  local port; port="$(app_port "$env")"
  node -e 'fetch(process.argv[1]).catch(()=>{})' "http://127.0.0.1:$port/api/test/exit" >/dev/null 2>&1 || true
  wait_until 10 orb_gone || fail "orb stayed after the server ended"
  wait_until 6 panel_gone || fail "panel stayed after the server ended"
  ok "$TITLE"

  TITLE="restart and quit leave nothing behind"
  # Start again for the process checks.
  stop_app; stop_target; stop_tray
  ENV_DIR="$RUN/tray-restart"; env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear before Restart"
  wait_until 8 tray_item_registered "$env" || fail "tray item did not register before Restart"
  local old_app old_srv old_side
  old_app="$(app_pids "$env" | head -1)"; old_srv="$(server_pids "$env" | head -1)"
  tray_click "$env" "Restart"
  wait_until 15 app_pid_changed "$env" "$old_app" || fail "Restart did not launch a new app process"
  wait_until 15 server_pid_changed "$env" "$old_srv" || fail "Restart did not start a new server"
  wait_main "$env"
  wait_orb 15 || fail "orb did not come back after Restart"
  local apps; apps="$(app_pids "$env" | grep -c . || true)"
  [ "$apps" = "1" ] || fail "Restart left $apps app processes"
  [ "$(server_count "$env")" = "1" ] || fail "Restart left $(server_count "$env") servers"
  tray_click "$env" "Quit"
  wait_until 15 no_apps_in "$env" || fail "Quit left the app running"
  wait_until 15 no_servers_in "$env" || fail "Quit left the server running"
  # Closing with "Quit on close" leaves nothing either.
  stop_tray; wait_until 5 watcher_gone || true
  ENV_DIR="$RUN/tray-quitclose"; env="$ENV_DIR"
  prepare_env "$env"
  start_tray "$env"
  FIXTURE_CLOSE_TO_TRAY=false start_fixture_app "$env" "$env/app.out" "$env/app.err"
  wait_main "$env"
  wait_orb 15 || fail "orb did not appear before Quit on close"
  local mwid; mwid="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$mwid"
  wait_until 15 no_apps_in "$env" || fail "closing with Quit on close left the app"
  wait_until 15 no_servers_in "$env" || fail "closing with Quit on close left the server"
  ok "$TITLE"
  stop_app; stop_target; stop_tray
}

server_pid_changed() { local env="$1" old="$2"; local now; now="$(server_pids "$env" | head -1)"; [ -n "$now" ] && [ "$now" != "$old" ]; }
app_pid_changed() { local env="$1" old="$2"; local now; now="$(app_pids "$env" | head -1)"; [ -n "$now" ] && [ "$now" != "$old" ]; }
tray_item_registered() { grep -q '^item:' "$1/tray.log" 2>/dev/null; }
watcher_gone() { gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner org.kde.StatusNotifierWatcher 2>/dev/null | grep -q '(false,'; }

# ===========================================================================
# Run the checks.
# ===========================================================================
RUNNING=0
run_check() {
  if [ -n "${SMOKE_ONLY:-}" ]; then
    if [ "$1" = "$SMOKE_ONLY" ]; then "$@"; return $?; fi
    return 0
  fi
  if [ -z "${SMOKE_FROM:-}" ] || [ "$RUNNING" = "1" ] || [ "$1" = "$SMOKE_FROM" ]; then
    RUNNING=1
    "$@"
    return $?
  fi
  return 0
}
run_check check_delivery
run_check check_keys
run_check check_orb_window
run_check check_panel
run_check check_tray
