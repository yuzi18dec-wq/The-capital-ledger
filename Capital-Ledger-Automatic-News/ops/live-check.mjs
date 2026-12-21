// Public GETs only. Does not read any secrets or write to D1.
import {feeds,feedItems} from '../worker/auto-desk.js'
import {endpoints} from '../worker/market.js'
const now=Date.now()
async function check(label,src,kind){
 const evidence={at:new Date().toISOString(),label,chain:[]}
 try{
  let u=new URL(src)
  for(let i=0;i<4;i++){
   const dom=u.hostname
   if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)(nseindia\.(com|in)|bseindia\.com|sebi\.gov\.in|rbi\.org\.in|financialexpress\.com|moneycontrol\.com)$/.test(dom))throw Error('Unapproved redirect')
   const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(10000)})
   evidence.chain.push({host:dom,path:u.pathname,status:r.status,type:r.headers.get('content-type')})
   if(r.status>=300&&r.status<400&&r.headers.has('location')){
    await r.body?.cancel();u=new URL(r.headers.get('location'),u);continue
   }
   if(!r.ok){await r.body?.cancel();throw Error('HTTP failure')}
   const reader=r.body.getReader(),chunks=[]
   let n=0
   try{
    while(true){
     const {value,done}=await reader.read()
     if(done)break
     n+=value.length
     if(n>4e6)throw Error('Size limit')
     chunks.push(value)
     if(kind==='pdf'||kind==='xbrl'&&n>=4096)break
    }
   }finally{await reader.cancel()}
   const text=Buffer.concat(chunks).toString('utf8')
   if(kind==='members'){if(!text.trim().startsWith('Company Name,Industry,Symbol,Series,ISIN Code'))throw Error('Missing membership header')}else if(kind==='rss'){
    if(!/<(?:rss|feed)\b/i.test(text))throw Error('Not RSS')
    const stats={}
    const rows=feedItems(text,label,now,stats)
    evidence.stats=stats;evidence.recentRows=rows.length
    if(!stats.rawItems)throw Error('Empty feed')
    const built=text.match(/<lastBuildDate>([^<>]+)</i)?.[1]
    if(built&&Date.parse(built)<now-7*864e5)throw Error('Stale build date')
   }else if(kind==='json'){
    const data=JSON.parse(text)
    evidence.rows=(Array.isArray(data)?data:data?.data)?.length
    if(!evidence.rows)throw Error('No rows')
   }else if(kind==='pdf'&&!text.startsWith('%PDF-'))throw Error('Missing PDF signature')
   else if(kind==='xbrl'&&!/<(?:[\w.-]+:)?xbrl\b/i.test(text))throw Error('Missing XBRL root')
   evidence.formatChecked=true;return
  }
  throw Error('Redirect limit')
 }catch(e){
  evidence.error=e.name==='Error'?e.message:e.name
  process.exitCode=1
 }finally{console.log(JSON.stringify(evidence))}
}
for(const [name,url] of feeds.filter(([n])=>/^(NSE|BSE|RBI|SEBI|Financial Express|Moneycontrol)/.test(n)))await check(name,url,'rss')
for(const [k,v] of Object.entries(endpoints))await check(k,v,k==='equities'?'members':'json')
await check('NSE PDF','https://nsearchives.nseindia.in/corporate/SMSLIFE_20122026164700_Closure_of_Trading_Window.pdf','pdf')
await check('NSE XBRL','https://nsearchives.nseindia.in/corporate/xbrl/CLOSURE_TRADING_WINDOW_2592_WebXMLFile_20261220_152113612.xml','xbrl')
await check('BSE PDF','https://www.bseindia.com/xml-data/corpfiling/AttachLive/ab8292cc-a3ff-4df6-ab32-2931f454956d.pdf','pdf')
