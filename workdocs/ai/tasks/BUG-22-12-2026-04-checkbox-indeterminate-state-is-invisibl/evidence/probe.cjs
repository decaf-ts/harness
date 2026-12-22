const { chromium } = require("/home/demerson/development/pdm/harness/node_modules/playwright");
const fs=require("fs"); const [,,phase,out]=process.argv; const W="http://127.0.0.1:4493";
(async()=>{
 const b=await chromium.launch({channel:"chrome"}); const res={};
 for(const [vp,w,h] of [["wide",1440,900],["narrow390",390,844]]) for(const mode of ["light","dark","forced"]){
  if(mode==="forced"&&vp!=="wide") continue;
  const c=await b.newContext({viewport:{width:w,height:h},colorScheme:mode==="dark"?"dark":"light",forcedColors:mode==="forced"?"active":"none"});
  const p=await c.newPage(); const key=`${vp}-${mode}`;
  await p.route("http://127.0.0.1:3480/**",async r=>{if((r.request().headers().accept||"").includes("event-stream"))return r.abort();try{await r.fulfill({response:await r.fetch({url:r.request().url().replace(":3480",":3493")})})}catch{await r.abort().catch(()=>{})}});
  const dark=()=>p.evaluate(m=>document.documentElement.classList.toggle("dcf-palette-dark",m==="dark"),mode);
  const read=(sel)=>p.evaluate(s=>{const r=document.querySelector(s);return [...r.querySelectorAll("ngx-decaf-checkbox div > input:not([role=switch])")].map(i=>{const l=i.closest("label"),sp=l.querySelector(":scope > span"),a=i.getBoundingClientRect(),t=sp&&sp.getBoundingClientRect(),k=getComputedStyle(i,"::before");return{label:sp?.innerText.trim(),checked:i.checked,indeterminate:i.indeterminate,size:[a.width,a.height],labelGap:t?+(a.left-t.right).toFixed(1):null,track:getComputedStyle(i).backgroundColor,knob:[k.width,k.height,k.left,k.top,k.transform,k.backgroundColor]}})},sel);
  // 1. knowledge base selector: real component, three selections
  await p.goto(W+"/settings/integrations",{waitUntil:"domcontentloaded"}); await p.waitForFunction(()=>globalThis.__kb&&globalThis.ng&&document.querySelector("app-root,ngx-harness-root,[ng-version]"),null,{timeout:60000}); await p.waitForTimeout(2500); await dark();
  for(const [st,ids] of [["none",[]],["partial",["a"]],["all",["a","b"]]]){
   await p.evaluate(ids=>{globalThis.__r?.destroy();const root=document.querySelector("[ng-version]"),inj=ng.getInjector(root),app=inj.get(__kb.a);const host=document.createElement("div");host.id="kb";document.body.append(host);const r=__kb.c(__kb.C,{environmentInjector:app.injector,hostElement:host});r.setInput("entries",[{id:"a",label:"Product handbook"},{id:"b",label:"API reference"}]);r.setInput("selectedIds",ids);app.attachView(r.hostView);app.tick();globalThis.__r=r},ids);
   await p.waitForTimeout(400); await dark();
   const panel=p.locator("#kb [role=dialog]"); await panel.screenshot({path:`${out}/${phase}-kb-${st}-${key}.png`}); res[`kb-${st}-${key}`]=await read("#kb");
  }
  await p.evaluate(()=>{__r.destroy();document.querySelector("#kb")?.remove()});
  // 2. workspace integrations form
  try{
  await p.evaluate((ws)=>{const root=document.querySelector("[ng-version]"),app=ng.getInjector(root).get(__kb.a);const box=document.createElement("div");box.id="fm";box.style.cssText="position:fixed;inset:0;z-index:9999;padding:16px;overflow:auto;background:Canvas";const h=document.createElement("div");box.append(h);document.body.append(box);const r=__kb.c(__kb.F,{environmentInjector:app.injector,hostElement:h});r.setInput("scopeKind","workspace");r.setInput("scopeId",ws);app.attachView(r.hostView);
   for(const on of [false,true]){const d=document.createElement("div");d.className="sw";box.append(d);const q=__kb.c(__kb.L,{environmentInjector:app.injector,hostElement:d});q.setInput("switcher",true);q.setInput("label",on?"Library switch on":"Library switch off");q.setInput("checked",on);app.attachView(q.hostView);} app.tick()},process.env.WSID);
  const add=p.getByTestId("integration-binding-add").first();
  await add.click({timeout:15000}); const f=p.getByTestId("integration-binding-form"); await f.waitFor(); await p.waitForTimeout(300); await dark(); await f.screenshot({path:`${out}/${phase}-form-${key}.png`}); res[`form-${key}`]=await read("[data-testid=integration-binding-form]");
  if(mode==="forced") await p.locator("#fm").screenshot({path:process.env.SW+"/"+phase+"-switcher-forced.png"});
  }catch(e){console.log("FORM",key,e.message.slice(0,200))}
  await c.close(); if(process.env.DEBUG)break;
 }
 fs.writeFileSync(`${out}/${phase}-measurements.json`,JSON.stringify(res,null,1)+"\n");console.log(JSON.stringify(res));await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
