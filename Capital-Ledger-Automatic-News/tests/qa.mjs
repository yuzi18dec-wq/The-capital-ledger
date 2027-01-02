import assert from 'node:assert/strict'
import {test} from 'node:test'
import {runAuto,feedItems,articleInfo,feeds,corroborates,feedPlan,searchPlan} from '../worker/auto-desk.js'
import {hash,OWNER} from '../worker/auth.js'
import {filings} from '../worker/market.js'
import worker from '../worker/index.js'
import {writeFileSync} from 'node:fs'
const base=Date.parse('2026-12-20T12:33:10Z'),iso=t=>new Date(t).toISOString()
Date.now=()=>base
const rss=body=>'<rss><channel>'+body+'</channel></rss>'
const item=(title,link,date=iso(base))=>'<item><title>'+title+'</title><link>'+link+'</link><pubDate>'+date+'</pubDate></item>'
const nse='https://nsearchives.nseindia.in/corporate/',mint='https://www.livemint.com/'
import {setup} from './db.mjs'
test('Live-shaped NSE and BSE dates, empty links, SEBI day with offset',()=>{
 const s={}
 const a=feedItems(rss(item('SBI fund','', '20-Dec-2026 16:47:14')+item('SEBI','https://www.sebi.gov.in/a','18 Dec, 2026 +0530')),'NSE announcements',base,s)
 assert.equal(s.listingOnly,1);assert.equal(iso(a[0].time),'2026-12-20T11:17:14.000Z');assert.deepEqual(a[1].feedDays,['2026-12-18'])
 assert.equal(filings([{sm_name:'Example',desc:'Acquisition',an_dt:'20-Dec-2026 17:01:12',attchmntFile:nse+'a.pdf'}],base).length,1)
})
test('Page dates, modification separation and conflict',()=>{
 const html='<meta property="article:published_time" content="2026-12-20T12:30:00Z"><meta property="article:modified_time" content="2026-12-20T12:31:20Z">'
 assert.equal(articleInfo(html).timestampEvidence.length,2)
 assert.equal(articleInfo(html+'<time class="published" datetime="2026-12-20T10:01:00Z">').dateConflict,true)
 assert.equal(articleInfo('<article><time datetime="2026-12-20T11:12:00Z"></time></article>').time,Date.parse('2026-12-20T11:12:00Z'))
})
test('87 trusted backlog entries, freshest first, duplicate suppression, no story pages',async()=>{
 const {get,put,env,count}=setup()
 const rows=Array.from({length:87},(_,i)=>({title:'Example financial results Q3 issuer '+i,url:mint+i,feed:true,label:'Mint',time:base-87000+i*1000,queuedAt:base-1000}))
 await put('auto-v5-pending.json',rows)
 await put('saved-stories/example.json',[1])
 for(let i=0;i<3;i++){
  const start=process.cpuUsage(),before={...count}
  const s=await runAuto(env,null,base+300000*i)
  console.log('LOCAL batch',i,'CPU microseconds',process.cpuUsage(start),'SQL calls',count.queries-before.queries,'batches',count.batches-before.batches)
  assert.equal(s.newStories,[40,40,7][i]);assert.equal(s.pageRequests,0)
  if(!i)assert.equal(s.accepted[0].url,mint+86)
 }
 assert.equal((await get('event-archive.json')).stories.length,87)
 assert.equal((await get('auto-v5-pending.json')).length,87)
 assert.deepEqual(await get('saved-stories/example.json'),[1])
 assert.equal(count.calls,12)
})
test('NSE PDF and XBRL publish immediately, current-hour cutoff, past boundary and future dates',async()=>{
 const {get,env,responses}=setup()
 responses.set(feeds[0][1],()=>new Response(rss(item('Reportedly plans to acquire',nse+'a.pdf',iso(base-1))+item('Acme issues ₹250 crore in NCDs',nse+'b.xml',iso(base-7200000))+item('Expired',nse+'c',iso(base-7200001))+item('Future',nse+'d',iso(base+1)))))
 const s=await runAuto(env,null,base)
 assert.equal(s.newStories,2);assert.equal(s.pageRequests,0);assert.equal(s.rejections['Outside rolling window'],1);assert.equal(s.rejections['Future timestamp'],1)
 assert.equal((await get('edition.json')).stories.length,2)
})
test('SEBI current day only, older item excluded without page fetch',async()=>{
 const {env,responses,put,get}=setup()
 await put('v10-state.json',{cursor:2,pending:[]})
 responses.set(feeds[2][1],()=>new Response(rss(item('SEBI securities rules','https://www.sebi.gov.in/a','20 Dec, 2026 +0530')+item('Old','https://www.sebi.gov.in/b','18 Dec, 2026 +0530'))))
 const s=await runAuto(env,null,base)
 assert.equal(s.newStories,1);assert.equal(s.pageRequests,0);assert.match((await get('edition.json')).stories[0][1],/dayOnly=2026-12-20/)
})
test('One source failure cannot suppress another, retry state is visible',async()=>{
 const {env,responses}=setup()
 responses.set(feeds[0][1],()=>new Response('blocked',{status:403}))
 responses.set(feeds[1][1],()=>new Response(rss(item('Example financials',nse+'x.pdf'))))
 const s=await runAuto(env,null,base);assert.equal(s.newStories,1);assert.match(s.state,/Degraded/);assert.equal(s.health['NSE announcements'].last,'HTTP 403')
})
test('Tavily usage and hourly reservation, uncorroborated search held',async()=>{
 const {env,get,responses}=setup()
 env.TAVILY_API_KEY=crypto.randomUUID()
 await get('v10-state.json')
 let searches=0
 responses.set('https://api.tavily.com/usage',()=>Response.json({account:{plan_usage:173,plan_limit:1000},key:{usage:123}}))
 const title='Example Corporation acquires Alpha Technologies for $500 million'
 responses.set('https://api.tavily.com/search',opts=>{searches++;assert.equal(JSON.parse(opts.body).include_usage,true);return Response.json({usage:{credits:1},results:[{title,url:mint+'news'}]})})
 responses.set(mint+'news',()=>new Response('<h1>'+title+'</h1><meta name="datePublished" content="'+iso(base)+'">',{headers:{'Content-Type':'text/html'}}))
 const when=base+3600000
 const s=await runAuto(env,null,when);await runAuto(env,null,when+300000)
 assert.equal(searches,1);assert.equal(s.tavily.credits,1);assert.equal(s.newStories,0);assert.equal(s.awaitingCorroboration,1)
})
test('Lease contention and failed SQL transaction preserve queue and archive',async()=>{
 const {env,sql,put,get}=setup()
 await put('auto-v9-lease',base+4000)
 assert.equal((await runAuto(env,null,base)).busy,true)
 await put('auto-v9-lease',0)
 await put('auto-v5-pending.json',[{title:'Acme',url:mint+'a',time:base,feed:true,label:'Mint'}])
 sql.exec("CREATE TRIGGER fail BEFORE INSERT ON ledger_documents WHEN NEW.key='v10-status.json' BEGIN SELECT RAISE(ABORT,'fixture'); END")
 await assert.rejects(runAuto(env,null,base));assert.equal(await get('event-archive.json'),null);assert.equal(await get('v10-state.json'),null)
 assert.equal((await get('auto-v5-pending.json')).length,1)
})
test('Owner, signed-out API and PWA routes',async()=>{
 const {env,sql}=setup()
 const token='o.'+'a'.repeat(64)
 sql.prepare('INSERT INTO ledger_sessions VALUES (?,?,?,?)').run(await hash('ledger-session-v1:'+token+':'+env.OWNER_PASSWORD),OWNER,0,base/1000+60)
 const req=(path,auth=true)=>worker.fetch(new Request('https://example.test'+path,{headers:auth?{cookie:'__Host-ledger_session='+token}:{}}),env,{})
 assert.equal((await req('/api/independent/status',false)).status,401)
 for(const path of ['/','/desk-review','/api/independent/status','/ledger-sw.js','/manifest.webmanifest']){
  const res=await req(path);assert.equal(res.status,200,path)
  const body=await res.text()
  if(path==='/')assert.match(body,/V11/)
  if(process.env.QA_DIR&&['/','/desk-review'].includes(path))writeFileSync(process.env.QA_DIR+(path==='/'?'/home.html':'/review.html'),body)
 }
})
import {Script,runInNewContext} from 'node:vm'
import {flowPair,collectMarket,endpoints} from '../worker/market.js'
import {archiveRead,pruneArticles,publishIntelligence} from '../worker/core.js'
test('Tier 3 independent pages agree on facts, wire copies, mismatches and speculation fail',()=>{
 const a={pageMatched:true,title:'Example Corporation acquires Alpha Technologies for $500 million',author:'Editor A',description:'Example paid $500 million for Alpha Technologies to expand the software division across southern markets.',url:mint+'report',time:base}
 const b={...a,title:'Example Corporation acquires Alpha Technologies in $500 million deal',author:'Editor B',description:'The software acquisition brings Alpha Technologies under Example ownership in an agreement worth $500 million.',url:'https://www.business-standard.com/companies/second'}
 assert.equal(corroborates(a,b),true)
 for(const mod of [{title:b.title.replace('500','400')},{wire:true},{author:a.author},{url:mint+'other'},{description:a.description},{description:'Sources said '+b.description},{pageMatched:false}])assert.equal(corroborates(a,{...b,...mod}),false)
})
test('Tavily account or local cap prevents paid requests',async()=>{
 for(const provider of [false,true]){
  const {env,responses,count}=setup()
  env.TAVILY_API_KEY=crypto.randomUUID()
  if(!provider)env.TAVILY_MONTHLY_CAP='0'
  responses.set('https://api.tavily.com/usage',()=>Response.json({account:{plan_usage:provider?999:173,plan_limit:1000},key:{usage:123}}))
  const s=await runAuto(env,null,base)
  assert.equal(s.tavily.state,provider?'Usage guard':'Local cap')
  assert.equal(count.calls,5)
 }
})
test('Official BSE release and NSE empty-link item retain provenance',async()=>{
 const {env,put,responses,get}=setup()
 await put('v10-state.json',{pending:[],cursor:feeds.findIndex(([k])=>k==='BSE announcements')})
 const pdf='https://www.bseindia.com/xml-data/corpfiling/AttachLive/ab8292cc-a3ff-4df6-ab32-2931f454956d.pdf'
 responses.set('https://www.bseindia.com/data/xml/announcements.xml',()=>new Response(rss(item('Acme issues secured debentures',pdf,'20-Dec-2026 17:45:42'))))
 const batch=await runAuto(env,null,base)
 assert.equal(batch.accepted[0].tier,1);assert.equal(batch.pageRequests,0)
 assert.equal(iso(batch.accepted[0].time),'2026-12-20T12:15:42.000Z')
 assert.equal((await get('edition.json')).stories[0][6],pdf)
})
test('Repeated feed suppressed, changed headline retained, modified-only timestamp never substituted',async()=>{
 const {env,responses,put,get}=setup()
 let title='Acme issues ₹500 crore in NCDs'
 responses.set(feeds[0][1],()=>new Response(rss(item(title,nse+'a.pdf'))))
 for(let i=0;i<3;i++){
  const state=await get('v10-state.json')||{pending:[]}
  await put('v10-state.json',{...state,cursor:0})
  if(i===2)title='Acme issues ₹700 crore in NCDs'
  const s=await runAuto(env,null,base+300000*i)
  assert.equal(s.newStories,i===1?0:1)
 }
 assert.equal((await archiveRead(env)).stories.length,2)
 assert.equal(Number.isFinite(articleInfo('<meta name="article:modified_time" content="'+iso(base)+'">').time),false)
})
test('Cross-origin feed link gets no trust, multi-timestamp conflict is visible',async()=>{
 const {env,responses}=setup()
 responses.set(feeds[0][1],()=>new Response(rss(item('Cross feed',mint+'test')+item('Disputed date',nse+'abc').replace('</item>','<dc:date>'+iso(base-900000)+'</dc:date></item>'))))
 responses.set(mint+'test',()=>new Response('Denied',{status:401}))
 const s=await runAuto(env,null,base)
 assert.equal(s.newStories,0);assert.equal(s.rejections['Conflicting dates'],1);assert.equal(s.rejections['HTTP 401'],1)
})
test('Stale feed detected and later retry recovers',async()=>{
 const {env,put,responses,get}=setup()
 const cursor=feeds.findIndex(([k])=>k==='Moneycontrol')
 await put('v10-state.json',{cursor,pending:[]})
 responses.set(feeds[cursor][1],()=>new Response(rss('<lastBuildDate>Mon, 03 Jun 2024 23:00:01 +0530</lastBuildDate>')))
 const s=await runAuto(env,null,base);assert.equal(s.health.Moneycontrol.last,'Stale RSS')
 await put('v10-state.json',{...await get('v10-state.json'),cursor})
 responses.set(feeds[cursor][1],()=>new Response(rss(item('New earnings story','https://www.moneycontrol.com/news'))))
 const next=await runAuto(env,null,base+600000)
 assert.equal(next.health.Moneycontrol,undefined);assert.equal(next.newStories,1)
})
test('Last dated flows survive NSE redirect then HTML error, invalid pair excluded',async()=>{
 const {responses,env,get}=setup(),rows=[{category:'DII',netValue:'2',date:'18-Dec-2026'},{category:'FII/FPI',netValue:'-3',date:'18-Dec-2026'}]
 assert.equal(flowPair(rows.slice(0,1),base),null)
 const alt=endpoints.flows.replace('.in/','.com/')
 responses.set(endpoints.flows,()=>Response.redirect(alt,302));responses.set(alt,()=>Response.json(rows))
 const result=await collectMarket(env,base,{remaining:3},[],['flows'])
 assert.equal(result.flows,'2026-12-18')
 responses.set(alt,()=>new Response('<html>',{headers:{'content-type':'text/html'}}))
 assert.equal((await collectMarket(env,base,{remaining:3},[],['flows'])).flows,'Expected JSON')
 assert.equal((await get('company-intelligence-v1.json')).flows[0].fii,-3)
})
test('Existing archive rows preserved in retention journal and saved rows intact',async()=>{
 const {env,sql,put,get}=setup()
 const rows=[['Research','Article · 1 Dec 2026 | event=old','Earlier update','text','impact','Mint',mint+'a']]
 await put('event-archive.json',{stories:rows});await put('saved-stories/keep.json',rows)
 await pruneArticles(env)
 const key=sql.prepare("SELECT key FROM ledger_documents WHERE key LIKE 'v10-retained/%'").get().key
 assert.deepEqual(await get(key),rows);assert.deepEqual(await get('saved-stories/keep.json'),rows)
})
test('Owner page script reports HTML error and clears stale output, recovers on JSON',async()=>{
 const {env,sql}=setup(),token='o.'+'b'.repeat(64)
 sql.prepare('INSERT INTO ledger_sessions VALUES (?,?,?,?)').run(await hash('ledger-session-v1:'+token+':'+env.OWNER_PASSWORD),OWNER,0,base/1000+60)
 const byID={status:{},draft:{textContent:'stale'},run:{},reload:{}}
 const html=await (await worker.fetch(new Request('https://example.test/desk-review',{headers:{cookie:'__Host-ledger_session='+token}}),env,{})).text()
 let ok=false
 const ctx={document:{getElementById:k=>byID[k]},fetch:async()=>ok?Response.json({state:'Checked',hourly:{published:2,remaining:3}}):new Response('<!doctype html>',{status:502,headers:{'content-type':'text/html'}})}
 await runInNewContext(html.match(/<script>([^]*?)<\/script>/)[1],ctx)
 assert.match(byID.status.textContent,/HTTP 502/);assert.equal(byID.draft.textContent,'')
 ok=true;await byID.reload.onclick();assert.equal(byID.status.textContent,'Published this hour 2 · Pending 3 · Checked')
 const home=await (await worker.fetch(new Request('https://example.test/',{headers:{cookie:'__Host-ledger_session='+token}}),env,{})).text()
 for(const script of home.matchAll(/<script>([^]*?)<\/script>/g))new Script(script[1])
})
test('Telegram skips unpaired backlog and shows unpaired maintenance status',async()=>{
 for(const enabled of [true,false]){
  const {env,get,responses}=setup()
  env.TELEGRAM_ENABLED=String(enabled)
  responses.set(feeds[0][1],()=>new Response(rss(item('Sample Ltd — Issue of ₹500 crore in debentures',nse+'a.pdf'))))
  await worker.scheduled({scheduledTime:Date.parse('2026-12-20T12:55:00Z')},env,{})
  assert.equal((await get('telegram-queue.json'))?.length||0,0)
  assert.equal((await get('v10-maintenance.json')).ok,!enabled)
 }
})
test('Same session flow revisions are journalled',async()=>{
 const {sql,env,get}=setup()
 const rows=[{category:'DII',netValue:2,date:'18-Dec-2026'},{category:'FII/FPI',netValue:-3,date:'18-Dec-2026'}]
 const f=flowPair(rows,base)
 await publishIntelligence(env,{flows:[f]})
 await publishIntelligence(env,{flows:[{...f,fii:4}]})
 const {key}=sql.prepare("SELECT key FROM ledger_documents WHERE key LIKE 'v10-history/flows/%'").get()
 assert.deepEqual(await get(key),[f])
})
test('Trusted HTML overflow retains original evidence after the 40-item cap',async()=>{
 const {env,put,responses}=setup()
 const queue=Array.from({length:41},(_,i)=>({title:'Delayed earnings release '+i,url:mint+i,feed:true,label:'Mint',time:i?base:null}))
 await put('auto-v5-pending.json',queue)
 responses.set(mint+0,()=>new Response('<h1>Delayed earnings release 0</h1><meta name="datePublished" content="'+iso(base-1)+'">',{headers:{'Content-Type':'text/html'}}))
 const s=await runAuto(env,null,base)
 assert.equal(s.newStories,40);assert.equal(s.pageRequests,1)
 const next=await runAuto(env,null,base+300000)
 assert.equal(next.newStories,1);assert.equal(next.pageRequests,0);assert.equal(next.accepted[0].time,base-1)
})
test('All configured sources rotate in one hour on 12 scheduled ticks, without discovery blocking publication',async()=>{
 const {env,responses}=setup()
 responses.set(feeds[0][1],()=>new Response(rss(item('Acme wins ₹200 crore contract',nse+'a.pdf'))))
 let s
 for(let i=0;i<12;i++){
  s=await runAuto(env,null,base+300000*i)
  if(!i)assert.equal(s.newStories,1)
  assert.ok(s.fetches<=12)
 }
 assert.equal(s.coverage.total,38);assert.equal(s.coverage.recent,feeds.length)
})
import {closePrices} from '../worker/market.js'
test('Closing prices require complete membership and exact session, no invented observation hour',()=>{
 const members='Company Name,Industry,Symbol,Series,ISIN Code\n'+Array.from({length:50},(_,i)=>'"Company, '+i+'",Industry,TEST'+i+',EQ,ISIN'+i).join('\n')
 const prices='SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE\n'+Array.from({length:50},(_,i)=>'TEST'+i+', EQ, 18-Dec-2026, 100, 101, 102, 99, 99, 102').join('\n')
 const rows=closePrices(members,prices,'2026-12-18')
 assert.equal(rows.length,50);assert.equal(rows[0].price,102);assert.equal(rows[0].dayOnly,true)
 assert.throws(()=>closePrices(members,prices,'2026-12-19'))
 assert.throws(()=>closePrices(members,prices.replace('TEST11,','REMOVED,'),'2026-12-18'))
})
test('External execution disables Worker cron, no HTTP or database mutations',async()=>{
 const {env,count}=setup();env.V10_EXECUTOR='external'
 await worker.scheduled({scheduledTime:base},env,{})
 assert.equal(count.calls+count.queries+count.batches,0)
})
import {LedgerEvents} from '../worker/events.js'
test('Cross-publisher repeats and changed tracking links collapse, corrections and later stages stay',()=>{
 const row=(id,title,link=mint+id,date='20 Dec 2026')=>['Companies','Event · '+date+' | event='+id,title,'s','m','Publisher',link]
 const entries=new LedgerEvents()
 assert.equal(entries.add(row(1,'RBI approves Kotak Mahindra Bank’s proposal to acquire up to 9.99% stake in IndusInd Bank')),true)
 assert.equal(entries.add(row(2,'Kotak Mahindra Bank gets RBI nod for 9.99% stake in IndusInd Bank | Stock Market News')),false)
 assert.equal(entries.add(row(3,'Kotak Mahindra Bank completes acquisition of 9.99% stake in IndusInd Bank')),true)
 assert.equal(entries.add(row(4,'RBI approves Kotak Mahindra Bank’s proposal to acquire up to 8% stake in IndusInd Bank')),true)
 assert.equal(entries.add(row(5,'RBI rejects Kotak Mahindra Bank’s proposal to acquire up to 9.99% stake in IndusInd Bank')),true)
 assert.equal(entries.add(row(6,'Example Ltd wins ₹1,200 crore rail contract',mint+'story?utm_source=a')),true)
 assert.equal(entries.add(row(7,'Example bags Rs 1200 cr rail contract - Reuters','https://www.reuters.com/india/deal')),false)
 assert.equal(entries.add(row(8,'Example secures ₹1200 crore rail contract today',mint+'amp/story?utm_source=b')),false)
 assert.equal(entries.add(row(9,'Other Ltd wins ₹1,200 crore rail contract')),true)
 assert.equal(entries.add(row(10,'Example wins $1200 million rail contract')),true)
 assert.equal(entries.add(row(11,'Correction — Example wins ₹1200 crore rail contract',mint+'story')),true)
 assert.equal(entries.add(row(12,'NSE daily market report',mint+'daily')),true)
 assert.equal(entries.add(row(13,'NSE daily market report',mint+'daily','21 Dec 2026')),true)
})
test('Same run, next run, cross-source and new Worker instance publish only one story and one alert',async()=>{
 const {sql,env,put,get}=setup()
 await pairForTest(env)
 const article=(title,path,label='Mint')=>({title,url:path,feed:true,label,time:base-500})
 const a=article('Example Ltd wins ₹1,200 crore rail contract',mint+'story?utm_medium=email')
 const b=article('Example secures Rs 1200 cr rail contract - The Economic Times','https://economictimes.indiatimes.com/markets/story','ET Markets')
 const c=article('Example wins ₹1200 crore rail contract',mint+'story?ref=homepage')
 await put('auto-v5-pending.json',[a,b,c])
 const first=await runAuto(env,null,base)
 assert.equal(first.newStories,1)
 const state=await get('v10-state.json')
 await put('v10-state.json',{...state,cache:{},pending:[b,c]})
 const restart=await import('../worker/auto-desk.js?new-worker')
 const second=await restart.runAuto(env,null,base+300000)
 assert.equal(second.newStories,0)
 for(const key of ['edition.json','event-archive.json'])assert.equal((await get(key)).stories.length,1)
 for(const key of ['telegram-queue.json','notifications-v1.json'])assert.equal((await get(key)).length,1)
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM ledger_documents WHERE key LIKE 'v10-publications/%'").get().n,1)
})

