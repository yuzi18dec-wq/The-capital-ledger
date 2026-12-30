import assert from 'node:assert/strict'
import {test} from 'node:test'
import {sendPush} from '../worker/core.js'
import {setup} from './db.mjs'
import {hash,OWNER} from '../worker/auth.js'
import worker from '../worker/index.js'
const origin='https://example.test'
const endpoint='https://fcm.googleapis.com/fcm/send/local-fixture'
const te=new TextEncoder(),concat=(...a)=>new Uint8Array(Buffer.concat(a.map(x=>Buffer.from(x))))
const base64=a=>Buffer.from(a).toString('base64url')
const from64=s=>new Uint8Array(Buffer.from(s,'base64url'))
const hkdf=async(secret,salt,info,len)=>new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveBits']),len*8))
const notice={id:'a'.repeat(64),title:'Company signed a contract',category:'Companies'}
async function fixture(){
 const f=setup()
 f.sql.exec('ALTER TABLE ledger_users ADD COLUMN push_key TEXT')
 const token='o.'+'a'.repeat(64)
 f.sql.prepare('INSERT INTO ledger_sessions VALUES (?,?,?,?)').run(await hash('ledger-session-v1:'+token+':'+f.env.OWNER_PASSWORD),OWNER,0,Math.floor(Date.now()/1000)+3600)
 const client=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
 const pub=new Uint8Array(await crypto.subtle.exportKey('raw',client.publicKey)),auth=crypto.getRandomValues(new Uint8Array(16))
 const req=(path,body,logged=true)=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{...(logged?{cookie:'__Host-ledger_session='+token}:{}),...(body?{origin,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}),f.env,{})
 const vapid=await (await req('/api/push/key')).json()
 const sub={endpoint,keys:{p256dh:base64(pub),auth:base64(auth)}}
 assert.equal((await req('/api/push/subscribe',sub)).status,200)
 const decrypt=async opt=>{
  const token=opt.headers.Authorization.match(/t=([^,]+),/)[1],parts=token.split('.')
  const claims=JSON.parse(Buffer.from(parts[1],'base64url'))
  assert.equal(claims.aud,'https://fcm.googleapis.com')
  assert.match(claims.sub,/^https:\/\//)
  const verifying=await crypto.subtle.importKey('raw',from64(vapid.publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},verifying,from64(parts[2]),te.encode(parts.slice(0,2).join('.'))),true)
  const bytes=new Uint8Array(opt.body),salt=bytes.slice(0,16),size=new DataView(bytes.buffer).getUint32(16),len=bytes[20],server=bytes.slice(21,21+len)
  assert.equal(size,4096);assert.equal(len,65)
  const peer=await crypto.subtle.importKey('raw',server,{name:'ECDH',namedCurve:'P-256'},false,[])
  const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:peer},client.privateKey,256))
  const ikm=await hkdf(shared,auth,concat(te.encode('WebPush: info\0'),pub,server),32)
  const cek=await hkdf(ikm,salt,te.encode('Content-Encoding: aes128gcm\0'),16),nonce=await hkdf(ikm,salt,te.encode('Content-Encoding: nonce\0'),12)
  const data=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']),bytes.slice(21+len)))
  assert.equal(data.at(-1),2)
  return JSON.parse(new TextDecoder().decode(data.slice(0,-1)))
 }
 return {...f,req,decrypt,vapid,sub}
}
test('Signed and encrypted test notification accepted, only own receipt visible, no news entry',async()=>{
 const f=await fixture();let id
 f.responses.set(endpoint,async opt=>{const data=await f.decrypt(opt);id=data.deliveryId;assert.match(data.title,/Test alert/);return new Response('',{status:201})})
 const testRes=await f.req('/api/push/test',{endpoint});assert.equal(testRes.status,200);assert.equal((await testRes.json()).sent,1)
 const status=await (await f.req('/api/push/status',{endpoint})).json();assert.equal(status.test.state,'accepted');assert.equal(status.test.deliveryId,id);assert.equal(status.receipt,null)
 assert.equal((await f.req('/api/push/receipt',{endpoint,deliveryId:id},false)).status,401)
 assert.equal((await f.req('/api/push/receipt',{endpoint,deliveryId:id})).status,200)
 const verified=await (await f.req('/api/push/status',{endpoint})).json();assert.equal(verified.receipt.deliveryId,id)
 assert.equal(await f.get('notifications-v1.json'),null)
 assert.equal((await (await f.req('/api/push/key')).json()).publicKey,f.vapid.publicKey)
})
test('401 reports repair, no raw provider response, skips repeat news, successful test clears hold',async()=>{
 const f=await fixture();let calls=0
 f.responses.set(endpoint,()=>{calls++;return new Response('invalid VAPID: SECRET-FIXTURE',{status:401})})
 let a=await sendPush(f.env,[notice]);assert.equal(a.failed,1);assert.equal(a.statuses[401],1)
 let b=await (await f.req('/api/push/status',{endpoint})).json();assert.equal(b.delivery.state,'repair');assert.equal(b.delivery.status,401);assert.ok(!JSON.stringify(b).includes('SECRET-FIXTURE'))
 await sendPush(f.env,[{...notice,id:'b'.repeat(64)}]);assert.equal(calls,1)
 f.responses.set(endpoint,()=>new Response('',{status:201}))
 assert.equal((await f.req('/api/push/test',{endpoint})).status,200)
 assert.equal((await sendPush(f.env,[notice])).sent,1)
})
test('410 removes expired subscription while retaining repair status',async()=>{
 const f=await fixture();f.responses.set(endpoint,()=>new Response('',{status:410}))
 assert.equal((await sendPush(f.env,[notice])).expired,1)
 let d=await (await f.req('/api/push/status',{endpoint})).json()
 assert.equal(d.registered,false);assert.equal(d.delivery.state,'repair')
})
test('429 delays retry, then sends once on a quiet cycle',async()=>{
 const f=await fixture(),original=Date.now;let t=original(),calls=0;Date.now=()=>t
 try{
  f.responses.set(endpoint,()=>{calls++;return new Response('',{status:calls===1?429:201,headers:{'Retry-After':'30'}})})
  assert.equal((await sendPush(f.env,[notice])).waiting,1)
  assert.equal((await sendPush(f.env,[])).waiting,1);assert.equal(calls,1)
  t+=301000;assert.equal((await sendPush(f.env,[])).sent,1);assert.equal(calls,2)
  await sendPush(f.env,[]);assert.equal(calls,2)
 }finally{Date.now=original}
})
test('Network uncertainty does not retry; preference controls continue to apply',async()=>{
 const f=await fixture();let calls=0;f.responses.set(endpoint,()=>{calls++;throw Error('secret fixture')})
 await sendPush(f.env,[notice]);await sendPush(f.env,[]);assert.equal(calls,1)
 let d=await (await f.req('/api/push/status',{endpoint})).json();assert.equal(d.delivery.state,'unknown');assert.ok(!JSON.stringify(d).includes('secret fixture'))
 await f.put('watchlists/'+await hash(OWNER)+'.json',{watch:[],mode:'off'})
 await sendPush(f.env,[notice]);assert.equal(calls,1)
})
test('V11 routine filings respect the watchlist even in all mode',async()=>{
 const f=await fixture()
 let calls=0
 f.responses.set(endpoint,()=>{calls++;return new Response(null,{status:201})})
 const item={...notice,title:'Acme Limited — Trading window closure',company:'Acme Limited'}
 const pref='watchlists/'+await hash(OWNER)+'.json'
 await f.put(pref,{watch:['Other'],mode:'all'})
 assert.equal((await sendPush(f.env,[item])).sent,0)
 assert.equal(calls,0)
 await f.put(pref,{watch:['Acme'],mode:'all'})
 assert.equal((await sendPush(f.env,[item])).sent,1)
 assert.equal(calls,1)
})

