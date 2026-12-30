import {runManagedProcess, ProcessManager} from "/home/demerson/development/pdm/harness/node_modules/@decaf-ts/integrations/lib/esm/process/ProcessManager.js";
import {SubprocessService} from "/home/demerson/development/pdm/harness/lib/esm/core/tools/SubprocessService.js";
const policy={resolve:()=>({mode:"read-only",workspaceRoot:"/tmp"}),confine:async(argv)=>({argv:[...argv],enforcement:"partial",denialSignatures:[],runnerFailureRules:[]})};
const s=new SubprocessService({runner:new ProcessManager(),sandbox:policy});
try{const r=await s.run(["git","--version"],{sessionId:"x",workspaceRoot:"/tmp",workingDirectory:"/tmp"});console.log("ok",r.stdout)}catch(e){console.log("harness-subprocess, default boot policy:",e.name,e.code,e.message)}
process.env.GIT_DIR="/nonexistent";
const r=await runManagedProcess({argv:["git","rev-parse","--show-toplevel"],cwd:"/home/demerson/development/pdm/harness",env:{GIT_DIR:undefined},timeoutMs:5000});
console.log("runManagedProcess with GIT_DIR undefined:",r.exitCode,r.stdout.trim()||r.stderr.trim());
