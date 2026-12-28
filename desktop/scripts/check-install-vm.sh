#!/bin/sh
# Runs inside the clean Ubuntu 24.04 virtual machine as the unprivileged user
# (`ubuntu`). Proves C46 (criteria 37, 38, 39, 40 to 42) on the `.deb` files the
# host uploaded, under xvfb and a private session bus, with the folders of door 2
# in a temporary place. Prints one `ok - <title>` line per case and exits 1 at
# the first `not ok`.
set -u

DEB="${DEB:?}"
DEB2="${DEB2:?}"
DEB3="${DEB3:?}"
NEW_ID="${NEW_ID:?}"
BROKEN_ID="${BROKEN_ID:?}"
EXPECTED_NOTICE="${EXPECTED_NOTICE:?}"

cd /home/ubuntu || exit 1
export XDG_DATA_HOME=/home/ubuntu/door2/data
export XDG_CACHE_HOME=/home/ubuntu/door2/cache
export XDG_STATE_HOME=/home/ubuntu/door2/state
export XDG_CONFIG_HOME=/home/ubuntu/door2/config
export no_proxy=127.0.0.1,localhost
export NO_PROXY=127.0.0.1,localhost
export WEBKIT_DISABLE_COMPOSITING_MODE=1
export WEBKIT_DISABLE_DMABUF_RENDERER=1
export GDK_BACKEND=x11

APP=/usr/bin/decaf-harness
BWRAP=/usr/lib/decaf-harness/bwrap
RULE=/etc/apparmor.d/decaf-harness-bwrap
LOG="$XDG_STATE_HOME/decaf-harness/log/desktop.log"
DATA="$XDG_DATA_HOME/decaf-harness"
PORTS="17480 17481 17482 17483 17484 17485 17486 17487 17488 17489"
EXPECTED_PLUGINS="genui open-in-app files git core commands skills providers workspaces usage chat side-panel agents sandbox-bwrap terminal"

ok() { printf 'ok - %s\n' "$1"; }
fail() { printf 'not ok - %s%s\n' "$1" "${2:+: $2}"; exit 1; }

loaded() { sudo cat /sys/kernel/security/apparmor/profiles 2>/dev/null | grep -q '^decaf-harness-bwrap '; }

start_app() {
  rm -f /tmp/decaf-app.out
  setsid xvfb-run -a dbus-run-session -- "$APP" >/tmp/decaf-app.out 2>&1 &
}

wait_port() {
  i=0
  while [ "$i" -lt 300 ]; do
    for candidate in $PORTS; do
      page=$(curl -fsS -m 1 "http://127.0.0.1:$candidate/" 2>/dev/null || true)
      case "$page" in
        *"HARNESS_DESKTOP = true"*)
          printf '%s\n' "$candidate"
          return 0
          ;;
      esac
    done
    sleep 2
    i=$((i + 1))
  done
  return 1
}

api() { # port method path [body]
  if [ -n "${4:-}" ]; then
    curl -sS -m 30 -X "$2" -H 'content-type: application/json' --data "$4" "http://127.0.0.1:$1$3"
  else
    curl -sS -m 30 -X "$2" "http://127.0.0.1:$1$3"
  fi
}

active_plugins_ok() { # port title
  plugins=$(api "$1" GET /api/plugins) || fail "$2" "GET /api/plugins failed"
  printf '%s' "$plugins" | EXPECTED="$EXPECTED_PLUGINS" python3 -c '
import json, os, sys
rows = json.load(sys.stdin)
active = [row.get("name") for row in rows if row.get("enabled")]
expected = ["@decaf-ts/harness-" + name for name in os.environ["EXPECTED"].split()]
missing = [name for name in expected if name not in active]
if missing or len(active) != len(expected):
    raise SystemExit(f"active {len(active)}: missing {missing}")
' || fail "$2" "the expected plugins are not active"
}

