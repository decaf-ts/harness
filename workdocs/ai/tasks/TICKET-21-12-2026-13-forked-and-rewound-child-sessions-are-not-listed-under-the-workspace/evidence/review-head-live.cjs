const { chromium } = require(process.env.S + '/node_modules/playwright');
const API='http://127.0.0.1:3697', WEB='http://127.0.0.1:4497', OUT=process.env.D+'/shots/review-head-';
const j=(m,p,b)=>fetch(API+p,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined}).then(async r=>{const t=await r.text();if(!r.ok)console.log('HTTP',r.status,p,t.slice(0,200));try{return JSON.parse(t)}catch{return t}});
(async()=>{
 const ws=(await j('GET','/workspaces'))[0].workspaceId;
 const mk=async(title,n)=>{const s=await j('POST','/sessions',{title,workspaceId:ws});for(let i=1;i<=n;i++){await j('POST',`/sessions/${s.sessionId}/messages`,{content:`${title} q${i}`,message:`${title} q${i}`});}return s.sessionId};
 const ids={};
 for(const x of await j('GET','/sessions')) if(x.title==='Old S'&&!x.origin) ids.S=x.sessionId;
 const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1440,height:900}});
 await p.addInitScript(a=>{window.HARNESS_API_BASE_URL=a},API);
 const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))}); p.on('response',async r=>{if(r.request().method()==='POST')console.log('  POST',new URL(r.url()).pathname.replace(/[0-9a-f-]{30,}/g,'<id>'),r.status())});
 const state=async l=>{await p.waitForTimeout(1500);console.log(l,JSON.stringify(await p.evaluate(()=>({url:location.search,rows:[...document.querySelectorAll('[data-testid^="sessions-list-session-"]')].filter(e=>e.hasAttribute('data-depth')).map(e=>[e.dataset.testid.slice(22,34),e.innerText.replace(/\s+/g,' '),'d'+e.dataset.depth,'icons'+e.querySelectorAll('[data-testid="sessions-list-fork-icon"]').length,e.querySelector('[aria-current="true"]')?'CURRENT':''].join('|')),tabs:[...document.querySelectorAll('[role=tab]')].map(t=>t.innerText.trim()+(t.getAttribute('aria-selected')==='true'?'*':''))})),null,0))};
 const open=async id=>{await p.goto(`${WEB}/workspace/${ws}?sessionId=${id}`);await p.getByRole('button',{name:'Fork',exact:true}).first().waitFor({timeout:60000});await p.waitForTimeout(1200)};
 const btn=(n,i)=>p.getByRole('button',{name:n,exact:true}).nth(i).click();
 const shots=async n=>{const u=p.url();for(const [w,h,k] of [[1440,900,'wide'],[390,844,'390']])for(const c of ['light','dark']){const x=await b.newContext({viewport:{width:w,height:h},colorScheme:c});const q=await x.newPage();await q.addInitScript(a=>{window.HARNESS_API_BASE_URL=a},API);await q.goto(u);await q.waitForTimeout(3500);if(w===390){await q.locator('ion-menu-button button, [data-testid*=menu-toggle] button, button[aria-label*="menu" i]').first().click({timeout:2000}).catch(()=>console.log('no menu btn'));await q.waitForTimeout(700)}await q.screenshot({path:`${OUT}${n}-${k}-${c}.png`});await x.close()}};
 console.log('ids',JSON.stringify(ids));
 await open(ids.S); await state('1 opened old S:');
 await btn('Fork',0); await state('2 forked S:'); await shots('fork-old-source');
 await p.reload(); await p.waitForTimeout(2500); await state('3 reloaded:');
 const F=new URL(p.url()).searchParams.get('sessionId');
 // keyboard
 await p.locator('[data-testid="sessions-list-sessions-toggle"] button, button[data-testid="sessions-list-sessions-toggle"]').first().focus().catch(()=>{});
 for(let i=0;i<4;i++){await p.keyboard.press('Tab');console.log('tab',await p.evaluate(()=>{const e=document.activeElement;return [e.closest('[data-testid]')?.dataset.testid,e.innerText.replace(/\s+/g,' '),getComputedStyle(e).outline].join(' | ')}))}
 await p.locator('[data-testid="sessions-list-session-'+ids.S+'"] button').press('Enter');await state('3b Enter on S row:');await p.locator('[data-testid="sessions-list-session-'+F+'"] button').press('Enter');await state('3c Enter on fork row:');
 // second fork of S at message 2, then rollback inside it
 await open(ids.S); await btn('Fork',2); await state('4 second fork of S (3 turns):');
 const F2=new URL(p.url()).searchParams.get('sessionId');
 await open(F2); await state('5 fork F2 opened, before roll back:'); 
 await btn('Roll back to here',0); await state('6 rolled back INSIDE fork F2:'); await shots('rollback-inside-fork');
 // rollback S which still has fork F
 await open(ids.S); await btn('Roll back to here',0); await state('7 rolled back source S, which has fork F:'); await shots('rollback-source-of-fork');
 await p.reload(); await p.waitForTimeout(2500); await state('8 reloaded:');
 const all=await j('GET','/sessions'); console.log('api',JSON.stringify(all.filter(s=>s.origin||s.sessionId===ids.S).map(s=>({id:s.sessionId.slice(0,14),parent:s.parentSessionId?.slice(0,14),origin:s.origin,status:s.status,ws:!!s.workspaceId}))));
 console.log('registry ids',JSON.stringify((await j('GET','/workspaces'))[0].sessionIds.map(x=>x.slice(0,14))));
 console.log('console errors',[...new Set(errs)].join('\n'));
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
