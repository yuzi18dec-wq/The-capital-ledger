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
   for(const row of d.rows)for(const [tag,text] of [['small',row[0]],['h2',row[1]],['p',row[2]],['small',row[3]],['hr','']]){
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
<script>(${offlineSource})(${vault.toString()})</script></html>`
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
   const rows=edition.stories.slice(0,100).map(s=>[s[0],s[2],s[3],s[5]])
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
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)reg.update().catch(()=>{})})
  }).catch(()=>{msg.textContent='Offline mode unavailable. Reload this page to retry.'})
 }
}
`
export function decorate(page){
 return page.replace('V9.5','V10').replace('<div id="tools95"></div>', '<div class="readerTools"><div id="tools95"></div><button id="install96">Install app</button></div><p id="offline96" hidden>Offline · Previously loaded news may be outdated.</p>').replace('</body>',()=>`
<style>#install96,#app96 button{background:#13644e;color:white;border:none;border-radius:8px;font:600 14px system-ui;padding:10px 14px}#install96{margin:8px 0}#app96{color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:16px;width:min(480px,92vw);max-height:88vh;padding:22px}#app96::backdrop{background:#091c20aa}#app96 input{display:block;width:100%;padding:12px;margin:10px 0;font-size:16px}#app96 button{margin:4px 0}#close96{float:right}#msg96{font-weight:600}</style>
<style>
.readerTools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.readerTools #tools95{flex:1 1 auto}
body>header{background:#0b332d;color:#fffaf1;border:0;border-top:3px solid #bd9653;padding:16px max(20px,calc((100vw - 1080px)/2));position:relative}
header .brand{font:normal 30px/1.1 Georgia,serif;color:#fffaf1;letter-spacing:-.9px}
header .sub{color:#c4d9cf;letter-spacing:.45px;margin-top:4px}
header .monogram{background:transparent;color:#ecd096;border:1px solid #c2a264;border-radius:50%;font:normal 18px Georgia,serif;width:46px;height:46px;flex-shrink:0}
header .headerlinks :is(a,button,select){border:1px solid #ffffff47;background:#ffffff0a;color:#fff;border-radius:8px}
header .headerlinks :is(a,button,select):hover{background:#245648;color:white}
header .headerlinks select option{color:CanvasText;background:Canvas}
:root[data-theme=light]{--bg:#f6f5f0;--paper:#fff;--ink:#142f29;--line:#dce2dc;--soft:#e6f2eb}
@media(prefers-color-scheme:light){:root:not([data-theme=dark]){--bg:#f6f5f0;--paper:#fff;--ink:#142f29;--line:#dce2dc;--soft:#e6f2eb}}
#deskStrip{gap:30px;margin-bottom:18px}
#deskStrip button.active{border-color:#b7904c;color:var(--ink)}
.head h1{font:600 32px Georgia,serif;letter-spacing:-.7px}
#bar95{padding-top:10px;margin-bottom:16px}
#topics{padding:10px 0 12px}
#topics button.active{background:#115945;color:white;border-color:#115945}
#cards:not(.compact) .card{background:var(--paper);border:1px solid var(--line);border-radius:12px;box-shadow:0 2px 5px #09291a06;padding:21px 24px;margin-bottom:12px}
#cards:not(.compact) .card.tracked{border-left:4px solid var(--green)}
#cards:not(.compact) .card h3{font:600 23px/1.25 Georgia,serif;letter-spacing:-.32px;margin:12px 0 8px;max-width:76ch}
#cards .card p{line-height:1.55;max-width:88ch}
#cards .card .impact{border-left:3px solid var(--green);padding:12px 16px}
#cards .card .impact>div+div{border-top:1px solid var(--line);padding-top:8px;margin-top:8px}
#cards .card .analysis summary{color:var(--green);font-weight:600;font-size:14px;padding:6px 0}
#cards .card .source{font-size:13px}
#cards .card .save{border-radius:7px}
body #install96{margin:0;min-height:42px;background:var(--paper);border:1px solid var(--line);color:var(--green);padding:7px 12px}
@media(max-width:680px){
 body>header{padding:12px;gap:9px;flex-wrap:wrap}
 header .brand{font-size:21px}header .monogram{height:34px;width:34px;font-size:14px}
 body #install96{min-height:36px;font-size:13px}.readerTools{gap:5px}header .sub{display:none}#deskStrip{gap:8px;margin-bottom:12px}
 .head h1{font-size:26px}#cards:not(.compact) .card{padding:16px}
 #cards:not(.compact) .card h3{font-size:20px}#cards .card p{font-size:15px}
 #cards .card .impact{padding:10px}#bar95{padding-top:5px}
}
</style>
<dialog id="app96" aria-label="App settings"><button id="close96">Close</button><h2>The Capital Ledger</h2><p id="guide96"></p><button id="native96" hidden>Install now</button>
<h3>Offline edition</h3><p>Save the current news edition on a personal device. Use a separate passphrase of at least 12 characters. It cannot be recovered. One encrypted copy per browser remains until replaced, deleted or signed out here. Account suspension cannot remotely erase it.</p>
<input id="pass96" type="password" autocomplete="new-password" placeholder="New offline passphrase" aria-label="New offline passphrase"><button id="save96">Save edition</button> <button id="erase96">Delete copy</button><p role="status" id="msg96"></p></dialog>
<script>;(${appSource})(${vault.toString()})</script></body>`)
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
  body=JSON.stringify({...await res.json(),id:'/',lang:'en',description:'Financial news, market reports and personal watchlists',categories:['finance','news']})
 }
 return new Response(req.method==='HEAD'?null:body,{status:res.status,headers})
}
export {vault}