stop_app() {
  pkill -TERM -x decaf-harness 2>/dev/null || true
  i=0
  while [ "$i" -lt 30 ] && pgrep -x decaf-harness >/dev/null 2>&1; do sleep 1; i=$((i + 1)); done
  pkill -KILL -x decaf-harness 2>/dev/null || true
  i=0
  while [ "$i" -lt 25 ] && pgrep -f 'start\.mjs' >/dev/null 2>&1; do sleep 1; i=$((i + 1)); done
  pkill -KILL -f 'start\.mjs' 2>/dev/null || true
  pkill -f xvfb-run 2>/dev/null || true
  pkill -x Xvfb 2>/dev/null || true
  i=0
  while [ "$i" -lt 10 ]; do
    busy=0
    for candidate in $PORTS; do
      if curl -fsS -m 1 "http://127.0.0.1:$candidate/" >/dev/null 2>&1; then busy=1; fi
    done
    [ "$busy" -eq 0 ] && break
    sleep 1
    i=$((i + 1))
  done
  sleep 1
}

snapshot() {
  (
    find "$DATA" "$XDG_CACHE_HOME/decaf-harness" "$XDG_STATE_HOME/decaf-harness" "$XDG_CONFIG_HOME/decaf-harness" "$CHOSEN_HOME" -print 2>/dev/null | sort
    find "$DATA" "$XDG_CACHE_HOME/decaf-harness" "$XDG_STATE_HOME/decaf-harness" "$XDG_CONFIG_HOME/decaf-harness" "$CHOSEN_HOME" -type f -print0 2>/dev/null |
      sort -z | xargs -0 -r sha256sum
  ) | sha256sum | awk '{print $1}'
}

# Clean machine before the package.
[ ! -e "$APP" ] || fail "install" "the app is already installed"
[ ! -e "$RULE" ] || fail "install" "the rule is already on disk"
sudo apt-get update -y >/tmp/apt-update.log 2>&1 || fail "install" "apt-get update failed: $(tail -5 /tmp/apt-update.log)"

out=$(sudo DEBIAN_FRONTEND=noninteractive apt-get install -y "./$DEB" 2>&1) || fail "install" "apt install failed: $(printf '%s' "$out" | tail -15)"
printf '%s\n' "$out" | grep -Fq "Installed AppArmor rule $RULE" || fail "install" "apt install did not print the rule line"
[ "$(printf '%s\n' "$out" | grep -Fc 'Installed AppArmor rule')" -eq 1 ] || fail "install" "expected one rule line"
[ -f "$RULE" ] || fail "install" "the rule file is missing"
loaded || fail "install" "the rule is not loaded"

sudo DEBIAN_FRONTEND=noninteractive apt-get install -y xvfb dbus-x11 >/tmp/apt-xvfb.log 2>&1 || fail "install" "the test tools could not be installed: $(tail -5 /tmp/apt-xvfb.log)"

start_app
port=$(wait_port) || fail "install" "the page did not open: $(tail -15 "$LOG" 2>/dev/null) $(tail -10 /tmp/decaf-app.out 2>/dev/null)"
active_plugins_ok "$port" "install"
"$BWRAP" --ro-bind / / --dev /dev --unshare-pid --proc /proc --die-with-parent -- true ||
  fail "install" "the packaged bwrap could not run a confined command"
iso=$(api "$port" GET /api/desktop/isolation) || fail "install" "GET /api/desktop/isolation failed"
[ "$iso" = '{"isolated":true}' ] || fail "install" "isolation probe answered $iso"
saved=$(api "$port" PUT /api/general-settings '{"sideMenu":"hover"}') || fail "install" "saving a setting failed"
printf '%s' "$saved" | grep -q '"sideMenu":"hover"' || fail "install" "the setting was not saved: $saved"
home_before=$(api "$port" GET /api/harness-home) || fail "install" "GET /api/harness-home failed"
printf '%s' "$home_before" | HOME_DATA="$DATA/home" python3 -c '
import json, os, sys
row = json.load(sys.stdin)
if row.get("home") != os.environ["HOME_DATA"] or row.get("defaultHome") != os.environ["HOME_DATA"] or row.get("readOnly") is not False:
    raise SystemExit(f"home state {row}")
