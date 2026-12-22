const { chromium } = require("/home/demerson/development/pdm/harness/node_modules/playwright");
const fs=require("fs"); const [,,phase,out]=process.argv;
// className strings the harness forms pass: src/ui/harness/providers/theme.ts and an unstyled field
const FORM=fs.readFileSync("/home/demerson/development/pdm/harness/src/ui/harness/providers/theme.ts","utf8").match(/  input:\n\s+'([^']+)'/)[1];
(async()=>{const b=await chromium.launch({channel:"chrome"});const res={};
for(const mode of ["light","dark"]){const c=await b.newContext({viewport:{width:1100,height:900},colorScheme:mode});const p=await c.newPage();
 await p.route("http://127.0.0.1:3480/**",r=>r.abort());
 await p.goto("http://127.0.0.1:4493/login",{waitUntil:"domcontentloaded"});await p.waitForFunction(()=>globalThis.__kb&&globalThis.ng&&document.querySelector("[ng-version]"),null,{timeout:60000});await p.waitForTimeout(2000);
 await p.evaluate(({FORM})=>{const app=ng.getInjector(document.querySelector("[ng-version]")).get(__kb.a);const box=document.createElement("div");box.id="f";box.className="bg-white dark:bg-gray-900";box.style.cssText="position:fixed;inset:0;z-index:9999;padding:16px;display:grid;grid-template-columns:90px repeat(5,1fr);gap:12px;align-content:start;align-items:start;overflow:auto";document.body.append(box);
  const text=t=>{const e=document.createElement("span");e.textContent=t;e.className="text-xs text-gray-900 dark:text-white";box.append(e)};["","normal","invalid","success","disabled","invalid+focus"].forEach(text);
  for(const [style,cls] of [["plain",""],["form",FORM]])for(const [name,C] of Object.entries(__kb.fields)){text(name+" "+style);
   for(const st of ["normal","invalid","success","disabled","focus"]){const h=document.createElement("div"),w=document.createElement("div");w.dataset.k=[name,style,st].join("-");w.append(h);box.append(w);const r=__kb.c(C,{environmentInjector:app.injector,hostElement:h});const set=(k,v)=>{try{r.setInput(k,v)}catch{}};
    set("name",name+style+st);if(cls)set("className",cls);if(name.includes("select"))set("options",[{value:"a",text:"Option"}]);else if(name!=="pin")set("value","Value");
    if(st==="invalid"||st==="focus")set("error",true);if(st==="success")set("success",true);if(st==="disabled")set("disabled",true);app.attachView(r.hostView);}}
  app.tick()},{FORM});
 await p.evaluate(m=>document.documentElement.classList.toggle("dcf-palette-dark",m==="dark"),mode);await p.waitForTimeout(600);
 const get=()=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll("#f [data-k]")].map(w=>[w.dataset.k,[...w.querySelectorAll("*")].filter(e=>{const s=getComputedStyle(e);return s.borderTopWidth!=="0px"&&s.borderTopStyle!=="none"&&e.getClientRects().length&&e.tagName!=="svg"}).slice(0,2).map(e=>e.tagName.toLowerCase()+(e.getAttribute("role")?":"+e.getAttribute("role"):"")+" "+getComputedStyle(e).borderTopColor)])));
 res[mode]=await get();
 for(const k of ["input-plain-focus","input-form-focus","select-form-focus","input-plain-normal","input-form-normal"]){const t=p.locator(`#f [data-k="${k}"]`).locator("input,textarea,[role=combobox]").first();await t.focus().catch(()=>{});await p.waitForTimeout(300);res[mode][k+":focused"]=await t.evaluate(e=>{const s=getComputedStyle(e);return[s.borderTopColor,s.boxShadow.slice(0,160)]});if(k==="input-form-focus")await p.locator("#f").screenshot({path:`${out}/${phase}-fields-${mode}.png`});if(k==="input-form-normal")await p.locator(`#f [data-k="${k}"]`).screenshot({path:`${out}/${phase}-valid-focused-${mode}.png`});}
 await c.close();}
fs.writeFileSync(`${out}/${phase}-measurements.json`,JSON.stringify(res,null,1)+"\n");await b.close();
for(const m of ["light","dark"])for(const[k,v]of Object.entries(res[m]))if(!/disabled/.test(k))console.log(m,k,v.join(" | "))})().catch(e=>{console.error(e);process.exit(1)});