test('production syndication pairs preserve revisions and dated operations',()=>{
 const index=new LedgerEvents()
 let id=0
 const add=t=>index.add(['Companies','20 Dec 2026 | event=test-'+(++id),t,'','','','https://example.org/story/'+id])
 assert.equal(add('PSU disinvestment hits 8-year high at ₹60,262 crore, IDBI Bank sale leads'),true)
 assert.equal(add('PSU disinvestment hits 8-year high at Rs 60,262 crore; IDBI Bank sale emerges marquee deal - The Economic Times'),false)
 assert.equal(add('PSU disinvestment hits 8-year high at ₹60,263 crore, IDBI Bank sale leads'),true)
 assert.equal(add('IGI eyes more acquisitions after AGL deal, raises FY27 guidance'),true)
 assert.equal(add('International Gemological Institute acquisitions: IGI eyes more acquisitions after AGL deal, raises FY27 guidance - The Economic Times'),false)
 assert.equal(add('Money Market Operations as on December 11, 2026'),true)
 assert.equal(add('Money Market Operations as on December 12, 2026'),true)
})

import {balanceEdition} from '../worker/core.js'
test('V11.5 keeps public news visible during a flood of watchlist notices',()=>{
 const row=(i,title)=>['Companies','Report · 20 Dec 2026 | event=e'+i+' | published='+(base-i)+' | tier=1',title,'summary','impact','source',mint+i]
 const bulk=Array.from({length:100},(_,i)=>row(i,'Issuer '+i+' Limited — Trading Window'))
 const publicNews=Array.from({length:75},(_,i)=>row(100+i,'Issuer '+i+' issues ₹500 crore in debentures'))
 const archive=[...bulk,...publicNews]
 const front=balanceEdition(bulk,archive,{})
 assert.equal(front.length,60)
 assert.equal(front.filter(x=>x[2].includes('debentures')).length,60)
 assert.equal(new Set(front.map(x=>x[6])).size,60)
 assert.equal(archive.length,175)
})
test('V11.5 publishes market news before a newer routine backlog without losing filings',async()=>{
 const {get,put,env}=setup()
 const rows=Array.from({length:45},(_,i)=>({title:'Acme '+i+' Limited — Financial results',url:mint+i,feed:true,label:'Mint',time:base-1000-i,queuedAt:base-1000}))
 rows.push({...rows[0],title:'Acme issues ₹500 crore in debentures',time:base-60000,url:mint+'debt'})
 await put('auto-v5-pending.json',rows)
 const first=await runAuto(env,null,base)
 assert.equal(first.accepted[0].url,mint+'debt')
 assert.equal(first.deferredCandidates,6)
 await runAuto(env,null,base+300000)
 assert.equal((await get('event-archive.json')).stories.length,46)
})

