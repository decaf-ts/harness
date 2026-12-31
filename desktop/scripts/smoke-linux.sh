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

# Some shells put a virtualenv python3 first; the tray stand-in and the pixel
# checks need dbus and Pillow, which the system python carries.
if [ -x /usr/bin/python3 ] && /usr/bin/python3 -c 'import dbus, PIL' >/dev/null 2>&1; then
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
  for child_file in "$RUN"/*/*.child; do
    [ -f "$child_file" ] && kill -9 "$(cat "$child_file" 2>/dev/null)" 2>/dev/null || true
  done
  if [ -n "${SMOKE_KEEP:-}" ]; then
    echo "kept smoke folder $RUN" >&2
  else
    node -e 'try{require("fs").rmSync(process.argv[1],{recursive:true,force:true})}catch{}' "$RUN" 2>/dev/null || true
  fi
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
    if label in ("Quit", "Sair"):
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

cat > "$TOOLS/trayopen.py" <<'EOF'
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
    if label in ("Show window", "Mostrar janela", "Open", "Abrir") or "Show window" in label or "Mostrar janela" in label:
        return id_
    for child in children:
        found = find(child)
        if found is not None:
            return found
    return None
oid = find(layout[1])
if oid is None:
    print("open item not found")
    sys.exit(1)
dm.Event(oid, "clicked", dbus.String("", variant_level=1), 0)
print("open clicked")
EOF

cat > "$TOOLS/fixture-start.mjs" <<'EOF'
import http from "node:http";
import fs from "node:fs";
import { spawn } from "node:child_process";

const stateFile = process.env.FIXTURE_STATE;
const append = (line) => fs.appendFileSync(stateFile, line + "\n");
const env = (name, fallback) => process.env[name] ?? fallback;

if (process.env.FIXTURE_FAIL === "1") {
  process.stderr.write(env("FIXTURE_FAIL_LINE", "boom: fixture error line") + "\n");
  process.exit(3);
}
if (process.env.FIXTURE_FAKE_READY_STDERR === "1") {
  process.stderr.write(JSON.stringify({ event: "ready", port: 17489 }) + "\n");
}
if (process.env.FIXTURE_LOG_SECRETS === "1") {
  process.stderr.write("Authorization: Bearer fixture-secret-xyz\n");
  process.stderr.write("Authorization: Basic Zml4dHVyZS1iYXNpYy1zZWNyZXQ=\n");
  process.stderr.write("x-api-key: fixture-x-key-secret\n");
  process.stderr.write('"apiKey":"fixture-json-secret"\n');
  process.stderr.write("API_KEY = fixture-eq-secret\n");
  process.stderr.write("https://fixture-token@example.com/path\n");
  process.stderr.write("TOKENIZER_PATH=/x\n");
  process.stderr.write("Cookie: session=fixture-cookie-secret\n");
  process.stderr.write("PASSWD=fixture-passwd-secret\n");
  process.stderr.write("cli --api-key fixture-option-secret now\n");
  process.stderr.write('{\\"apiKey\\":\\"fixture-escaped-secret\\"}\n');
  process.stderr.write("2026-12-27T23:04:00.000Z ERROR Error: Unknown key: fixture-reason-word\n");
  process.stderr.write("23:04:00 WARN Invalid token: fixture-invalid-token-reason\n");
  process.stderr.write("OAuth refresh token: fixture-refresh-secret-12345\n");
  process.stderr.write("the password: fixture-password-secret-999\n");
  process.stderr.write("2026-12-27T23:04:00.000Z ERROR OAuth refresh token: fixture-refresh-secret-2\n");
  process.stderr.write("23:04:00 WARN the password: fixture-password-secret-2\n");
}
const closeToTray = env("FIXTURE_CLOSE_TO_TRAY", "true") === "true";
const startWithComputer = env("FIXTURE_START_WITH_COMPUTER", "false") === "true";
const flip = env("FIXTURE_FLIP", "0") === "1";
const settingsDelay = Number(env("FIXTURE_SETTINGS_DELAY_MS", "200"));
const quiet = env("FIXTURE_QUIET", "0") === "1";

// A command the server owns (like an agent turn's shell command) and stops
// only after its orderly stop time when standard input ends.
const child =
  env("FIXTURE_CHILD_SLEEP", "0") === "1"
    ? spawn("sleep", ["120"], { stdio: "ignore" })
    : null;
if (child) {
  append("child:" + child.pid);
  fs.writeFileSync(stateFile + ".child", String(child.pid));
}

const other = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end("<!doctype html><p>other origin frame</p>");
});
await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
const otherPort = other.address().port;
append("other:" + otherPort);

function pageHtml(port) {
  const holdReady = ${JSON.stringify(env("FIXTURE_HOLD_PAGE_READY", "0") === "1")};
  return `<!doctype html><html><head><title>fixture page</title><style>
#controls a, #controls button { position: fixed; left: 20px; width: 180px; height: 36px; display: block; z-index: 10; background: #ddd; }
</style></head><body>
<h1 id="page">fixture page ${port}</h1>
<input id="note" autofocus />
<div id="controls">
  <button id="popbtn" type="button" style="top:20px" onclick="window.open('https://example.com/popup', '_blank'); report('popup:clicked')">open</button>
  <a id="ext" href="https://example.com/out" style="top:90px">ext</a>
  <a id="blank" href="https://example.com/blank" target="_blank" style="top:140px">blank</a>
  <a id="bad" href="file:///etc/passwd" style="top:190px">bad</a>
  <a id="dl" href="/download/fixture.txt" download="fixture.txt" style="top:240px">download</a>
  <a id="blobdl" download="blob-download.txt" style="top:290px">blob download</a>
  <a id="sameapp" href="/same-window" target="_blank" style="top:340px">app link</a>
</div>
<iframe id="f-srcdoc"></iframe>
<iframe id="f-sandbox" sandbox="allow-scripts"></iframe>
<iframe id="f-blob"></iframe>
<iframe id="f-other" src="http://127.0.0.1:${otherPort}/other-frame"></iframe>
<script>
const report = (text) => fetch("/report", { method: "POST", body: text }).catch(() => {});
window.addEventListener("message", (event) => {
  if (typeof event.data === "string") report(event.data);
});
const frameScript = (label, content) =>
  '<p id="v">' + content + '</p><scr' + 'ipt>parent.postMessage("frame:' + label + ':" + document.getElementById("v").textContent, "*")</scr' + 'ipt>';
document.getElementById("f-srcdoc").srcdoc = frameScript("srcdoc", "srcdoc-content");
document.getElementById("f-sandbox").srcdoc = frameScript("srcdoc-sandbox", "sandbox-content");
const blobFrameHtml = frameScript("blob", "blob-content");
document.getElementById("f-blob").src = URL.createObjectURL(new Blob([blobFrameHtml], { type: "text/html" }));
document.getElementById("blobdl").href = URL.createObjectURL(
  new Blob(["blob-download-content\\n"], { type: "text/plain" })
);
report("loaded:" + location.port);
if (!holdReady) {
  const readyBridge = window.__TAURI__;
  if (readyBridge && readyBridge.core && typeof readyBridge.core.invoke === "function") {
    readyBridge.core.invoke("page_ready").then(() => report("page_ready:ok")).catch(() => report("page_ready:refused"));
  } else { report("page_ready:no-bridge"); }
}
setInterval(() => report("alive:" + document.getElementById("note").value), 1000);
if (!${JSON.stringify(quiet)}) setTimeout(async () => {
  const tauri = window.__TAURI__;
  if (tauri && tauri.core && typeof tauri.core.invoke === "function") {
    try { await tauri.core.invoke("splash_close"); report("invoke:allowed"); }
    catch (error) { report("invoke:refused"); }
  } else { report("invoke:no-bridge"); }
  report("popup:ready");
  document.getElementById("bad").click();
  await new Promise((r) => setTimeout(r, 400));
  report("stayed:" + location.origin + location.pathname);
}, 300);
</script></body></html>`;
}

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
  if (url.pathname === "/exit-secret") {
    res.end("bye");
    process.stderr.write("API_KEY=abc-visible-secret refresh error\n");
    setTimeout(() => process.exit(2), 120);
    return;
  }
  if (url.pathname === "/same-window") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end('<!doctype html><p>same window</p><script>fetch("/report",{method:"POST",body:"same-window:"+window.innerWidth+"x"+window.innerHeight}).catch(()=>{});</script>');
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
  res.end(pageHtml(server.address().port));
});
server.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  process.stderr.write("fixture server ready\n");
  console.log(JSON.stringify({ event: "ready", port }));
  append("port:" + port);
  setTimeout(() => {
    console.log(JSON.stringify({ event: "settings", closeToTray, startWithComputer }));
    if (flip) {
      setTimeout(() => console.log(JSON.stringify({ event: "settings", closeToTray, startWithComputer: true })), 1500);
      setTimeout(() => console.log(JSON.stringify({ event: "settings", closeToTray, startWithComputer: false })), 3500);
    }
  }, settingsDelay);
});
let stopping = false;
process.stdin.resume();
process.stdin.on("end", () => {
  if (stopping) return;
  stopping = true;
  append("eof");
  const delay = Number(env("FIXTURE_STOP_DELAY_MS", "0"));
  setTimeout(() => {
    if (child) {
      try { process.kill(child.pid, "SIGKILL"); } catch {}
    }
    append("stopped");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 200);
  }, delay);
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

cat > "$TOOLS/fake-llm.mjs" <<'EOF'
import http from "node:http";
import fs from "node:fs";
const portFile = process.argv[2];
const visualHtml = `<style>
body{margin:0;font-family:system-ui,sans-serif;background:linear-gradient(135deg,#0f172a,#1e293b);color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh}
.card{padding:24px 28px;border-radius:16px;background:linear-gradient(135deg,#6366f1,#06b6d4);box-shadow:0 12px 30px rgba(0,0,0,.35);max-width:420px}
h1{margin:0 0 8px;font-size:22px}p{margin:0;opacity:.92;font-size:14px;line-height:1.4}
.bars{display:flex;gap:8px;margin-top:16px}.bar{height:8px;border-radius:4px;background:rgba(255,255,255,.85)}
</style><div class="card"><h1>Generated visual</h1><p>Rendered by the GenUI sandboxed srcdoc frame inside the real Decaf Harness window.</p><div class="bars"><div class="bar" style="width:42px"></div><div class="bar" style="width:74px"></div><div class="bar" style="width:56px"></div></div></div>`;
const spec = { title: "Generated visual", items: [{ type: "visual", title: "Generated visual", html: visualHtml }] };
const content = "Here is a generated visual:\n\n```decaf-ui\n" + JSON.stringify(spec) + "\n```\n";
const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url.startsWith("/v1/models")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "genui-demo", object: "model", created: 1700000000, owned_by: "local" }] }));
    return;
  }
  if (req.method === "POST" && req.url.includes("/chat/completions")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      let parsed = {};
      try { parsed = JSON.parse(body); } catch {}
      const model = parsed.model || "genui-demo";
      if (parsed.stream === false) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "chatcmpl-demo", object: "chat.completion", created: 1700000000, model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      const chunks = [content.slice(0, 40), content.slice(40, 900), content.slice(900)];
      let i = 0;
      const timer = setInterval(() => {
        if (i < chunks.length) {
          res.write("data: " + JSON.stringify({ id: "chatcmpl-demo", object: "chat.completion.chunk", created: 1700000000, model, choices: [{ index: 0, delta: { content: chunks[i] }, finish_reason: null }] }) + "\n\n");
          i += 1;
        } else if (i === chunks.length) {
          res.write("data: " + JSON.stringify({ id: "chatcmpl-demo", object: "chat.completion.chunk", created: 1700000000, model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }) + "\n\n");
          res.write("data: [DONE]\n\n");
          res.end();
          i += 1;
          clearInterval(timer);
        }
      }, 30);
    });
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: { message: "not found " + req.url } }));
});
server.listen(0, "127.0.0.1", () => fs.writeFileSync(portFile, String(server.address().port)));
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
  mkdir -p "$1"/{data,config,cache,state,home,run}
  mkdir -p "$1/home/CustomDownloads"
  printf 'XDG_DOWNLOAD_DIR="$HOME/CustomDownloads"\n' > "$1/config/user-dirs.dirs"
}
downloads_of() { echo "$1/home/CustomDownloads"; }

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
  echo "node-v24.24.0-linux-x64" > "$app/.node-runtime"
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
    HOME="$env/home" \
    PATH="$env/bin:$PATH" \
    DECAF_HARNESS_RESOURCES="$env/resources" FIXTURE_STATE="$env/fixture-state.txt" \
    "${vars[@]}" "${SMOKE_BIN:-$BIN}" "${args[@]}" >"$out" 2>"$err" &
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
    HOME="$env/home" \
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
log_has() { grep -Fq -- "$2" "$1/state/decaf-harness/log/desktop.log" 2>/dev/null; }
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
main_window_id() { window_id_by_size "1280x900"; }
splash_window_id() { window_id_by_size "440x(300|500)"; }
splash_expanded() { [ -n "$(window_id_by_size '440x500')" ]; }
has_splash() { [ -n "$(splash_window_id)" ]; }
splash_mapped() { window_mapped "$(splash_window_id)"; }
loaded_at_least() { [ "$(state_count 'loaded:' "$1")" -ge "$2" ]; }
has_main() { [ -n "$(main_window_id)" ]; }
window_mapped() { [ -n "${1:-}" ] && xwininfo -id "$1" 2>/dev/null | grep -q 'Map State: IsViewable'; }
window_unmapped() { [ -n "${1:-}" ] && ! window_mapped "$1"; }
window_gone() { [ -z "${1:-}" ] || ! xwininfo -id "$1" >/dev/null 2>&1; }
main_window_hidden() {
  local wid
  wid="$(main_window_id)"
  [ -z "$wid" ] || ! window_mapped "$wid"
}
main_window_mapped() {
  local wid
  wid="$(main_window_id)"
  [ -n "$wid" ] && window_mapped "$wid"
}
tray_item_registered() { grep -q '^item:' "$1/tray.log" 2>/dev/null; }
child_gone() {
  local env="$1" pid="$2"
  [ -n "$pid" ] || return 0
  ! kill -0 "$pid" 2>/dev/null
}
process_gone() {
  local pid="$1"
  [ -n "$pid" ] || return 0
  if ! kill -0 "$pid" 2>/dev/null; then return 0; fi
  local state
  state="$(awk '{print $3}' "/proc/$pid/stat" 2>/dev/null || true)"
  [ "$state" = "Z" ]
}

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


# Copies the deb's real resources (pack, runtime.json, bwrap) to a temp folder:
# the real packed server, lock, manifests and npm install are used as they are;
# only the Node download address can be pointed at the local fixture server.
copy_real_resources() {
  local env="$1" url="${2:-}"
  mkdir -p "$env/resources"
  cp -al "$RES/pack" "$env/resources/pack"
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
real_app_port() {
  local env="$1" port
  for port in 17480 17481 17482 17483 17484 17485 17486 17487 17488 17489; do
    if curl -sf --max-time 1 "http://127.0.0.1:$port/api/workspaces" >/dev/null 2>&1; then
      echo "$port"
      return 0
    fi
  done
  local logged
  logged="$(grep -ao '127\.0\.0\.1:[0-9]*' "$env/state/decaf-harness/log/desktop.log" 2>/dev/null | tail -1 | cut -d: -f2)"
  [ -n "$logged" ] && curl -sf --max-time 1 "http://127.0.0.1:$logged/api/workspaces" >/dev/null 2>&1 && echo "$logged"
}

api_json_file() {
  local port="$1" method="$2" path="$3" body="${4:-}" out="$5"
  if [ -n "$body" ]; then
    curl -s -X "$method" "http://127.0.0.1:$port/api$path" -H 'content-type: application/json' -d "$body" > "$out"
  else
    curl -s -X "$method" "http://127.0.0.1:$port/api$path" > "$out"
  fi
  node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log((o.session&&o.session.sessionId)||o.sessionId||(o.workspace&&o.workspace.workspaceId)||o.workspaceId||o.id||"")' "$out" 2>/dev/null
}

wait_home_card() {
  local env="$1" i wid wy
  for i in $(seq 1 50); do
    wid="$(main_window_id)"
    [ -n "$wid" ] || { sleep 0.5; continue; }
    wy="$(xwininfo -id "$wid" | awk -F: '/Absolute upper-left Y/{gsub(/ /,"",$2); print $2}')"
    ffmpeg -loglevel error -y -f x11grab -video_size 1280x1024 -i "$DISPLAY" -frames:v 1 "$env/home.png" >/dev/null 2>&1 || true
    if python3 - "$env/home.png" "$wy" <<'PYHOME'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
# The light "Start Session" button of the workspace card on Home; the
# onboarding window is dark at this point. Count bright pixels inside the
# button so the text antialiasing at its centre does not decide the check.
bright = 0
for y in range(int(sys.argv[2]) + 405, int(sys.argv[2]) + 420):
    for x in range(485, 586):
        r, g, b = im.getpixel((x, y))
        if (0.299 * r + 0.587 * g + 0.114 * b) > 150:
            bright += 1
raise SystemExit(0 if bright > 500 else 1)
PYHOME
    then return 0; fi
    sleep 0.5
  done
  return 1
}

# B1/B2 in the real application served by the pack: a generated GenUI visual
# (sandboxed srcdoc frame) and a PDF preview (blob frame) rendered in the real
# window with the real client and server.
check_real_app_visual_preview() {
  TITLE="real app renders a generated visual and a PDF preview"
  local warm="${SMOKE_WARM:-$RUN/warm}"
  [ -d "$warm/app" ] || fail "the prepared app from C21 is missing"
  local env="$RUN/c31real"
  fresh_env "$env"
  copy_real_resources "$env"
  mkdir -p "$env/data/decaf-harness" "$env/cache/decaf-harness"
  cp -al "$warm/app" "$env/data/decaf-harness/app"
  cp -al "$warm/runtime" "$env/data/decaf-harness/runtime"
  cp -al "$warm/npm" "$env/cache/decaf-harness/npm"
  local project="$env/home/project"
  mkdir -p "$project"
  echo "hello" > "$project/notes.txt"
  python3 - "$project" <<'PYPDF'
import os, sys, zipfile
p = sys.argv[1]
pdf = b"""%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 55>>stream
BT /F1 18 Tf 30 100 Td (Harness PDF preview) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
"""
open(os.path.join(p, "sample.pdf"), "wb").write(pdf)
doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Harness Word preview</w:t></w:r></w:p></w:body></w:document>'
with zipfile.ZipFile(os.path.join(p, "sample.docx"), "w") as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr("word/document.xml", doc)
PYPDF
  local port_file="$env/fake.port"
  node "$TOOLS/fake-llm.mjs" "$port_file" > "$env/fake.out" 2> "$env/fake.err" &
  local fake_pid=$!
  EXTRA_PIDS="$fake_pid"
  wait_until 10 test -s "$port_file" || fail "fake LLM server did not start"
  local fake_port
  fake_port="$(cat "$port_file")"
  start_real_app "$env" "$env/resources" "$env/app.out" "$env/app.err" 1 LANG=C.UTF-8
  local port=""
  local i
  for i in $(seq 1 120); do
    port="$(real_app_port "$env" || true)"
    [ -n "$port" ] && main_window_mapped && break
    sleep 0.5
  done
  [ -n "$port" ] || fail "real app server did not answer; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  wait_until 20 main_window_mapped || fail "real app main window is not visible"
  sleep 1.5
  local ws_id
  ws_id="$(api_json_file "$port" POST /workspaces "{\"path\":\"$project\",\"title\":\"Demo\"}" "$env/ws.json")"
  [ -n "$ws_id" ] || fail "could not create workspace in real app: $(head -c 300 "$env/ws.json")"
  api_json_file "$port" POST /providers "{\"id\":\"local-demo\",\"label\":\"Local Demo\",\"baseUrl\":\"http://127.0.0.1:$fake_port/v1\",\"protocol\":\"openai-completions\",\"models\":[\"genui-demo\"],\"defaultModel\":\"genui-demo\",\"enabled\":true}" "$env/prov.json" >/dev/null
  api_json_file "$port" PUT /providers/local-demo "{\"baseUrl\":\"http://127.0.0.1:$fake_port/v1\",\"protocol\":\"openai-completions\",\"models\":[\"genui-demo\"],\"defaultModel\":\"genui-demo\",\"enabled\":true,\"apiKey\":\"demo-key\",\"apiKeyOrigin\":\"http://127.0.0.1:$fake_port\"}" "$env/prov2.json" >/dev/null
  local session_id
  session_id="$(api_json_file "$port" POST /sessions "{\"title\":\"Visual demo\",\"workspaceId\":\"$ws_id\",\"provider\":\"local-demo\",\"model\":\"genui-demo\"}" "$env/session.json")"
  [ -n "$session_id" ] || fail "could not create session in real app: $(head -c 300 "$env/session.json")"
  api_json_file "$port" POST "/sessions/$session_id/messages" '{"content":"Show me a generated visual","provider":"local-demo","model":"genui-demo"}' "$env/message.json" >/dev/null
  local events_ok=0
  for i in $(seq 1 60); do
    curl -s "http://127.0.0.1:$port/api/sessions/$session_id/events" > "$env/events.json"
    if grep -Fq '"type":"assistant/message"' "$env/events.json" && grep -Fq 'decaf-ui' "$env/events.json"; then
      events_ok=1
      break
    fi
    sleep 0.5
  done
  [ "$events_ok" = "1" ] || fail "the real server did not store the assistant visual message; events: $(head -c 400 "$env/events.json")"
  # The first page opened the onboarding on an empty install and stored the
  # step it showed there. A provider and a workspace now exist: finish the
  # onboarding progress and open the app again so Home opens directly.
  sleep 4
  for i in $(seq 1 20); do
    api_json_file "$port" PUT /general-settings '{"onboarding":"done"}' "$env/onboarding.json" >/dev/null
    sleep 0.5
    if curl -s "http://127.0.0.1:$port/api/general-settings" | grep -Fq '"onboarding":"done"'; then
      sleep 0.5
      if curl -s "http://127.0.0.1:$port/api/general-settings" | grep -Fq '"onboarding":"done"'; then break; fi
    fi
  done
  stop_app
  wait_no_servers "$env" 15 || fail "server left after the first visual setup"
  start_real_app "$env" "$env/resources" "$env/app.out" "$env/app.err" 1 LANG=C.UTF-8
  port=""
  for i in $(seq 1 120); do
    port="$(real_app_port "$env" || true)"
    [ -n "$port" ] && main_window_mapped && break
    sleep 0.5
  done
  [ -n "$port" ] || fail "real app server did not answer after reopen; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  wait_until 20 main_window_mapped || fail "real app main window is not visible after reopen"
  sleep 1.5
  local wid
  wid="$(main_window_id)"
  wait_home_card "$env" || fail "the workspace card did not appear in the real app after reopen"
  click_window "$wid" 535 412
  sleep 4
  click_window "$wid" 90 281
  sleep 4
  ffmpeg -loglevel error -y -f x11grab -video_size 1280x1024 -i "$DISPLAY" -frames:v 1 "$env/visual.png" || fail "could not take the visual screenshot"
  if ! python3 - "$env/visual.png" <<'PYVIS'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
pix = im.load()
blue = 0
for y in range(320, min(680, im.height)):
    for x in range(300, min(1150, im.width)):
        r, g, b = pix[x, y]
        if b > r + 30 and b > 100:
            blue += 1
if blue < 2000:
    raise SystemExit("the generated visual did not render in the real window (blue pixels %d)" % blue)
PYVIS
  then fail "the generated visual did not render in the real window"; fi

  # Now open a PDF preview in the real app's Files tab (blob: iframe).
  click_window "$wid" 1257 21
  sleep 2
  click_window "$wid" 1227 238
  sleep 3
  click_window "$wid" 1050 273
  sleep 4
  ffmpeg -loglevel error -y -f x11grab -video_size 1280x1024 -i "$DISPLAY" -frames:v 1 "$env/pdf.png" || fail "could not take the preview screenshot"
  if ! python3 - "$env/pdf.png" <<'PYPREV'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
pix = im.load()
dark = 0
for y in range(280, min(620, im.height)):
    for x in range(980, min(1270, im.width)):
        r, g, b = pix[x, y]
        if 0.299 * r + 0.587 * g + 0.114 * b < 100:
            dark += 1
if dark < 2000:
    raise SystemExit("the PDF preview did not render in the real window (dark pixels %d)" % dark)
PYPREV
  then fail "the PDF preview did not render in the real window"; fi
  stop_app
  kill -9 "$fake_pid" 2>/dev/null || true
  wait "$fake_pid" 2>/dev/null || true
  EXTRA_PIDS=""
  wait_no_servers "$env" 15 || fail "server left after the real app check"
  ok "$TITLE"
}

# F1: the real packed server survives its output pipes closing when the app
# dies, and its pty disposers end a terminal program that ignores
# SIGHUP/SIGTERM/SIGINT on close, SIGTERM and SIGKILL of the app.
check_real_terminal_stop() {
  TITLE="real server stops a signal-ignoring terminal program on close, SIGTERM and SIGKILL"
  local warm="${SMOKE_WARM:-$RUN/warm}"
  [ -d "$warm/app" ] || fail "the prepared app from C21 is missing"
  local python_bin="/usr/bin/python3"
  [ -x "$python_bin" ] || python_bin="$(command -v python3)"
  local round
  for round in close term kill; do
    local env="$RUN/f1-$round"
    fresh_env "$env"
    copy_real_resources "$env"
    mkdir -p "$env/data/decaf-harness" "$env/cache/decaf-harness"
    cp -al "$warm/app" "$env/data/decaf-harness/app"
    cp -al "$warm/runtime" "$env/data/decaf-harness/runtime"
    cp -al "$warm/npm" "$env/cache/decaf-harness/npm"
    start_real_app "$env" "$env/resources" "$env/app.out" "$env/app.err" 1 LANG=C.UTF-8
    local app_pid="$APP"
    local port="" i
    for i in $(seq 1 120); do
      port="$(real_app_port "$env" || true)"
      [ -n "$port" ] && main_window_mapped && break
      sleep 0.5
    done
    [ -n "$port" ] || fail "$round: real app server did not answer; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
    wait_until 20 main_window_mapped || fail "$round: real app main window is not visible"
    cat > "$env/pty_ignore.py" <<'PYIGNORE'
import signal, time
for sig in (signal.SIGHUP, signal.SIGTERM, signal.SIGINT):
    signal.signal(sig, signal.SIG_IGN)
while True:
    time.sleep(0.2)
PYIGNORE
    node -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({argv:[process.argv[2], process.argv[3]], rows:24, cols:80}))' \
      "$env/pty.json" "$python_bin" "$env/pty_ignore.py"
    local response="$env/pty.out" opened=0
    for i in $(seq 1 40); do
      if curl -sf -X POST "http://127.0.0.1:$port/api/terminal/pty/sessions" \
          -H 'content-type: application/json' --data-binary @"$env/pty.json" > "$response" &&
        node -e 'const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.exit(o.info&&o.info.pid?0:1)' "$response" 2>/dev/null; then
        opened=1
        break
      fi
      sleep 0.3
    done
    [ "$opened" = "1" ] || fail "$round: could not open terminal pty: $(head -c 300 "$response" 2>/dev/null)"
    local pty_pid
    pty_pid="$(node -e 'const fs=require("fs"); const o=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); console.log((o.info&&o.info.pid)||o.pid||"");' "$response")"
    [ -n "$pty_pid" ] || fail "$round: pty response has no pid: $(head -c 300 "$response")"
    EXTRA_PIDS="${EXTRA_PIDS:-} $pty_pid"
    kill -0 "$pty_pid" 2>/dev/null || fail "$round: terminal program did not start"
    case "$round" in
      close) python3 "$TOOLS/xclose.py" "$(main_window_id)" ;;
      term) kill -TERM "$app_pid" 2>/dev/null || true ;;
      kill) kill -KILL "$app_pid" 2>/dev/null || true ;;
    esac
    wait_until 10 app_dead || fail "$round: app did not end"
    wait "$APP" 2>/dev/null || true
    APP=""
    wait_until 15 no_servers_in "$env" ||
      fail "$round: server left after app end: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
    wait_until 15 process_gone "$pty_pid" ||
      fail "$round: terminal program $pty_pid survived the $round end of the app"
  done
  EXTRA_PIDS=""
  ok "$TITLE"
}

check_page_ready() {
  TITLE="the main window waits for page_ready or its limit"
  local env="$RUN/pageready"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_main_loaded "$env" 30 || fail "page never loaded"
  wait_until 15 state_has "page_ready:ok" "$env" || fail "the fixture page did not report page_ready: $(tail -5 "$env/fixture-state.txt" 2>/dev/null)"
  wait_until 10 main_window_mapped || fail "the main window stayed hidden after page_ready"
  [ -z "$(splash_window_id)" ] || fail "the opening window is still there after page_ready"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"

  local env2="$RUN/pageready-limit"
  prepare_fixture_env "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 1 FIXTURE_HOLD_PAGE_READY=1
  wait_main_loaded "$env2" 30 || fail "page never loaded without page_ready"
  sleep 0.5
  if main_window_mapped; then fail "the main window showed before page_ready without waiting for the limit"; fi
  wait_until 15 main_window_mapped || fail "the main window stayed hidden after the page_ready limit"
  [ -z "$(splash_window_id)" ] || fail "the opening window is still there after the page_ready limit"
  stop_app
  wait_no_servers "$env2" 15 || fail "server left after quit without page_ready"
  ok "$TITLE"
}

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
  [ -n "$wid" ] || fail "no main window at 1280x900"
  window_mapped "$wid" || fail "main window not visible"
  [ -z "$(splash_window_id)" ] || fail "the opening window is still there"
  # The log is masked and keeps the tokenizer name.
  log_has "$env" "TOKENIZER_PATH=/x" || fail "TOKENIZER_PATH was changed in the log"
  log_has "$env" "Error: Unknown key: fixture-reason-word" ||
    fail "the error reason word was masked in the log: $(grep -F 'Unknown key' "$env/state/decaf-harness/log/desktop.log" | tail -1)"
  log_has "$env" "Invalid token: fixture-invalid-token-reason" ||
    fail "the invalid-token reason word was masked in the log: $(grep -F 'Invalid token' "$env/state/decaf-harness/log/desktop.log" | tail -1)"
  for secret in fixture-secret-xyz Zml4dHVyZS1iYXNpYy1zZWNyZXQ= fixture-x-key-secret fixture-json-secret fixture-eq-secret fixture-token fixture-cookie-secret fixture-passwd-secret fixture-option-secret fixture-escaped-secret fixture-refresh-secret-12345 fixture-refresh-secret-2 fixture-password-secret-999 fixture-password-secret-2; do
    if log_has "$env" "$secret"; then fail "a secret reached the log file: $secret"; fi
  done
  log_has "$env" "cli --api-key *** now" || fail "the --api-key option value was not masked"
  log_has "$env" '{\"apiKey\":\"***\"}' || fail "the escaped JSON secret was not masked"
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
    DECAF_HARNESS_RESOURCES="$env/resources" \
    FIXTURE_STATE="$env/fixture-state.txt" "$BIN" > "$sec_out" 2> "$sec_err"
  local rc=$?
  [ "$rc" -eq 0 ] || fail "second launch exited with $rc (stderr: $(tail -3 "$sec_err"))"
  sleep 1
  [ "$(state_count 'loaded:' "$env")" = "1" ] || fail "second launch loaded the page again"
  [ "$(server_count "$env")" = "1" ] || fail "server count is $(server_count "$env") after second launch"
  local wid
  wid="$(main_window_id)"
  window_mapped "$wid" || fail "the first window was not shown again"

  # A launch without a session bus against the first with a bus: the same
  # lock refuses it and only one server writes the folders.
  timeout 15 env -u DBUS_SESSION_BUS_ADDRESS XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" HOME="$env/home" \
    DECAF_HARNESS_RESOURCES="$env/resources" \
    FIXTURE_STATE="$env/fixture-state.txt" "$BIN" > "$env/mixed.out" 2> "$env/mixed.err"
  rc=$?
  [ "$rc" -eq 0 ] || fail "mixed launch without bus exited with $rc (stderr: $(tail -3 "$env/mixed.err"))"
  grep -q "already running" "$env/mixed.err" ||
    fail "mixed launch without bus gave no message (stderr: $(tail -3 "$env/mixed.err"))"
  sleep 1
  [ "$(server_count "$env")" = "1" ] || fail "mixed launch without bus started another server: $(server_count "$env")"
  [ "$(state_count 'loaded:' "$env")" = "1" ] || fail "mixed launch without bus loaded the page again"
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
    DECAF_HARNESS_RESOURCES="$env2/resources" \
    FIXTURE_STATE="$env2/fixture-state.txt" "$BIN" > "$env2/second.out" 2> "$env2/second.err"
  rc=$?
  grep -q "already running" "$env2/second.err" ||
    fail "second no-bus launch gave no message (stderr: $(tail -3 "$env2/second.err"))"
  sleep 1
  [ "$(server_count "$env2")" = "1" ] || fail "no-bus server count is $(server_count "$env2")"
  [ "$(state_count 'loaded:' "$env2")" = "1" ] || fail "no-bus second launch loaded the page"

  # A launch with a session bus against the first without one: the lock
  # still owns the place; the bus cannot show a window that has no bus.
  timeout 15 env XDG_DATA_HOME="$env2/data" XDG_CONFIG_HOME="$env2/config" \
    XDG_CACHE_HOME="$env2/cache" XDG_STATE_HOME="$env2/state" HOME="$env2/home" \
    DECAF_HARNESS_RESOURCES="$env2/resources" \
    FIXTURE_STATE="$env2/fixture-state.txt" "$BIN" > "$env2/mixed.out" 2> "$env2/mixed.err"
  rc=$?
  [ "$rc" -eq 0 ] || fail "mixed launch with bus exited with $rc (stderr: $(tail -3 "$env2/mixed.err"))"
  grep -q "already running" "$env2/mixed.err" ||
    fail "mixed launch with bus gave no message (stderr: $(tail -3 "$env2/mixed.err"))"
  sleep 1
  [ "$(server_count "$env2")" = "1" ] || fail "mixed launch with bus started another server: $(server_count "$env2")"
  [ "$(state_count 'loaded:' "$env2")" = "1" ] || fail "mixed launch with bus loaded the page again"
  stop_app
  wait_no_servers "$env2" 15 || fail "no-bus server left after quit"

  # Opening the app again while it is closing: the new launch waits for the
  # old one to end and starts normally, never showing a dying window.
  local env3="$RUN/c29quitting"
  prepare_fixture_env "$env3"
  start_fixture_app "$env3" "$env3/app.out" "$env3/app.err" 1 FIXTURE_STOP_DELAY_MS=4000
  wait_main_loaded "$env3" 30 || fail "quitting check: first instance did not load"
  local old_pid="$APP"
  local old_wid
  old_wid="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$old_wid"
  wait_until 5 window_unmapped "$old_wid" || fail "quitting check: the closing window did not hide"
  sleep 0.2
  start_fixture_app "$env3" "$env3/second.out" "$env3/second.err" 1
  local second_pid="$APP"
  wait_until 20 loaded_at_least "$env3" 2 ||
    fail "second launch during closing did not start normally; state: $(cat "$env3/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  wait_until 10 app_dead "$old_pid" || true
  kill -0 "$second_pid" 2>/dev/null || fail "the second launch ended while the first was closing"
  wait_until 15 main_window_mapped || fail "the second launch opened no window"
  [ "$(server_count "$env3")" = "1" ] || fail "quitting check: server count is $(server_count "$env3")"
  stop_app
  wait_no_servers "$env3" 15 || fail "quitting check: server left after quit"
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
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 0 \
    FIXTURE_CHILD_SLEEP=1 FIXTURE_STOP_DELAY_MS=5000
  wait_main_loaded "$env" 30 || fail "page never loaded"
  [ "$(server_count "$env")" = "1" ] || fail "fixture server is not running"
  local child
  child="$(cat "$env/fixture-state.txt.child" 2>/dev/null || true)"
  [ -n "$child" ] && kill -0 "$child" 2>/dev/null || fail "the server's sleeping command did not start"
  local wid
  wid="$(main_window_id)"
  local started
  started="$(date +%s)"
  python3 "$TOOLS/xclose.py" "$wid"
  python3 "$TOOLS/xclose.py" "$wid"
  # The window leaves the screen at once, while the server gets its 5 s.
  wait_until 2 main_window_hidden || fail "the window stayed on screen while the server was ending"
  wait_until 10 state_has "stopped" "$env" ||
    fail "the server was not given its time to stop on close; state: $(cat "$env/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  wait_until 15 app_dead || fail "app did not end after the server stopped"
  local elapsed=$(( $(date +%s) - started ))
  [ "$elapsed" -ge 4 ] || fail "the app did not wait for the server's orderly stop ($elapsed s)"
  wait "$APP" 2>/dev/null || true
  APP=""
  wait_until 10 child_gone "$env" "$child" || fail "the server's sleeping command was left after close"
  wait_until 5 no_servers_in "$env" || fail "fixture server left after close"

  # SIGKILL of the app: the server is not killed with it; it ends by its input
  # and stops its sleeping command within its own time.
  local env2="$RUN/c30kill"
  prepare_fixture_env "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 0 \
    FIXTURE_CHILD_SLEEP=1 FIXTURE_STOP_DELAY_MS=5000
  wait_main_loaded "$env2" 30 || fail "page never loaded before kill"
  [ "$(server_count "$env2")" = "1" ] || fail "fixture server is not running before kill"
  local child2
  child2="$(cat "$env2/fixture-state.txt.child" 2>/dev/null || true)"
  [ -n "$child2" ] && kill -0 "$child2" 2>/dev/null || fail "the sleeping command did not start before kill"
  local pid="$APP"
  kill -9 "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  APP=""
  wait_until 10 state_has "stopped" "$env2" ||
    fail "the server was killed with the app instead of ending by its input; state: $(cat "$env2/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  wait_until 10 child_gone "$env2" "$child2" || fail "the server's sleeping command was left after SIGKILL"
  wait_until 10 no_servers_in "$env2" || fail "server still running 25 s after SIGKILL"

  # SIGTERM (log out): the same orderly end for the server and its command.
  local env3="$RUN/c30term"
  prepare_fixture_env "$env3"
  start_fixture_app "$env3" "$env3/app.out" "$env3/app.err" 0 \
    FIXTURE_CHILD_SLEEP=1 FIXTURE_STOP_DELAY_MS=5000
  wait_main_loaded "$env3" 30 || fail "page never loaded before SIGTERM"
  local child3
  child3="$(cat "$env3/fixture-state.txt.child" 2>/dev/null || true)"
  [ -n "$child3" ] && kill -0 "$child3" 2>/dev/null || fail "the sleeping command did not start before SIGTERM"
  kill -TERM "$APP" 2>/dev/null || true
  wait_until 5 app_dead || fail "app did not end on SIGTERM"
  wait "$APP" 2>/dev/null || true
  APP=""
  wait_until 10 state_has "stopped" "$env3" ||
    fail "the server was killed with the app on SIGTERM; state: $(cat "$env3/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  wait_until 10 child_gone "$env3" "$child3" || fail "the server's sleeping command was left after SIGTERM"
  wait_until 10 no_servers_in "$env3" || fail "server left after SIGTERM"

  # A SIGKILL in the middle of the first install leaves no installer either.
  local env4="$RUN/c30install"
  fresh_env "$env4"
  copy_real_resources "$env4"
  mkdir -p "$env4/cache/decaf-harness/npm" "$env4/cache/decaf-harness/downloads"
  local file
  file="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).node.file)' "$RES/runtime.json")"
  [ -f "$CACHE/$file" ] && cp -l "$CACHE/$file" "$env4/cache/decaf-harness/downloads/$file"
  start_real_app "$env4" "$env4/resources" "$env4/app.out" "$env4/app.err" 0 FIXTURE_QUIET=1
  local install_pid="$APP"
  wait_until 120 npm_installing "$env4" || fail "first install never started for the kill check"
  kill -9 "$install_pid" 2>/dev/null || true
  wait "$install_pid" 2>/dev/null || true
  APP=""
  wait_until 10 no_installers_in "$env4" || fail "installer still running after SIGKILL of the app"
  if [ -n "$(server_pids "$env4")" ]; then fail "server still running after SIGKILL during install"; fi
  ok "$TITLE"
}

# ===========================================================================
# C31 and C32 - Page commands, links and downloads.
# ===========================================================================
click_window() {
  local wid="$1" ox="$2" oy="$3" wx wy
  [ -n "$wid" ] || return 1
  wx="$(xwininfo -id "$wid" | awk -F: '/Absolute upper-left X/{gsub(/ /,"",$2); print $2}')"
  wy="$(xwininfo -id "$wid" | awk -F: '/Absolute upper-left Y/{gsub(/ /,"",$2); print $2}')"
  xdotool mousemove "$((wx + ox))" "$((wy + oy))" click 1
}

open_count() {
  if [ -f "$2/open.log" ]; then grep -c -- "$1" "$2/open.log" 2>/dev/null || true; else echo 0; fi
}
open_has_count() {
  [ "$(open_count "$1" "$2")" = "$3" ]
}

check_c31_c32() {
  local env="$RUN/c31"
  prepare_fixture_env "$env"
  TITLE="page has no command, frames load, links go out"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_until 30 state_has "popup:ready" "$env" ||
    fail "fixture page did not start its checks; state: $(cat "$env/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  # Frames: a srcdoc frame, a sandboxed srcdoc frame and a blob: frame of the app.
  wait_until 20 state_has "frame:srcdoc:srcdoc-content" "$env" ||
    fail "a srcdoc frame did not load; state: $(cat "$env/fixture-state.txt" 2>/dev/null | tr '\n' ' ')"
  wait_until 20 state_has "frame:srcdoc-sandbox:sandbox-content" "$env" ||
    fail "a sandboxed srcdoc frame did not load"
  wait_until 20 state_has "frame:blob:blob-content" "$env" ||
    fail "a blob: frame of the app did not load"
  wait_until 15 state_has "stayed:http://127.0.0.1:" "$env" || fail "the page left the window"
  sleep 0.4
  if state_has "invoke:allowed" "$env"; then fail "a Tauri command was allowed in the main window"; fi
  state_has "invoke:refused" "$env" || fail "a call of a Tauri command was not refused"
  app_alive || fail "the app ended after the page called a Tauri command"
  # A frame of another address did not open the browser by itself.
  local other_port
  other_port="$(grep '^other:' "$env/fixture-state.txt" | tail -1 | cut -d: -f2)"
  if [ -f "$env/open.log" ] && [ -s "$env/open.log" ]; then
    fail "the page opened the browser before any click: $(cat "$env/open.log" | tr '\n' ' ')"
  fi
  if [ -n "$other_port" ] && [ "$(open_count "$other_port" "$env")" != "0" ]; then
    fail "a frame of another address opened the browser without a click"
  fi

  local wid
  wid="$(main_window_id)"
  [ -n "$wid" ] || fail "no main window"
  # window.open from a real click.
  click_window "$wid" 110 38
  wait_until 15 state_has "popup:clicked" "$env" || fail "the popup button click did not run"
  wait_until 15 open_has_count "https://example.com/popup" "$env" 1 ||
    fail "window.open did not open the browser once: $(cat "$env/open.log" 2>/dev/null | tr '\n' ' ')"
  # A plain link and a target="_blank" link clicked for real.
  click_window "$wid" 110 108
  wait_until 15 open_has_count "https://example.com/out" "$env" 1 ||
    fail "the plain link did not open the browser once: $(cat "$env/open.log" 2>/dev/null | tr '\n' ' ')"
  click_window "$wid" 110 158
  wait_until 15 open_has_count "https://example.com/blank" "$env" 1 ||
    fail "a target=\"_blank\" link did not open the browser once: $(cat "$env/open.log" 2>/dev/null | tr '\n' ' ')"
  sleep 0.4
  local opens
  opens="$(cat "$env/open.log" 2>/dev/null || true)"
  if printf '%s' "$opens" | grep -q 'file:'; then fail "a file: address was opened"; fi
  if [ -n "$other_port" ] && printf '%s' "$opens" | grep -q "127.0.0.1:$other_port"; then
    fail "a frame of another address opened the browser: $opens"
  fi
  [ "$(printf '%s\n' "$opens" | grep -c . || true)" = "3" ] || fail "opener was called for another address: $opens"
  [ -n "$(main_window_id)" ] || fail "the main window disappeared"
  ok "$TITLE"

  TITLE="downloads are kept, blob downloads and the app's new window"
  local downloads
  downloads="$(downloads_of "$env")"
  wid="$(main_window_id)"
  click_window "$wid" 110 258
  wait_until 15 test -f "$downloads/fixture.txt" ||
    fail "first download not in the downloads folder $downloads: $(ls -la "$downloads" 2>/dev/null | tr '\n' ' ')"
  wait_until 5 test -s "$downloads/fixture.txt"
  [ "$(cat "$downloads/fixture.txt")" = "downloaded-content" ] || fail "first download content is wrong"
  sleep 0.5
  click_window "$wid" 110 258
  wait_until 15 test -f "$downloads/fixture (1).txt" || fail "second download did not get another name"
  [ "$(cat "$downloads/fixture (1).txt")" = "downloaded-content" ] || fail "second download content is wrong"
  # A download made from a blob: address of the app (a transcript or visual).
  click_window "$wid" 110 308
  wait_until 20 test -f "$downloads/blob-download.txt" ||
    fail "a blob: download did not reach the downloads folder: $(ls -la "$downloads" 2>/dev/null | tr '\n' ' ')"
  [ "$(cat "$downloads/blob-download.txt")" = "blob-download-content" ] || fail "blob download content is wrong"

  # A new window of the app's own origin is ignored: never a tiny library
  # window, and never replacing the page the person is in.
  click_window "$wid" 110 358
  sleep 1.2
  if state_has "same-window:" "$env"; then
    fail "a same-origin new window replaced the page of the main window"
  fi
  [ "$(state_count 'loaded:' "$env")" = "1" ] ||
    fail "the main window reloaded after a same-origin new window"
  [ -n "$(main_window_id)" ] || fail "the main window disappeared after the app's link"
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
  stop_tray
  wait_until 10 watcher_gone || true

  # A start with --hidden and close to tray on stays in the tray with no
  # window at all: no opening window appears.
  local env2="$RUN/c42hidden"
  prepare_fixture_env "$env2"
  start_tray "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 1 \
    FIXTURE_START_WITH_COMPUTER=true FIXTURE_SETTINGS_DELAY_MS=800 -- --hidden
  local saw_splash=0 i
  for i in $(seq 1 60); do
    if splash_mapped; then saw_splash=1; fi
    main_window_mapped && break
    sleep 0.05
  done
  [ "$saw_splash" = "0" ] || fail "a --hidden start showed the opening window"
  wait_until 20 state_has "port:" "$env2" || fail "hidden start did not start the server"
  wait_until 10 tray_item_registered "$env2" || fail "a hidden start made no tray icon"
  sleep 1.2
  if main_window_mapped; then fail "a --hidden start showed the main window while the tray could hold it"; fi
  app_alive || fail "the hidden start ended instead of staying in the tray"
  [ "$(server_count "$env2")" = "1" ] || fail "hidden start has $(server_count "$env2") servers"
  [ -f "$env2/config/autostart/decaf-harness.desktop" ] || fail "no autostart entry for start with the computer"
  stop_app
  wait_no_servers "$env2" 15 || fail "server left after hidden quit"
  stop_tray
  wait_until 10 watcher_gone || true

  # A --hidden start with close to tray stored as off shows the main window
  # once settings arrive (the real server prints ready before settings), and
  # no opening window appears meanwhile.
  local env3="$RUN/c42hiddenoff"
  prepare_fixture_env "$env3"
  start_tray "$env3"
  start_fixture_app "$env3" "$env3/app.out" "$env3/app.err" 1 \
    FIXTURE_CLOSE_TO_TRAY=false FIXTURE_SETTINGS_DELAY_MS=800 -- --hidden
  local deadline=$(( $(date +%s) + 15 )) splash_seen=0 main_seen=0
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if splash_mapped; then splash_seen=1; fi
    if main_window_mapped; then main_seen=1; break; fi
    sleep 0.05
  done
  [ "$splash_seen" = "0" ] || fail "the --hidden start with close to tray off showed the opening window"
  [ "$main_seen" = "1" ] || fail "a hidden start with close to tray off stayed with no window"
  app_alive || fail "the hidden start with close to tray off ended"
  stop_app
  wait_no_servers "$env3" 15 || fail "server left after hidden off quit"
  stop_tray
  wait_until 10 watcher_gone || true

  # A --hidden start with close to tray on but no tray showing the main window
  # (cannot hide where no icon could bring it back), still without the opening
  # window.
  local env4="$RUN/c42hiddentraynone"
  prepare_fixture_env "$env4"
  start_fixture_app "$env4" "$env4/app.out" "$env4/app.err" 1 \
    FIXTURE_CLOSE_TO_TRAY=true FIXTURE_SETTINGS_DELAY_MS=500 -- --hidden
  deadline=$(( $(date +%s) + 15 )) splash_seen=0 main_seen=0
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if splash_mapped; then splash_seen=1; fi
    if main_window_mapped; then main_seen=1; break; fi
    sleep 0.05
  done
  [ "$splash_seen" = "0" ] || fail "the --hidden start without a tray showed the opening window"
  [ "$main_seen" = "1" ] || fail "a hidden start without a tray stayed with no window"
  stop_app
  wait_no_servers "$env4" 15 || fail "server left after hidden no-tray quit"

  # A second launch during a hidden start turns it into a normal one: the
  # opening window appears while the start waits, then the main window.
  local env5="$RUN/c42hiddensecond"
  prepare_fixture_env "$env5"
  start_tray "$env5"
  start_fixture_app "$env5" "$env5/app.out" "$env5/app.err" 1 \
    FIXTURE_CLOSE_TO_TRAY=true FIXTURE_SETTINGS_DELAY_MS=5000 -- --hidden
  wait_until 20 state_has "port:" "$env5" || fail "hidden second-launch check did not start the server"
  sleep 0.3
  if splash_mapped || main_window_mapped; then
    fail "a second launch check saw a window before the second launch"
  fi
  timeout 15 env XDG_DATA_HOME="$env5/data" XDG_CONFIG_HOME="$env5/config" \
    XDG_CACHE_HOME="$env5/cache" XDG_STATE_HOME="$env5/state" HOME="$env5/home" \
    DECAF_HARNESS_RESOURCES="$env5/resources" \
    FIXTURE_STATE="$env5/fixture-state.txt" "$BIN" > "$env5/second.out" 2> "$env5/second.err"
  [ $? -eq 0 ] || fail "second launch during hidden start exited with $?"
  deadline=$(( $(date +%s) + 15 )) splash_seen=0 main_seen=0
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if splash_mapped; then splash_seen=1; fi
    if main_window_mapped; then main_seen=1; break; fi
    sleep 0.05
  done
  [ "$splash_seen" = "1" ] || fail "a second launch during a hidden start showed no opening window"
  [ "$main_seen" = "1" ] || fail "a hidden start turned normal by a second launch showed no main window"
  stop_app
  wait_no_servers "$env5" 15 || fail "server left after hidden second-launch quit"
  stop_tray
  wait_until 10 watcher_gone || true

  # "Open" in the tray during a hidden start also turns it into a normal one.
  local env6="$RUN/c42hiddenopen"
  prepare_fixture_env "$env6"
  start_tray "$env6"
  start_fixture_app "$env6" "$env6/app.out" "$env6/app.err" 1 \
    FIXTURE_CLOSE_TO_TRAY=true FIXTURE_SETTINGS_DELAY_MS=5000 -- --hidden
  wait_until 20 state_has "port:" "$env6" || fail "hidden tray-open check did not start the server"
  wait_until 10 tray_item_registered "$env6" || fail "hidden tray-open check made no tray icon"
  sleep 0.3
  python3 "$TOOLS/trayopen.py" "$env6/tray.log" >/dev/null || fail "could not click Open in the tray menu"
  deadline=$(( $(date +%s) + 15 )) splash_seen=0 main_seen=0
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if splash_mapped; then splash_seen=1; fi
    if main_window_mapped; then main_seen=1; break; fi
    sleep 0.05
  done
  [ "$splash_seen" = "1" ] || fail "Open in the tray during a hidden start showed no opening window"
  [ "$main_seen" = "1" ] || fail "a hidden start turned normal by Open in the tray showed no main window"
  stop_app
  wait_no_servers "$env6" 15 || fail "server left after hidden tray-open quit"
  stop_tray
  wait_until 10 watcher_gone || true

  # A hidden start that fails, then "Try again": the main window is shown.
  local env7="$RUN/c42hiddenretry"
  prepare_fixture_env "$env7"
  start_tray "$env7"
  start_fixture_app "$env7" "$env7/app.out" "$env7/app.err" 1 \
    FIXTURE_CLOSE_TO_TRAY=true FIXTURE_SETTINGS_DELAY_MS=5000 -- --hidden
  wait_until 20 state_has "port:" "$env7" || fail "hidden retry check did not start the server"
  local port7
  port7="$(grep '^port:' "$env7/fixture-state.txt" | tail -1 | cut -d: -f2)"
  node -e 'fetch(process.argv[1]).catch(()=>{})' "http://127.0.0.1:$port7/exit" 2>/dev/null || true
  wait_until 10 splash_mapped || fail "a hidden start that failed showed no opening window"
  wait_until 10 splash_expanded || fail "the opening window did not open the details after the hidden start failed"
  wait_until 10 log_has "$env7" "server ended" || fail "hidden start failure reason missing from log"
  press_retry || fail "cannot press Try again after a hidden start failed"
  wait_until 20 main_window_mapped || fail "Try again after a hidden start failed left the main window hidden"
  wait_until 10 loaded_at_least "$env7" 1 || fail "Try again after a hidden start did not load the page"
  app_alive || fail "the app ended after Try again on a hidden start"
  stop_app
  wait_no_servers "$env7" 15 || fail "server left after hidden retry quit"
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
    DECAF_HARNESS_RESOURCES="$env/resources" \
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
  local round port main splash
  for round in $(seq 1 30); do
    wait_until 10 has_main || fail "round $round: no main window before the server ends"
    main="$(main_window_id)"
    port="$(grep '^port:' "$env/fixture-state.txt" | tail -1 | cut -d: -f2)"
    node -e 'fetch(process.argv[1]).catch(()=>{})' "http://127.0.0.1:$port/exit" 2>/dev/null || true
    wait_until 20 has_splash || fail "round $round: the opening window did not come back"
    splash="$(splash_window_id)"
    wait_until 10 splash_mapped || fail "round $round: the opening window is not visible in the failure state"
    wait_until 10 splash_expanded || fail "round $round: the opening window did not open the details"
    wait_until 5 window_gone "$main" || fail "round $round: the main window stayed after the server ended"
    wait_until 10 log_has "$env" "server ended" || fail "round $round: the failure reason is not in the log"
    app_alive || fail "round $round: the app ended when the server ended"
    press_retry || fail "round $round: cannot press Try again"
    wait_until 30 loaded_at_least "$env" $((round + 1)) ||
      fail "round $round: Try again did not reload the page; log: $(tail -5 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
    wait_until 10 has_main || fail "round $round: Try again did not open the main window"
    app_alive || fail "round $round: the app ended after Try again"
  done
  [ -f "$env/config/autostart/decaf-harness.desktop" ] ||
    fail "the settings line was not applied again after Try again"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

check_failure_masked_and_copy() {
  TITLE="the failure reason and Copy show masked text without clipboard programs"
  local env="$RUN/failurecopy"
  prepare_fixture_env "$env"
  # The app cannot see wl-copy or xclip: Copy must use GTK's clipboard.
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1 PATH="$env/bin"
  wait_main_loaded "$env" 30 || fail "page never loaded"
  local port
  port="$(grep '^port:' "$env/fixture-state.txt" | tail -1 | cut -d: -f2)"
  node -e 'fetch(process.argv[1]).catch(()=>{})' "http://127.0.0.1:$port/exit-secret" 2>/dev/null || true
  wait_until 20 splash_mapped || fail "the opening window did not appear after the server failed with a secret"
  wait_until 10 splash_expanded || fail "the opening window did not open the details"
  wait_until 10 log_has "$env" "API_KEY=*** refresh error" ||
    fail "the masked failure line is not in the log: $(tail -3 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  if log_has "$env" "abc-visible-secret"; then fail "the raw secret reached the log"; fi
  sleep 0.4
  local splash
  splash="$(splash_window_id)"
  # Real click on Copy in the log box header of the expanded window.
  click_window "$splash" 392 334
  local clip="" i
  for i in $(seq 1 30); do
    clip="$(timeout 3 xclip -o -selection clipboard 2>/dev/null || true)"
    printf '%s' "$clip" | grep -Fq "API_KEY=***" && break
    sleep 0.2
  done
  if printf '%s' "$clip" | grep -Fq "abc-visible-secret"; then fail "Copy copied the raw secret"; fi
  printf '%s' "$clip" | grep -Fq "API_KEY=***" ||
    fail "Copy did not put the masked log on the clipboard without wl-copy/xclip: $(printf '%s' "$clip" | head -c 200)"
  stop_app
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

check_npm_offline() {
  TITLE="first start with npm offline shows the npm network error"
  local env="$RUN/npmoffline"
  fresh_env "$env"
  mkdir -p "$env/cache/decaf-harness/npm" "$env/cache/decaf-harness/downloads"
  local port
  port="$(free_port)"
  local url="http://127.0.0.1:$port/node-v24.24.0-linux-x64.tar.xz"
  copy_real_resources "$env" "$url"
  local archive="$CACHE/node-v24.24.0-linux-x64.tar.xz"
  [ -f "$archive" ] || fail "missing $archive"
  local on_file="$env/node-online" state_file="$env/node-state.txt"
  rm -f "$state_file"
  touch "$on_file"
  node "$TOOLS/node-server.mjs" "$port" "$archive" "$on_file" "$state_file" &
  local node_server=$!
  EXTRA_PIDS="$node_server"
  wait_until 10 test -s "$state_file" || fail "local Node server did not start"
  start_real_app "$env" "$env/resources" "$env/app.out" "$env/app.err" 1 FIXTURE_QUIET=1 \
    npm_config_registry=http://127.0.0.1:9 npm_config_fetch_retries=0 \
    npm_config_fetch_timeout=4000 npm_config_fetch_retry_mintimeout=100 npm_config_fetch_retry_maxtimeout=200
  wait_until 180 log_has "$env" "Installing packages for the first start failed" ||
    fail "no npm failure in the log: $(tail -8 "$env/state/decaf-harness/log/desktop.log" 2>/dev/null)"
  local reason
  reason="$(grep '^Installing packages for the first start failed' "$env/state/decaf-harness/log/desktop.log" | tail -1)"
  printf '%s' "$reason" | grep -Fq "ECONNREFUSED" ||
    fail "the failure reason lacks the npm network code: $reason"
  printf '%s' "$reason" | grep -Fq "needs internet" ||
    fail "the network failure does not name internet: $reason"
  if printf '%s' "$reason" | grep -Fq "complete log"; then
    fail "the failure reason is the npm log path: $reason"
  fi
  wait_until 10 splash_mapped || fail "no failure window after npm failed offline"
  if [ -n "$(main_window_id)" ] && main_window_mapped; then fail "main window opened after npm failed"; fi
  stop_app
  kill -9 "$node_server" 2>/dev/null || true
  wait "$node_server" 2>/dev/null || true
  EXTRA_PIDS=""
  wait_no_servers "$env" 15 || fail "server left after quit"
  ok "$TITLE"
}

check_update_autostart() {
  TITLE="the autostart entry keeps the program path after an update while open"
  local env="$RUN/c42update"
  prepare_fixture_env "$env"
  local appcopy="$env/bin/decaf-harness"
  cp "$BIN" "$appcopy"
  SMOKE_BIN="$appcopy" start_fixture_app "$env" "$env/app.out" "$env/app.err" 1 FIXTURE_FLIP=1
  wait_until 20 state_has "port:" "$env" || fail "the server did not start in the update check"
  # An update replaces the file while the app runs; the old code called
  # current_exe at each settings save and wrote "... (deleted)".
  mv "$appcopy" "$appcopy.old"
  cp "$BIN" "$appcopy"
  local entry="$env/config/autostart/decaf-harness.desktop"
  wait_until 15 test -f "$entry" || fail "no autostart entry after the flip turned it on"
  grep -Fq "Exec=$appcopy --hidden" "$entry" ||
    fail "the autostart entry does not name the program path: $(cat "$entry")"
  if grep -Fq "(deleted)" "$entry"; then fail "the autostart entry wrote the deleted path: $(cat "$entry")"; fi
  stop_app
  wait_no_servers "$env" 15 || fail "server left after the update check"
  ok "$TITLE"
}

check_tray_follows() {
  TITLE="tray icon follows the tray host appearing and going away"
  # A tray host that appears after the app started gets an icon, and closing
  # hides; the same host going away lets closing quit.
  local env="$RUN/traylater"
  prepare_fixture_env "$env"
  start_fixture_app "$env" "$env/app.out" "$env/app.err" 1
  wait_main_loaded "$env" 30 || fail "page never loaded before the tray host appeared"
  sleep 0.5
  if tray_item_registered "$env"; then fail "a tray icon was made with no tray host"; fi
  start_tray "$env"
  wait_until 10 tray_item_registered "$env" ||
    fail "no tray icon was created after the tray host appeared"
  local wid
  wid="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$wid"
  wait_until 10 window_unmapped "$wid" || fail "closing did not hide after the tray host appeared"
  app_alive || fail "the app ended instead of hiding after the tray host appeared"
  # Second launch shows it again, then the tray host goes away: closing quits.
  timeout 15 env XDG_DATA_HOME="$env/data" XDG_CONFIG_HOME="$env/config" \
    XDG_CACHE_HOME="$env/cache" XDG_STATE_HOME="$env/state" HOME="$env/home" \
    DECAF_HARNESS_RESOURCES="$env/resources" \
    FIXTURE_STATE="$env/fixture-state.txt" "$BIN" > "$env/second.out" 2> "$env/second.err"
  [ $? -eq 0 ] || fail "second launch failed"
  wait_until 10 window_mapped "$wid" || fail "second launch did not show the window"
  stop_tray
  wait_until 10 watcher_gone || true
  sleep 1.0
  [ -n "$(main_window_id)" ] || fail "main window gone after the tray host left"
  python3 "$TOOLS/xclose.py" "$(main_window_id)"
  wait_until 10 app_dead || fail "closing still hid the window with no tray host present"
  wait "$APP" 2>/dev/null || true
  APP=""
  wait_until 10 no_servers_in "$env" || fail "server left after close with no tray host"

  # A tray host that disappears while the window is hidden does not bring
  # the window back: a window the person hid never comes back by itself.
  # When the host returns, "Open" in the tray shows it; closing with no tray
  # host quits.
  local env2="$RUN/traygone"
  prepare_fixture_env "$env2"
  start_tray "$env2"
  start_fixture_app "$env2" "$env2/app.out" "$env2/app.err" 1
  wait_main_loaded "$env2" 30 || fail "page never loaded with tray host"
  local wid2
  wid2="$(main_window_id)"
  python3 "$TOOLS/xclose.py" "$wid2"
  wait_until 10 window_unmapped "$wid2" || fail "closing did not hide with tray host"
  stop_tray
  wait_until 10 watcher_gone || true
  sleep 1.5
  if window_mapped "$wid2"; then
    fail "a hidden window came back by itself when the tray host left"
  fi
  app_alive || fail "the hidden app ended when the tray host left"
  [ "$(server_count "$env2")" = "1" ] || fail "server stopped when the tray host left"
  # The tray host comes back: the icon is made again and its Open shows the
  # hidden window.
  mv "$env2/tray.log" "$env2/tray-first.log" 2>/dev/null || true
  start_tray "$env2"
  wait_until 10 tray_item_registered "$env2" ||
    fail "no tray icon was made when the tray host returned"
  sleep 1
  local open_out
  open_out="$(python3 "$TOOLS/trayopen.py" "$env2/tray.log" 2>&1)" ||
    fail "could not click Open in the tray menu: $open_out"
  wait_until 10 window_mapped "$wid2" ||
    fail "Open in the tray did not show the hidden window after the host returned"
  stop_tray
  wait_until 10 watcher_gone || true
  sleep 0.5
  [ -n "$(main_window_id)" ] || fail "the visible main window went away with the tray host"
  python3 "$TOOLS/xclose.py" "$(main_window_id)"
  wait_until 10 app_dead || fail "closing with no tray host did not end the app"
  wait "$APP" 2>/dev/null || true
  APP=""
  wait_until 10 no_servers_in "$env2" || fail "server left after quit without tray host"
  ok "$TITLE"
}

# ===========================================================================
# Run the checks in the order of checks.md.
# ===========================================================================
RUNNING=0
run_check() {
  if [ -n "${SMOKE_ONLY:-}" ]; then
    if [ "$1" = "$SMOKE_ONLY" ]; then
      "$@"
      return $?
    fi
    return 0
  fi
  if [ -z "${SMOKE_FROM:-}" ] || [ "$RUNNING" = "1" ] || [ "$1" = "$SMOKE_FROM" ]; then
    RUNNING=1
    "$@"
    return $?
  fi
  return 0
}
run_check check_c21
run_check check_c22
run_check check_c23
run_check check_npm_offline
run_check check_real_app_visual_preview
run_check check_real_terminal_stop
run_check check_page_ready
run_check check_c28
run_check check_c29
run_check check_c30
run_check check_c31_c32
run_check check_c42
run_check check_update_autostart
run_check check_c49
run_check check_c49_no_tray
run_check check_tray_follows
run_check check_c44
run_check check_failure_masked_and_copy