test('V11.3 NAV requires the instrument and accepted alerts cannot replay',async()=>{
 const f=await fixture()
 let calls=0
 f.responses.set(endpoint,()=>{calls++;return new Response(null,{status:201})})
 const item={...notice,title:'Acme Nifty IPO ETF (544092) — MF NAV as on 21 December',important:true}
 const pref='watchlists/'+await hash(OWNER)+'.json'
 await f.put(pref,{watch:['Acme','Nifty'],mode:'all'})
 assert.equal((await sendPush(f.env,[item])).sent,0)
 await f.put(pref,{watch:['BSE:544092'],mode:'all'})
 assert.equal((await sendPush(f.env,[item])).sent,1)
 assert.equal((await sendPush(f.env,[item])).sent,0)
 assert.equal(calls,1)
})

test('Committed notification feed recovers skipped dispatch on a quiet tick, no duplicate delivery',async()=>{
 const f=await fixture(),original=Date.now;let t=original()+1000,calls=0;Date.now=()=>t;
 try{
  const at=new Date(t).toISOString()
  await f.put('notifications-v1.json',[
   {...notice,at,title:'Acme issues ₹250 crore in secured debentures'},
   {...notice,id:'b'.repeat(64),at,title:'Other Ltd — Trading Window closure'},
   {...notice,id:'c'.repeat(64),at,title:'Stock to buy under ₹100: opportunity to buy?'}
  ])
  f.responses.set(endpoint,async opts=>{calls++;const data=await f.decrypt(opts);assert.match(data.body,/Acme issues/);assert.doesNotMatch(data.body,/Other|opportunity/);return new Response('',{status:201})})
  assert.equal((await sendPush(f.env,[])).sent,1)
  t+=300000
  assert.equal((await sendPush(f.env,[])).sent,0)
  assert.equal(calls,1)
 }finally{Date.now=original}
})

