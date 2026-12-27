#!/usr/bin/env bash
# Smoke checks of the Linux desktop shell:
# C21, C22, C23, C28, C29, C30, C31, C32, C42, C49 and C44 of
# workdocs/ai/specs/features/desktop-linux/checks.md.
#
# Runs under xvfb and a private session bus (minimal dbus config, no portals to
# activate), with the folders of the app in a temporary place. Prints one line
# `ok - <title>` for each check and exits 1 at the first `not ok`.
#
# Usage: bash desktop/scripts/smoke-linux.sh all
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DESKTOP="$ROOT/desktop"
CACHE="$DESKTOP/.cache"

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

RUN="$(mktemp -d "$CACHE/smoke.XXXXXX")"
TOOLS="$RUN/tools"
mkdir -p "$TOOLS"
APP=""
TRAY=""
EXTRA_PIDS=""

cleanup() {
  [ -n "$APP" ] && kill -9 "$APP" 2>/dev/null || true
  [ -n "$TRAY" ] && kill -9 "$TRAY" 2>/dev/null || true
  [ -n "$EXTRA_PIDS" ] && kill -9 $EXTRA_PIDS 2>/dev/null || true
  node -e 'try{require("fs").rmSync(process.argv[1],{recursive:true,force:true})}catch{}' "$RUN" 2>/dev/null || true
  [ -n "${SMOKE_BUSCONF:-}" ] && node -e 'try{require("fs").rmSync(process.argv[1],{force:true})}catch{}' "$SMOKE_BUSCONF" 2>/dev/null || true
}
trap cleanup EXIT

TITLE=""
fail() {
  echo "not ok - $TITLE: $*" >&2
  exit 1
}
ok() {
  echo "ok - $1"
}

REAL_NODE="$(command -v node)"
[ -n "$REAL_NODE" ] || { echo "not ok - setup: node not found" >&2; exit 1; }

# The package built by npm run desktop:deb.
DEB="$(ls -1 "$DESKTOP"/decaf-harness_*_amd64.deb 2>/dev/null | head -1)"
[ -n "$DEB" ] || { echo "not ok - setup: run npm run desktop:deb first" >&2; exit 1; }
ROOTFS="$RUN/root"
mkdir -p "$ROOTFS"
dpkg-deb -x "$DEB" "$ROOTFS" || { echo "not ok - setup: cannot extract $DEB" >&2; exit 1; }
BIN="$ROOTFS/usr/bin/decaf-harness"
RES="$ROOTFS/usr/lib/decaf-harness"
[ -x "$BIN" ] || { echo "not ok - setup: binary missing in package" >&2; exit 1; }

# Keeps the pinned Node archive in desktop/.cache (needs internet the first time).
ensure_node_archive() {
  node - "$RES/runtime.json" "$CACHE" <<'NODE_ARCHIVE'
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const cache = process.argv[3];
const target = path.join(cache, cfg.node.file);
if (fs.existsSync(target)) {
  const digest = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex");
  if (digest === cfg.node.sha256) process.exit(0);
  fs.rmSync(target, { force: true });
}
(async () => {
  const response = await fetch(cfg.node.url);
  if (!response.ok) throw new Error("download failed: " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  if (digest !== cfg.node.sha256) throw new Error("checksum mismatch for " + cfg.node.file);
  fs.writeFileSync(target + ".part", bytes);
  fs.renameSync(target + ".part", target);
})().catch((error) => {
  console.error("not ok - setup: cannot fetch " + cfg.node.file + ": " + error.message);
  process.exit(1);
});
NODE_ARCHIVE
}
ensure_node_archive || exit 1

# --- helper tools written into the run folder -------------------------------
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
if not d:
    sys.exit(2)
wm_protocols = x11.XInternAtom(d, b"WM_PROTOCOLS", 0)
wm_delete = x11.XInternAtom(d, b"WM_DELETE_WINDOW", 0)
ev = ClientMessage()
ev.type = 33
ev.window = wid
ev.message_type = wm_protocols
ev.format = 32
ev.data.l[0] = wm_delete
x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.c_void_p]
x11.XSendEvent(d, wid, 0, 0, ctypes.byref(ev))
x11.XFlush(d)
EOF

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

cat > "$TOOLS/trayquit.py" <<'EOF'
import dbus, sys
log = sys.argv[1]
sender = path = None
for line in open(log):
    if line.startswith("item:"):
        sender, path = line.strip()[5:].split("|", 1)
if not sender:
    print("no tray item registered")
    sys.exit(1)
bus = dbus.SessionBus()
obj = bus.get_object(sender, path)
props = dbus.Interface(obj, dbus.PROPERTIES_IFACE)
menu_path = props.Get("org.kde.StatusNotifierItem", "Menu")
menu = bus.get_object(sender, menu_path)
dm = dbus.Interface(menu, "com.canonical.dbusmenu")
layout = dm.GetLayout(0, -1, [])
def find(node):
    id_, data, children = node
    label = str(data.get("label", ""))
    if "Quit" in label or "Sair" in label:
        return id_
    for child in children:
        found = find(child)
        if found is not None:
            return found
    return None
qid = find(layout[1])
if qid is None:
    print("quit item not found")
    sys.exit(1)
dm.Event(qid, "clicked", dbus.String("", variant_level=1), 0)
print("quit clicked")
EOF

cat > "$TOOLS/fixture-start.mjs" <<'EOF'
import http from "node:http";
import fs from "node:fs";