test('Feed rotation skips cooldowns fairly, probes additions once and resumes at expiry',()=>{
 const health={Moneycontrol:{retryAt:base+3600000},'Financial Express':{retryAt:base+3600000}}
 const checked={},seen=new Set()
 let cursor=feeds.findIndex(f=>f[0]==='Moneycontrol')
 for(let i=0;i<10;i++){
  const plan=feedPlan(cursor,health,base+i*300000,checked)
  assert.equal(new Set(plan.group.map(f=>f[0])).size,4)
  if(!i)assert.deepEqual(plan.group.slice(0,3),feeds.slice(-9,-6))
  for(const [name] of plan.group){assert.ok(!health[name]);seen.add(name);checked[name]=iso(base)}
  cursor=plan.next
 }
 assert.equal(seen.size,36)
 const blocked=Object.fromEntries(feeds.map(([k])=>[k,{retryAt:base+100}]))
 assert.equal(feedPlan(0,blocked,base,{}).group.length,0)
 assert.deepEqual(feedPlan(0,blocked,base+100,checked).group,feeds.slice(0,4))
})
test('India and global searches reach aligned publishers with or without fallback',()=>{
 for(const health of [{},{Moneycontrol:{failures:1}}]){
  const sets=new Set()
  for(let i=0;i<24;i++){
   const plan=searchPlan(base+i*3600000,health)
   if(plan.primary||plan.fallback.length)continue
   assert.equal(plan.query.startsWith('Global'),plan.domains.includes('reuters.com'))
   sets.add(plan.domains[0])
  }
  assert.equal(sets.size,3)
 }
})
test('New feeds retain publisher tier and third party links stay untrusted',async()=>{
 const {env,put,get,responses}=setup()
 await put('v10-state.json',{cursor:feeds.length-2,pending:[]})
 responses.set(feeds.at(-2)[1],()=>new Response(rss(item('RBI raises repo rate by 25 basis points','https://www.indiatoday.in/business/story/rate-1/')+item('Other Ltd issues ₹900 crore debt',mint+'another'))))
 responses.set(feeds.at(-1)[1],()=>new Response(rss(item('Bank of England cuts interest rates by 50 basis points','https://www.bankofengland.co.uk/news/rates'))))
 const r=await runAuto(env,null,base)
 assert.ok(r.fetches<=12)
 const rows=(await get('edition.json')).stories
 assert.equal(rows.length,2)
 assert.match(rows.find(s=>s[6].includes('indiatoday.in'))[1],/tier=2/)
 assert.match(rows.find(s=>s[6].includes('bankofengland.co.uk'))[1],/tier=1/)
})

