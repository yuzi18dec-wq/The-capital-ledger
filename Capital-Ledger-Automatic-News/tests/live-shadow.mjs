// Public sources only. No credentials are passed. All writes target a disposable SQLite database.
import {setup} from './db.mjs'
import {runAuto,feeds} from '../worker/auto-desk.js'
const net=globalThis.fetch
const {env,get,count,sql}=setup()
globalThis.fetch=net
const initial=Date.now()
for(let i=0;i<Math.ceil(feeds.length/2);i++){
 const start=process.cpuUsage(),calls=count.queries
 const s=await runAuto(env,null,Date.now())
 console.log(JSON.stringify({test:'live-input-local-SQLite',at:s.at,source:s.sources.map(r=>[r.name,r.http,r.rawItems,r.count]),errors:s.errors,added:s.newStories,tiers:s.accepted.map(a=>a.tier),queue:s.hourly.remaining,pageRequests:s.pageRequests,rejections:s.rejections,cpuMicroseconds:process.cpuUsage(start),sqlCalls:count.queries-calls}))
}
const docs=sql.prepare('select count(*) n from ledger_documents').get()
const archive=(await get('event-archive.json'))?.stories||[]
console.log(JSON.stringify({started:new Date(initial).toISOString(),ended:new Date().toISOString(),localDocuments:docs.n,localArchive:archive.length,localEdition:(await get('edition.json'))?.stories.length,unique: new Set(archive.map(s=>s[1].split(' | event=')[1]?.split(' | ')[0])).size,coverage:(await get('v10-status.json')).coverage}))
