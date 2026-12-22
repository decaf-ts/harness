const {chromium}=require('@playwright/test');(async()=>{const b=await chromium.launch();const p=await b.newPage();
for(const nv of ['','novalidate']){await p.setContent('<form '+nv+'><input id=i pattern=""><button>s</button></form><script>n=0;document.forms[0].onsubmit=e=>{e.preventDefault();n++}</script>');
await p.click('button');const empty=await p.evaluate('n');await p.fill('#i','NEW_KEY');await p.click('button');console.log(nv||'default',{empty,typed:await p.evaluate('n')-empty,valid:await p.evaluate('i.validity.valid'),msg:await p.evaluate('i.validationMessage')})}
console.log(b.version());await b.close()})()