test('Blocked publishers remain visible while alternatives collect real finance events',async()=>{
 const {env,put,responses}=setup()
 const health={Moneycontrol:{retryAt:base+300000,failures:48},'Financial Express':{retryAt:base+300000,failures:48}}
 const cursor=feeds.findIndex(f=>f[0]==='Moneycontrol')
 assert.match(feedPlan(cursor,health,base+300000).group[0][1],/latestnews[.]xml$/)
 await put('v10-state.json',{pending:[],health,cursor:feeds.length-5})
 responses.set(feeds.at(-5)[1],()=>new Response(rss(item('Nifty falls 2% after oil shock','https://www.business-standard.com/markets/news/oil-1.html'))))
 responses.set(feeds.at(-4)[1],()=>new Response('blocked',{status:403}))
 const s=await runAuto(env,null,base)
 assert.equal(s.newStories,1)
 assert.equal(s.accepted[0].source,'Business Standard Markets')
 assert.deepEqual(s.coverage.alternatives.map(x=>x.available),[true,false])
 assert.equal(s.health.Moneycontrol.failures,48)
 assert.equal(s.rotation.selected.length,4)
})

test('World feeds fail independently and policy updates reach the edition only once',async()=>{
 const {env,put,responses,get}=setup()
 await put('v10-status.json',{coverage:{lastChecked:{'BBC World':iso(base)}}})
 const feed=name=>feeds.find(f=>f[0]===name)[1]
 responses.set(feed('France 24'),()=>new Response('',{status:403}))
 responses.set(feed('Al Jazeera'),()=>new Response(rss(item('European Union slaps 10% tariffs on steel','https://www.aljazeera.com/news/tariff'))))
 responses.set(feed('Guardian World'),()=>new Response(rss(item('EU imposes 10% tariffs on steel','https://www.theguardian.com/world/tariffs')+item('Senate passes $500 billion spending bill','https://www.theguardian.com/world/budget')+item('Election watchdog investigates voter fraud','https://www.theguardian.com/world/poll'))))
 const r=await runAuto(env,null,base)
 assert.equal(r.quality.global,2)
 assert.equal(r.rejections.Duplicate,1)
 assert.equal(r.rejections['Off topic'],1)
 assert.ok(r.errors.includes('France 24 HTTP 403'))
 assert.equal((await get('edition.json')).stories.length,2)
 assert.equal((await get('notifications-v1.json')).length,2)
})

