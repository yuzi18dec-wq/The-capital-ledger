import {editorial,readingNote} from './brief.js'
// The Worker bundler may add __name inside serialized functions. Scope an identity helper to the browser copy.
const browserFunction=fn=>'(()=>{const __name=x=>x;return ('+fn.toString()+')})()'
// Only application assets are public. The offline reader contains no user content.
const assets=new Set(['/manifest.webmanifest','/ledger-sw.js','/ledger-icon.svg','/ledger-icon-192.png','/ledger-icon-512.png'])
async function vault(password,edition,storage=localStorage){
 const id='ledger-offline-96',te=new TextEncoder()
 const encode=a=>Array.from(new Uint8Array(a))
 const box=edition?{salt:encode(crypto.getRandomValues(new Uint8Array(16))),iv:encode(crypto.getRandomValues(new Uint8Array(12)))}:JSON.parse(storage.getItem(id))
 if(!box||password.length<12)throw Error('Unavailable')
 const material=await crypto.subtle.importKey('raw',te.encode(password),'PBKDF2',false,['deriveKey'])
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:new Uint8Array(box.salt),iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 const params={name:'AES-GCM',iv:new Uint8Array(box.iv)}
 if(edition){
  box.data=encode(await crypto.subtle.encrypt(params,key,te.encode(JSON.stringify(edition))))
  storage.setItem(id,JSON.stringify(box));return
 }
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(params,key,new Uint8Array(box.data))))
}
const offlineSource=String.raw`function offline(vault){
 const el=id=>document.getElementById(id)
 const lock=()=>{el('rows').replaceChildren();el('key').value='';el('status').textContent='Offline copy locked';el('unlock').hidden=false}
 window.addEventListener('pagehide',lock)
 el('lock').onclick=lock
 el('remove').onclick=()=>{if(confirm('Delete the offline copy from this browser?')){localStorage.removeItem('ledger-offline-96');lock();el('status').textContent='Copy removed'}}
 el('unlock').onsubmit=async e=>{
  e.preventDefault()
  try{
   const d=await vault(el('key').value)
   lock();el('unlock').hidden=true
   el('status').textContent='Offline edition saved '+new Date(d.at).toLocaleString()+' · Updates unavailable'
   for(const row of d.rows.filter(r=>editorial(r[1]).public))for(const [tag,text] of [['small',row[0]],['h2',row[1]],['p',row[2]],['small',row[3]],['hr','']]){
    const node=document.createElement(tag);node.textContent=text;el('rows').append(node)
   }
  }catch{el('status').textContent='No readable copy. Check the offline passphrase or reconnect.'}
 }
}
`
const reader=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · The Capital Ledger</title>
<style>body{color-scheme:light dark;background:Canvas;color:CanvasText;max-width:680px;margin:6vh auto;padding:18px;font:16px/1.6 system-ui}h1,h2{font-family:Georgia,serif;line-height:1.2}input,button,a{padding:10px;margin:4px 0;border-radius:8px;font:inherit}a,button{background:#146348;color:white;border:0}hr{border:0;border-top:1px solid #8886;margin:24px 0}</style>
<h1>The Capital Ledger</h1><strong>Offline · No live updates</strong><p id="status" role="status">If you saved an edition on this device, enter its offline passphrase.</p>
<form id="unlock"><input id="key" type="password" required autocomplete="off" placeholder="Offline passphrase" aria-label="Offline passphrase"><button>Unlock</button></form>
<a href="/">Reconnect</a> <button id="lock">Lock</button> <button id="remove">Delete copy</button><section id="rows"></section>
<script>const editorial=${browserFunction(editorial)};(${offlineSource})(${browserFunction(vault)})</script></html>`
const appSource=String.raw`function app(vault){
 const get=id=>document.getElementById(id)
 const install=get('install96'),modal=get('app96'),msg=get('msg96'),pass=get('pass96')
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone
 let promptEvent
 function update(){
  install.textContent=standalone()?'App settings':'Install app'
  get('native96').hidden=!promptEvent||standalone()
  get('guide96').textContent=standalone()?'Running as an installed app.':promptEvent?'Install The Capital Ledger on this device.':'On iPhone or iPad, open in Safari and choose Share → Add to Home Screen. On Mac, use Safari → File → Add to Dock. In Chrome or Edge, look for Install in the browser menu. If unavailable, check whether the app is already installed.'
 }
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;update()})
 window.addEventListener('appinstalled',()=>{promptEvent=null;update();msg.textContent='Installation completed.'})
 install.onclick=()=>{update();modal.showModal()}
 get('close96').onclick=()=>modal.close()
 modal.onclose=()=>{pass.value=''}
 get('native96').onclick=async()=>{
  const event=promptEvent;if(!event)return
  promptEvent=null
  try{await event.prompt();msg.textContent=(await event.userChoice).outcome==='accepted'?'Installation requested.':'Installation dismissed.'}catch{msg.textContent='Use the browser menu to install.'}
  update()
 }
 let generation=0
 const clear=()=>{generation++;try{localStorage.removeItem('ledger-offline-96');msg.textContent='Offline copy removed.'}catch{msg.textContent='Storage unavailable.'}}
 document.querySelector('form[action="/logout"]')?.addEventListener('submit',clear)
 get('erase96').onclick=()=>{if(confirm('Delete the offline edition from this browser?'))clear()}
 get('save96').onclick=async e=>{
  if(pass.value.length<12){msg.textContent='Use at least 12 characters.';return}
  const epoch=generation,secret=pass.value;pass.value='';e.currentTarget.disabled=true
  try{
   if(localStorage.getItem('ledger-offline-96')&&!confirm('Replace the existing offline copy in this browser?'))return
   msg.textContent='Saving edition…'
   const res=await fetch('/api/edition',{cache:'no-store'})
   if(!res.ok)throw Error()
   const edition=await res.json()
   const rows=uniqueRows(edition.stories.filter(s=>editorial(s[2]).public)).slice(0,100).map(s=>[s[0],s[2],s[3],s[5]])
   if(!rows.length||!navigator.serviceWorker.controller)throw Error()
   await vault(secret,{at:Date.now(),rows},{setItem(k,v){if(epoch!==generation)throw Error();localStorage.setItem(k,v)}})
   msg.textContent='Saved '+rows.length+' stories. Open the app offline to unlock them.'
  }catch{msg.textContent='Could not save. Check your connection and storage, then reload the app.'}
  finally{get('save96').disabled=false}
 }
 const network=()=>{get('offline96').hidden=navigator.onLine}
 window.addEventListener('offline',network)
 window.addEventListener('online',()=>{network();get('refresh').click()})
 network();update()
 if('serviceWorker' in navigator){
  navigator.serviceWorker.register('/ledger-sw.js',{scope:'/',updateViaCache:'none'}).then(reg=>{
   const retryReceipts=()=>reg.active?.postMessage('ledger-retry-receipts')
   retryReceipts()
   window.addEventListener('online',retryReceipts)
   navigator.serviceWorker.addEventListener('controllerchange',retryReceipts)
   document.addEventListener('visibilitychange',()=>{if(!document.hidden){retryReceipts();reg.update().catch(()=>{})}})
  }).catch(()=>{msg.textContent='Offline mode unavailable. Reload this page to retry.'})
 }
}
`
export function decorate(page){
 page=page.replace('function route11(',()=>'const readingNote='+browserFunction(readingNote)+';const editorial='+browserFunction(editorial)+';\nfunction route11(')
 const desks='<nav id="deskStrip" aria-label="Main desks"></nav>'
 if(page.includes(desks)&&page.includes('<div class="headerlinks">'))page=page.replace(desks,'').replace('<div class="headerlinks">',desks+'<div class="headerlinks">')
 return page.replace(/<div class="kicker">HOURLY EDITION[^<]*<\/div>/,'').replace('Signed in as ', 'V11.9 · Signed in as ').replace('V9.5','V11').replace('<div id="tools95"></div>', '<div class="readerTools"><div id="tools95"></div><button id="install96">Install app</button></div><p id="offline96" hidden>Offline · Previously loaded news may be outdated.</p>').replace('</body>',()=>`
