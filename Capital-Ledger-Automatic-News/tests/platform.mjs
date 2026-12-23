import {Miniflare,Response} from 'miniflare'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const now=Date.now(),pass=crypto.randomUUID()
const app=new Miniflare({
 modules:true,script:readFileSync(process.argv[2]||'bundle/index.js','utf8'),
 compatibilityDate:'2026-12-13',d1Databases:['DB'],d1Persist:false,
 bindings:{AUTO_PUBLISH:'true',AUTO_MARKET:'false',TELEGRAM_ENABLED:'false',OWNER_PASSWORD:pass},
 outboundService:async req=>new Response('<rss><channel>'+(new URL(req.url).pathname.endsWith('Online_announcements.xml')?'<item><title>Exchange announcement</title><link>https://nsearchives.nseindia.in/corporate/example.pdf</link><pubDate>'+new Date(now-5000).toISOString()+'</pubDate></item>':'')+'</channel></rss>',{headers:{'content-type':'application/rss+xml'}})
})
try{
 const db=await app.getD1Database('DB')
 await db.exec('CREATE TABLE ledger_documents(key TEXT PRIMARY KEY,value TEXT NOT NULL)')
 await db.exec("CREATE TABLE ledger_sessions(token_hash TEXT,user_id TEXT,generation INTEGER,expires INTEGER)")
 await db.exec("CREATE TABLE ledger_users(id TEXT, username TEXT, active INTEGER, generation INTEGER)")
 const token='o.'+'a'.repeat(64)
 await db.prepare('INSERT INTO ledger_sessions VALUES(?,?,?,?)').bind(createHash('sha256').update('ledger-session-v1:'+token+':'+pass).digest('hex'),'independent-owner-v1',0,Math.floor(now/1000)+900).run()
 const list=Array.from({length:87},(_,i)=>({title:'Acme reports revenue growth of ₹'+i,url:'https://www.livemint.com/'+i,feed:true,label:'Mint',time:now-50000+i,queuedAt:now-1000}))
 const seed=JSON.stringify(list)
 await db.prepare('INSERT INTO ledger_documents VALUES(?,?)').bind('auto-v5-pending.json',seed).run()
 const worker=await app.getWorker()
 const read=async key=>JSON.parse((await db.prepare('SELECT value FROM ledger_documents WHERE key=?').bind(key).first()).value)
 for(let i=0;i<3;i++){
  const result=await worker.scheduled({scheduledTime:now+i*300000,cron:'*/5 * * * *'})
  const s=await read('v10-status.json')
  console.log('Tick',i+1,result.outcome,s.newStories,'added',s.deferredCandidates,'pending')
  assert.equal(s.newStories,[40,40,8][i]);assert.equal(s.pageRequests,0)
 }
 assert.equal((await read('event-archive.json')).stories.length,88)
 assert.equal((await read('edition.json')).stories.length,88)
 assert.deepEqual(await read('auto-v5-pending.json'),list)
 const response=await app.dispatchFetch('https://local.test/api/independent/status')
 assert.equal(response.status,401)
 assert.equal((await app.dispatchFetch('https://local.test/manifest.webmanifest')).status,200)
 for(const [route,name] of [['/','home.html'],['/desk-review','review.html']]){
  const r=await app.dispatchFetch('https://local.test'+route,{headers:{cookie:'__Host-ledger_session='+token}})
  assert.equal(r.status,200)
  const body=await r.text()
  if(route==='/')assert.ok(body.includes('ReaderEvents'))
  if(process.env.QA_DIR)writeFileSync(process.env.QA_DIR+'/'+name,body)
 }
 console.log('PASS local workerd, simulated RSS, local Miniflare D1, 88 archive and 88 edition, legacy unchanged, status 401 and manifest 200')
}finally{await app.dispose()}