test('Old notices disappear from reader, saved and alerts without deleting records',async()=>{
 const {env,sql,put,get}=setup(),token='o.'+'b'.repeat(64)
 sql.prepare('INSERT INTO ledger_sessions VALUES (?,?,?,?)').run(await hash('ledger-session-v1:'+token+':'+env.OWNER_PASSWORD),OWNER,0,base/1000+60)
 const req=async path=>{
  const res=await worker.fetch(new Request('https://example.test/api/'+path,{headers:{cookie:'__Host-ledger_session='+token}}),env,{})
  assert.equal(res.status,200,path)
  return res.json()
 }
 const titles=['Acme — Trading Window','Acme — Declaration of MF NAV','Acme — Shareholders Meeting','Acme — Compliance Certificate','Acme — General Updates','Acme issues ₹500 crore in debentures']
 const stories=titles.map((t,i)=>['Companies','Report | event=e'+i+' | published='+base+(i?' | tier=1':''),t,'Summary: news','Market impact: test','source',mint+i])
 const id=await hash(OWNER)
 await put('watchlists/'+id+'.json',{watch:['Acme'],mode:'all'})
 await put('saved-stories/'+id+'.json',stories)
 await put('notifications-v1.json',titles.map((title,i)=>({title,id:String(i).repeat(64),at:iso(base),event:'e'+i,company:'Acme'})))
 for(const k of ['edition','event-archive'])await put(k+'.json',{stories})
 for(const path of ['edition','archive','saved'])assert.deepEqual((await req(path)).stories.map(s=>s[2]),titles.slice(-1),path)
 assert.deepEqual((await req('notifications')).items.map(n=>n.title),titles.slice(-1))
 assert.deepEqual((await get('event-archive.json')).stories,stories)
 assert.deepEqual(await get('saved-stories/'+id+'.json'),stories)
})
test('Discard old pending paperwork before doing page work, retain financing',async()=>{
 const {env,put,get}=setup()
 const titles=['Acme — Compliance Certificate','Acme — AGM Notice','Acme — Board Meeting to consider NCD issue','Acme issues ₹500 crore in debentures']
 await put('auto-v5-pending.json',titles.map((title,i)=>({title,url:mint+i,feed:true,label:'Mint',time:base-1000,queuedAt:base-1000})))
 const batch=await runAuto(env,null,base)
 assert.equal(batch.rejections['Removed corporate notices'],3)
 assert.equal(batch.pageRequests,0)
 assert.deepEqual((await get('edition.json')).stories.map(s=>s[2]),titles.slice(-1))
})

import coreTelegram,{flushAlerts} from '../worker/core.js'
async function pairForTest(env){
 env.TELEGRAM_ENABLED='true'
 env.TELEGRAM_BOT_USERNAME='Test_bot'
 env.TELEGRAM_PAIRING_KEY='ab'.repeat(32)
 const code='a'.repeat(32),previous=globalThis.fetch
 const url='https://example.org/telegram/pair'
 globalThis.fetch=async u=>Response.json({ok:true,result:u.endsWith('/getMe')?{username:'Test_bot'}:u.endsWith('/getUpdates')?[{message:{chat:{id:123,type:'private'},text:'/start '+code}}]:{message_id:1}})
 try{
  const res=await coreTelegram.fetch(new Request(url,{method:'POST',headers:{origin:'https://example.org','oai-authenticated-user-id':OWNER},body:JSON.stringify({token:'1234:'+'a'.repeat(30),code})}),env,{})
  assert.equal(res.status,200)
 }finally{globalThis.fetch=previous}
}
test('Telegram mirrors owner dashboard without browser push and retries failed bursts',async()=>{
 const {env,get,put}=setup()
 await pairForTest(env)
 const s=(i,title)=>['Companies','Test | tier=2 | event=story'+i,title,'Summary: test','','Mint',mint+'story'+i]
 const stories=Array.from({length:20},(_,i)=>s(i,'Acme wins ₹'+(100+i)+' crore contract'))
 await put('watchlists/'+await hash(OWNER)+'.json',{watch:['Acme'],mode:'all'})
 await put('telegram-queue.json',[...stories,s(21,'Acme Q3 results: profit rises 5%'),s(22,'Other Q3 results: profit rises 5%'),s(23,'Acme Ltd — Trading Window')])
 globalThis.fetch=async()=>Response.json({ok:false,parameters:{retry_after:12}},{status:429})
 await assert.rejects(flushAlerts(env))
 assert.equal((await get('telegram-queue.json')).length,23)
 assert.equal((await get('telegram-delivery-v2.json')).until,base+12000)
 assert.ok((await flushAlerts(env)).busy)
 await put('telegram-delivery-v2.json',{})
 const sent=[]
 globalThis.fetch=async(u,o)=>{sent.push(JSON.parse(o.body));return Response.json({ok:true,result:{message_id:2}})}
 const outcomes=await Promise.all([flushAlerts(env),flushAlerts(env)])
 assert.equal(sent.length,8)
 assert.equal((await get('telegram-queue.json')).length,15)
 while((await get('telegram-queue.json')).length)await flushAlerts(env)
 assert.equal(sent.length,21)
 assert.ok(sent.every(x=>!x.disable_notification&&x.text.split('https://').length===2))
 for(const [i,row] of stories.entries())assert.equal(sent[i].text,row[2]+"\n\ntest\n\n"+row[6])
 assert.match(sent[20].text,/Acme Q3/)
 assert.doesNotMatch(JSON.stringify(sent),/Other Q3|Trading Window/)
 assert.equal((await get('telegram-queue.json')).length,0)
 await put('watchlists/'+await hash(OWNER)+'.json',{watch:[],mode:'off'})
 await put('telegram-queue.json',[s(30,'RBI keeps repo rate unchanged')])
 await worker.scheduled({scheduledTime:base},env,{})
 assert.ok(sent.some(x=>x.text.includes('RBI keeps repo rate unchanged')))
})
test('Telegram seeds All news once, including forecasts and quiet reports, regardless of browser mode',async()=>{
 const {env,get,put}=setup()
 await pairForTest(env)
 const story=(id,title)=>['Economy','News | tier=2 | event='+id+' | published='+base,title,'Summary: test','','Mint',mint+id]
 const stories=[story(1,'Inflation expected to rise to 5%'),story(2,'Nifty rises 0.3% on optimism'),story(3,'RBI keeps repo rate unchanged'),story(4,'Acme Q3 results: profit rises 5%'),story(5,'Other Q3 results: profit rises 5%'),story(6,'Acme Ltd — Trading Window')]
 await put('watchlists/'+await hash(OWNER)+'.json',{watch:['Acme'],mode:'off'})
 await put('edition.json',{stories})
 await put('telegram-queue.json',[stories[2]])
 const packets=[]
 globalThis.fetch=async(u,opt)=>{packets.push(JSON.parse(opt.body).text);return Response.json({ok:true,result:{message_id:42}})}
 assert.equal((await flushAlerts(env)).sent,4)
 for(const s of stories.slice(0,4))assert.ok(packets.some(x=>x.includes(s[2])))
 assert.doesNotMatch(packets[0],/Other Q3|Trading Window/)
 assert.equal((await flushAlerts(env)).sent,0)
 assert.equal(packets.length,4)
 assert.equal((await get('telegram-queue.json')).length,0)
})
test('Individual Telegram messages preserve reader summary and resume at failed item',async()=>{
 const {env,get,put}=setup()
 await pairForTest(env)
 const rows=['RBI keeps repo rate unchanged','India inflation eases to 3.2%'].map((title,i)=>['Economy','News | tier=2 | event='+i,title,i?'Summary: Headline only. No further details were provided.':'Summary: The committee voted unanimously.','','Mint',mint+i])
 await put('telegram-queue.json',rows)
 const accepted=[]
 globalThis.fetch=async(u,o)=>{
  if(accepted.length===1)return Response.json({ok:false},{status:503})
  accepted.push(JSON.parse(o.body).text)
  return Response.json({ok:true,result:{message_id:1}})
 }
 await assert.rejects(flushAlerts(env))
 assert.deepEqual(await get('telegram-queue.json'),[rows[1]])
 await put('telegram-delivery-v2.json',{})
 globalThis.fetch=async(u,o)=>{accepted.push(JSON.parse(o.body).text);return Response.json({ok:true,result:{message_id:2}})}
 await flushAlerts(env)
 assert.deepEqual(accepted,[rows[0][2]+'\n\nThe committee voted unanimously.\n\n'+mint+'0',rows[1][2]+'\n\n'+mint+'1'])
})