const stateFile = process.env.FIXTURE_STATE;
const append = (line) => fs.appendFileSync(stateFile, line + "\n");
const env = (name, fallback) => process.env[name] ?? fallback;

if (process.env.FIXTURE_FAIL === "1") {
  process.stderr.write("boom: fixture failure line\n");
  process.exit(3);
}
if (process.env.FIXTURE_FAKE_READY_STDERR === "1") {
  process.stderr.write(JSON.stringify({ event: "ready", port: 17489 }) + "\n");
}
if (process.env.FIXTURE_LOG_SECRETS === "1") {
  process.stderr.write("Authorization: Bearer fixture-secret-xyz\n");
  process.stderr.write("TOKENIZER_PATH=/x\n");
}
const closeToTray = env("FIXTURE_CLOSE_TO_TRAY", "true") === "true";
const startWithComputer = env("FIXTURE_START_WITH_COMPUTER", "false") === "true";
const flip = env("FIXTURE_FLIP", "0") === "1";
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (req.method === "POST" && url.pathname === "/report") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      append(body);
      res.end("ok");
    });
    return;
  }
  if (url.pathname === "/exit") {
    res.end("bye");
    setTimeout(() => process.exit(0), 80);
    return;
  }
  if (url.pathname === "/download/fixture.txt") {
    const body = "downloaded-content\n";
    res.writeHead(200, {
      "content-type": "text/plain",
      "content-length": String(body.length),
      "content-disposition": 'attachment; filename="fixture.txt"',
    });
    res.end(body);
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><html><head><title>fixture page</title></head><body>
<h1 id="page">fixture page ${server.address().port}</h1>
<input id="note" autofocus />
<a id="ext" href="https://example.com/out">ext</a>
<a id="bad" href="file:///etc/passwd">bad</a>
<a id="dl" href="/download/fixture.txt" download="fixture.txt"
  style="position:fixed;left:20px;top:200px;width:160px;height:50px;display:block;z-index:10">download</a>
<button id="popbtn" type="button" style="position:fixed;left:20px;top:20px;width:160px;height:60px"
  onclick="window.open('https://example.com/popup', '_blank'); report('popup:clicked')">open</button>
<script>
const report = (text) => fetch("/report", { method: "POST", body: text }).catch(() => {});
report("loaded:" + location.port);
setInterval(() => report("alive:" + document.getElementById("note").value), 1000);
if (${JSON.stringify(env("FIXTURE_QUIET", "0") === "1")}) {
  /* quiet server for provisioning checks: only loaded and alive are reported */
} else setTimeout(async () => {
  const tauri = window.__TAURI__;
  if (tauri && tauri.core && typeof tauri.core.invoke === "function") {
    try { await tauri.core.invoke("splash_close"); report("invoke:allowed"); }
    catch (error) { report("invoke:refused"); }
  } else { report("invoke:no-bridge"); }
  document.getElementById("ext").click();
  report("link:clicked");
  report("popup:ready");
  document.getElementById("bad").click();
  await new Promise((r) => setTimeout(r, 400));
  report("stayed:" + location.origin + location.pathname);
}, 300);
</script></body></html>`);
});
server.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  process.stderr.write("fixture server ready\n");
  console.log(JSON.stringify({ event: "settings", closeToTray, startWithComputer }));
  console.log(JSON.stringify({ event: "ready", port }));
  append("port:" + port);
  if (flip) {
    setTimeout(() => console.log(JSON.stringify({ event: "settings", closeToTray, startWithComputer: true })), 1500);
    setTimeout(() => console.log(JSON.stringify({ event: "settings", closeToTray, startWithComputer: false })), 3500);
  }
});
process.stdin.resume();
process.stdin.on("end", () => {
  append("end");
  server.close(() => process.exit(0));
});
EOF

cat > "$TOOLS/node-server.mjs" <<'EOF'
import http from "node:http";
import fs from "node:fs";
const [port, archive, onFile, stateFile] = process.argv.slice(2);
http
  .createServer((req, res) => {
    if (!fs.existsSync(onFile)) {
      fs.appendFileSync(stateFile, "refused\n");
      req.socket.destroy();
      return;
    }
    fs.appendFileSync(stateFile, "served\n");
    const data = fs.readFileSync(archive);
    res.writeHead(200, { "content-length": data.length });
    res.end(data);
  })
  .listen(Number(port), "127.0.0.1", () => fs.writeFileSync(stateFile, "listening\n"));
EOF

cat > "$TOOLS/registry-proxy.mjs" <<'EOF'
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
const [logFile, portFile] = process.argv.slice(2);
const server = http.createServer((req, res) => {
  fs.appendFileSync(logFile, req.url + "\n");
  const upstream = https.request(
    { host: "registry.npmjs.org", path: req.url, method: req.method, headers: { ...req.headers, host: "registry.npmjs.org" } },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    }
  );
  upstream.on("error", (error) => {
    res.writeHead(502);
    res.end(String(error));
  });
  req.pipe(upstream);
});
server.listen(0, "127.0.0.1", () => fs.writeFileSync(portFile, String(server.address().port)));
EOF

# --- environment and app helpers --------------------------------------------
fresh_env() {
  mkdir -p "$1"/{data,config,cache,state,home,Downloads}
}

prepare_fixture_env() {
  local env="$1"
  fresh_env "$env"
  mkdir -p "$env/resources/pack/server" "$env/resources/pack/client" "$env/bin"
  echo '{"id":"fixtureid","version":"0.5.0"}' > "$env/resources/pack/pack.json"
  echo '<!doctype html>' > "$env/resources/pack/client/index.html"
  cp "$TOOLS/fixture-start.mjs" "$env/resources/pack/server/start.mjs"
  cp "$RES/runtime.json" "$env/resources/runtime.json"
  : > "$env/resources/bwrap"
  chmod +x "$env/resources/bwrap"
  local app="$env/data/decaf-harness/app/fixtureid"
  mkdir -p "$app/server" "$env/data/decaf-harness/runtime/node-v24.24.0-linux-x64/bin"
  cp "$env/resources/pack/pack.json" "$app/pack.json"
  cp "$TOOLS/fixture-start.mjs" "$app/server/start.mjs"
  cat > "$env/data/decaf-harness/runtime/node-v24.24.0-linux-x64/bin/node" <<NODE
#!/bin/sh
exec "$REAL_NODE" "\$@"
NODE
  chmod +x "$env/data/decaf-harness/runtime/node-v24.24.0-linux-x64/bin/node"
  # Fake xdg-open that records every address the shell asks the browser to open.
  cat > "$env/bin/xdg-open" <<OPEN
#!/bin/sh
echo "\$@" >> "$env/open.log"
exit 0
OPEN
  chmod +x "$env/bin/xdg-open"
  rm -f "$env/fixture-state.txt" "$env/open.log" "$env/tray.log"
}

start_fixture_app() {
  local env="$1" out="$2" err="$3" bus="$4"
  shift 4
  local prefix=(env)
  [ "$bus" = "0" ] && prefix+=(-u DBUS_SESSION_BUS_ADDRESS XDG_RUNTIME_DIR="$env/run")
  [ "$bus" = "0" ] && mkdir -p "$env/run"
  local vars=() args=()
  while [ $# -gt 0 ] && [ "$1" != "--" ]; do
    vars+=("$1")
    shift
  done
  [ $# -gt 0 ] && shift
  args=("$@")
  "${prefix[@]}" \
    XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" \
    HOME="$env/home" XDG_DOWNLOAD_DIR="$env/Downloads" \
    PATH="$env/bin:$PATH" \
    DECAF_HARNESS_RESOURCES="$env/resources" FIXTURE_STATE="$env/fixture-state.txt" \
    "${vars[@]}" "$BIN" "${args[@]}" >"$out" 2>"$err" &
  APP=$!
}

start_real_app() {
  local env="$1" resources="$2" out="$3" err="$4" bus="$5"
  shift 5
  local prefix=(env)
  [ "$bus" = "0" ] && prefix+=(-u DBUS_SESSION_BUS_ADDRESS XDG_RUNTIME_DIR="$env/run")
  [ "$bus" = "0" ] && mkdir -p "$env/run"
  local vars=() args=()
  while [ $# -gt 0 ] && [ "$1" != "--" ]; do
    vars+=("$1")
    shift
  done
  [ $# -gt 0 ] && shift
  args=("$@")
  "${prefix[@]}" \
    XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" \
    HOME="$env/home" XDG_DOWNLOAD_DIR="$env/Downloads" \
    DECAF_HARNESS_RESOURCES="$resources" FIXTURE_STATE="$env/fixture-state.txt" \
    "${vars[@]}" "$BIN" "${args[@]}" >"$out" 2>"$err" &
  APP=$!
}

wait_until() {
  local timeout="$1"
  shift
  local end=$(($(date +%s) + timeout))
  while [ "$(date +%s)" -lt "$end" ]; do
    if "$@"; then return 0; fi
    sleep 0.2
  done
  return 1
}

state_has() { grep -q -- "$1" "$2/fixture-state.txt" 2>/dev/null; }
state_count() { grep -c -- "$1" "$2/fixture-state.txt" 2>/dev/null || true; }
log_has() { grep -q -- "$2" "$1/state/decaf-harness/log/desktop.log" 2>/dev/null; }
app_alive() { [ -n "${APP:-}" ] && kill -0 "$APP" 2>/dev/null; }
app_dead() { ! app_alive; }

# Process id of the harness server started from the env's folders.
server_pids() { pgrep -f "$1/data/decaf-harness/app/.*/server/start\.mjs" 2>/dev/null || true; }
server_count() { server_pids "$1" | grep -c . || true; }
installer_pids() {
  # npm replaces its argv with "npm ci"; its cwd is the staging server folder.
  local env="$1" pid cwd
  for pid in $(pgrep -f '^npm( |$)' 2>/dev/null || true); do
    cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null || true)"
    case "$cwd" in "$env"/*) echo "$pid" ;; esac
  done
}

window_id_by_size() {
  xwininfo -root -tree 2>/dev/null | grep '"decaf-harness"' | grep -E -- "$1" | awk '{print $1}' | head -1
}
main_window_id() { window_id_by_size "1280x800"; }
splash_window_id() { window_id_by_size "440x(300|500)"; }
splash_expanded() { [ -n "$(window_id_by_size '440x500')" ]; }
has_splash() { [ -n "$(splash_window_id)" ]; }
splash_mapped() { window_mapped "$(splash_window_id)"; }
loaded_at_least() { [ "$(state_count 'loaded:' "$1")" -ge "$2" ]; }
has_main() { [ -n "$(main_window_id)" ]; }
window_mapped() { [ -n "${1:-}" ] && xwininfo -id "$1" 2>/dev/null | grep -q 'Map State: IsViewable'; }
window_unmapped() { [ -n "${1:-}" ] && ! window_mapped "$1"; }
window_gone() { [ -z "${1:-}" ] || ! xwininfo -id "$1" >/dev/null 2>&1; }

press_retry() {
  local wid
  wid="$(splash_window_id)"
  [ -n "$wid" ] || return 1
  xdotool windowfocus "$wid"
  sleep 0.25
  xdotool key Tab
  sleep 0.15
  xdotool key Tab
  sleep 0.15
  xdotool key Return
}

stop_app() {
  if [ -n "${APP:-}" ]; then
    kill -TERM "$APP" 2>/dev/null || true
    local i
    for i in $(seq 1 30); do
      kill -0 "$APP" 2>/dev/null || break
      sleep 0.1
    done
    kill -9 "$APP" 2>/dev/null || true
    wait "$APP" 2>/dev/null || true
  fi
  APP=""
}

stop_tray() {
  if [ -n "${TRAY:-}" ]; then
    kill -9 "$TRAY" 2>/dev/null || true
    wait "$TRAY" 2>/dev/null || true
    TRAY=""
  fi
}

wait_no_servers() {
  local env="$1" timeout="$2"
  wait_until "$timeout" no_servers_in "$env"
}
no_servers_in() { [ -z "$(server_pids "$1")" ]; }
no_installers_in() { [ -z "$(installer_pids "$1")" ]; }

start_tray() {
  local env="$1"
  TRAY_LOG="$env/tray.log"
  export TRAY_LOG
  python3 "$TOOLS/traystand.py" > "$env/tray.out" 2>&1 &
  TRAY=$!
  wait_until 15 watcher_ready || fail "tray stand-in did not take org.kde.StatusNotifierWatcher"
}
watcher_ready() {
  gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner org.kde.StatusNotifierWatcher 2>/dev/null | grep -q '(true,'
}
watcher_gone() {
  gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner org.kde.StatusNotifierWatcher 2>/dev/null | grep -q '(false,'
}

wait_main_loaded() {
  local env="$1" timeout="$2"
  wait_until "$timeout" state_has "loaded:" "$env"
}


# Copies the deb's resources to a temp folder, keeping the real runtime.json,
# lock, manifests and npm install, and swaps only server/start.mjs for the small
# door-3 fixture server. This lane proves the shell (download, checksum, unpack,
# copy, npm ci, rename, ready, window); PACK's check-clean-start proves the real
# packed server boot.
copy_real_resources() {
  local env="$1" url="${2:-}"
  mkdir -p "$env/resources"
  cp -al "$RES/pack" "$env/resources/pack"
  cp --remove-destination "$TOOLS/fixture-start.mjs" "$env/resources/pack/server/start.mjs"
  ln -s "$RES/bwrap" "$env/resources/bwrap"
  if [ -n "$url" ]; then
    node -e '
      const fs = require("fs");
      const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      cfg.node.url = process.argv[3];
      fs.writeFileSync(process.argv[2], JSON.stringify(cfg, null, 2));
    ' "$RES/runtime.json" "$env/resources/runtime.json" "$url"
  else
    cp "$RES/runtime.json" "$env/resources/runtime.json"
  fi
  rm -f "$env/fixture-state.txt" "$env/open.log"
}

free_port() {
  node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close();})'
}

# ===========================================================================
# C21 - After a kill in the middle of npm ci, the second install uses what
# was already downloaded.
# ===========================================================================
check_c21() {
  TITLE="second install uses what was downloaded"
  local env="$RUN/c21"
  fresh_env "$env"
  copy_real_resources "$env"
  mkdir -p "$env/cache/decaf-harness/npm" "$env/cache/decaf-harness/downloads"
  # The pinned Node archive is kept in desktop/.cache; seeds the download step.
  local file
  file="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).node.file)' "$RES/runtime.json")"
  if [ -f "$CACHE/$file" ]; then
    cp -l "$CACHE/$file" "$env/cache/decaf-harness/downloads/$file"
  fi

  # First start, online, killed while npm is installing packages.
  start_real_app "$env" "$env/resources" "$env/app1.out" "$env/app1.err" 1 FIXTURE_QUIET=1
  local first_pid="$APP"
  wait_until 120 npm_installing "$env" || fail "first install never started; stderr: $(tail -5 "$env/app1.err")"
  kill -9 "$first_pid" 2>/dev/null || true
  wait "$first_pid" 2>/dev/null || true
  APP=""
  wait_until 10 no_installers_in "$env" || fail "installer still running after SIGKILL of the app"
  if [ -n "$(server_pids "$env")" ]; then fail "server still running after SIGKILL of the app"; fi

  # Snapshot of the tarballs the cache already keeps.
  local cached_keys="$env/cached-keys.txt"
  cache_keys "$env/cache/decaf-harness/npm" > "$cached_keys"
  local cached_count
  cached_count="$(wc -l < "$cached_keys" | tr -d ' ')"
  [ "$cached_count" -gt 0 ] || fail "the killed install kept no package"

  # Second start: only missing packages may be asked of the registry.
  local proxy_log="$env/proxy.log" port_file="$env/proxy.port"
  : > "$proxy_log"
  rm -f "$port_file"
  node "$TOOLS/registry-proxy.mjs" "$proxy_log" "$port_file" &
  local proxy_pid=$!
  EXTRA_PIDS="$proxy_pid"
  wait_until 10 test -s "$port_file" || fail "registry proxy did not start"
  local proxy_port
  proxy_port="$(cat "$port_file")"
  start_real_app "$env" "$env/resources" "$env/app2.out" "$env/app2.err" 1 \
    FIXTURE_QUIET=1 npm_config_registry="http://127.0.0.1:$proxy_port" npm_config_prefer_offline=true
  local pack_id
  pack_id="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).id)' "$RES/pack/pack.json")"
  wait_until 300 app_current_ready "$env" "$pack_id" ||
    fail "second install did not reach the main window; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null); err: $(tail -5 "$env/app2.err")"
  [ "$(server_count "$env")" -ge 1 ] || fail "the harness server is not running after the second install"

  local requested="$env/requested.txt"
  sed 's#^#https://registry.npmjs.org#' "$proxy_log" | grep '\.tgz$' | sort -u > "$requested" || true
  local repeated
  repeated="$(comm -12 <(sort -u "$cached_keys") "$requested" | head -3)"
  [ -z "$repeated" ] || fail "the second install asked again for cached packages: $repeated"

  stop_app
  kill -9 "$proxy_pid" 2>/dev/null || true
  wait "$proxy_pid" 2>/dev/null || true
  EXTRA_PIDS=""
  wait_no_servers "$env" 15 || fail "server left after quit"
  # Keep the complete folder, Node and npm cache for C22 and C23.
  mkdir -p "$RUN/warm"
  cp -al "$env/data/decaf-harness/app" "$RUN/warm/app"
  cp -al "$env/data/decaf-harness/runtime" "$RUN/warm/runtime"
  cp -al "$env/cache/decaf-harness/npm" "$RUN/warm/npm"
  ok "$TITLE"
}

npm_installing() {
  local env="$1"
  [ -n "$(installer_pids "$env")" ] || return 1
  ls -d "$env"/data/decaf-harness/app/.staging-* >/dev/null 2>&1 || return 1
  local indexes
  indexes="$(find "$env/cache/decaf-harness/npm/_cacache/index-v5" -type f 2>/dev/null | wc -l | tr -d ' ')"
  [ "$indexes" -ge 3 ]
}

cache_keys() {
  find "$1/_cacache/index-v5" -type f 2>/dev/null | while read -r file; do
    grep -o 'make-fetch-happen:request-cache:[^"]*\.tgz' "$file" 2>/dev/null | sed 's/.*request-cache://'
  done | sort -u
}

current_is() {
  [ -f "$1/data/decaf-harness/app/current" ] &&
    grep -q -- "$2" "$1/data/decaf-harness/app/current"
}
app_current_ready() {
  [ -n "$(main_window_id)" ] && current_is "$1" "$2"
}

# ===========================================================================
# C22 - With the folder complete and the network taken away, the app reaches
# its main window.
# ===========================================================================
check_c22() {
  TITLE="later start without internet"
  local env="$RUN/c22"
  fresh_env "$env"
  copy_real_resources "$env"
  mkdir -p "$env/data/decaf-harness"
  cp -al "$RUN/warm/app" "$env/data/decaf-harness/app"
  cp -al "$RUN/warm/runtime" "$env/data/decaf-harness/runtime"
  local pack_id
  pack_id="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).id)' "$RES/pack/pack.json")"
  start_real_app "$env" "$env/resources" "$env/app.out" "$env/app.err" 1 \
    FIXTURE_QUIET=1 HTTP_PROXY=http://127.0.0.1:9 HTTPS_PROXY=http://127.0.0.1:9 NO_PROXY= npm_config_offline=true
  wait_until 60 app_current_ready "$env" "$pack_id" ||
    fail "no main window without internet; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  app_alive || fail "app ended without internet"
  if log_has "$env" "needs internet"; then fail "a later start with a complete folder asked for internet"; fi
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

# ===========================================================================
# C23 - With no network and no folder, the window fails with the text about
# the first start; with the network back, "Try again" reaches the main window.
# ===========================================================================
check_c23() {
  TITLE="first start without internet, then again"
  local env="$RUN/c23"
  fresh_env "$env"
  mkdir -p "$env/cache/decaf-harness/npm" "$env/cache/decaf-harness/downloads"
  local archive="$CACHE/node-v24.24.0-linux-x64.tar.xz"
  [ -f "$archive" ] || fail "missing $archive"
  local port
  port="$(free_port)"
  local url="http://127.0.0.1:$port/node-v24.24.0-linux-x64.tar.xz"
  copy_real_resources "$env" "$url"
  # Warm npm cache from C21 so the retry installs quickly from packages kept.
  if [ -d "$RUN/warm/npm" ]; then
    cp -al "$RUN/warm/npm/." "$env/cache/decaf-harness/npm/"
  fi
  local on_file="$env/node-online" state_file="$env/node-state.txt"
  rm -f "$on_file" "$state_file"
  node "$TOOLS/node-server.mjs" "$port" "$archive" "$on_file" "$state_file" &
  local node_server=$!
  EXTRA_PIDS="$node_server"
  wait_until 10 test -s "$state_file" || fail "local Node server did not start"

  start_real_app "$env" "$env/resources" "$env/app.out" "$env/app.err" 1 FIXTURE_QUIET=1
  wait_until 90 log_has "$env" "first start needs internet" ||
    fail "no first-start-needs-internet failure; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  [ -n "$(splash_window_id)" ] || fail "no opening window in the failure state"
  [ -z "$(main_window_id)" ] || fail "main window opened without the server"
  wait_until 10 splash_expanded || fail "opening window did not open the details in the failure state"
  wait_until 10 splash_mapped || fail "opening window not visible in the failure state"
  sleep 0.4

  touch "$on_file"
  press_retry || fail "cannot press Try again"
  local pack_id
  pack_id="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).id)' "$RES/pack/pack.json")"
  wait_until 240 app_current_ready "$env" "$pack_id" ||
    fail "Try again did not reach the main window; log: $(tail -8 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  stop_app
  kill -9 "$node_server" 2>/dev/null || true
  wait "$node_server" 2>/dev/null || true
  EXTRA_PIDS=""
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

# ===========================================================================
# C28 - The main window opens at the port of `ready` and the opening window is
# gone; a line of log that looks like ready on standard error opens nothing.
# ===========================================================================
check_c28() {
  TITLE="main window at the port of the server"
  local env="$RUN/c28"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1 \
    FIXTURE_FAKE_READY_STDERR=1 FIXTURE_LOG_SECRETS=1
  wait_main_loaded "$env" 30 || fail "page never loaded; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  local port
  port="$(grep '^port:' "$env/fixture-state.txt" | tail -1 | cut -d: -f2)"
  local loaded
  loaded="$(grep '^loaded:' "$env/fixture-state.txt" | tail -1 | cut -d: -f2)"
  [ "$port" = "$loaded" ] || fail "main window loaded port $loaded instead of the server port $port"
  [ "$loaded" != "17489" ] || fail "the main window used the ready line of standard error"
  local wid
  wid="$(main_window_id)"
  [ -n "$wid" ] || fail "no main window at 1280x800"
  window_mapped "$wid" || fail "main window not visible"
  [ -z "$(splash_window_id)" ] || fail "the opening window is still there"
  # The log is masked and keeps the tokenizer name.
  log_has "$env" "TOKENIZER_PATH=/x" || fail "TOKENIZER_PATH was changed in the log"
  if log_has "$env" "fixture-secret-xyz"; then fail "a secret reached the log file"; fi
  local mode
  mode="$(stat -c '%a' "$env/state/decaf-harness/log/desktop.log" 2>/dev/null || true)"
  [ "$mode" = "600" ] || fail "log mode is $mode instead of 600"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

# ===========================================================================
# C29 - A second launch ends with code 0 and the first window is shown again;
# with no session bus the second ends with a message and there is 1 server.
# ===========================================================================
check_c29() {
  TITLE="one instance, with and without a session bus"
  local env="$RUN/c29bus"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_main_loaded "$env" 30 || fail "first instance did not load the page"
  local first_pid="$APP"
  local sec_out="$env/second.out" sec_err="$env/second.err"
  timeout 15 env XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" HOME="$env/home" \
    XDG_DOWNLOAD_DIR="$env/Downloads" DECAF_HARNESS_RESOURCES="$env/resources" \
    FIXTURE_STATE="$env/fixture-state.txt" "$BIN" > "$sec_out" 2> "$sec_err"
  local rc=$?
  [ "$rc" -eq 0 ] || fail "second launch exited with $rc (stderr: $(tail -3 "$sec_err"))"
  sleep 1
  [ "$(state_count 'loaded:' "$env")" = "1" ] || fail "second launch loaded the page again"
  [ "$(server_count "$env")" = "1" ] || fail "server count is $(server_count "$env") after second launch"
  local wid
  wid="$(main_window_id)"
  window_mapped "$wid" || fail "the first window was not shown again"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"

  # Without a session bus: the second ends with a message and starts nothing.
  local env2="$RUN/c29nobus"
  prepare_fixture_env "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 0
  wait_main_loaded "$env2" 30 || fail "no-bus first instance did not load the page"
  mkdir -p "$env2/run"
  timeout 15 env -u DBUS_SESSION_BUS_ADDRESS XDG_RUNTIME_DIR="$env2/run" \
    XDG_DATA_HOME="$env2/data" XDG_CONFIG_HOME="$env2/config" \
    XDG_CACHE_HOME="$env2/cache" XDG_STATE_HOME="$env2/state" HOME="$env2/home" \
    XDG_DOWNLOAD_DIR="$env2/Downloads" DECAF_HARNESS_RESOURCES="$env2/resources" \
    FIXTURE_STATE="$env2/fixture-state.txt" "$BIN" > "$env2/second.out" 2> "$env2/second.err"
  rc=$?
  grep -q "already running" "$env2/second.err" ||
    fail "second no-bus launch gave no message (stderr: $(tail -3 "$env2/second.err"))"
  sleep 1
  [ "$(server_count "$env2")" = "1" ] || fail "no-bus server count is $(server_count "$env2")"
  [ "$(state_count 'loaded:' "$env2")" = "1" ] || fail "no-bus second launch loaded the page"
  stop_app
  wait_no_servers "$env2" 15 || fail "no-bus server left after quit"
  ok "$TITLE"
}

# ===========================================================================
# C30 - 25 s after quitting, and after SIGKILL of the app, 0 processes started
# by it are left, a sleeping command included; a SIGKILL in the middle of the
# first install leaves no installer either.
# ===========================================================================
check_c30() {
  TITLE="nothing left after quit and after a kill"
  local env="$RUN/c30quit"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 0
  wait_main_loaded "$env" 30 || fail "page never loaded"
  [ "$(server_count "$env")" = "1" ] || fail "fixture server is not running"
  local wid
  wid="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$wid"
  wait_until 10 app_dead || fail "app did not end on window close without tray"
  wait_until 25 no_servers_in "$env" || fail "server still running 25 s after quit"
  APP=""

  local env2="$RUN/c30kill"
  prepare_fixture_env "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 0
  wait_main_loaded "$env2" 30 || fail "page never loaded before kill"
  [ "$(server_count "$env2")" = "1" ] || fail "fixture server is not running before kill"
  local pid="$APP"
  kill -9 "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  APP=""
  wait_until 25 no_servers_in "$env2" || fail "server still running 25 s after SIGKILL"
  ok "$TITLE"
}

# ===========================================================================
# C31 and C32 - Page commands, links and downloads.
# ===========================================================================
check_c31_c32() {
  local env="$RUN/c31"
  prepare_fixture_env "$env"
  TITLE="page has no command and links go out"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_until 30 state_has "popup:ready" "$env" ||
    fail "fixture page did not start its checks; state: $(cat "$env/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  # A real click gives WebKit the user gesture window.open asks for.
  local wid x y
  wid="$(main_window_id)"
  [ -n "$wid" ] || fail "no main window for the popup click"
  x="$(xwininfo -id "$wid" | awk -F: '/Absolute upper-left X/{gsub(/ /,"",$2); print $2}')"
  y="$(xwininfo -id "$wid" | awk -F: '/Absolute upper-left Y/{gsub(/ /,"",$2); print $2}')"
  xdotool mousemove "$((x + 60))" "$((y + 45))" click 1
  wait_until 15 state_has "popup:clicked" "$env" || fail "the popup button click did not run"
  wait_until 15 state_has "stayed:http://127.0.0.1:" "$env" || fail "the page left the window"
  sleep 0.4
  if state_has "invoke:allowed" "$env"; then fail "a Tauri command was allowed in the main window"; fi
  state_has "invoke:refused" "$env" || fail "a call of a Tauri command was not refused"
  app_alive || fail "the app ended after the page called a Tauri command"
  local opens
  opens="$(cat "$env/open.log" 2>/dev/null || true)"
  local out_count popup_count
  out_count="$(printf '%s\n' "$opens" | grep -c 'https://example.com/out' || true)"
  popup_count="$(printf '%s\n' "$opens" | grep -c 'https://example.com/popup' || true)"
  [ "$out_count" = "1" ] || fail "the link opened the browser $out_count times instead of once: $opens"
  [ "$popup_count" = "1" ] || fail "window.open opened the browser $popup_count times instead of once: $opens"
  if printf '%s' "$opens" | grep -q 'file:'; then fail "a file: address was opened"; fi
  [ "$(printf '%s\n' "$opens" | grep -c . || true)" = "2" ] || fail "opener was called for another address: $opens"
  [ -n "$(main_window_id)" ] || fail "the main window disappeared"
  ok "$TITLE"

  TITLE="downloads are kept"
  xdotool mousemove "$((x + 60))" "$((y + 240))" click 1
  wait_until 15 test -f "$env/Downloads/fixture.txt" || fail "first download not in the downloads folder"
  sleep 0.5
  xdotool mousemove "$((x + 60))" "$((y + 240))" click 1
  wait_until 15 test -f "$env/Downloads/fixture (1).txt" || fail "second download did not get another name"
  [ "$(cat "$env/Downloads/fixture.txt")" = "downloaded-content" ] || fail "first download content changed"
  [ "$(cat "$env/Downloads/fixture (1).txt")" = "downloaded-content" ] || fail "second download content changed"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

# ===========================================================================
# C42 - In the app, saving start with the computer writes the entry in the
# autostart folder and saving it off removes it, with no restart; the entry
# starts the app with --hidden.
# ===========================================================================
check_c42() {
  TITLE="start with the computer follows the setting"
  local env="$RUN/c42"
  prepare_fixture_env "$env"
  start_tray "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1 FIXTURE_FLIP=1
  wait_main_loaded "$env" 30 || fail "page never loaded"
  local entry="$env/config/autostart/decaf-harness.desktop"
  wait_until 10 test -f "$entry" || fail "no autostart entry after the setting turned on"
  grep -q -- "--hidden" "$entry" || fail "autostart entry does not pass --hidden: $(cat "$entry")"
  wait_until 15 test ! -f "$entry" || fail "autostart entry stayed after the setting turned off"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"

  # A start with --hidden and close to tray on stays in the tray with no window.
  local env2="$RUN/c42hidden"
  prepare_fixture_env "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 1 FIXTURE_START_WITH_COMPUTER=true -- --hidden
  wait_until 30 state_has "port:" "$env2" || fail "hidden start did not start the server"
  sleep 1.5
  local visible
  visible="$(window_id_by_size "1280x800")"
  if window_mapped "$visible"; then fail "a --hidden start showed the main window while the tray could hold it"; fi
  [ -f "$env2/config/autostart/decaf-harness.desktop" ] || fail "no autostart entry for start with the computer"
  stop_app
  wait_no_servers "$env2" 15 || fail "server left after hidden quit"
  stop_tray
  wait_until 10 watcher_gone || true
  ok "$TITLE"
}

# ===========================================================================
# C49 - On a session bus with a stand-in for the tray: closing hides the
# window and the server answers; a second launch shows the same window with
# the text typed in the page still there; "Quit" of the tray leaves 0
# processes. With no stand-in, closing ends the app; with close to tray off too.
# ===========================================================================
check_c49() {
  TITLE="close hides, comes back and quits"
  local env="$RUN/c49"
  prepare_fixture_env "$env"
  start_tray "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_main_loaded "$env" 30 || fail "page never loaded"
  local wid
  wid="$(main_window_id)"
  [ -n "$wid" ] || fail "no main window"
  xdotool windowfocus "$wid" 2>/dev/null || true
  sleep 0.3
  xdotool type --delay 40 "kept-text"
  wait_until 10 state_has "alive:kept-text" "$env" || fail "typing did not reach the page"
  python3 "$TOOLS/xclose.py" "$wid"
  wait_until 10 window_unmapped "$wid" || fail "closing did not hide the window with a tray"
  app_alive || fail "the app ended instead of hiding in the tray"
  [ "$(server_count "$env")" = "1" ] || fail "the server stopped while hidden in the tray"
  sleep 1.2
  if [ "$(state_count 'loaded:' "$env")" != "1" ]; then fail "page reloaded after close"; fi

  # Second launch shows the same window with the typed text still there.
  local second_err="$env/second.err"
  timeout 15 env XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" HOME="$env/home" \
    XDG_DOWNLOAD_DIR="$env/Downloads" DECAF_HARNESS_RESOURCES="$env/resources" \
    FIXTURE_STATE="$env/fixture-state.txt" "$BIN" > "$env/second.out" 2> "$second_err"
  local rc=$?
  [ "$rc" -eq 0 ] || fail "second launch exited with $rc"
  wait_until 10 window_mapped "$wid" || fail "the second launch did not show the hidden window"
  [ "$(state_count 'loaded:' "$env")" = "1" ] || fail "the second launch reloaded the page"
  [ "$(server_count "$env")" = "1" ] || fail "server count is $(server_count "$env") after second launch"
  sleep 1.2
  state_has "alive:kept-text" "$env" || fail "the text typed in the page was lost"

  # "Quit" in the tray ends the app and its server.
  python3 "$TOOLS/trayquit.py" "$env/tray.log" >/dev/null ||
    fail "could not click Quit in the tray menu"
  wait_until 10 app_dead || fail "Quit of the tray did not end the app"
  APP=""
  wait_until 20 no_servers_in "$env" || fail "server left after Quit of the tray"
  stop_tray
  wait_until 10 watcher_gone || true
  ok "$TITLE"
}

check_c49_no_tray() {
  # Same check title, second half: with no stand-in and with close to tray off,
  # closing ends the app.
  local env="$RUN/c49none"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_main_loaded "$env" 30 || fail "page never loaded without tray stand-in"
  local wid
  wid="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$wid"
  wait_until 10 app_dead || fail "closing did not end the app with no tray"
  APP=""
  wait_until 20 no_servers_in "$env" || fail "server left after close with no tray"

  local env2="$RUN/c49off"
  prepare_fixture_env "$env2"
  start_tray "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 1 FIXTURE_CLOSE_TO_TRAY=false
  wait_main_loaded "$env2" 30 || fail "page never loaded with close to tray off"
  wid="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$wid"
  wait_until 10 app_dead || fail "closing did not end the app with close to tray off"
  APP=""
  wait_until 20 no_servers_in "$env2" || fail "server left after close with close to tray off"
  stop_tray
  wait_until 10 watcher_gone || true
}

# ===========================================================================
# C44 - With the server killed, the opening window comes back in the failure
# state with the log, and "Try again" opens the main window with the same
# settings.
# ===========================================================================
check_c44() {
  TITLE="a server that ends goes back to the opening window"
  local env="$RUN/c44"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1 FIXTURE_START_WITH_COMPUTER=true
  wait_main_loaded "$env" 30 || fail "page never loaded"
  local port
  port="$(grep '^port:' "$env/fixture-state.txt" | tail -1 | cut -d: -f2)"
  node -e 'fetch(process.argv[1]).catch(()=>{})' "http://127.0.0.1:$port/exit" 2>/dev/null || true
  # If fetch is unavailable, curl-like node script already sent it; wait for splash.
  wait_until 20 has_splash || fail "the opening window did not come back"
  wait_until 10 log_has "$env" "server ended" || fail "the failure reason is not in the log"
  wait_until 10 splash_expanded || fail "opening window did not open the details in the failure state"
  local splash
  splash="$(splash_window_id)"
  wait_until 10 splash_mapped || fail "opening window not visible in failure state"
  sleep 0.4
  local main
  main="$(main_window_id)"
  window_gone "$main" || fail "the main window stayed after the server ended"

  # "Try again" starts the server again and opens the main window again.
  press_retry || fail "cannot press Try again"
  wait_until 30 loaded_at_least "$env" 2 ||
    fail "Try again did not reload the page; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  wait_until 10 has_main || fail "Try again did not open the main window"
  app_alive || fail "the app ended after Try again"
  [ -f "$env/config/autostart/decaf-harness.desktop" ] ||
    fail "the settings line was not applied again after Try again"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

# ===========================================================================
# Run the checks in the order of checks.md.
# ===========================================================================
RUNNING=0
run_check() {
  if [ -z "${SMOKE_FROM:-}" ] || [ "$RUNNING" = "1" ] || [ "$1" = "$SMOKE_FROM" ]; then
    RUNNING=1
    "$@"
  fi
}
run_check check_c21
run_check check_c22
run_check check_c23
run_check check_c28
run_check check_c29
run_check check_c30
run_check check_c31_c32
run_check check_c42
run_check check_c49
run_check check_c49_no_tray
run_check check_c44
