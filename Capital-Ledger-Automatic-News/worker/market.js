// Direct exchange observations. Never infer a quote, financial figure or
// publication time from news text. An unavailable endpoint leaves old data intact.
import {indiaDay,calendar,localStamp} from './dates.js'
import {publishIntelligence,publishMarketReports,readJSON,reportValid,companyValid} from './core.js'
import {atomic,timedRead} from './storage.js'

const root='https://www.nseindia.in/api/'
export const endpoints={
 indices:root+'allIndices',flows:root+'fiidiiTradeReact',
 equities:'https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv',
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
 const time=stamp(data?.timestamp)
 if(!Number.isFinite(time)||time>now||now-time>7*86400000||!Array.isArray(data?.data))return null
 const day=indiaDay(time)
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
 const report={sessionDate:day,kind,asOf,headline:day+' · NIFTY 50 at '+n[2]+' · '+hh+' IST',
  summary:'NSE reported a '+n[4]+'% change in the NIFTY 50. '+(sectors.length>1?sectors[0][1]+' led the tracked sectors at '+sectors[0][4]+'%. '+sectors.at(-1)[1]+' was weakest at '+sectors.at(-1)[4]+'%.':''),
  metrics,sources:[source('indices')],analysis:[],drivers:[],watch:[],
  limitations:['Exchange snapshot at the stated time. A post-session reading may precede final settlement.']}
 if(sectors.length>=2){
  const up=sectors.filter(x=>x[4]>0).length,down=sectors.filter(x=>x[4]<0).length
  report.analysis.push(['Sector breadth',up+' rose and '+down+' fell among '+sectors.length+' tracked sector indices. The gap between the strongest and weakest was '+(sectors[0][4]-sectors.at(-1)[4]).toFixed(2)+' percentage points.'])
  report.watch.push('Watch whether '+sectors[0][1]+' maintains its lead over '+sectors.at(-1)[1]+'.')
 }
 const v=metrics.find(x=>x[1]==='INDIA VIX')
 if(v)report.analysis.push(['Volatility','India VIX changed '+v[4]+'% while NIFTY 50 changed '+n[4]+'%. VIX measures expected volatility, not price direction.'])
 if(now-time>900000)report.limitations.push('Delayed snapshot. The exchange timestamp is more than 15 minutes old.')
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
  const time=[x.exchdisstime,x.an_dt].map(stamp).find(Number.isFinite),company=String(x.sm_name||x.symbol||'').trim()
  if(!recent(time,now)||!company||!x.desc||!x.attchmntFile)continue
  let u;try{u=new URL(x.attchmntFile)}catch{continue}
  if(u.protocol!=='https:'||u.port||u.username||u.password||!['nsearchives.nseindia.in','archives.nseindia.in','nsearchives.nseindia.com','archives.nseindia.com','www.nseindia.com'].includes(u.hostname))continue
  const title=company+' — '+String(x.desc).trim()
  
  let xml=null
  try{
   const file=new URL(x.xbrlFile||x.xbrl||x.xbrlUrl||u.href)
   if(file.protocol==='https:'&&!file.username&&!file.password&&!file.port&&['nsearchives.nseindia.in','archives.nseindia.in','nsearchives.nseindia.com','archives.nseindia.com'].includes(file.hostname)&&/\.xml$/i.test(file.pathname))xml=file.href
  }catch{}
  const ticker=String(x.symbol||'').trim()
  rows.push({url:u.href,title,time,company,xml,ticker,industry:String(x.industry||'').slice(0,130),feed:true,label:'NSE filing',feedDescription:String(x.attchmntText||'').slice(0,650),feedTimes:[{kind:'NSE disclosure',time}]})
 }
 return rows.sort((a,b)=>b.time-a.time).slice(0,60)
}
async function dataAt(url,isXML=false,budget,depth=0,signal){
 if(!signal)return timedRead(Math.min(9000,(budget.deadline??Infinity)-Date.now()),s=>dataAt(url,isXML,budget,depth,s))
 const res=await fetch(url,{redirect:'manual',headers:{Accept:isXML==='csv'?'text/csv, application/octet-stream':isXML?'application/xml, text/xml':'application/json'},signal})
 if(res.status>=300&&res.status<400){
  await res.body?.cancel()
  const target=new URL(res.headers.get('location')||url,url)
  if(depth>=2||!budget.remaining||target.protocol!=='https:'||target.username||target.password||target.port||!['www.nseindia.com','www.nseindia.in','nsearchives.nseindia.com','nsearchives.nseindia.in','archives.nseindia.com','archives.nseindia.in'].includes(target.hostname))throw Error('Redirect refused')
  budget.remaining--
  return dataAt(target.href,isXML,budget,depth+1,signal)
 }
 if(!res.ok){await res.body?.cancel();throw Error('HTTP '+res.status)}
 if(!(isXML==='csv'?/csv|octet-stream/i:isXML?/xml/i:/json/i).test(res.headers.get('content-type')||'')){await res.body?.cancel();throw Error(isXML?'Expected XML':'Expected JSON')}
 const rd=res.body.getReader(),dec=new TextDecoder()
 let text='',n=0
 try{while(true){
  const {done,value}=await rd.read();if(done)break
  n+=value.length;if(n>3500000)throw Error('Response too large')
  text+=dec.decode(value,{stream:true})
 }}finally{await rd.cancel().catch(()=>{})}
 text+=dec.decode();return isXML?text:JSON.parse(text)
}
// Both files are official. Never assign an intraday time to a calendar-date close.
function csvLine(line){
 const cols=[]
 let cell='',quoted=false
 for(let i=0;i<line.length;i++){
  if(line[i]==='"'){
   if(quoted&&line[i+1]==='"'){cell+='"';i++}else quoted=!quoted
  }else if(line[i]===','&&!quoted){cols.push(cell.trim());cell=''}
  else cell+=line[i]
 }
 if(quoted)throw Error('Invalid CSV record')
 cols.push(cell.trim())
 return cols
}
export function closePrices(members,prices,day){
 const lines=members.trim().split(/\r?\n/),sessions=prices.trim().split(/\r?\n/)
 const volumeIndex=csvLine(sessions[0]).indexOf('TTL_TRD_QNTY')
 if(csvLine(lines.shift()).join()!=='Company Name,Industry,Symbol,Series,ISIN Code'||
    csvLine(sessions.shift()).slice(0,9).join()!=='SYMBOL,SERIES,DATE1,PREV_CLOSE,OPEN_PRICE,HIGH_PRICE,LOW_PRICE,LAST_PRICE,CLOSE_PRICE')throw Error('Invalid CSV headers')
 const allowed=new Map()
 for(const line of lines){
  const [company,sector,ticker,series]=csvLine(line)
  if(company&&series==='EQ'&&ticker)allowed.set(ticker,{company,sector,ticker})
 }
 if(allowed.size!==50)throw Error('Invalid CSV membership')
 const result=new Map()
 for(const line of sessions){
  const cells=line.split(',').map(x=>x.trim()),[ticker,series,date]=cells
  if(series!=='EQ'||!allowed.has(ticker))continue
  const price=number(cells[8]),prior=number(cells[3])
  if(calendar(date)!==day||!(price>0)||!(prior>0)||result.has(ticker))throw Error('Invalid CSV prices')
  result.set(ticker,{...allowed.get(ticker),price,volume:volumeIndex>=0&&number(cells[volumeIndex])>0?number(cells[volumeIndex]):null,change:(price/prior-1)*100,asOf:day,dayOnly:true})
 }
 if(result.size!==50)throw Error('Incomplete CSV prices')
 return [...result.values()]
}
async function fetchCloses(now,budget){
 const index=await dataAt(endpoints.indices,false,budget)
 const time=stamp(index?.timestamp)
 if(!Number.isFinite(time)||time>now||now-time>7*86400000||normal(time+19800000).slice(11,16)<'15:30')throw Error('No current closing session')
 const day=indiaDay(time),url='https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_'+day.split('-').reverse().join('')+'.csv'
 if(budget.remaining<2)throw Error('Budget deferred')
 budget.remaining-=2
 const [members,prices]=await Promise.all([dataAt(endpoints.equities,'csv',budget),dataAt(url,'csv',budget)])
 const rows=closePrices(members,prices,day),known=new Set(rows.map(r=>r.ticker))
 const lines=prices.trim().split(/\r?\n/),vi=csvLine(lines.shift()).indexOf('TTL_TRD_QNTY')
 for(const line of lines){
  const c=line.split(',').map(x=>x.trim()),[ticker,series,date]=c
  if(series!=='EQ'||!ticker||known.has(ticker)||calendar(date)!==day)continue
  const price=number(c[8]),prior=number(c[3]),volume=number(c[vi])
  if(!(price>0&&prior>0))continue
  rows.push({ticker,company:ticker,price,volume,change:(price/prior-1)*100,asOf:day,dayOnly:true})
  known.add(ticker)
 }
 const indices=Object.fromEntries((index.data||[]).map(x=>[x.index||x.indexSymbol,number(x.percentChange)]).filter(([k,v])=>k?.startsWith('NIFTY ')&&Number.isFinite(v)))
 if(rows.length<=50)throw Error('Incomplete CSV equity coverage')
 return {indices,source:{url,label:'NSE daily closing prices · '+day},membership:endpoints.equities,rows}
}
export async function collectMarket(env,now,budget,found,kinds=Object.keys(endpoints)){
 const status={}
 for(const [kind,url] of Object.entries(endpoints).filter(([kind])=>kinds.includes(kind))){
  if(budget.remaining<1){status[kind]='Budget deferred';continue}
  budget.remaining--
  try{
   const data=kind==='equities'?await fetchCloses(now,budget):await dataAt(url,false,budget)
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
    const rows=data.rows
    if(!rows.length)throw Error('No current quotes')
    await atomic(env,async tx=>{
     const prev=await readJSON(tx,'nse-companies-v94.json',null)
     if(prev&&rows[0].asOf<prev.rows[0].asOf)throw Error('No current quotes')
     const old=new Map((prev?.rows||[]).map(r=>[r.ticker,r]))
     for(const r of rows){
      const prior=old.get(r.ticker)
      if(!prior)continue
      const base=prior.asOf===r.asOf?prior.previousVolume:prior.volume
      if(base>0)r.previousVolume=base
     }
     if(JSON.stringify(prev?.rows)!==JSON.stringify(rows)){
      if(prev)await tx.BUCKET.put('v10-history/equities/'+crypto.randomUUID(),JSON.stringify(prev))
      await tx.BUCKET.put('nse-companies-v94.json',JSON.stringify(data))
     }
    })
    status.equities=rows.length;status.sessionDate=rows[0].asOf
   }
  }catch(e){
   if(kind==='equities'&&e.message==='No current closing session'){
    const old=await readJSON(env,'nse-companies-v94.json',null)
    const day=old?.rows?.[0]?.asOf
    if(day&&calendar(day)===day&&day<indiaDay(now)&&day>=indiaDay(now-7*86400000)&&
       old.rows.length>=50&&old.rows.every(r=>r.asOf===day&&r.price>0&&Number.isFinite(r.change))&&
       old.source?.url==='https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_'+day.split('-').reverse().join('')+'.csv'){
     status.previousClose={asOf:day,count:old.rows.length,source:old.source.url}
    }
   }
   status[kind]=/^(?:HTTP \d+|Invalid CSV|Incomplete CSV|Budget deferred|No current|No dated|Response too|Expected JSON|Redirect refused)/.test(e.message)?e.message:e.name==='TimeoutError'?'Timed out':e.name==='SyntaxError'?'Malformed JSON':'Network, schema or storage failure'}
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
   const xml=await dataAt(filing.xml,true,budget)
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