import {extraPlan,compareCoverage,bse11} from '../worker/auto-desk.js'
import {withBriefs} from '../worker/core.js'
import {editorial} from '../worker/brief.js'
test('V12 supplemental rotation excludes the nine problem sources and cannot spend Tavily credits',async()=>{
 const {env,get,put,count}=setup()
 env.V10_EXECUTOR='worker';env.TAVILY_API_KEY='fixture'
 await put('v10-state.json',{cursor:6,pending:[]})
 const plan=extraPlan(base,{'BBC World':{retryAt:base+5000}},{},true)
 assert.equal(plan.group[0][0],'BSE announcements')
 assert.ok(plan.group.every(([k])=>!/^(BBC World|Business Standard|Moneycontrol|Financial Express|RBI )/.test(k)))
 const scheduledTime=Date.parse('2026-12-20T12:32:00Z')
 await worker.scheduled({scheduledTime,cron:'2,7 * * * *'},env,{})
 assert.equal(count.calls,4)
 assert.equal((await get('v10-state.json')).cursor,6)
 const s=await get('v10-status.json')
 assert.equal(s.job,'supplemental');assert.equal(s.tavily,null);assert.equal(s.errors.length,0)
 await worker.scheduled({scheduledTime:base,cron:'1,3 * * * *'},env,{})
 assert.equal(count.calls,4)
})
test('V12 BSE continues after insertions, resets on missing anchor and preserves a late story',async()=>{
 const cursor={},stats={}
 const old=Array.from({length:1100},(_,i)=>item('Old '+i,'https://www.bseindia.com/old'+i,iso(base-86400100))).join('')
 const late=item('Plant issues ₹500 crore in debentures','https://www.bseindia.com/late')
 assert.equal((await bse11(new Response(rss(old+late)),base,stats,{},cursor)).length,0)
 assert.ok(cursor.after)
 const copy={...cursor},second={}
 const stream=new ReadableStream({start(c){
  const b=new TextEncoder().encode(rss(late+old+late))
  for(let i=0;i<b.length;i+=681)c.enqueue(b.slice(i,i+681))
  c.close()
 }})
 const more=await bse11(new Response(stream),base,second,{},cursor)
 assert.equal(second.resumed,true);assert.equal(more.length,1)
 assert.equal(cursor.after,undefined);assert.equal(more[0].url,'https://www.bseindia.com/late')
 const bad={}
 await bse11(new Response(rss(late)),base,bad,{},copy)
 assert.equal(bad.partial,'anchor missing');assert.equal(copy.after,undefined)
})
test('V12 duplicate index avoids archive reads, revisions survive and notices stay silent',async()=>{
 const {env,get,put}=setup()
 const title='Acme wins ₹400 crore contract from West Power'
 const a={title,feed:true,label:'Mint',time:base,url:mint+'one'}
 await put('auto-v5-pending.json',[a])
 assert.equal((await runAuto(env,null,base)).newStories,1)
 const state=await get('v10-state.json')
 await put('v10-state.json',{...state,pending:[{...a,url:mint+'two'}]})
 const second=await runAuto(env,null,base+300000)
 assert.equal(second.archiveWork.indexHits,1);assert.equal(second.archiveWork.scanned,0)
 const row=(id,t)=>['Companies','News | event='+id+' | published='+base,t,'','','',mint+id]
 const events=new LedgerEvents([row('a',title)])
 assert.ok(events.find(row('b','West Power awards Rs 400 crore order to Acme')))
 for(const t of ['West Power awards Rs 401 crore order to Acme','East Power awards Rs 400 crore order to Acme','West Power cancels Rs 400 crore order to Acme','West Power awards additional Rs 400 crore order to Acme'])assert.ok(!events.find(row('b',t)),t)
 for(const t of ['Actor wins ₹200 crore contract for a movie','Athlete wins gold medal as dollar rises','Fund — Declaration of NAV','ACME — Closure of trading window'])assert.ok(!editorial(t).public,t)
 assert.ok(editorial('Chile suspends copper exports after smelter outage').main)
})
test('V12 long bursts resume with 64 slots and deferred work stays durable',async()=>{
 const {env,put,get}=setup()
 const pending=Array.from({length:68},(_,i)=>({title:'Manufacturer '+i+' wins ₹'+(i+50)+' crore contract from West Power',url:mint+i,time:base,label:'Mint',feed:true}))
 await put('auto-v5-pending.json',pending)
 const r=await runAuto({...env,supplemental:true},null,base)
 assert.equal(r.newStories,64);assert.equal(r.deferredCandidates,4)
 await runAuto(env,null,base+300000)
 assert.equal((await get('event-archive.json')).stories.length,68)
})
test('V12 retries a missing brief and applies it to the matching source only, without editing history',async()=>{
 const {env,responses,get,put}=setup()
 env.V10_EXECUTOR='worker'
 const a={title:'India steel exports rise 12% in November',feed:true,label:'Mint',time:base,url:mint+'steel'}
 await put('auto-v5-pending.json',[a])
 responses.set(a.url,()=>new Response('Unavailable',{status:503}))
 const r=await runAuto(env,null,base)
 assert.equal(r.newStories,1);assert.equal(r.enrichment.pending,1)
 const first=await get('edition.json')
 responses.set(a.url,()=>new Response('<h1>'+a.title+'</h1><article><p>Steel shipments to Europe climbed as mills secured new supply agreements and demand from builders improved in November.</p></article>',{headers:{'content-type':'text/html'}}))
 const follow=await runAuto({...env,supplemental:true},null,base+700000)
 assert.equal(follow.enrichment.recovered,1);assert.equal(follow.enrichment.pending,0)
 assert.deepEqual(await get('edition.json'),first)
 const v=await withBriefs(env,first)
 assert.match(v.stories[0][3],/shipments/i)
 const changed=structuredClone(first);changed.stories[0][6]=mint+'another'
 assert.deepEqual(await withBriefs(env,changed),changed)
})
test('V12 previous close retains the original date and source and expires',async()=>{
 const {env,put,responses}=setup()
 const t=Date.parse('2026-12-21T05:00:00Z')
 responses.set(endpoints.indices,()=>Response.json({timestamp:iso(t)}))
 const rows=Array.from({length:50},(_,i)=>({ticker:'STOCK'+i,asOf:'2026-12-18',change:0,price:200}))
 await put('nse-companies-v94.json',{rows,source:{url:'https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_18122026.csv'}})
 const result=await collectMarket(env,t,{remaining:4},[],['equities'])
 assert.equal(result.previousClose.asOf,'2026-12-18')
 assert.equal(result.equities,'No current closing session')
 assert.equal((await collectMarket(env,t+8*86400000,{remaining:4},[],['equities'])).previousClose,undefined)
})
test('V12 review is independent of the publication filter, and excludes self matches',()=>{
 const title='India steel exports rise 12% in November'
 const rows=[{title,feed:true,label:'Mint Markets',url:mint+'steel',time:base}]
 const story=['Markets','News | published='+base,title,'','','',rows[0].url]
 assert.equal(compareCoverage(rows,[story],base).matched,0)
 const audit=compareCoverage(rows,[story],base)
 assert.equal(audit.alreadyListed,1);assert.equal(audit.unlisted,0)
 assert.equal(audit.bySource["Mint Markets"].listed,1)
 assert.equal(compareCoverage(rows,[],base).unlisted,1)
 story[6]='https://www.bbc.com/business/steel'
 assert.equal(compareCoverage(rows,[story],base).matched,1)
})

