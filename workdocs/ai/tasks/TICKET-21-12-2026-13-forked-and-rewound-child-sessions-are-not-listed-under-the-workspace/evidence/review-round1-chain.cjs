const { chromium } = require(process.env.S+'/node_modules/playwright');const API='http://127.0.0.1:3717',WEB='http://127.0.0.1:4517';
(async()=>{const get=()=>fetch(API+'/sessions').then(r=>r.json());let all=await get();const S=all.find(s=>s.title==='Chain'&&!s.origin);const ws=S.workspaceId;
const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:1300}});let mutate=null;
await p.addInitScript(a=>{window.HARNESS_API_BASE_URL=a},API);
await p.route(u=>u.pathname==='/sessions'&&u.port==='3717',async r=>{if(!mutate||r.request().method()!=='GET')return r.continue();const q=await r.fetch();await r.fulfill({response:q,json:mutate(await q.json())})});
const rows=()=>p.evaluate(()=>[...document.querySelectorAll('[data-depth]')].map(e=>(e.dataset.testid||'').slice(22,35)+(e.querySelector('[data-testid="sessions-list-fork-icon"]')?' FORK':'')+' '+e.innerText.replace(/\s+/g,' ').replace(/(now|\d+min)$/,'').replace('Forked session ','')+'d'+e.dataset.depth+(e.querySelector('[aria-current="true"]')?'*':'')));
const cur=()=>new URL(p.url()).searchParams.get('sessionId');
const show=async l=>{await p.waitForTimeout(1200);const a=await rows();await p.reload();await p.locator('[data-depth]').first().waitFor({timeout:20000});await p.waitForTimeout(1200);const c=await rows();console.log(l,'| tabs',await p.locator('[data-testid^="workspace-"] [role=tab]').count(),'| same after reload',JSON.stringify(a)===JSON.stringify(c),JSON.stringify(c))};
const open=async id=>{await p.goto(`${WEB}/workspace/${ws}?sessionId=${id}`);await p.getByRole('button',{name:'Fork',exact:true}).first().waitFor({timeout:30000});await p.waitForTimeout(700)};
const act=async(n,i)=>{const u=p.url();await p.getByRole('button',{name:n,exact:true}).nth(i).click();await p.waitForFunction(u=>location.href!==u,u,{timeout:15000})};
if(!process.argv[2]){
await open(S.sessionId);await act('Fork',4);const F=cur();await show('fork F');
await act('Fork',4);await show('fork of fork G');let G=cur();
for(const i of [3,2]){await act('Roll back to here',i);await show('rewind inner fork G')}G=cur();
await open(F);let f=F;for(const i of [3,2,1]){await act('Roll back to here',i);await show('rewind F')}f=cur();
await open(S.sessionId);for(const i of [3,2,1]){await act('Roll back to here',i);await show('rewind S')}
await act('Fork',0);await show('fork of rewound S');
await open(G);await act('Fork',0);await show('fork of rewound G');}
all=await get();const live=all.filter(s=>s.status==='active').length;
const say=async l=>{const t=Date.now();await p.goto(`${WEB}/workspace/${ws}`);await p.locator('[data-depth]').first().waitFor({timeout:20000});await p.waitForTimeout(1200);for(const m of await p.getByText(/Show \d+ more/).all())await m.click();await p.waitForTimeout(400);const r=await rows();console.log(l,'| rows',r.length,'of live',live,JSON.stringify(r))};
await say('data untouched, expanded');
mutate=x=>x.filter(s=>s.sessionId!==S.sessionId);await say('source S deleted');
const mid=all.find(s=>s.origin==='rewind'&&s.status==='archived');mutate=x=>x.filter(s=>s.sessionId!==mid.sessionId);await say('middle rewind missing');
mutate=x=>x.map(s=>s.sessionId===S.sessionId?{...s,origin:'rewind',parentSessionId:all.find(a=>a.origin==='rewind'&&a.status==='active').sessionId}:s);await say('lineage cycle');
mutate=null;await p.goto(`${WEB}/workspace/${ws}`);await p.locator('[data-depth]').first().waitFor();await p.waitForTimeout(800);const co=await rows();console.log('collapsed: top-level',co.filter(r=>/d0/.test(r)).length,'rows',co.length,await p.getByText(/Show \d+ more/).allInnerTexts());
await p.locator('[data-testid="shell-menu-action-workspace-search"] button,[aria-label*="earch" i]').first().click();await p.keyboard.type('chain');await p.waitForTimeout(1000);console.log('search',await p.evaluate(()=>[...document.querySelectorAll('[data-testid^="sessions-list-search-result-"]')].map(e=>e.dataset.testid.slice(28,41)+(e.querySelector('[data-testid="sessions-list-fork-icon"]')?' FORK':''))));
await p.screenshot({path:process.env.W+'/shots/search.png'});await b.close()})().catch(e=>{console.error(e.message);process.exit(1)})
