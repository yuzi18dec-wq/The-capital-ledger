// Direct exchange observations. Never infer a quote, financial figure or
// publication time from news text. An unavailable endpoint leaves old data intact.
import {indiaDay,calendar,localStamp} from './dates.js'
import {publishIntelligence,publishMarketReports,readJSON,reportValid,companyValid} from './core.js'
import {atomic} from './storage.js'

const root='https://www.nseindia.com/api/'
export const endpoints={
 indices:root+'allIndices',flows:root+'fiidiiTradeReact',
 equities:root+'equity-stockIndices?index=NIFTY%2050',
 filings:root+'corporate-announcements?index=equities'
}
const number=v=>typeof v==='number'?Number.isFinite(v)?v:null:
 typeof v==='string'&&/^[+-]?(?:\d+|\d{1,3}(?:,\d{2,3})+)(?:\.\d+)?$/.test(v.trim())?Number(v.replaceAll(',','')):null
function stamp(t){
 if(typeof t!=='string')return NaN
 return /(?:Z|[+-]\d\d:?\d\d)$/.test(t)?Date.parse(t):localStamp(t)
}
const source=k=>({url:endpoints[k],label:'NSE India · '+k})
const normal=t=>new Date(t).toISOString()
const recent=(t,now)=>Number.isFinite(t)&&t<=now&&now-t<86400000
export function indexReport(data,now){
 const time=stamp(data?.timestamp),day=indiaDay(now)
 if(!recent(time,now)||indiaDay(time)!==day||!Array.isArray(data?.data))return null
 const asOf=normal(time),hh=normal(time+19800000).slice(11,16)
 const kind=hh<'09:15'?'pre':hh<'15:30'?'intraday':'close'
 const metrics=[]
 const wanted=['NIFTY 50','NIFTY BANK','NIFTY IT','NIFTY AUTO','NIFTY PHARMA','NIFTY FMCG','NIFTY METAL','NIFTY REALTY','INDIA VIX']
 for(const name of wanted){
  const row=data.data.find(x=>(x.index||x.indexSymbol)?.toUpperCase()===name)
  const value=number(row?.last),pct=number(row?.percentChange)
  if(!row||value===null||value<=0||pct===null||Math.abs(pct)>100)continue
  metrics.push([name==='INDIA VIX'?'Rates & volatility':name==='NIFTY 50'?'Indian indices':'Sector performance',name,value,'points',pct,asOf,0,'Exchange snapshot'])
 }
 if(metrics[0]?.[1]!=='NIFTY 50')return null
 const n=metrics[0],sectors=metrics.filter(x=>x[0]==='Sector performance').sort((a,b)=>b[4]-a[4])
 const report={sessionDate:day,kind,asOf,headline:'NIFTY 50 at '+n[2]+' · '+hh+' IST',
  summary:'NSE reported a '+n[4]+'% change in the NIFTY 50. '+(sectors.length>1?sectors[0][1]+' led the tracked sectors at '+sectors[0][4]+'%. '+sectors.at(-1)[1]+' was weakest at '+sectors.at(-1)[4]+'%.':''),
  metrics,sources:[source('indices')],analysis:[],drivers:[],watch:[],
  limitations:['Exchange snapshot at the stated time. A post-session reading may precede final settlement.']}
 return reportValid(report)?report:null
}
export function flowPair(rows,now){
 if(!Array.isArray(rows))return null
 const byDay=new Map()
 for(const r of rows){
  const day=calendar(r.date),v=number(r.netValue)
  const k=/^DII$/i.test(r.category?.trim())?'dii':/^FII(?:\s*\/\s*FPI)?$/i.test(r.category?.trim())?'fii':''
  if(!day||!k||v===null||day>indiaDay(now)||Date.parse(indiaDay(now))-Date.parse(day)>7*86400000)continue
  const row=byDay.get(day)||{date:day,source:source('flows')}
  if(k in row&&row[k]!==v)return null
  row[k]=v;byDay.set(day,row)
 }
 return [...byDay.values()].filter(x=>'fii'in x&&'dii'in x).sort((a,b)=>b.date.localeCompare(a.date))[0]||null
}
export function quotes(data,now){
 if(!Array.isArray(data?.data))return []
 const rows=[]
 for(const r of data.data){
  const t=stamp(r.lastUpdateTime||data.timestamp),price=number(r.lastPrice),change=number(r.pChange)
  if(!recent(t,now)||indiaDay(t)!==indiaDay(now)||!r.symbol||!/^[A-Z0-9&._-]{1,30}$/.test(r.symbol)||price===null||price<=0||change===null||Math.abs(change)>100)continue
  rows.push({ticker:r.symbol,company:String(r.meta?.companyName||r.symbol).slice(0,140),price,change,asOf:normal(t),sector:String(r.meta?.industry||'').slice(0,80)})
 }
 return rows.slice(0,60)
}
export function filings(data,now){
 if(!Array.isArray(data))return []
 const rows=[]
 for(const x of data){
  const time=stamp(x.an_dt||x.exchdisstime),company=String(x.sm_name||x.symbol||'').trim()
  if(!recent(time,now)||!company||!x.desc||!x.attchmntFile)continue
  let u;try{u=new URL(x.attchmntFile)}catch{continue}
  if(u.protocol!=='https:'||u.port||u.username||u.password||!['nsearchives.nseindia.com','archives.nseindia.com','www.nseindia.com'].includes(u.hostname))continue
  const title=company+' — '+String(x.desc).trim()
  if(!/financial results|acquisition|dividend|buyback|merger|credit rating|order win|default|insolvency|resignation|stock split|capital raising|bonus issue/i.test(title))continue
  let xml=null
  try{
   const file=new URL(x.xbrlFile||x.xbrl||x.xbrlUrl||u.href)
   if(file.protocol==='https:'&&!file.username&&!file.password&&!file.port&&['nsearchives.nseindia.com','archives.nseindia.com'].includes(file.hostname)&&/\.xml$/i.test(file.pathname))xml=file.href
  }catch{}
  const ticker=String(x.symbol||'').trim()
  rows.push({url:u.href,title,time,company,xml,ticker,industry:String(x.industry||'').slice(0,130),feed:true,label:'NSE filing',feedDescription:String(x.attchmntText||'').slice(0,650),feedTimes:[{kind:'NSE disclosure',time}]})
 }
 return rows.sort((a,b)=>b.time-a.time).slice(0,60)
}
async function dataAt(url,isXML=false){
 const res=await fetch(url,{redirect:'error',headers:{Accept:isXML?'application/xml, text/xml':'application/json'},signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 if(!(isXML?/xml/i:/json/i).test(res.headers.get('content-type')||''))throw Error('Expected JSON')
 const rd=res.body.getReader(),dec=new TextDecoder()
 let text='',n=0
 try{while(true){
  const {done,value}=await rd.read();if(done)break
  n+=value.length;if(n>3500000)throw Error('Response too large')
  text+=dec.decode(value,{stream:true})
 }}finally{await rd.cancel().catch(()=>{})}
 text+=dec.decode();return isXML?text:JSON.parse(text)
}
export async function collectMarket(env,now,budget,found,kinds=Object.keys(endpoints)){
 const status={}
 for(const [kind,url] of Object.entries(endpoints).filter(([kind])=>kinds.includes(kind))){
  if(budget.remaining<1){status[kind]='Budget deferred';continue}
  budget.remaining--
  try{
   const data=await dataAt(url)
   if(kind==='filings'){
    const rows=filings(data,now);found.push(...rows);status[kind]=rows.length
    try{status.results=await collectResults(env,rows,budget)}catch{status.results='Import failed'}
   }else if(kind==='flows'){
    const f=flowPair(data,now)
    if(!f)throw Error('No dated pair')
    await publishIntelligence(env,{flows:[f]});status.flows=f.date
   }else if(kind==='indices'){
    const r=indexReport(data,now)
    if(!r)throw Error('No current index snapshot')
    await publishMarketReports(env,[r]);status.indices=r.asOf
   }else{
    const rows=quotes(data,now)
    if(!rows.length)throw Error('No current quotes')
    await atomic(env,async tx=>{
     const prev=await readJSON(tx,'nse-companies-v94.json',null)
     if(!prev||rows[0].asOf>=prev.rows[0].asOf)await tx.BUCKET.put('nse-companies-v94.json',JSON.stringify({source:source('equities'),rows}))
    })
    status.equities=rows.length
   }
  }catch(e){status[kind]=/^(?:HTTP \d+|No current|No dated|Response too|Expected JSON)/.test(e.message)?e.message:'Unavailable or invalid data'}
 }
 return status
}

// A deliberately narrow subset of structured filings. No PDF or prose guessing.
// Accept only an unsegmented, single-issuer quarterly INR period with a
// declared scope, matching ticker, and explicit revenue and profit facts.
export function financialRecord(xml,filing){
 if(typeof xml!=='string'||/<!DOCTYPE|<!ENTITY|<!\[CDATA\[/i.test(xml))return null
 const body=xml.replace(/<!--[\s\S]*?-->/g,'')
 if(!/<(?:\w+:)?xbrl\b/i.test(body))return null
 const attr=(s,name)=>s.match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*["\']([^"\']+)["\']'))?.[1]
 const tags=name=>[...body.matchAll(new RegExp('<((?:[\\w.-]+:)?'+name+')\\b([^>]{0,500})>([^<>]+)</\\1\\s*>','g'))]
 const unique=name=>{
  const values=new Set(tags(name).map(m=>m[3].trim()))
  return values.size===1?[...values][0]:null
 }
 if(!filing.ticker||unique('Symbol')!==filing.ticker)return null
 const scope=unique('NatureOfReportStandaloneConsolidated')
 if(!/^(Standalone|Consolidated)$/i.test(scope||''))return null
 const periodEnd=calendar(unique('DateOfEndOfReportingPeriod')),date=indiaDay(filing.time)
 if(!periodEnd||periodEnd>date||Date.parse(date)-Date.parse(periodEnd)>180*86400000)return null
 const money=new Set()
 for(const m of body.matchAll(/<((?:[\w.-]+:)?unit)\b([^>]+)>\s*<(?:[\w.-]+:)?measure>\s*iso4217:INR\s*<\/(?:[\w.-]+:)?measure>\s*<\/\1>/g)){
  const id=attr(m[2],'id');if(id)money.add(id)
 }
 const contexts=[]
 for(const m of body.matchAll(/<((?:[\w.-]+:)?context)\b([^>]+)>([\s\S]*?)<\/\1>/g)){
  const id=attr(m[2],'id'),raw=m[3]
  const from=calendar(raw.match(/:?(?:startDate)>\s*([\d-]+)/)?.[1])
  const until=calendar(raw.match(/:?(?:endDate)>\s*([\d-]+)/)?.[1])
  if(!id||!from||until!==periodEnd||/segment|scenario|member/i.test(raw))continue
  const days=(Date.parse(until)-Date.parse(from))/86400000+1
  if(days>=89&&days<=92)contexts.push(id)
 }
 if(contexts.length!==1)return null
 const metrics=[]
 for(const [tag,label] of [['RevenueFromOperations','Revenue from operations'],['ProfitLossForPeriod','Profit or loss for period']]){
  const rows=tags(tag).filter(m=>attr(m[2],'contextRef')===contexts[0])
  if(rows.length!==1||!money.has(attr(rows[0][2],'unitRef'))||/scale\s*=|nil\s*=/.test(rows[0][2]))return null
  const amount=number(rows[0][3])
  if(amount===null)return null
  metrics.push([label,'₹ crore',amount/10000000,null,null])
 }
 return {ticker:filing.ticker,name:filing.company,aliases:[],sector:filing.industry||'Unspecified',
  date,periodEnd,scope,period:'Quarter ended '+periodEnd,metrics,
  source:{url:filing.xml,label:'NSE financial results · XBRL'},
  analysis:'Quarterly INR values converted to crore. No prior periods inferred.',
  watch:'Review the notes, exceptional items and audit opinion in the full filing.'}
}
async function collectResults(env,rows,budget){
 const inputs=rows.filter(x=>x.xml&&x.ticker&&/financial results/i.test(x.title))
 if(!inputs.length)return {linked:0,checked:0,stored:0}
 const out={linked:inputs.length,checked:0,stored:0,failed:0}
 const known=new Set((await readJSON(env,'company-intelligence-v1.json',{})).companies?.map(c=>c.source?.url)||[])
 const records=[]
 for(const filing of inputs){
  if(known.has(filing.xml))continue
  if(budget.remaining<1||out.checked>=3)break
  budget.remaining--;out.checked++
  try{
   const xml=await dataAt(filing.xml,true)
   const record=financialRecord(xml,filing)
   if(!record||!companyValid(record))throw Error('Unsupported filing')
   records.push(record);known.add(filing.xml)
  }catch{out.failed++}
 }
 if(records.length)out.stored=await atomic(env,async tx=>{
  const seen=new Set((await readJSON(tx,'company-intelligence-v1.json',{})).companies?.map(c=>c.ticker+'|'+c.periodEnd)||[])
  const fresh=records.filter(x=>{
   const key=x.ticker+'|'+x.periodEnd
   if(seen.has(key))return false
   seen.add(key);return true
  })
  if(fresh.length)await publishIntelligence(tx,{companies:fresh})
  return fresh.length
 })
 return out
}
