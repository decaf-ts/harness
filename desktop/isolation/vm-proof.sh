#!/bin/sh
# Runs inside the Ubuntu 24.04 isolation virtual machine as the unprivileged
# user. Proves C50, C51 and C52 and prints one `ok - <title>` line per case.
set -u

PROOF=/home/ubuntu/proof
NODE="${NODE:-/opt/node/node-v24.24.0-linux-x64/bin/node}"
WS=/home/ubuntu/ws
BW=/usr/lib/decaf-harness/bwrap
RULE_SRC=/usr/share/decaf-harness/apparmor/decaf-harness-bwrap
RULE_TARGET=/etc/apparmor.d/decaf-harness-bwrap
POSTINST=/usr/share/decaf-harness/postinst
PRERM=/usr/share/decaf-harness/prerm

ok() { printf 'ok - %s\n' "$1"; }
fail() { printf 'not ok - %s%s\n' "$1" "${2:+: $2}"; exit 1; }
driver() { env SANDBOX_BWRAP__PROGRAM="$BW" "$NODE" "$PROOF/sandbox-proof.mjs" "$@"; }
loaded() { sudo cat /sys/kernel/security/apparmor/profiles 2>/dev/null | grep -q '^decaf-harness-bwrap '; }
clean_target() { sudo "$PRERM" remove >/dev/null 2>&1 || true; sudo rm -f "$RULE_TARGET"; }
assert_installed_output() {
  out="$1"; rc="$2"; label="$3"
  [ "$rc" -eq 0 ] || fail "$label" "postinst exited $rc"
  lines=$(printf '%s\n' "$out" | grep -c . || true)
  [ "$lines" -eq 1 ] || fail "$label" "expected one line, got '$out'"
  printf '%s\n' "$out" | grep -q "$RULE_TARGET" || fail "$label" "path missing from '$out'"
  [ -f "$RULE_TARGET" ] || fail "$label" "rule file missing"
  loaded || fail "$label" "profile not loaded"
}
assert_skipped() {
  out="$1"; rc="$2"; label="$3"
  [ "$rc" -eq 0 ] || fail "rule skipped where it cannot be" "$label exited $rc"
  [ -z "$out" ] || fail "rule skipped where it cannot be" "$label wrote '$out'"
  [ ! -e "$RULE_TARGET" ] || fail "rule skipped where it cannot be" "$label left the rule file"
  if loaded; then fail "rule skipped where it cannot be" "$label left the profile loaded"; fi
}

mkdir -p "$WS"
sudo rm -f "$RULE_TARGET"
printf '# kernel.apparmor_restrict_unprivileged_userns=%s\n' \
  "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)"
[ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = "1" ] ||
  fail "refused without the rule" "kernel.apparmor_restrict_unprivileged_userns is not 1"

# No other Bubblewrap may exist in the machine.
sudo apt-get remove -y bubblewrap >/dev/null 2>&1 || true
sudo apt-get purge -y bubblewrap >/dev/null 2>&1 || true
if command -v bwrap >/dev/null 2>&1; then
  fail "refused without the rule" "another bwrap is on PATH: $(command -v bwrap)"
fi
[ ! -e /usr/bin/bwrap ] || fail "refused without the rule" "/usr/bin/bwrap exists"
clean_target

# C50 before the rule: the provider probe is refused by the kernel restriction.
driver unavailable "$WS" || fail "refused without the rule"
ok "refused without the rule"

# C52: the rule is put with one line of output naming its path.
out=$(sudo "$POSTINST" configure 2>&1)
assert_installed_output "$out" "$?" "rule put, replaced and removed"
out2=$(sudo "$POSTINST" configure 2>&1)
assert_installed_output "$out2" "$?" "rule put, replaced and removed"
[ "$out2" = "$out" ] || fail "rule put, replaced and removed" "second run changed output"
cmp -s "$RULE_SRC" "$RULE_TARGET" || fail "rule put, replaced and removed" "installed rule text differs"

# C50 with the rule: the provider confines workspace-write and read-only.
driver confine "$WS" || fail "confined command with the rule"
ok "confined command with the rule"

