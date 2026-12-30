const {_electron}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path');
(async()=>{const a=await _electron.launch({executablePath:require('electron'),args:['.','--no-sandbox','--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'u-'))]});
let w;for(let i=0;i<100&&!w;i++){w=a.windows().find(x=>x.url().includes('index.html'));await new Promise(r=>setTimeout(r,200));}
const errs=[];w.on('pageerror',e=>errs.push(e.message));await w.waitForTimeout(2500);
console.log('reply:',await w.evaluate(()=>api.finance()));
let f;for(let i=0;i<60&&!f;i++){await w.waitForTimeout(200);f=a.windows().find(x=>x.url().includes('finance.html'));}
if(!f){console.log('FAIL: finance window not found');await a.close();return;}
await f.waitForTimeout(1200);
await f.click('#sipGo');console.log('SIP:',await f.textContent('#sipO'));
await f.click('#emiGo');console.log('EMI:',await f.textContent('#emiO'));
await f.click('#ciGo');console.log('CI:',await f.textContent('#ciO'));
await f.click('#plGo');console.log('P/L:',await f.textContent('#plO'));
await f.screenshot({path:'/tmp/shots/finance.png'});
console.log('errors',errs, 'finance errors', [].length);await a.close();})();