' || fail "install" "the app did not use its own default global folder: $home_before"
CHOSEN_HOME=/home/ubuntu/chosen-harness-home
chosen=$(api "$port" PUT /api/harness-home "{\"path\":\"$CHOSEN_HOME\"}") || fail "install" "choosing a global folder failed"
printf '%s' "$chosen" | CHOSEN="$CHOSEN_HOME" python3 -c '
import json, os, sys
row = json.load(sys.stdin)
if row.get("pending") != os.environ["CHOSEN"] or row.get("restartRequired") is not True:
    raise SystemExit(f"home choice {row}")
' || fail "install" "the global folder choice was not stored: $chosen"
RECORD="$XDG_CONFIG_HOME/decaf-harness/desktop-home.json"
[ -f "$RECORD" ] || fail "install" "the app did not keep its own folder record at $RECORD"
created=$(api "$port" POST /api/sessions '{}') || fail "install" "creating a conversation failed"
SESSION_ID=$(printf '%s' "$created" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("sessionId") or d.get("id") or "")')
[ -n "$SESSION_ID" ] || fail "install" "no conversation was created: $created"
OLD_ID=$(cat "$DATA/app/current") || fail "install" "app/current is missing"
[ -f "$DATA/app/$OLD_ID/server/start.mjs" ] || fail "install" "app/current names an incomplete folder"
stop_app
ok "install"

# Update: a newer package with one packed plugin changed.
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y "./$DEB2" >/tmp/apt-deb2.log 2>&1 ||
  fail "update keeps the data" "installing the newer package failed: $(tail -5 /tmp/apt-deb2.log)"
start_app
port=$(wait_port) || fail "update keeps the data" "the new version did not open the page: $(tail -15 "$LOG" 2>/dev/null)"
[ "$(cat "$DATA/app/current")" = "$NEW_ID" ] || fail "update keeps the data" "app/current is $(cat "$DATA/app/current"), expected $NEW_ID"
[ -f "$DATA/app/$NEW_ID/server/start.mjs" ] || fail "update keeps the data" "the new code folder is missing"
[ ! -e "$DATA/app/$OLD_ID" ] || fail "update keeps the data" "the older code folder $OLD_ID was not removed after ready"
active_plugins_ok "$port" "update keeps the data"
saved=$(api "$port" GET /api/general-settings) || fail "update keeps the data" "GET /api/general-settings failed"
printf '%s' "$saved" | grep -q '"sideMenu":"hover"' || fail "update keeps the data" "the saved setting was lost: $saved"
home_after=$(api "$port" GET /api/harness-home) || fail "update keeps the data" "GET /api/harness-home failed"
printf '%s' "$home_after" | CHOSEN="$CHOSEN_HOME" python3 -c '
import json, os, sys
row = json.load(sys.stdin)
if row.get("home") != os.environ["CHOSEN"] or row.get("source") != "choice" or row.get("restartRequired") is not False:
    raise SystemExit(f"home state after update {row}")
' || fail "update keeps the data" "the global folder choice was lost or not copied on update: $home_after"
[ -f "$RECORD" ] || fail "update keeps the data" "the app folder record was lost"
[ ! -e "$XDG_CONFIG_HOME/decaf-harness/home.json" ] ||
  fail "update keeps the data" "the app shared the record of a source run"
sessions=$(api "$port" GET /api/sessions) || fail "update keeps the data" "GET /api/sessions failed"
printf '%s' "$sessions" | SESSION_ID="$SESSION_ID" python3 -c '
import json, os, sys
rows = json.load(sys.stdin)
wanted = os.environ["SESSION_ID"]
if not any((row.get("sessionId") or row.get("id")) == wanted for row in rows):
    raise SystemExit(f"conversation {wanted} is gone")
' || fail "update keeps the data" "the conversation was lost"
stop_app
ok "update keeps the data"

