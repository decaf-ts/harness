const { chromium } = require(process.argv[2] + '/node_modules/playwright');
const API='http://127.0.0.1:37916', WEB='http://127.0.0.1:4391';
(async()=>{const b=await chromium.launch();
const server=async()=>(await(await fetch(API+'/settings')).json()).values.branding;
for(let run=0;run<2;run++){
const p=await b.newPage({viewport:{width:1280,height:900}});await p.addInitScript(()=>{window.HARNESS_API_BASE_URL='http://127.0.0.1:37916'});
const h=p.locator('[data-name="heroHeadline"] input:visible');await p.goto(WEB+'/settings/branding');await h.waitFor();await p.waitForTimeout(800);
const before=await h.inputValue();const t0=Date.now();const ev=[];const T=()=>((Date.now()-t0)/1000).toFixed(1);
await p.route(API+'/settings',async r=>{const m=r.request().method();ev.push(T()+' '+m+' start');if(m==='PUT')await new Promise(z=>setTimeout(z,6000));await r.continue();ev.push(T()+' '+m+' sent')});
const nav=s=>p.locator(`a[href$="/settings/${s}"]:visible`).first().click();
await h.fill('SAVED'+run);await p.locator('[data-testid=main] button[type=submit]:visible').click();await p.waitForTimeout(300);
await nav('workflow');ev.push(T()+' workflow');await p.locator('[data-name="budget"] input:visible').waitFor();await p.waitForTimeout(300);await nav('branding');ev.push(T()+' back');
let last;for(let i=0;i<50;i++){const v=await p.evaluate(()=>{const e=[...document.querySelectorAll('[data-name="heroHeadline"] input')].find(e=>e.checkVisibility());return e?e.value:document.querySelector('[data-testid=main-loading]')?'<spinner>':'<none>'});if(v!==last){ev.push(T()+' shown='+v);last=v}await p.waitForTimeout(200)}
console.log('run',run,'before=',before,'\n  '+ev.join('\n  '),'\n  server=',(await server()).heroHeadline);
if(run===0){await p.locator('[data-name="heroBadge"] input:visible').fill('badge');await p.locator('[data-testid=main] button[type=submit]:visible').click();await p.waitForTimeout(8000);console.log('  after editing only heroBadge and saving, server=',JSON.stringify(await server()))}
await p.close()}
await b.close()})();
