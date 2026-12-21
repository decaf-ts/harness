import { execSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const files = execSync("find src/ui plugins/*/src/ui -name '*.component.ts'",{encoding:"utf8"}).trim().split("\n");
const c = {}; const bad = {}; const add=(k,v)=>{c[k]=(c[k]||0)+1;(bad[k]??=[]).push(v)};
for (const f of files){
  const s=fs.readFileSync(f,"utf8"); const dir=path.dirname(f); const base=path.basename(f,".component.ts");
  const cls=(s.match(/export class (\w+)/)||[])[1]; const sel=(s.match(/selector:\s*["']([^"']+)["']/)||[])[1]||"";
  const id=`${base} (${cls}, ${sel})`;
  if(!/^Dcf/.test(cls)) add("class-no-Dcf-prefix",id);
  if(!/Component$/.test(cls)) add("class-no-Component-suffix",id);
  if(/^(Skt)/.test(cls)) add("class-Skt",id);
  if(!/^ngx-decaf-/.test(sel)) add("selector-not-ngx-decaf",id);
  const kebab=cls.replace(/^Dcf/,"").replace(/Component$/,"").replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase();
  if(kebab!==base) add("file-name-vs-class",`${base} vs ${kebab}`);
  if(sel && sel.replace(/^ngx-decaf-/,"")!==base) add("selector-vs-file",`${sel} vs ${base}`);
  // outputs
  for(const m of s.matchAll(/(\w+)\s*=\s*output(?:FromObservable)?\s*[<(]/g)) if(!/Event$/.test(m[1])) add("output-no-Event-suffix",`${base}.${m[1]}`);
  for(const m of s.matchAll(/(\w+)\s*=\s*model\s*[<(]/g)); 
  // theme
  const tp=path.join(dir,"theme.ts");
  if(fs.existsSync(tp)){const t=fs.readFileSync(tp,"utf8");
    for(const m of t.matchAll(/export interface (\w+)/g)) if(!/^I[A-Z]/.test(m[1])||/Dcf/.test(m[1])) add("theme-interface-name",`${base}: ${m[1]}`);
    for(const m of t.matchAll(/export const (\w+)\s*=\s*\{/g)) if(/Dcf/.test(m[1])||!/^[a-z]/.test(m[1])) add("theme-const-name",`${base}: ${m[1]}`);
    if(!/\b(readonly\s+)?theme\s*(:|=)/.test(s)) add("theme-property-not-named-theme",`${base}: ${(s.match(/(\w+Theme)\s*(?::[^=]+)?=\s*\w+Theme/)||[])[1]||"?"}`);
    if(/enum\s/.test(t)) add("theme-enum",base);
  }
  for(const m of s.matchAll(/export interface (\w+)/g)) if(!/^I[A-Z]/.test(m[1])) add("interface-in-component-no-I",`${base}: ${m[1]}`);
  for(const m of s.matchAll(/export (?:const|type|interface) (\w+)/g)) add("type/const-declared-in-component (belongs in theme.ts)",`${base}: ${m[1]}`);
}
console.log("total",files.length); console.log(JSON.stringify(c,null,1));
for(const[k,v] of Object.entries(bad)){console.log("\n## "+k+" ("+v.length+")");console.log(v.join("\n"))}