test('A late receipt covers only the events sent before the Worker stopped',async()=>{
 const f=await fixture(),now=Date.now(),deliveryId=crypto.randomUUID()
 const path='push-delivery-v2/'+await hash(OWNER)+'/'+await hash(endpoint)+'.json'
 const next={...notice,id:'e'.repeat(64),title:'Acme issues ₹250 crore in secured debentures'}
 await f.put(path,{news:{state:'dispatching',deliveryId,matched:1,attempt:2,pending:[notice],retryAt:now+300000,expiresAt:now+3600000}})
 assert.equal((await sendPush(f.env,[next])).waiting,1)
 assert.equal((await f.req('/api/push/receipt',{endpoint,deliveryId})).status,200)
 let sent=[]
 f.responses.set(endpoint,async opts=>{sent.push(await f.decrypt(opts));return new Response(null,{status:201})})
 await sendPush(f.env,[])
 assert.deepEqual(sent.map(x=>x.body),[next.title])
 const record=(await f.get(path)).news
 assert.equal(record.attempt,1)
 assert.deepEqual(record.acceptedIds,[notice.id,next.id])
 assert.equal((await sendPush(f.env,[notice,next])).sent,0)
})
test('An urgent financial risk leads a grouped notification without sending twice',async()=>{
 const f=await fixture(),risk={...notice,id:'d'.repeat(64),title:'Acme defaults on ₹100 crore debt repayment'}
 let packets=[]
 f.responses.set(endpoint,async opts=>{packets.push([opts.headers.Urgency,(await f.decrypt(opts)).body]);return new Response(null,{status:201})})
 await sendPush(f.env,[notice,risk,risk])
 assert.deepEqual(packets,[['high',risk.title+' · '+notice.title]])
})

import {runInNewContext} from 'node:vm'
test('Served service worker retries an offline receipt without replaying the notification',async()=>{
 const f=await fixture()
 const res=await f.req('/ledger-sw.js',undefined,false)
 assert.equal(res.status,200)
 const handlers={},stored=new Map(),cache={
  match:async k=>stored.get(k)?.clone(),put:async(k,r)=>stored.set(k,r),delete:async k=>stored.delete(k)
 }
 const warnings=[]
 let shown=0,requests=0
 const self={location:{origin},registration:{
  showNotification:async()=>{shown++},pushManager:{getSubscription:async()=>({endpoint})}
 },addEventListener:(name,fn)=>handlers[name]=fn}
 const deliveryId=crypto.randomUUID()
 const fetch=async(path,opts)=>{
  assert.equal(path,'/api/push/receipt')
  assert.equal(JSON.parse(opts.body).deliveryId,deliveryId)
  requests++
  if(requests===1)throw Error('offline')
  if(requests===2)return new Response('Sign in',{status:401})
  return Response.json({ok:true})
 }
 runInNewContext(await res.text(),{self,caches:{open:async()=>cache},Response,URL,fetch,console:{warn:v=>warnings.push(v)}})
 const event=(name,data)=>new Promise((done,fail)=>handlers[name]({data,waitUntil:promise=>promise.then(done,fail)}))
 await event('push',{json:()=>({deliveryId,tag:'ledger-a',title:'Private news title'})})
 assert.equal(shown,1);assert.equal(stored.size,1)
 const value=await [...stored.values()][0].clone().json()
 assert.deepEqual(Object.keys(value),['deliveryId','at'])
 await event('message','ledger-retry-receipts')
 assert.equal(stored.size,1)
 await event('message','ledger-retry-receipts')
 assert.equal(stored.size,0);assert.equal(shown,1);assert.equal(requests,3)
 assert.equal(warnings.length,2)
})
test('News and test receipts are independent, idempotent and reject stale IDs',async()=>{
 const f=await fixture()
 let id
 f.responses.set(endpoint,async opts=>{id=(await f.decrypt(opts)).deliveryId;return new Response(null,{status:201})})
 const receipt=deliveryId=>f.req('/api/push/receipt',{endpoint,deliveryId})
 await sendPush(f.env,[notice])
 const news=id
 assert.equal((await receipt(news)).status,200)
 const before=(await (await f.req('/api/push/status',{endpoint})).json()).newsReceipt
 assert.equal((await f.req('/api/push/test',{endpoint})).status,200)
 assert.equal((await receipt(id)).status,200)
 assert.equal((await receipt(crypto.randomUUID())).status,409)
 assert.equal((await receipt(news)).status,200)
 const after=await (await f.req('/api/push/status',{endpoint})).json()
 assert.equal(after.testReceipt.deliveryId,id)
 assert.equal(after.newsReceipt.deliveryId,news)
 assert.deepEqual(before,after.newsReceipt)
})

test('Two source copies produce one alert and the reversal is still sent',async()=>{
 const f=await fixture(),packets=[]
 f.responses.set(endpoint,async opt=>{packets.push(await f.decrypt(opt));return new Response(null,{status:201})})
 const n=(id,title)=>({id:id.repeat(64),title,category:'Global',eventMeta:'Report | event='+id+' | published='+Date.now(),eventLink:'https://www.bbc.com/news/'+id})
 await sendPush(f.env,[n('a','European Union imposes 10% tariffs on steel'),n('b','EU slaps 10% tariffs on steel')])
 assert.equal(packets[0].body,'European Union imposes 10% tariffs on steel')
 await sendPush(f.env,[n('b','EU slaps 10% tariffs on steel'),n('c','EU lifts 10% tariffs on steel')])
 assert.equal(packets[1].body,'EU lifts 10% tariffs on steel')
})