<style>#install96,#app96 button{background:#13644e;color:white;border:none;border-radius:8px;font:600 14px system-ui;padding:10px 14px}#install96{margin:8px 0}#app96{color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:16px;width:min(480px,92vw);max-height:88vh;padding:22px}#app96::backdrop{background:#091c20aa}#app96 input{display:block;width:100%;padding:12px;margin:10px 0;font-size:16px}#app96 button{margin:4px 0}#close96{float:right}#msg96{font-weight:600}</style>
<style>
:root{--bg:#f5f6f8;--paper:#fff;--ink:#181c20;--muted:#59616a;--green:#00694f;--soft:#e3f4ec;--line:#dfe3e7;--subtle:#edf0f2;--rail:#e6e9ec;--lift:0 2px 5px #1423300b,0 9px 28px #14233005}
:root[data-theme=dark]{--bg:#101113;--paper:#1c1e21;--ink:#f3f4f5;--muted:#b3bac3;--green:#70e1b6;--soft:#19372e;--line:#36393e;--subtle:#24262a;--rail:#303338;--lift:0 2px 8px #0002}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;letter-spacing:-.012em;background:var(--bg)}
body>header{position:relative;background:var(--paper);border-bottom:1px solid var(--line);padding:14px max(24px,calc((100% - 1024px)/2));display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:16px;color:var(--ink)}
header .brandwrap{gap:11px;min-width:0}
header .brand{font:680 20px/1.14 system-ui;letter-spacing:-.8px;color:var(--ink)}
header .sub{display:none}
header .monogram{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;flex:none;background:linear-gradient(145deg,#108163,#054936);box-shadow:inset 0 1px 1px #ffffff42;color:white;font:600 17px Georgia,serif;letter-spacing:-1px}
header .headerlinks{justify-self:end;display:flex;align-items:center;gap:8px}
header .headerlinks :is(a,button,select){color:var(--ink);background:var(--subtle);border:none;border-radius:22px;min-height:40px;font-size:14px;box-sizing:border-box}
header .headerlinks .bell{width:44px;height:44px;display:grid;place-items:center}
header .headerlinks .telegram-link{padding:10px 16px}
#deskStrip{margin:0;gap:2px;background:var(--rail);border:0;border-radius:15px;padding:4px}
#deskStrip button{font:600 14px system-ui;letter-spacing:-.2px;min-width:92px;min-height:40px;padding:8px 14px;border:none;border-radius:12px}
#deskStrip button.active{background:var(--paper);color:var(--ink);box-shadow:0 1px 4px #10262020}
.shell{max-width:1064px}
#mainDesk .head{margin:30px 0 12px;align-items:center}
.head h1{font:730 clamp(32px,4vw,42px)/1.12 system-ui;letter-spacing:-.05em;margin:0}
.head .caption{line-height:1.6;color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums}
.readerTools{display:flex;align-items:center;justify-content:space-between;gap:14px}
#tools95{background:none;border:0;flex-wrap:nowrap;overflow-x:auto;min-width:0;gap:23px;scrollbar-width:thin;padding:0}
#tools95 button,body #install96{font:550 14px system-ui;color:var(--green);min-height:44px;white-space:nowrap;margin:0;background:none;padding:0}
#tools95 button.active{color:var(--ink)}
body #install96{flex:none}
#bar95{padding:8px 0 0;background:var(--bg);border:0;margin:0 0 10px}
@supports(backdrop-filter:blur(18px)){#bar95{background:color-mix(in srgb,var(--bg) 91%,transparent);backdrop-filter:blur(18px)}}
#topics{gap:6px;padding:3px 0 12px}
#topics button,#show95{font-size:14px;padding:8px 15px;min-height:40px;border:0;background:var(--paper);color:var(--muted)}
#topics button.active,#filterBtn.active,#density.active{background:#09664f;color:white}
#toolbar{gap:9px;grid-template-columns:minmax(0,1fr) auto auto auto 46px}
#toolbar>*,#more95 select{height:46px;border-radius:14px;background:var(--paper);font-size:15px;border:1px solid var(--line);box-shadow:none}
#toolbar #q{padding:0 16px;font-size:16px}
#q::placeholder{color:var(--muted)}
#mainDesk #summary95{min-height:40px;color:var(--muted);font-size:13px}
#cards:not(.compact) .card{background:var(--paper);padding:24px 28px 18px;border-radius:22px;border:1px solid color-mix(in srgb,var(--line) 68%,transparent);box-shadow:var(--lift);margin:0 0 16px}
#cards:not(.compact) .card.tracked{border-left:4px solid var(--green)}
#cards .card .badge{padding:5px 10px;background:var(--soft);color:var(--green);font-size:12px;border:0;border-radius:20px}
#cards:not(.compact) .card h3{font:680 clamp(21px,2.2vw,26px)/1.21 system-ui;letter-spacing:-.034em;margin:14px 0 9px;max-width:62ch;text-wrap:pretty}
#cards .card p{font-size:17px;line-height:1.55;max-width:80ch;color:var(--ink);margin:0 0 4px}
#cards .card .analysis summary{font:600 15px/1.35 system-ui;color:var(--green);padding:12px 0;min-height:44px;cursor:pointer}
#cards .card .impact{background:var(--subtle);border:0;border-radius:14px;color:var(--ink);padding:16px;line-height:1.5}
#cards .card .impact>div+div{padding-top:10px;border-top:1px solid var(--line);margin-top:10px}
#cards .card .source{font-size:14px;gap:12px}
#cards:not(.compact) .card .source{border-top:1px solid var(--line);padding:10px 0 0;margin-top:6px}
#cards .source a{color:var(--green);text-decoration:none;padding:10px 0;min-height:42px}
#cards .source a:hover{text-decoration:underline}
#cards .source button,#cards .save{min-height:42px;border-radius:24px;padding:8px 16px;font-size:14px}
#notifyPanel,#app96{border:1px solid var(--line);border-radius:22px;background:var(--paper);color:var(--ink)}
#notifyPanel button,#app96 button,footer button,#show95{min-height:44px;border-radius:14px}
body :is(button,a,summary,select,input):focus-visible{outline:3px solid var(--green);outline-offset:2px}
@media(max-width:950px){
 body>header{grid-template-columns:minmax(0,1fr) auto;gap:14px;padding:14px 18px}
 #deskStrip{grid-row:2;grid-column:1/-1;justify-self:center;width:min(100%,470px)}
 #deskStrip button{flex:1;min-width:0;min-height:44px;padding:8px}
 #mainDesk .head{margin:20px 0 4px}
}
@media(max-width:680px){
 body>header{padding:12px 14px;gap:10px}
 header .brandwrap{gap:8px}header .brand{font-size:18px}
 header .monogram{height:35px;width:35px;font-size:15px}
 header .headerlinks{gap:5px}header .headerlinks .telegram-link{display:none}
 header .headerlinks select{min-height:44px;max-width:75px;padding:0 6px;font-size:14px}
 .head .caption{font-size:12px;line-height:1.5}
 .readerTools{overflow-x:auto;scrollbar-width:none;gap:20px}
 #tools95{overflow:visible;flex:none;gap:20px}
 #toolbar{grid-template-columns:minmax(0,1fr) auto auto 44px;gap:6px}
 #toolbar>*{font-size:13px;padding:0 9px;min-height:44px}
 #toolbar #q{grid-column:1/-1}
 #topics{padding:0 0 9px}#topics button,#cards .source button,#cards .source a{min-height:44px}
 #bar95{padding-top:5px;margin-bottom:4px}
 #cards:not(.compact) .card{padding:17px 16px 12px;border-radius:18px;margin-bottom:12px}
 #cards .card p{font-size:16px}
 #cards .card .source{font-size:13px}
 #cards .card .impact{padding:13px}
 #cards .clock95{margin-left:0}
}
@media(max-width:370px){header .brand{font-size:16px}header .monogram{display:none}#toolbar>*{padding:0 4px;font-size:12px}}
@media(max-height:690px){#bar95{position:static}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
@media(prefers-reduced-transparency:reduce){#bar95{background:var(--bg);backdrop-filter:none}}
#deskStrip{grid-column:1/-1;grid-row:2;width:100%;max-width:100%;box-sizing:border-box;overflow-x:auto;justify-content:flex-start}
#deskStrip button{flex:1 0 auto;min-width:max-content}
#cards a{overflow-wrap:anywhere}
#cards .kind119{font-size:13px;color:var(--muted);font-weight:550}
#cards .reported119 p.boundary119{font-size:14px;color:var(--muted);margin-top:8px}
#cards .lens119 summary{list-style-position:inside}
#cards .lens119 .read-line{display:grid;grid-template-columns:minmax(122px,18%) 1fr;gap:10px;font-size:15px;overflow-wrap:anywhere}
#cards .read-line strong{font-size:13px;color:var(--green);line-height:1.65}
#cards .reported119 .read-line{display:flex;gap:12px;flex-wrap:wrap;margin:8px 0}
#cards .second119,#cards .guide119 a{display:inline-block;color:var(--green);padding:10px 0 0}
#cards .guide119{grid-column:1/-1;color:var(--muted);font-size:14px;line-height:1.5;max-width:75ch}
#cards .guide119 summary{cursor:pointer;padding:6px 0}
#cards .guide119 p{margin:4px 0 0}
#cards.compact .card:not(.expanded)>.reported119{display:none}
@media(max-width:600px){#cards .lens119 .read-line{grid-template-columns:1fr;gap:2px}#cards .reported119 .read-line{gap:4px}}
</style>
<dialog id="app96" aria-label="App settings"><button id="close96">Close</button><h2>The Capital Ledger</h2><p id="guide96"></p><button id="native96" hidden>Install now</button>
<h3>Offline edition</h3><p>Save the current news edition on a personal device. Use a separate passphrase of at least 12 characters. It cannot be recovered. One encrypted copy per browser remains until replaced, deleted or signed out here. Account suspension cannot remotely erase it.</p>
<input id="pass96" type="password" autocomplete="new-password" placeholder="New offline passphrase" aria-label="New offline passphrase"><button id="save96">Save edition</button> <button id="erase96">Delete copy</button><p role="status" id="msg96"></p></dialog>
<script>;(${appSource})(${browserFunction(vault)})</script></body>`)
}
export async function appAsset(req,core,env,ctx){
 const path=new URL(req.url).pathname
 if(!assets.has(path)||!['GET','HEAD'].includes(req.method))return null
 const res=await core.fetch(req,env,ctx)
 const headers=new Headers(res.headers)
 headers.set('X-Content-Type-Options','nosniff')
 let body=res.body
 if(path==='/ledger-sw.js'){
  headers.set('Cache-Control','no-cache')
  body=await res.text()+'\n'+`self.addEventListener('fetch',event=>{
   const req=event.request,u=new URL(req.url)
   if(req.method!=='GET'||req.mode!=='navigate'||u.origin!==self.location.origin||u.pathname!=='/')return
   event.respondWith(fetch(req).catch(()=>new Response(${JSON.stringify(reader)},{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'}})))
  })`
 }else if(path==='/manifest.webmanifest'){
  body=JSON.stringify({...await res.json(),id:'/',lang:'en',description:'Financial news, movers and personal watchlists',categories:['finance','news']})
 }
 return new Response(req.method==='HEAD'?null:body,{status:res.status,headers})
}
export {vault}
