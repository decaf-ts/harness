/**
 * @module harness-remote/backend/sign-in-page
 * @description The sign-in page of the remote entry: one inline script and one inline style.
 */

/**
 * @description HTML of the sign-in page
 * @summary No script or style comes from outside. The page asks to enter, waits
 * for the owner's decision and reloads once admitted; it also accepts the
 * one-use code from the link fragment and the 8-digit entry PIN when the PIN is
 * on. The fragment leaves the address bar before anything else and the code is
 * posted once. Everything the phone typed is put on the page with `textContent`,
 * so a name with markup shows as text. The entry PIN has 8 digits with Tailscale
 * and 10 on a public address.
 * @param {boolean} [pinEnabled=false] - whether the entry PIN form is drawn.
 * @param {8 | 10} [pinDigits=8] - digits of the entry PIN form.
 * @return {string} the page markup.
 * @function signInPage
 * @category Plugins
 */
export function signInPage(pinEnabled: boolean = false, pinDigits: 8 | 10 = 8): string {
  const digits = pinDigits === 10 ? 10 : 8;
  const pinForm = pinEnabled
    ? `<form id="pin-form">
<label for="pin"><span id="pin-label"></span>
<input id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{${digits}}" minlength="${digits}" maxlength="${digits}" autocomplete="off" required>
</label>
<p id="pin-hint"></p>
<button id="pin-submit" type="submit"></button>
</form>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Decaf Harness</title>
<style>
:root { font-family: system-ui, sans-serif; color-scheme: light dark; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: Canvas; color: CanvasText; }
main { width: min(24rem, 92vw); display: grid; gap: 1rem; }
h1 { font-size: 1.4rem; margin: 0; }
form { display: grid; gap: .75rem; }
label { display: grid; gap: .35rem; font-size: .95rem; }
input { font: inherit; padding: .6rem .7rem; border: 1px solid GrayText; border-radius: .4rem; background: Field; color: FieldText; }
button { font: inherit; padding: .65rem .8rem; border-radius: .4rem; border: 0; background: AccentColor; color: AccentColorText; cursor: pointer; }
button[disabled] { opacity: .6; cursor: default; }
p { margin: 0; line-height: 1.4; }
[hidden] { display: none !important; }
</style>
</head>
<body>
<main>
<h1 id="title">Decaf Harness</h1>
<p id="code" hidden></p>
${pinForm}
<form id="ask-form">
<label for="name"><span id="name-label">Your name</span>
<input id="name" name="label" maxlength="40" autocomplete="off" required>
</label>
<button id="submit" type="submit">Ask to enter</button>
</form>
<p id="status" role="status" aria-live="polite"></p>
<button id="leave" type="button" hidden>Leave this device</button>
</main>
<script>
(function () {
  var linkCode = "";
  if (location.hash && location.hash.indexOf("#code=") === 0) {
    linkCode = location.hash.slice(6);
    history.replaceState(null, "", location.pathname + location.search);
  }
  var pt = (navigator.language || "").toLowerCase().indexOf("pt") === 0;
  document.documentElement.lang = pt ? "pt" : "en";
  var text = pt
    ? { name: "O seu nome", ask: "Pedir para entrar", pinLabel: "PIN de entrada", pinSubmit: "Entrar com o PIN de entrada", waiting: "À espera que o dono do computador admita este dispositivo…", admitted: "Entrou. A abrir…", denied: "O dono recusou o pedido.", expired: "O pedido expirou. Peça outra vez.", codeInvalid: "O código de entrada não é válido. Peça um novo.", pinInvalid: "O PIN de entrada não é válido.", pinHint: "Fora do computador, o código QR é a melhor forma de entrar.", tooMany: "Demasiadas tentativas. Tente daqui a pouco.", error: "Não foi possível pedir para entrar.", tooLong: "O nome pode ter no máximo 40 caracteres.", code: "Código: ", leave: "Sair deste dispositivo" }
    : { name: "Your name", ask: "Ask to enter", pinLabel: "Entry PIN", pinSubmit: "Enter with the entry PIN", waiting: "Waiting for the owner of the computer to admit this device…", admitted: "Admitted. Opening…", denied: "The owner denied the request.", expired: "The request expired. Ask again.", codeInvalid: "The entry code is not valid. Ask for a new one.", pinInvalid: "The entry PIN is not valid.", pinHint: "When away from the computer, the QR code is the better way to enter.", tooMany: "Too many attempts. Try again shortly.", error: "The request could not be sent.", tooLong: "The name may have at most 40 characters.", code: "Code: ", leave: "Leave this device" };
  document.getElementById("name-label").textContent = text.name;
  document.getElementById("submit").textContent = text.ask;
  var form = document.getElementById("ask-form");
  var input = document.getElementById("name");
  var status = document.getElementById("status");
  var button = document.getElementById("submit");
  var code = document.getElementById("code");
  var leave = document.getElementById("leave");
  var pinForm = document.getElementById("pin-form");
  if (pinForm) {
    document.getElementById("pin-label").textContent = text.pinLabel;
    document.getElementById("pin-hint").textContent = text.pinHint;
    document.getElementById("pin-submit").textContent = text.pinSubmit;
  }
  leave.textContent = text.leave;
  leave.addEventListener("click", function () {
    fetch("/sign-in/leave", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" })
      .then(function () { window.location.reload(); });
  });
  function show(message) { status.textContent = message; }
  function post(path, body, onInvalid, onSuccess) {
    return fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (response) {
        if (response.ok) { onSuccess(); return; }
        if (response.status === 429) { show(text.tooMany); return; }
        show(onInvalid);
      })
      .catch(function () { show(text.error); });
  }
  function poll(id) {
    fetch("/sign-in/ask/" + encodeURIComponent(id), { credentials: "same-origin", cache: "no-store" })
      .then(function (response) { return response.status === 404 ? { state: "expired" } : response.json(); })
      .then(function (body) {
        if (body.state === "admitted") { show(text.admitted); leave.hidden = false; setTimeout(function () { location.replace("/"); }, 800); return; }
        if (body.state === "denied") { show(text.denied); button.disabled = false; return; }
        if (body.state === "expired") { show(text.expired); button.disabled = false; return; }
        show(text.waiting);
        setTimeout(function () { poll(id); }, 1500);
      })
      .catch(function () { show(text.error); button.disabled = false; });
  }
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var label = input.value.trim();
    if (label.length > 40) { show(text.tooLong); return; }
    button.disabled = true;
    fetch("/sign-in/ask", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: label }) })
      .then(function (response) { return response.json().then(function (body) { return { ok: response.ok, body: body }; }); })
      .then(function (answer) {
        if (!answer.ok) { show(answer.body && answer.body.message ? answer.body.message : text.error); button.disabled = false; return; }
        if (answer.body && answer.body.code) { code.hidden = false; code.textContent = text.code + answer.body.code; }
        show(text.waiting);
        poll(answer.body.id);
      })
      .catch(function () { show(text.error); button.disabled = false; });
  });
  if (pinForm) {
    var pinInput = document.getElementById("pin");
    var pinButton = document.getElementById("pin-submit");
    pinForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var pin = pinInput.value.trim();
      if (!/^\\d{${digits}}$/.test(pin)) { show(text.pinInvalid); return; }
      pinButton.disabled = true;
      post("/sign-in/pin", { pin: pin }, text.pinInvalid, function () { location.replace("/"); })
        .then(function () { pinButton.disabled = false; });
    });
  }
  if (linkCode) {
    post("/sign-in/qr", { code: linkCode }, text.codeInvalid, function () { location.replace("/"); });
  }
})();
</script>
</body>
</html>`;
}
