const { chromium } = require('/home/demerson/development/pdm/harness/node_modules/playwright');
const { execSync } = require('child_process');
const [,,ws,api]=process.argv;const A='http://127.0.0.1:3611';const URL_='http://127.0.0.1:4311/workspace/'+ws;
const ids=async()=>{const r=await(await fetch(A+'/terminal/pty/sessions?owner=default')).json();return (Array.isArray(r)?r:r.sessions??r).map(s=>`${s.sessionId}:${s.status.kind}`)};
const tree=()=>{const rows=execSync('ps -eo pid=,ppid=,comm=').toString().trim().split('\n').map(l=>l.trim().split(/\s+/));const set=new Set([api]);for(let n=0;n!==set.size;){n=set.size;for(const r of rows)if(set.has(r[1]))set.add(r[0])}return rows.filter(r=>r[0]!==api&&set.has(r[0])&&/bash|sh|script|python/.test(r[2])).map(r=>r[2]+' '+r[0])};
const report=async l=>console.log(l.padEnd(34),'sessions',JSON.stringify(await ids()),'shells',JSON.stringify(tree()));
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const c=await b.newContext({viewport:{width:1440,height:900}});
await c.addInitScript(()=>{globalThis.HARNESS_API_BASE_URL='http://127.0.0.1:3611';globalThis.HARNESS_API_TOKEN='live-check'});
await c.newPage();const p=await c.newPage();p.on('pageerror',e=>console.log('  pageerror',e.message));
p.on('request',r=>/terminal\/pty\/sessions(\/[^/]+\/close)?\?/.test(r.url())&&r.method()==='POST'&&console.log('  request',r.url().replace(A,''),'| Authorization',!!r.headers().authorization));
const term=async()=>{await p.waitForTimeout(3500);const card=p.getByTestId('harness-right-panel-card-terminal.panel');if(await card.isVisible().catch(()=>false))await card.click();
 await p.waitForFunction(()=>document.querySelector('[data-testid=terminal-status]')?.textContent.trim()==='Connected');await p.waitForTimeout(800)};
const echo=async()=>{await p.locator('ngx-decaf-terminal textarea').focus();await p.keyboard.type('echo plugin-ui-ok',{delay:50});await p.keyboard.press('Enter');await p.waitForTimeout(2000);
 return p.evaluate(()=>[...document.querySelectorAll('[data-testid=terminal] .xterm-rows > div')].map(d=>d.textContent.trimEnd()).filter(t=>/plugin-ui-ok/.test(t)))};
await report('start');await p.goto(URL_);await term();await report('terminal open');
for(let i=1;i<=3;i++){await p.reload();await p.waitForTimeout(5000);await report('reload '+i+', before reopening');await term();await report('reload '+i+', terminal open')}
console.log('after reload the terminal shows',await echo());
await p.goto('about:blank');await p.waitForTimeout(5000);await report('left for another address');
await p.goBack();await term();await report('back, terminal open');console.log('after back the terminal shows',await echo());
await p.close({runBeforeUnload:true});await new Promise(r=>setTimeout(r,5000));await report('browser tab closed');
await b.close()})().catch(e=>{console.error(e);process.exit(1)})