import {timedRead,atomic} from '../worker/storage.js'
test('V12 stalled stream yields to a deadline and a stolen lease cannot commit',async()=>{
 let cancelled=false
 await assert.rejects(timedRead(10,signal=>new Promise(()=>signal.addEventListener('abort',()=>{cancelled=true}))),{name:'TimeoutError'})
 assert.ok(cancelled)
 const {env,get,sql}=setup()
 const lease=String(Date.now()+100000)
 sql.prepare('INSERT INTO ledger_documents(key,value) VALUES (?,?)').run('auto-v9-lease',lease)
 await assert.rejects(atomic({...env,collectionLease:lease},async tx=>{
  await tx.BUCKET.put('should-not-write','true')
  sql.prepare('UPDATE ledger_documents SET value=? WHERE key=?').run(String(Number(lease)+1000),'auto-v9-lease')
 }),/Expired lease/)
 assert.equal(await get('should-not-write'),null)
})
test('V12 cross-tick alerts suppress a second IPO approval wire while keeping changed terms',async()=>{
 const {env,put,get}=setup()
 await pairForTest(env)
 const row=(id,title)=>['IPO','News | tier=2 | event='+id+' | published='+base,title,'Summary: test','','Mint',mint+id]
 const a=row('first','Sebi clears Rs 1,500-cr IPOs of Royal Chain, Shreejikrupa Project')
 const b=row('second','Upcoming IPOs in 2027: Royal Chain, Shreejikrupa Project get SEBI nod to raise ₹1,500 cr; key details of both issues')
 const c=row('different',b[2].replace('1,500','1,600'))
 const sent=[]
 globalThis.fetch=async(u,opt)=>{sent.push(JSON.parse(opt.body).text);return Response.json({ok:true,result:{message_id:sent.length}})}
 for(const x of [a,b,c]){
  await put('telegram-queue.json',[x])
  await flushAlerts(env)
  assert.equal((await get('telegram-queue.json')).length,0)
 }
 assert.deepEqual(sent.map(x=>x.split('\n')[0]),[a[2],c[2]])
 const t='Medtech Limited Shareholders approved Preferential issue of warrants aggregating up to Rs 526.50 crore'
 const e=new LedgerEvents([row('1','Pharma Ltd (750766) — '+t)])
 assert.ok(e.find(row('2','Medtech Ltd (524632) — '+t)))
 assert.ok(!e.find(row('3','Medtech Ltd (524632) — '+t.replace('526.50','527.50'))))
})
test('V12 routine notices and consumer purchases do not surface as capital raising or market news',()=>{
 for(const t of ['Bank Ltd (936454) — Intimation of Payment of Monthly Interest of Public Issue of NCDs','Acme Ltd (539143) — 1. To consider and approve the issue of equity shares by way of a Rights Issue.','Man orders Rs 1.02l 24-karat gold coin on New Year','Wall Street’s 2026 report card: Fourth straight year of gains','Stock market outlook 2027: Where to invest? Experts favour capex'])assert.ok(!editorial(t).public,t)
 assert.ok(editorial('Acme Ltd — Board approved issue of ₹500 crore in NCDs').main)
 assert.ok(editorial('Acme Ltd — Imposition of Penalty by BSE and NSE').routine)
})
test('V12 incremental archive writes preserve the middle chunks and safely rebase large updates',async()=>{
 const {env,put,get,sql}=setup(),key='event-archive.json'
 const raw={stories:['🌟'.repeat(210000),'Z'.repeat(430000),'T'.repeat(90000)],updatedAt:'a'}
 await put(key,raw)
 const parts=()=>sql.prepare("select key,value from ledger_documents where key like '~94/event-archive.json/0%' order by key").all()
 const original=parts()
 assert.ok(original.length>=4)
 sql.exec("create table changes(k);create trigger watch after update on ledger_documents begin insert into changes values(new.key);end")
 const store=async next=>atomic(env,async tx=>tx.BUCKET.put(key,JSON.stringify(next)))
 raw.stories.unshift('New ₹ report');raw.updatedAt='b'
 await store(raw)
 assert.deepEqual(await get(key),raw)
 assert.deepEqual(parts().slice(1,-1),original.slice(1,-1))
 assert.equal(sql.prepare('select count(*) as n from changes').get().n,3)
 raw.stories[1]='💡'.repeat(210000)
 await store(raw);assert.deepEqual(await get(key),raw)
 raw.stories.unshift('A'.repeat(180000))
 await store(raw);assert.deepEqual(await get(key),raw)
})
test('V12 D1 lost acknowledgement is reconciled, failed writes are never assumed delivered',async()=>{
 for(const committed of [true,false]){
  const {env,put,get}=setup()
  await put('queue',[1])
  let attempts=0
  const batch=env.DB.batch
  env.DB.batch=async ops=>{attempts++;if(committed)await batch(ops);throw Error('D1_ERROR: Network connection lost.')}
  const action=atomic(env,async tx=>{await tx.BUCKET.put('queue','[]');await tx.BUCKET.put('event','42');return 'ok'})
  if(committed)assert.equal(await action,'ok')
  else await assert.rejects(action,/Network connection lost/)
  assert.equal(await get('event'),committed?42:null)
  assert.deepEqual(await get('queue'),committed?[]:[1]);assert.equal(attempts,1)
 }
})
test('V12 a new video recap cannot push the original written story out of the queue',async()=>{
 const {env,put,get}=setup(),title='US and Israel launch strikes on Iran'
 const wire={title,feed:true,time:base,label:'France 24',url:'https://www.france24.com/en/video/story'}
 const report={...wire,title:title+', Tehran responds with missiles',time:base-24*60000,url:'https://www.france24.com/en/world/story'}
 await put('auto-v5-pending.json',[wire,report])
 const r=await runAuto(env,null,base)
 assert.equal(r.newStories,1)
 assert.equal(r.rejections.Duplicate,1)
 assert.equal((await get('edition.json')).stories[0][6],report.url)
})

