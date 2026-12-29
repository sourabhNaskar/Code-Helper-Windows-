const page=async x=>{for(let i=0;i<100;i++){const p=x.windows().find(w=>w.url().includes('index.html')&&!w.url().includes('extra'));if(p)return p;await new Promise(r=>setTimeout(r,200));}throw new Error('no chat page')};
const {_electron}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const D=process.argv[2];
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'p-'));
// a copy of the app, so the update test cannot touch the real one
const appDir=fs.mkdtempSync(path.join(os.tmpdir(),'app-'));for(const f of fs.readdirSync('.'))if(/\.(js|mjs|html|json|ico|png)$/.test(f)&&!/e2e|test|smoke|package-lock/.test(f))fs.copyFileSync(f,path.join(appDir,f));fs.cpSync('vendor',appDir+'/vendor',{recursive:true});fs.cpSync('engine',appDir+'/engine',{recursive:true});
const a=await _electron.launch({executablePath:require('electron'),args:[appDir,'--no-sandbox','--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'u-'))]});const w=await page(a);const errs=[];w.on('pageerror',e=>errs.push(e.message));await w.waitForTimeout(3000);
await a.evaluate(({safeStorage,dialog},dir)=>{safeStorage.isEncryptionAvailable=()=>true;safeStorage.encryptString=v=>Buffer.from(v);safeStorage.decryptString=b=>b.toString();global.pick=dir;dialog.showOpenDialog=async()=>({canceled:false,filePaths:[global.pick]});dialog.showMessageBox=async(...x)=>({response:1});global.sys=[];
 global.fetch=async(u,o)=>{if(u.includes('/models?'))return new Response(JSON.stringify({models:[{name:'models/gemini-3.8-flash'}]}));if(u.endsWith('/models'))return new Response('{"data":[{"id":"openai/gpt-oss-120b"}]}');
  global.sys.push(u+' '+o.body);const b=JSON.parse(o.body).contents.at(-1).parts[0].text;
  const t=b.includes('change the word')?'Done.\n=== DOC EDIT: note.docx ===\n[{"find":"Rs 500","replace":"Rs <900>"},{"append":"Signed"},{"find":"zzz","replace":"x"}]\n=== END ===':b.includes('change the pay')?'Done.\n=== DOC EDIT: pay.xlsx ===\n[{"sheet":"Pay","cell":"B1","value":500},{"sheet":"Pay","cell":"C9","value":"new <cell>"},{"sheet":"Pay","cell":"A4","formula":"=B3*2"}]\n=== END ===':b.includes('make page')?'Made.\n=== FILE: index.html ===\n<title>v1</title><h1>ONE</h1>\n=== END ===':b.includes('change page')?'Ok.\n=== FILE: index.html ===\n<h1>TWO</h1>\n=== END ===':'Hello.';
  return new Response('data: '+JSON.stringify({candidates:[{content:{parts:[{text:t}]},finishReason:'STOP'}]})+'\n\n');};},dir);
await w.evaluate(()=>api.saveKeys([{id:'gemini',key:'a'}]));
const log=()=>w.locator('#log').innerText();
const attach=async f=>{await a.evaluate((_,f)=>{global.pick=f},path.join(D,f));await w.click('#docBtn');await w.waitForTimeout(1200);};
const ask=async t=>{await w.fill('#text',t);await w.click('#send');await w.waitForTimeout(2500);};
await attach('a.pdf');await attach('note.docx');await attach('pay.xlsx');console.log('attached:',(await w.locator('#docs').innerText()).replace(/\n/g,' '));
await ask('change the word');const sent=(await a.evaluate(()=>global.sys)).at(-1)||'';
console.log('text sent: pdf',sent.includes('HELLO FROM PDF 123'),'docx',sent.includes('Pay is Rs 500 only & final')&&sent.includes('Table cell'),'xlsx',sent.includes('B3: =SUM(B1:B2)'));
await w.getByRole('button',{name:'Save new copy'}).last().click();await w.waitForTimeout(800);console.log('docx:',(await log()).split('Saved a new copy: ').pop().split('\n').slice(0,4).join(' / '));
await ask('change the pay');await w.getByRole('button',{name:'Save new copy'}).last().click();await w.waitForTimeout(800);console.log('xlsx:',(await log()).split('Saved a new copy: ').pop().split('\n').slice(0,4).join(' / '));
for(let i=0;i<3;i++)await w.locator('#docs button').first().click().then(()=>w.waitForTimeout(300));console.log('removed all:',(await w.locator('#docs button').count())===0);
// live preview
await a.evaluate((_,d)=>{global.pick=d},dir);await w.click('#pickF');await ask('make page');await w.getByRole('button',{name:'Save these files'}).last().click();await w.waitForTimeout(3000);
await w.click('#liveBtn');await w.waitForTimeout(1500);
const view=()=>a.evaluate(async({BrowserWindow})=>{const p=BrowserWindow.getAllWindows().find(x=>x.isVisible()&&x.webContents.getURL().startsWith('file:')&&x.webContents.getURL().endsWith('/index.html')&&x.webContents.getURL().includes('/p-'));return p?p.webContents.executeJavaScript('document.body.innerText+" | "+typeof api+" "+typeof require'):'no preview'});
console.log('preview:',await view());await ask('change page');await w.getByRole('button',{name:'Save these files'}).last().click();await w.waitForTimeout(3000);console.log('preview after save:',await view());
await w.fill('#find','change the pay');await w.waitForTimeout(500);console.log('search:',(await w.locator('#list').innerText()).replace(/\n/g,' ').slice(0,90));await w.fill('#find','qqqq');await w.waitForTimeout(500);console.log('search none:',await w.locator('#list').innerText());await w.fill('#find','');
// update from GitHub (mocked)
const fake=(version,bad)=>a.evaluate((_,x)=>{const crypto=process.mainModule.require('crypto'),fs=process.mainModule.require('fs');const files={'package.json':fs.readFileSync(x.appDir+'/package.json','utf8').replace(/"version": "[\d.]+"/,'"version": "'+x.version+'"'),'news.js':fs.readFileSync(x.appDir+'/news.js','utf8')+(x.bad?'\nfunction (':'\n// NEW'),'README.md':'x'};
 const sha=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
 global.fetch=async u=>new Response(u.endsWith('/commits/main')?JSON.stringify({sha:'a'.repeat(40)}):u.includes('/git/trees/')?JSON.stringify({tree:Object.entries(files).map(([path,s])=>({type:'blob',path,sha:sha(s)})).concat({type:'blob',path:'../evil.js',sha:'0'})}):files[u.split('a'.repeat(40)+'/')[1]]);},{version,bad,appDir});
await fake('11.1.0');console.log('same version:',await w.evaluate(()=>api.appUpdate()));
await fake('12.0.0',true);console.log('broken update:',(await w.evaluate(()=>api.appUpdate())).slice(0,60),'| untouched:',!fs.readFileSync(appDir+'/news.js','utf8').includes('function (\n')&&!fs.existsSync(appDir+'/.updated'));
console.log('errors',errs);
await fake('12.0.0');await a.evaluate(({app})=>{app.relaunch=()=>{}});await w.evaluate(()=>{api.appUpdate()}).catch(()=>{});await new Promise(r=>setTimeout(r,3000));
console.log('updated:',fs.readFileSync(appDir+'/news.js','utf8').endsWith('// NEW'),'backup:',fs.existsSync(appDir+'/app_backup/news.js'),'evil:',fs.existsSync(path.join(appDir,'..','evil.js')));
await a.close().catch(()=>{});})();