# A newer package that cannot install: the older complete code starts and the log says why.
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y "./$DEB3" >/tmp/apt-deb3.log 2>&1 ||
  fail "update that fails uses the older code" "installing the broken newer package failed: $(tail -5 /tmp/apt-deb3.log)"
start_app
port=$(wait_port) || fail "update that fails uses the older code" "the app did not fall back to the older code: $(tail -15 "$LOG" 2>/dev/null)"
[ "$(cat "$DATA/app/current")" = "$NEW_ID" ] || fail "update that fails uses the older code" "app/current is $(cat "$DATA/app/current"), expected $NEW_ID"
[ ! -e "$DATA/app/$BROKEN_ID" ] || fail "update that fails uses the older code" "the broken version left its folder"
grep -Fq "The new version could not be prepared" "$LOG" || fail "update that fails uses the older code" "the log does not say why"
grep -Fq "starting the previous version $NEW_ID" "$LOG" || fail "update that fails uses the older code" "the log does not name the older version"
stop_app
ok "update that fails uses the older code"

# The rule taken away: the app opens, the application notice route says so and the log has the same line.
sudo apparmor_parser -R "$RULE" >/dev/null 2>&1 || true
sudo rm -f "$RULE"
if loaded; then fail "isolation refused is said and the app opens" "the profile is still loaded"; fi
start_app
port=$(wait_port) || fail "isolation refused is said and the app opens" "the app did not open: $(tail -15 "$LOG" 2>/dev/null)"
iso=$(api "$port" GET /api/desktop/isolation) || fail "isolation refused is said and the app opens" "GET /api/desktop/isolation failed"
printf '%s' "$iso" | python3 -c '
import json, sys
answer = json.load(sys.stdin)
if answer.get("isolated") is not False:
    raise SystemExit(f"answer {answer}")
' || fail "isolation refused is said and the app opens" "the application was not told: $iso"
found=0
i=0
while [ "$i" -lt 30 ]; do
  if grep -Fq "$EXPECTED_NOTICE" "$LOG" 2>/dev/null; then found=1; break; fi
  sleep 1
  i=$((i + 1))
done
[ "$found" -eq 1 ] || fail "isolation refused is said and the app opens" "the log has no isolation notice"
[ "$(grep -Fc "$EXPECTED_NOTICE" "$LOG")" -eq 1 ] || fail "isolation refused is said and the app opens" "the notice is not one line in the log"
stop_app
ok "isolation refused is said and the app opens"

# Purge: nothing of the package and no rule left, the folders of door 2 untouched.
# Put the rule back first so the purge itself has to unload and remove it.
sudo DEBIAN_FRONTEND=noninteractive apt-get install --reinstall -y "./$DEB3" >/tmp/reinstall.log 2>&1 ||
  fail "purge keeps the data and leaves no rule" "restoring the rule before purge failed: $(tail -5 /tmp/reinstall.log)"
[ -f "$RULE" ] || fail "purge keeps the data and leaves no rule" "the rule was not restored before purge"
loaded || fail "purge keeps the data and leaves no rule" "the rule is not loaded before purge"
stop_app
before=$(snapshot)
sudo DEBIAN_FRONTEND=noninteractive apt-get purge -y decaf-harness >/tmp/purge.log 2>&1 ||
  fail "purge keeps the data and leaves no rule" "apt purge failed: $(tail -5 /tmp/purge.log)"
for path in "$APP" /usr/lib/decaf-harness /usr/share/decaf-harness /usr/share/doc/decaf-harness \
  /usr/share/applications/decaf-harness.desktop "$RULE"; do
  [ ! -e "$path" ] || fail "purge keeps the data and leaves no rule" "$path is left"
done
if loaded; then fail "purge keeps the data and leaves no rule" "the profile is still loaded"; fi
after=$(snapshot)
[ "$before" = "$after" ] || fail "purge keeps the data and leaves no rule" "the folders of door 2 changed"
ok "purge keeps the data and leaves no rule"