import {economicEvents,readingList} from '../worker/auto-desk.js'
const econURL='https://nfs.faireconomy.media/ff_calendar_thisweek.json'
const release={date:'2026-12-21T08:30:00-05:00',title:'Core CPI m/m',country:'USD',impact:'High',previous:'0.2%',forecast:'0.3%',actual:'0.7%'}
test('Economic schedule preserves offsets and numerical zero, excludes actuals and ambiguous timestamps',()=>{
 const rows=economicEvents([release,release,{...release,date:'2026-12-21T08:30:00'},
  {...release,date:'2026-12-21T19:00:00+05:30',country:'INR',impact:'Low',previous:0},
  {...release,country:'CAD',impact:'Low'},{...release,date:'2026-12-31T08:30:00Z',impact:'Holiday'}],base)
 assert.equal(rows.length,2)
 assert.equal(rows[0].at,'2026-12-21T13:30:00.000Z')
 assert.equal(rows[0].at,rows[1].at);assert.equal(rows[1].previous,'0')
 assert.equal(rows[0].forecast,'0.3%');assert.ok(!('actual' in rows[0]))
 assert.throws(()=>economicEvents([{...release,date:'2025-12-21T08:30:00Z'}],base))
 assert.throws(()=>economicEvents({},base))
})
test('Digital asset editorial policy separates material incidents, decisions and fund flows from tips and tickers',()=>{
 for(const title of ['SEC approves spot Ethereum ETF for trading','Bitcoin falls 7% as traders exit leveraged positions','US spot bitcoin ETFs see $200 million in net outflows','Binance halts withdrawals after $50 million hack','Stablecoin loses its peg in overnight trading']){
  assert.equal(editorial(title).crypto,true,title)
 }
 for(const title of ['Bitcoin jumps 0.4% in early trade','Bitcoin jumps 3.6% in US trading','Ethereum could surge 50% this year','Sponsored crypto presale predicts 10x gains','Bitcoin price prediction after ETF approval','Ethereum jumps 9% next week?','Crypto Ltd — Quarterly financial results']){
  assert.equal(editorial(title).main,false,title)
 }
})
test('Weekly reading only displays fresh, dated Finshots archive links and filters duplicate entries',()=>{
 const row={feed:true,title:'Why are banks raising deposit rates?',url:'https://finshots.in/archive/deposit-rates/',feedDescription:'',time:base-3*86400000}
 const links=readingList([row,row,{...row,url:'https://finshots.in.example.org/archive/deposit-rates/'},{...row,time:base+3600},{...row,time:base-8*86400000},{...row,url:'https://finshots.in/archive/another/',feedConflict:true}],base)
 assert.equal(links.length,1);assert.equal(links[0].at,iso(row.time))
})
test('Expanded feed fixtures share the edition and dedupe path, keep explainers and economic schedules out of alerts',async()=>{
 const {env,get,put,responses,sql}=setup()
 const start=feeds.findIndex(([name])=>name==='Investing.com Indicators')
 env.V10_EXECUTOR='worker'
 await put('v10-state.json',{cursor:start,pending:[]})
 const crypto='Spot Bitcoin ETFs see $200 million in net outflows'
 responses.set(feeds[start][1],()=>new Response(rss(item('US inflation eases to 2.4% in December','https://www.investing.com/news/economic-indicators/us-inflation-123'))))
 responses.set(feeds[start+1][1],()=>new Response(rss(item('Why are banks raising deposit rates?','https://finshots.in/archive/deposit-rates/',iso(base-3*86400000))+item('RBI cuts repo rate by 25 basis points','https://finshots.in/archive/rbi-change/'))))
 responses.set(feeds[start+2][1],()=>new Response(rss(item(crypto,'https://www.coindesk.com/markets/btc-flows')+item('RBI cuts rates by 35 bps','https://example.org/news')+item('Bitcoin jumps 10%','https://www.coindesk.com/sponsored/promo'))))
 responses.set(feeds[start+3][1],()=>new Response(rss(item(crypto+' By Investing.com','https://www.investing.com/news/cryptocurrency-news/bitcoin-etf-123'))))
 for(const u of ['https://www.bls.gov/schedule/news_release/bls.ics','https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics']){
  responses.set(u,()=>new Response(icsSample))
 }
 responses.set(econURL,()=>Response.json([release]))
 const r=await runAuto(env,null,base)
 assert.ok(r.fetches<=12)
 const stories=(await get('edition.json')).stories
 assert.equal(stories.length,3)
 assert.ok(stories.every(s=>/tier=2/.test(s[1])))
 assert.equal(stories.filter(s=>s[2]===crypto).length,1)
 assert.match(stories.find(s=>s[2]===crypto)[4],/Fund flows/)
 assert.equal(r.calendar.thisweek.rows.length,1)
 assert.equal(r.reading.length,2)
 const token='o.'+'c'.repeat(64)
 sql.prepare('INSERT INTO ledger_sessions VALUES (?,?,?,?)').run(await hash('ledger-session-v1:'+token+':'+env.OWNER_PASSWORD),OWNER,0,base/1000+14400)
 const api=async()=>worker.fetch(new Request('https://example.test/api/desk-sources',{headers:{cookie:'__Host-ledger_session='+token}}),env,{})
 const response=await api()
 assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/)
 const data=await response.json()
 assert.equal(data.events[0].forecast,'0.3%');assert.ok(!data.health);assert.equal(data.partial,false)
 responses.set(econURL,()=>new Response('Busy',{status:503}))
 const cached=await runAuto(env,null,base+300000)
 assert.equal(cached.calendar.checked,iso(base))
 const failed=await runAuto(env,null,base+3600000)
 assert.match(failed.calendar.errors[0],/503/)
 const last=await (await api()).json()
 assert.equal(last.partial,true);assert.deepEqual(last.unavailable,["Forex Factory"]);assert.equal(last.asOf,iso(base));assert.equal(last.events.length,2)
})
test('Economic calendar is private and readable by signed-in viewers without exposing worker status',async()=>{
 const {env,put,sql}=setup(),token='v.'+'a'.repeat(64)
 sql.prepare('INSERT INTO ledger_users VALUES (?,?,?,?)').run('reader','reader',1,1)
 sql.prepare('INSERT INTO ledger_sessions VALUES (?,?,?,?)').run(await hash('ledger-session-v1:'+token),'reader',1,base/1000+600)
 await put('v10-status.json',{calendar:{thisweek:{at:iso(base),rows:economicEvents([release],base)}},review:[{private:true}]})
 const endpoint='https://example.test/api/desk-sources'
 assert.equal((await worker.fetch(new Request(endpoint),env,{})).status,401)
 const response=await worker.fetch(new Request(endpoint,{headers:{cookie:'__Host-ledger_session='+token}}),env,{})
 assert.equal(response.status,200)
 const data=await response.json()
 assert.equal(data.events.length,1);assert.ok(!data.review)
})

import {officialSchedule} from '../worker/auto-desk.js'
const icsSample='BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Gross Domestic Produc\r\n t\\, Q3\r\nDTSTART;VALUE=DATE-TIME:20261222T133000Z\r\nEND:VEVENT\r\nEND:VCALENDAR'
test('Government release calendars unfold names and respect time zones, DST and cancellations',()=>{
 const [gdp]=officialSchedule(icsSample,'BEA',base)
 assert.equal(gdp.title,'Gross Domestic Product, Q3')
 assert.equal(gdp.at,'2026-12-22T13:30:00.000Z')
 const local=icsSample.replace(';VALUE=DATE-TIME:20261222T133000Z',';TZID=America/New_York:20261222T083000')
 assert.equal(officialSchedule(local,'BLS',base)[0].at,gdp.at)
 assert.equal(officialSchedule(local.replace('20261222','20260722'),'BLS',Date.parse('2026-07-15T00:00:00Z'))[0].at,'2026-07-22T12:30:00.000Z')
 for(const raw of [local.replace(';TZID=America/New_York',''),icsSample.replace('END:VEVENT','STATUS:CANCELLED\r\nEND:VEVENT'),'<html>Forbidden</html>'])assert.throws(()=>officialSchedule(raw,'BLS',base))
})
test('Undated Investing.com RSS checks only relevant pages and carries the verified time into crypto coverage',async()=>{
 const {env,put,get,responses}=setup()
 const cursor=feeds.findIndex(([name])=>name==='Investing.com Crypto')
 const article='https://www.investing.com/news/cryptocurrency-news/btc-etfs-123'
 const headline='Bitcoin ETFs post $300 million in net inflows'
 const noise=article+'-noise'
 let noiseHits=0
 await put('v10-state.json',{cursor,pending:[]})
 responses.set(feeds[cursor][1],()=>new Response(rss(item(headline,article,'')+item('Bitcoin price today jumps 0.8%',noise,''))))
 responses.set(noise,()=>{noiseHits++;return new Response('')})
 const at=iso(base-600000)
 responses.set(article,()=>new Response('<meta property="article:published_time" content="'+at+'"><meta property="og:title" content="'+headline+'">',{headers:{'Content-Type':'text/html'}}))
 const r=await runAuto(env,null,base)
 assert.equal(r.pageRequests,1);assert.equal(noiseHits,0)
 assert.equal(r.coverage.details['Investing.com Crypto'].needsPageTime,2)
 const [s]=(await get('edition.json')).stories
 assert.equal(s[0],'Markets');assert.match(s[1],/Digital assets/);assert.ok(s[1].includes('published='+(base-600000)))
 assert.match(s[3],/Investors put \$300 million more/)
})
test('Broker stock picks referencing a policy event stay out of news and alerts',()=>{
 assert.equal(editorial('Goldman Sachs names its top copper stock after U.S. announces 15% tariff').removed,true)
 assert.equal(editorial('United States announces 15% tariff on imported copper').main,true)
})