# C50 with the rule: the harness ends a confined command and its children,
# a command does not outlive its parent, and a shell inside stops its own child
# (criteria 12 and 24).
driver signals "$WS" || fail "confined commands end with the harness"
ok "confined commands end with the harness"

# The stop proof must be able to fail: the same rule without the signal
# receive lines leaves the commands alive, so `signals` exits non-zero.
sed '/^  signal (receive),$/d' "$PROOF/decaf-harness-bwrap" >"$PROOF/reduced-rule"
sudo cp "$PROOF/reduced-rule" "$RULE_SRC"
out=$(sudo "$POSTINST" configure 2>&1)
assert_installed_output "$out" "$?" "the stop proof can fail"
if driver signals "$WS" >/dev/null 2>&1; then
  fail "the stop proof can fail" "signals passed with the reduced rule"
fi
sudo cp "$PROOF/decaf-harness-bwrap" "$RULE_SRC"
out=$(sudo "$POSTINST" configure 2>&1)
assert_installed_output "$out" "$?" "the stop proof can fail"
driver signals "$WS" || fail "the stop proof can fail" "the shipped rule stopped working"
ok "the stop proof can fail"

# C51: the child inherits no privilege.
bwrap_run() {
  "$BW" --ro-bind / / --dev /dev --unshare-pid --proc /proc --die-with-parent "$@"
}
cap=$(bwrap_run -- sh -c 'grep ^CapEff /proc/self/status' 2>/dev/null | awk '{print $2}')
[ "$cap" = "0000000000000000" ] || fail "the child has no privilege" "CapEff=$cap"
label=$(bwrap_run -- sh -c 'cat /proc/self/attr/current' 2>/dev/null || true)
case "$label" in
  "decaf-harness-bwrap//&decaf-harness-bwrap-child"*) ;;
  *) fail "the child has no privilege" "unexpected label '$label'" ;;
esac
if bwrap_run -- sh -c 'mount -t tmpfs tmpfs /mnt' >/dev/null 2>&1; then
  fail "the child has no privilege" "the child could mount"
fi
if bwrap_run -- sh -c 'unshare -Ur true' >/dev/null 2>&1; then
  fail "the child has no privilege" "the child could create a namespace"
fi
# Even when Bubblewrap is asked for capabilities, the stacked child profile
# still denies every capability check: mknod on the private /tmp needs
# CAP_MKNOD in the child user namespace. (Bubblewrap raises ambient caps
# before this profile is stacked, so CapEff is not the signal here.)
mkdir -p "$WS"
if "$BW" --ro-bind / / --dev /dev --unshare-pid --proc /proc --die-with-parent \
  --tmpfs /tmp --bind "$WS" "$WS" --cap-add ALL -- \
  sh -c 'mknod /tmp/cap-probe c 1 3' >/dev/null 2>&1; then
  fail "the child has no privilege" "the child used a capability after --cap-add ALL"
fi
[ "$(stat -c '%U:%G:%a' "$BW")" = "root:root:755" ] ||
  fail "the child has no privilege" "bwrap metadata is $(stat -c '%U:%G:%a' "$BW")"
[ ! -u "$BW" ] || fail "the child has no privilege" "bwrap has the setuid bit"
file_caps=$(/usr/sbin/getcap "$BW" 2>/dev/null || true)
[ -z "$file_caps" ] || fail "the child has no privilege" "bwrap has capabilities: $file_caps"
ok "the child has no privilege"

# C51: no other program gains from the rule.
if unshare -Ur true >/dev/null 2>&1; then
  fail "no other program gains" "unshare -Ur succeeded"
fi
cp "$BW" /home/ubuntu/bwrap-copy
chmod 0755 /home/ubuntu/bwrap-copy
if /home/ubuntu/bwrap-copy --ro-bind / / --dev /dev --unshare-pid --proc /proc \
  --die-with-parent -- true >/dev/null 2>&1; then
  fail "no other program gains" "a copy of bwrap in the home folder ran"
fi
[ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = "1" ] ||
  fail "no other program gains" "the restriction setting changed"
ok "no other program gains"

# C52: an update loads the new text; prerm leaves it on upgrade and removes it
# on removal.
sed '/userns create,/d' "$PROOF/decaf-harness-bwrap" >/home/ubuntu/rule-without-userns
sudo cp /home/ubuntu/rule-without-userns "$RULE_SRC"
out=$(sudo "$POSTINST" configure 2>&1)
assert_installed_output "$out" "$?" "rule put, replaced and removed"
driver unavailable "$WS" || fail "rule put, replaced and removed" "the updated rule text was not loaded"
sudo cp "$PROOF/decaf-harness-bwrap" "$RULE_SRC"
out=$(sudo "$POSTINST" configure 2>&1)
assert_installed_output "$out" "$?" "rule put, replaced and removed"
driver confine "$WS" || fail "rule put, replaced and removed" "the restored rule did not load"
grep -q 'include if exists <local/decaf-harness-bwrap>' "$RULE_TARGET" ||
  fail "rule put, replaced and removed" "the local override include is missing"

# An update whose text the parser refuses keeps the older rule, loaded and on disk.
printf 'this is not a valid profile\n' >"$PROOF/invalid-rule"
sudo cp "$PROOF/invalid-rule" "$RULE_SRC"
out=$(sudo "$POSTINST" configure 2>&1)
rc=$?
sudo cp "$PROOF/decaf-harness-bwrap" "$RULE_SRC"
[ "$rc" -eq 0 ] || fail "rule put, replaced and removed" "refused update exited $rc"
[ -z "$out" ] || fail "rule put, replaced and removed" "refused update wrote '$out'"
cmp -s "$PROOF/decaf-harness-bwrap" "$RULE_TARGET" ||
  fail "rule put, replaced and removed" "refused update did not keep the older file"
loaded || fail "rule put, replaced and removed" "refused update unloaded the older rule"
driver confine "$WS" || fail "rule put, replaced and removed" "the older rule stopped working"

sudo "$PRERM" upgrade 9.9.9 >/dev/null 2>&1 || fail "rule put, replaced and removed" "prerm upgrade failed"
[ -f "$RULE_TARGET" ] && loaded || fail "rule put, replaced and removed" "prerm upgrade removed the rule"
sudo "$PRERM" remove >/dev/null 2>&1 || fail "rule put, replaced and removed" "prerm remove failed"
[ ! -e "$RULE_TARGET" ] || fail "rule put, replaced and removed" "prerm remove left the rule file"
if loaded; then fail "rule put, replaced and removed" "prerm remove left the profile loaded"; fi

# an aborted removal leaves the package installed and puts the rule back.
out=$(sudo "$POSTINST" abort-remove 2>&1)
assert_installed_output "$out" "$?" "rule put, replaced and removed"
sudo "$PRERM" remove >/dev/null 2>&1 || fail "rule put, replaced and removed" "prerm remove failed"
[ ! -e "$RULE_TARGET" ] || fail "rule put, replaced and removed" "prerm remove left the rule file"
if loaded; then fail "rule put, replaced and removed" "prerm remove left the profile loaded"; fi
ok "rule put, replaced and removed"

# C52: the rule is skipped silently where the system cannot apply it.
clean_target
out=$(sudo env PATH=/usr/bin:/bin "$POSTINST" configure 2>&1)
assert_skipped "$out" "$?" "parser absent"

sudo mv /etc/apparmor.d/abi/4.0 /etc/apparmor.d/abi/4.0.away
out=$(sudo "$POSTINST" configure 2>&1)
rc=$?
sudo mv /etc/apparmor.d/abi/4.0.away /etc/apparmor.d/abi/4.0
assert_skipped "$out" "$rc" "ABI 4.0 absent"

printf 'N\n' >/tmp/enabled-off
sudo mount --bind /tmp/enabled-off /sys/module/apparmor/parameters/enabled
out=$(sudo "$POSTINST" configure 2>&1)
rc=$?
sudo umount /sys/module/apparmor/parameters/enabled
assert_skipped "$out" "$rc" "AppArmor off"

printf 'this is not a valid profile\n' >"$PROOF/invalid-rule"
sudo cp "$PROOF/invalid-rule" "$RULE_SRC"
out=$(sudo "$POSTINST" configure 2>&1)
rc=$?
sudo cp "$PROOF/decaf-harness-bwrap" "$RULE_SRC"
assert_skipped "$out" "$rc" "parser refuses the rule"
ok "rule skipped where it cannot be"
