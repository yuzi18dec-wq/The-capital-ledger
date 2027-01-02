import {editorial,checkedBrief,financial,sector,alias,directory,offTopic} from './brief.js'
import {LedgerEvents} from './events.js'
import {calendar,localStamp,indianAuthority,officialFields} from './dates.js';
import {collectMarket} from './market.js';
// Source-only independent desk. No AI calls. Keep the existing core, auth, storage and cron.
import {atomic,timedRead} from './storage.js';
import {stageEdition,sendPush,read,readJSON,archiveRead,valid,meta} from './core.js';
const PRIMARY=['nseindia.com','nseindia.in','bseindia.com','sebi.gov.in','rbi.org.in','federalreserve.gov','pib.gov.in','mospi.gov.in','sec.gov','treasury.gov','bls.gov','bea.gov','nsdl.co.in','icra.in','careratings.com','crisilratings.com','indiaratings.co.in','cci.gov.in','ibbi.gov.in','nclt.gov.in','mca.gov.in','dgft.gov.in','finmin.gov.in','adanienterprises.com','adani.com','ecb.europa.eu','imf.org','worldbank.org','bankofengland.co.uk','eia.gov'];
const NEWS=['decrypt.co','investing.com','finshots.in','coindesk.com','aljazeera.com','france24.com','theguardian.com','indiatoday.in','indianexpress.com','livemint.com','economictimes.indiatimes.com','business-standard.com','reuters.com','apnews.com','moneycontrol.com','cnbctv18.com','ndtvprofit.com','thehindubusinessline.com','financialexpress.com','ft.com','bloomberg.com','cnbc.com','wsj.com','bbc.com','bbc.co.uk','bbci.co.uk','asia.nikkei.com'];
const FEEDS=[['NSE announcements','https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml'],['NSE financial results','https://nsearchives.nseindia.com/content/RSS/Financial_Results.xml'],['SEBI','https://www.sebi.gov.in/sebirss.xml'],['RBI press releases','https://rbi.org.in/pressreleases_rss.xml'],['RBI notifications','https://rbi.org.in/notifications_rss.xml'],['Federal Reserve','https://www.federalreserve.gov/feeds/press_all.xml'],['SEC','https://www.sec.gov/news/pressreleases.rss'],['ECB','https://www.ecb.europa.eu/rss/press.html']];
const NEWS_FEEDS=[['Business Standard companies','https://www.business-standard.com/rss/companies-101.rss'],['ET industry','https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms'],['Economic Times','https://economictimes.indiatimes.com/rssfeedstopstories.cms'],['ET Markets','https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms'],['Mint','https://www.livemint.com/rss/news'],['Mint Markets','https://www.livemint.com/rss/markets'],['Moneycontrol','https://www.moneycontrol.com/rss/business.xml'],['CNBC','https://www.cnbc.com/id/10001147/device/rss/rss.html'],['BBC Business','https://feeds.bbci.co.uk/news/business/rss.xml'],['ET Economy','https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms'],['Mint Companies','https://www.livemint.com/rss/companies'],['CNBC World','https://www.cnbc.com/id/100727362/device/rss/rss.html'],['Financial Express','https://www.financialexpress.com/feed/'],['Business Standard','https://www.business-standard.com/rss/home_page_top_stories.rss']];
const GROUPS=[['economictimes.indiatimes.com','livemint.com','business-standard.com','moneycontrol.com','thehindubusinessline.com'],['reuters.com','apnews.com','bbc.com','aljazeera.com','france24.com','theguardian.com','cnbc.com','asia.nikkei.com'],['indianexpress.com','cnbctv18.com','ndtvprofit.com','financialexpress.com','moneycontrol.com','business-standard.com']];
const QUERIES=['India NSE BSE corporate announcements material acquisition order capex funding earnings credit rating','India IPO SEBI DRHP RHP observations offer allotment listing','India RBI SEBI cabinet trade fiscal policy regulation government','India companies corporate earnings debt refinancing ratings governance exchange filings','Global Federal Reserve ECB US Treasury trade policy sanctions central bank economic releases','India financial regulation SEBI RBI NSE BSE prominent corporate announcement'];
const clean=x=>String(x??'').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,v)=>{const n=v[0].toLowerCase()==='x'?parseInt(v.slice(1),16):Number(v);return n>0&&n<=1114111?String.fromCodePoint(n):''}).replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '})[m]).replace(/\s+/g,' ').trim();
const norm=x=>clean(x).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function domain(s,ds){try{const h=new URL(s).hostname;return ds.find(d=>h===d||h.endsWith('.'+d))||''}catch{return ''}}
function url(s){try{let u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.port||!domain(s,[...PRIMARY,...NEWS]))return '';u.hash='';for(let k of [...u.searchParams.keys()])if(/^utm_|^fbclid$/i.test(k))u.searchParams.delete(k);return u.href}catch{return ''}}
const ist=t=>new Date(t+19800000).toISOString().slice(0,10);
const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const dateTag=d=>fmt.format(new Date(d+'T12:00:00Z'))
export function pubTime(s){s=clean(s);
 if(/^\d{4}-\d\d-\d\d[T ]/.test(s)&&!calendar(s.slice(0,10)))return NaN;
 if(/\bIST$/i.test(s)&&Number.isFinite(localStamp(s)))return localStamp(s);if(/^(?:\d{10}|\d{13})$/.test(s))return Number(s)*(s.length===10?1000:1);
 s=s.replace(/\s*\([^)]*\)$/,'').replace(/\bIST$/i,'+0530').replace(/(\d) (GMT|UTC)$/i,'$1 +0000');
 if(!s||! /\d{1,2}:\d{2}/.test(s)||!/(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC|IST)(?:\s*\([^)]*\))?$/i.test(s))return NaN;return Date.parse(s.replace(/\bIST$/i,'+0530'))}
const HOUR=3600000, RECOVERY=24*HOUR;
const highRisk=a=>a.risk||/\b(?:is believed to|is looking to|is in discussions|weighs|is exploring|might be|is said to|may reportedly|likely to|reportedly|is expected to)\b/i.test(a.title)||/\b(?:may|might|could|likely to|in talks to|said to|is considering|plans? reportedly|set to)\s+(?:be\s+)?(?:invest|acquire|merge|buy|raise|cut|increase|sell|launch|sign|take|approve|announce|impose|win|lay off|halt|exit|expand)\b/i.test([a.originalTitle,a.title].join(' '))||[a.originalTitle,a.title,a.description,a.feedDescription,a.body?.slice(0,600)].some(t=>/\b(?:anonymous|unnamed sources?|unconfirmed|alleg(?:ed|es|ations?)|reportedly|rumou?rs?|sources? (?:say|said|familiar|told)|people (?:familiar|with knowledge)|according to sources|mulls|may be considering|could (?:buy|sell|acquire|merge|launch|raise|take over)|denies|claims? that|according to people|insiders say|speculation|report suggests)\b/i.test(t||''));
const dated=a=>!!a.dateOnly&&indianAuthority(domain(a.url,PRIMARY))&&!!calendar(a.releaseDay);
const current=(a,now)=>dated(a)?a.releaseDay===ist(now):recent(a.time,now);
const recent=(t,now)=>Number.isFinite(t)&&t<=now&&t>now-RECOVERY;
function xml(s,k){return clean(s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+k+'>','i'))?.[1]||'')}
export function feedItems(raw,label,now,stats={}){
 const entries=[...raw.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)];
 Object.assign(stats,{rawItems:entries.length,invalidItems:0,outsideRecovery:0,dateOnly:0,conflicts:0});
 const rows=[];
 for(const [,tag,b] of entries){
  const links=[...b.matchAll(/<link\b[^>]*>/gi)].map(x=>attributes(x[0]));
  const attachments=label==='NSE announcements'?[...new Set(b.match(/https:\/\/nsearchives\.nseindia\.(?:in|com)\/corporate\/[\w./%()-]+\.(?:pdf|xml|zip)(?=[\s<>"'\]]|$)/gi)||[])]:[]
  let rawLink=xml(b,'link')||links.find(x=>x.href&&(!x.rel||x.rel==='alternate'))?.href||xml(b,'guid')
  if(attachments.length===1&&(!url(rawLink)||directory(rawLink)))rawLink=attachments[0]
  const listing=(!rawLink||directory(rawLink))&&label==='NSE announcements'
  const link=listing?'https://www.nseindia.in/companies-listing/corporate-filings-announcements':url(rawLink)
  if(listing)stats.listingOnly=(stats.listingOnly||0)+1
  let title=xml(b,'title')
  const description=xml(b,'description')||xml(b,'summary')
  if(title&&exchange(host(link))&&description){
   const subject=description.split(/\|SUBJECT:\s*/i).at(-1).trim()
   if(subject&&subject!==title)title+=' — '+subject.slice(0,350)
  }
  if(!title||!link){stats.invalidItems++;const reason=!title?'missingTitle':!rawLink?'missingLink':'invalidLink';stats[reason]=(stats[reason]||0)+1;continue;}
  const own=indianAuthority(domain(link,PRIMARY))
  const local=own||['finshots.in','indiatoday.in','indianexpress.com','livemint.com','economictimes.indiatimes.com','business-standard.com','moneycontrol.com','financialexpress.com'].includes(host(link))
  const fields=['pubDate','dc:date','published','dcterms:issued','dc:issued','publicationDate','datePublished','dcterms:created','publishedDate'].map(k=>({kind:k,raw:xml(b,k)})).filter(x=>x.raw)
  const feedDays=own?[...new Set(fields.map(x=>calendar(x.raw)).filter(Boolean))]:[]
  const stamps=fields.map(x=>{const time=pubTime(x.raw);return {...x,time:Number.isFinite(time)||!local?time:localStamp(x.raw)}}).filter(x=>Number.isFinite(x.time));
  const times=stamps.map(x=>x.time);
  const conflict=times.length>1&&Math.max(...times)-Math.min(...times)>300000||feedDays.length>1||times.length>0&&feedDays.some(d=>d!==ist(Math.min(...times)));
  const time=times.length&&!conflict?Math.min(...times):null;
  if(time!==null&&time<=now-(label==='Finshots'?7*24*HOUR:RECOVERY)){stats.outsideRecovery++;continue;}
  if(conflict)stats.conflicts++
  else if(time===null&&feedDays.length===1)stats.dateOnly++
  rows.push({title,listing,url:link,time,modified:pubTime(xml(b,"updated")||xml(b,"dateModified")||""),feedDays,feedTimes:stamps,feedConflict:conflict,label,feed:true,feedDescription:description.slice(0,1500),feedAuthor:xml(b,'dc:creator')||xml(b,'name')});
 }
 return rows;
}
const words=x=>new Set(norm(x).split(' ').filter(w=>w.length>2&&!['the','and','for','from','with','india','limited','ltd','crore','update','company','announces','announced','announces'].includes(w)));
function similarity(a,b){let x=words(a),y=words(b),n=[...x].filter(w=>y.has(w)).length;return n/Math.max(x.size,y.size,1)}
const nums=x=>(String(x).match(/\d[\d,]*(?:\.\d+)?/g)||[]).map(s=>s.replace(/,/g,'')).sort().join(',');
const dateOf=s=>s[1]?.match(/\b\d{1,2} [a-z]{3} 20\d\d\b/i)?.[0]?.toLowerCase().replace(/^0/,'')
function overlap(t,u){
 const set=v=>words(v.split(' | ')[0].replace(/ - (?:The Economic Times|Reuters|WSJ|Mint)$/i,''))
 const x=set(t),y=set(u),common=[...x].filter(w=>y.has(w)).length
 return common/Math.max(1,Math.max(x.size,y.size))
}
function revision(t){return /\b(?:corrects?|correction|revised|withdraws?|revokes?|denies|cancels?|reverses?|clarifies?|amends?|retracts?|updated?)\b/i.test(t)}
const RULES=[
 ['Companies','Filings & governance',/ — (?:announcement under regulation [\d ()-]+ )?\b(?:credit rating|insolvency|merger|acquisition|resignation|order win|stock split|bonus issue|capital raising|financial results|dividend|buyback)\b$/i,'Review the exchange attachment for the board decision, applicable period and effective date.'],
 ['Economy','Regulation',/\b(?:amendment directions?|repeal directions?|advertisement code|framework for electronic gold receipts|branch authorisation|revised guidelines|swap facility for FCNR|monetary policy committee meeting|minutes of the monetary policy committee)\b/i,'Check the entities covered, commencement date and transition deadlines before assessing costs.'],
 ['Economy','Debt desk',/\b(?:auction of (?:state government securities|.{0,45}treasury bills)|underwriting auction|government stock.{0,20}auction results)\b/i,'Compare auction size, cut-off yield and accepted bids with prior issuance.'],
 ['Companies','Filings & governance',/\b(?:cyber fraud|bank fraud|data breach|fraud (?:case|reported|detected)|theft of aircraft components|defaulted on|regulatory fine|financial irregularities)\b/i,'Separate the amount reported from the eventual loss after insurance and recoveries.'],
 ['Companies','Earnings & guidance',/\b(?:reports?|posts?|records?)\b.{0,60}\b(?:profits|losses|revenues|quarterly financial results)\b|\b(?:audited|unaudited|quarterly) financial results\b/i,'Compare earnings, operating cash flow and margins with the previous period.'],
 ['Economy','Policy & real economy',/\b(?:disinvestment|privatisation|foodgrain output|tax collections)\b.{0,60}\b(?:hits?|rises?|falls?|loss|high|declines?|grows?)\b/i,'Check the period, fiscal exposure and changes in supply.'],
 ['Companies','Workforce',/\b(?:lays? off|laid off|layoffs|cuts? \d[\d,]* jobs|hiring freeze|pause on hiring)\b/i,'Monitor staffing costs and management guidance.'],
 ['Markets','Index changes',/\b(?:joins?|added to|removed from|inclusion in)\b.{0,50}\b(?:ftse|msci|nifty|sensex|nasdaq)\b/i,'Check the effective date and potential index flows.'],
 ['Economy','Regulation',/\b(?:imposes?|notifies|extends?|removes?)\b.{0,55}\b(?:anti-dumping duty|import duties|export duties|mandatory standards)\b/i,'Check effective dates and sector exposure.'],
 ['Companies','Corporate action',/\b(?:stock split|bonus issue|sub-division of shares|land monetization|land monetisation|asset monetisation|asset monetization)\b/i,'Check dilution, transaction proceeds, balance sheet and valuation effects.'],
 ['Companies','Expansion · capex',/\b(?:invests?|investment|investing|capex)\b.{0,65}(?:₹|rs\.?|crore|million|billion|\$)|(?:₹|rs\.?|\$)\s*[\d,.]+.{0,35}\b(?:investment|capex)\b/i,'Check funding, incremental returns, execution and cash flow.'],
 ['Companies','Filings & governance',/\b(?:trading suspension|suspension of share trading|flight cancellations|financial crisis|insolvency|debt restructuring)\b/i,'Check liquidity, operating continuity and official proceedings.'],
 ['Companies','Earnings & guidance',/\b(?:profit turnaround|turns profitable|returns to profit|loss narrows|loss widens)\b/i,'Check recurring earnings, cash conversion and one-off items.'],
 ['Global','Global Politics',/\b(?:trade deal|trade negotiations|tariff|tariffs|sanctions|export restrictions)\b.{0,100}\b(?:talks|negotiations|nears|proposal|proposed|exporters|agreement|cuts?|raises?)\b|\b(?:proposed|new)\b.{0,35}\b(?:tariff|tariffs|sanctions)\b/i,'Distinguish proposals from enacted policy; check export exposure, costs and implementation.'],
 ['Global','Supply chains & energy',/\b(?:lng|crude|oil|gas|shipping|semiconductor|supply chain)\b.{0,90}\b(?:supplies|shortage|disruption|cuts?|slash|halt|suspends?|capacity|restrictions)\b/i,'Check supply volumes, contract exposure, input costs and alternatives.'],
 ['Economy','Payments & banking',/\b(?:upi|banking connectivity|payment systems|cross.border payments)\b.{0,80}\b(?:talks|link|agreement|launch|connectivity|explore)\b/i,'Check implementation status, payment costs and financial inclusion.'],
 ['Economy','Policy & real economy',/\b(?:government|cabinet|parliament|ministry|court)\b.{0,90}\b(?:tax|subsidy|budget|safety rules|labour law|labor law|infrastructure|privatisation|privatization|fiscal)\b/i,'Check policy status, affected industries, fiscal cost and implementation.'],
 ['Global','Geopolitical risk',/\b(?:election results|ceasefire|shipping disruption|export ban|border closure|energy embargo)\b/i,'Check trade routes, commodity exposure, policy uncertainty and verified developments.'],

 ['Economy','Liquidity operations',/\bmoney market operations as on\b/i,'Monitor official liquidity balances and overnight rates.'],
 ['Economy','Economy data',/\b(?:consumer prices|producer prices|industrial production|jobless claims|employment|retail sales)\b.{0,80}\b(?:rise|fall|rose|fell|increase|decrease|jump|drop|unchanged|report)\w*\b/i,'Monitor the reporting period and revisions.'],
 ['Companies','Earnings & guidance',/\b(?:profit|revenue|earnings|sales|margin)\b.{0,65}\b(?:up|down|rose|fell|beat|missed|record)\b/i,'Monitor reported results and cash conversion.'],
 ['Companies','Corporate action',/\b(?:agrees? to buy|to acquire|completes? acquisition|launches? buyback|declares? dividend)\b/i,'Monitor confirmed terms and capital allocation.'],
 ['Global','Global Politics',/\b(?:ceasefire|trade agreement|tariffs|export controls|sanctions)\b.{0,60}\b(?:takes effect|agreed|signed|announced|approved|imposed|lifted)\b/i,'Monitor confirmed policy terms and economic exposure.'],

 ['Companies','Earnings & guidance',/\b(?:profit|revenue|earnings|ebitda|sales)\b.{0,60}\b(?:surges?|slumps?|doubles?|triples?|grows?|jumps?|shrinks?|tumbles?)\b/i,'Monitor the reporting period, margins and cash flows.'],
 ['Companies','Corporate action',/\b(?:merger|acquisition|buyback|demerger|divestment|stake sale)\b.{0,70}\b(?:approved|completed|announced|cleared|signed)\b/i,'Monitor transaction terms and capital allocation.'],
 ['Economy','Economy data',/\b(?:inflation|gdp|exports|imports|trade deficit|industrial output|retail sales|payrolls)\b.{0,70}\b(?:accelerates?|slows?|contracts?|expands?|widens?|narrows?|surges?|drops?|grows?)\b/i,'Monitor the reporting period and policy implications.'],
 ['Markets','Market snapshot',/\b(?:stocks|equities|shares|oil|gold|rupee|yen|bitcoin|bond yields)\b.{0,65}\b(?:rally|rallies|tumble|tumbles|slide|slides|jump|jumped|sink|sinks|surge|surges)\b/i,'Monitor the session, breadth and relevant cross-asset moves.'],

 ['Economy','Debt desk',/\bauction of (?:government of india )?dated securities\b/i,'Monitor auction size, yields and borrowing costs.'],
 ['Companies','Earnings & guidance',/\b(?:reports?|posts?|records?|beats?|misses?)\b.{0,65}\b(?:profit|loss|earnings|revenue|results)\b|\b(?:cuts?|raises?)\b.{0,50}\b(?:guidance|forecast)\b/i,'Monitor reported results, margins and cash conversion.'],
 ['Global','Global Politics',/\b(?:trade deal|trade agreement|tariffs|sanctions)\b.{0,70}\b(?:signed|announced|takes effect|agreed|imposed|lifted)\b/i,'Monitor official terms and implementation.'],
 ['Companies','Filings & governance',/\b(?:files for bankruptcy|defaults on|regulator fines|auditor quits|fraud charges)\b/i,'Monitor official proceedings and financial exposure.'],
 ['Markets','Market snapshot',/\b(?:rupee|dollar|gold|crude oil|brent|bond yields|treasury yields|s&p 500|nasdaq)\b.{0,70}\b(?:rises?|falls?|surges?|slumps?|closes?|hits?|jumps?)\b/i,'Monitor session timing, liquidity and cross-asset effects.'],

 ['Economy','Regulatory radar',/\b(?:monetary penalty|penalty imposed|imposes? (?:a )?(?:monetary )?penalty|cancels? (?:the )?(?:licence|license)|cancellation of (?:licence|license)|restrictions on withdrawals|directions under section)\b/i,'Monitor the official order, affected institution and effective date.'],
 ['Economy','Liquidity operations',/\b(?:variable rate repo|variable rate reverse repo|open market operations|liquidity injection|liquidity absorption|forex swap auction|usd.inr swap auction)\b/i,'Monitor auction terms, settlement and liquidity conditions.'],
 ['Companies','Debt desk',/\b(?:redemption of|call option on|early redemption of|default on)\b.{0,90}\b(?:bonds|debentures|debt|ncds?)\b/i,'Monitor repayment terms, liquidity and refinancing requirements.'],
 ['Companies','Corporate action · order win',/\b(?:receipt of|award of)\b.{0,60}\b(?:order|contract)\b/i,'Monitor contract value, execution and working capital.'],
 ['Economy','Economy data',/\b(?:index of industrial production|consumer price index|wholesale price index|balance of payments|foreign exchange reserves)\b.{0,80}\b(?:for|release|data|week ended|month of)\b/i,'Monitor the reporting period, revisions and implications for policy.'],

 ['Companies','Earnings & guidance',/\b(?:net profit|net loss|quarterly earnings|quarterly results|revenue|ebitda)\b.{0,90}\b(?:rises?|falls?|rose|fell|jumps?|drops?|grew|declines?|increases?|decreases?|up|down)\b/i,'Monitor margins, cash conversion and the reporting period.'],
 ['Economy','Regulatory radar',/\b(?:master direction|master circular|monetary policy statement|regulatory framework|draft directions|draft regulations)\b/i,'Monitor the published terms and effective dates; draft rules are not final.'],
 ['Markets','Market snapshot',/\b(?:nifty|sensex)\b.{0,90}\b(?:closes?|ends?|falls?|rises?|gains?|drops?|hits?)\b/i,'Monitor breadth, flows and the relevant trading session.'],

 ['IPO','Filed · DRHP',/\b(?:files?|filed|submits?|submitted)\b.{0,70}\b(?:drhp|draft red herring prospectus|udrhp)\b/i,'The filing starts the regulatory review; fundraising is not assured. Monitor observations, mix of fresh issue and OFS, proceeds and final valuation.'],
 ['IPO','Observations issued',/\b(?:sebi|regulator)\b.{0,90}\b(?:issues?|issued|receives?|receives|observation|observations)\b.{0,60}\b(?:ipo|observations?)\b|\bipo\b.{0,40}\bobservations issued\b/i,'Observations can advance the process but are not investment endorsement. Monitor the RHP and final price band.'],
 ['IPO','Upcoming',/\bipo\b.{0,85}\b(?:price band|offer price)\b.{0,60}\b(?:fixed|set|announced|at|₹|rs)\b/i,'Final offer terms matter for dilution and valuation; compare earnings, fresh issue and OFS before assessing pricing.'],
 ['IPO','Closed/Allotment',/\bipo\b.{0,75}\b(?:allotment finalised|allotment finalized|allotted|subscription closes|subscription closed)\b/i,'Actual subscription and allocation inform demand, not intrinsic value. Monitor verified listing and offer proceeds.'],
 ['IPO','Listed',/\bipo\b.{0,70}\b(?:lists|listed|listing debut|debuts)\b/i,'Listing prices affect near-term valuation and liquidity; monitor subsequent cash generation and trading rather than assuming listing gains persist.'],
 ['Companies','Debt desk · credit rating',/\b(?:downgrades?|downgraded|upgrades?|upgraded)\b.{0,80}\b(?:rating|credit|debt)\b|\b(?:credit rating|rating)\b.{0,80}\b(?:upgraded|downgraded|withdrawn)\b/i,'A rating change may affect borrowing costs and refinancing access. Monitor maturity schedules, cash generation and covenant headroom.'],
 ['Companies','Capital raising',/\b(?:raises?|raised|approves?|approved|issues?|issued|allots?|allotted)\b.{0,90}\b(?:qip|rights issue|preferential issue|warrants|debentures|bonds|ncds?)\b/i,'New funding can improve liquidity but may increase leverage or dilute shareholders. Monitor final terms, use of proceeds and returns on capital.'],
 ['Companies','Corporate action · acquisition',/\b(?:acquires?|acquired|approves? acquisition|approved acquisition|signs? (?:an? )?(?:agreement|deal) to acquire|merger approved|approves? merger)\b/i,'A transaction could change earnings, leverage and capital allocation. Monitor consideration, conditions, funding and integration costs.'],
 ['Companies','Expansion · capex',/\b(?:approves?|approved|commissions?|commissioned|inaugurates?|inaugurated)\b.{0,80}\b(?:plant|capacity|capex|capital expenditure|expansion|manufacturing facility)\b/i,'Added capacity may support revenue but can raise capital intensity and execution risk. Monitor commissioning, utilisation, funding and incremental returns.'],
 ['Companies','Corporate action · order win',/\b(?:wins?|won|secures?|secured|receives?|received|awarded)\b.{0,75}\b(?:order|contract)\b/i,'A confirmed order may improve revenue visibility, subject to execution. Monitor contract size, margins, milestones and working capital.'],
 ['Companies','Filings & governance',/\b(?:auditor resigns|auditor resignation|resignation of (?:the )?(?:statutory )?auditor|fraud investigation|insolvency admitted|promoter pledge)\b/i,'Governance or solvency developments may raise risk premia and financing uncertainty. Monitor the official disclosure and any follow-up.'],
 ['Economy','Regulation',/\b(?:sebi|rbi|reserve bank|cabinet|government|dgft)\b.{0,90}\b(?:notifies|notified|issues? (?:final|new|revised) (?:rules|regulations|directions|framework)|approves?|amends?|amended|imposes?|imposed|cuts?|raises?)\b/i,'A policy or rule change may affect compliance costs, financing or sector cash flows. Monitor effective dates and the published implementation terms.'],
 ['Global','Monetary policy',/\b(?:federal reserve|fomc|ecb|central bank)\b.{0,100}\b(?:cuts?|raises?|lowers?|maintains?|holds?|increases?|reduces?|leaves? unchanged|issues? (?:fomc )?statement)\b/i,'Monetary policy may affect discount rates, dollar funding and capital flows. Monitor official rate settings and subsequent policy guidance.'],
 ['Global','Global Politics',/\b(?:imposes?|imposed|lifts?|lifted|signs?|signed|approves?|approved)\b.{0,80}\b(?:sanctions|tariffs|trade agreement|trade deal|export restrictions)\b/i,'Trade or sanctions changes may affect input costs, export demand and supply chains. Monitor effective dates and affected products or counterparties.'],
 ['Economy','Economy data',/\b(?:consumer price index|inflation|gross domestic product|gdp|unemployment rate|employment situation)\b.{0,90}\b(?:rises?|falls?|rose|fell|increases?|decreases?|released|at |%|percent)\b/i,'The release may change expectations for demand and interest rates. Monitor the official reporting period, revisions and next policy decision.']
];
export function classify(title,host){if(!title||title.length<12||title.length>240||/\b(?:stock tips|target price|should you buy|expected to|preview|opinion|what to expect|set to report|ahead of earnings|how to play|analyst calls|watch today|top stocks|stocks to buy|gmp|recap|last year)\b/i.test(title))return null;for(let r of RULES)if(r[2].test(title)){if(r[0]==='Economy'&&/^(federalreserve\.gov|ecb\.europa\.eu|bls\.gov|bea\.gov|treasury\.gov)$/.test(host))return ['Global',r[1],r[2],r[3]];if(r[0]==='Companies'&&/^(sebi\.gov\.in|rbi\.org\.in|federalreserve\.gov|ecb\.europa\.eu)$/.test(host))continue;return r;}return null}
function classifyCandidate(a,host){
 if(!a.title||a.title.length>240||/\b(?:opinion|preview|stocks to buy|target price|should you buy|week ahead|roundup|stock tips|how to play|recap|what to expect)\b/i.test(a.title))return null;
 const direct=classify(a.title,host);if(direct)return direct;
 if(/\b(?:rumou?r|opinion|preview|stock tips|how to|celebrity|sports|recap)\b/i.test(a.title))return null;
 const context=(a.title+' '+(a.description||a.feedDescription||'')).slice(0,1000);
 if(/\b(?:vehicle|automobile|manufactur|industry|bank|energy|export|import)/i.test(context)&&/\b(?:safety norms|regulation|regulatory|compliance|anti-dumping duty|mandatory standards)\b/i.test(context))return ['Economy','Regulation',null,'Monitor compliance costs, implementation dates and sector exposure.'];
 return null;
}
async function limitedText(r,limit=400000){if(!r.body)return '';const rd=r.body.getReader(),dec=new TextDecoder();let size=0,out='';try{while(size<limit){const {done,value}=await rd.read();if(done)break;const chunk=value.subarray(0,limit-size);size+=chunk.length;out+=dec.decode(chunk,{stream:true});}if(size>=limit)throw Error('Response too large');return out+dec.decode()}finally{try{await rd.cancel()}catch{}}}
async function fetchSafe(u,budget,signal){const origin=publisher(u);for(let n=0;n<=2;n++){if(!url(u)||publisher(u)!==origin)throw Error('disallowed source');if(budget){if(budget.remaining<=0)throw Error('Resource budget exhausted');budget.remaining--;}let r=await fetch(u,{redirect:'manual',signal:signal||AbortSignal.timeout(12000),headers:{Accept:'text/html, application/rss+xml, application/xml, text/xml, */*'}});if(r.status>=300&&r.status<400){let next=r.headers.get('location');if(!next)throw Error('redirect missing target');try{await r.body?.cancel()}catch{};u=new URL(next,u).href;continue;}if(!r.ok){try{await r.body?.cancel()}catch{}throw Error('HTTP '+r.status);}return {response:r,url:url(u)}}throw Error('too many redirects')}
function attributes(tag){let a={};for(let m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))a[m[1].toLowerCase()]=m[2]??m[3]??m[4];return a}
export function articleInfo(html,host=''){
 const days=[],official=indianAuthority(host);
 let title='', dates=[], timestampEvidence=[], description='', author='', body='';
 const add=(kind,raw)=>{let time=pubTime(raw);
 if((official||['finshots.in','livemint.com','business-standard.com','economictimes.indiatimes.com','financialexpress.com','moneycontrol.com'].includes(host))&&!Number.isFinite(time))time=localStamp(raw);
 if(official&&!/modified|updated/i.test(kind)&&calendar(raw)){days.push(calendar(raw));timestampEvidence.push({kind,day:calendar(raw)})}
 if(Number.isFinite(time)){timestampEvidence.push({kind,raw:String(raw),time});if(!/modified|updated/i.test(kind))dates.push(time);}};
 const head=html.split(/<\/head>/i)[0];
 for(const m of head.matchAll(/<meta\b[^>]*>/gi)){
  const a=attributes(m[0]),k=(a.property||a.name||a.itemprop||'').toLowerCase();
  if(k==='og:title'||k==='twitter:title')title ||= clean(a.content);
  if(k==='description'||k==='og:description')description ||= clean(a.content);
  if(k==='author'||k==='article:author')author ||= clean(a.content);
  if(['article:published_time','datepublished','pubdate','publish-date','publication_date','parsely-pub-date','dc.date.issued','date.published','publishdate','publicationdate','originalpublicationdate','article:published','sailthru.date'].includes(k))add(k,a.content);
  if(/modified|updated/.test(k))add(k,a.content);
 }
 function visit(o){if(!o||typeof o!=='object')return;if(Array.isArray(o)){o.forEach(visit);return;}if([o['@type']].flat().some(t=>/^(NewsArticle|Article|ReportageNewsArticle|BusinessNewsArticle)$/i.test(t||''))&&(!title||similarity(title,o.headline||'')>=.65)){title ||= clean(o.headline);add("jsonld:published",o.datePublished);add("jsonld:modified",o.dateModified);description ||= clean(o.description);body ||= clean(o.articleBody);author ||= [o.author].flat().map(x=>typeof x==='string'?x:x?.name||'').join(', ');}if(o['@graph'])visit(o['@graph']);if(o.mainEntity)visit(o.mainEntity);}
 for(const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{visit(JSON.parse(m[1]));}catch{}}
 if(!title)title=clean(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
 if(!body){const article=html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||'';body=[...article.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>clean(m[1])).join(' ');}
 for(const m of html.matchAll(/<time\b[^>]*>/gi)){const x=attributes(m[0]);if(/datepublished|published/i.test((x.itemprop||'')+' '+(x.class||'')))add("visible:published",x.datetime);else if(/modified|updated/i.test((x.itemprop||'')+' '+(x.class||'')))add("visible:modified",x.datetime);}
 if(official){
  for(const value of officialFields(html))add('official:release',value);
  title ||= clean(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]).replace(/^(?:SEBI|Reserve Bank of India)\s*[-|:]\s*/i,'');
 }
 const standalone=[...html.matchAll(/<time\b[^>]*>/gi)].map(t=>attributes(t[0]))
 if(!dates.length&&standalone.length===1&&/<article\b/i.test(html)&&!standalone[0].class&&!standalone[0].itemprop&& !/updated|modified/i.test(html.slice(Math.max(0,html.indexOf('<time')-60),html.indexOf('<time'))))add('article:time',standalone[0].datetime)
 const good=dates.filter(Number.isFinite),conflict=good.length>1&&Math.max(...good)-Math.min(...good)>300000;return {title,time:good.length&&!conflict?Math.min(...good):NaN,dateConflict:conflict,days:[...new Set(days)],timestampEvidence,description,author,body:body.slice(0,12000)};
}
export function searchPlan(now,health={}){
 const hour=Math.floor(now/HOUR),primary=hour%4===0
 const degraded=[['Moneycontrol','moneycontrol.com'],['Financial Express','financialexpress.com'],['Business Standard','business-standard.com']].filter(([name])=>health[name]?.failures>0).map(([,host])=>host)
 // Repurpose one already-budgeted Indian news search; do not add a second search.
 const fallback=!primary&&hour%4===1&&degraded.length>0
 const globalSlot=hour%4===2||hour%3===2
 const query=fallback?'India latest corporate market economy RBI SEBI material financial news':primary?QUERIES[Math.floor(hour/4)%QUERIES.length]:["India corporate earnings acquisitions orders capital raising IPO actual announcements","India economy RBI SEBI fiscal policy trade inflation banking actual developments","Global economy central banks elections geopolitics tariffs sanctions conflict energy shipping trade policy decisions"][globalSlot?2:hour%3]
 // Align the publisher pool with the topic. Alternate the two India pools.
 const pool=globalSlot?1:(Math.floor(hour/4)%2)*2
 const domains=[...new Set(fallback?[...degraded,'indianexpress.com','business-standard.com','livemint.com','economictimes.indiatimes.com']:primary?PRIMARY:GROUPS[pool])].filter(h=>!(health['host:'+h]?.retryAt>now))
 return {primary,query,domains,fallback: fallback?degraded.filter(h=>domains.includes(h)):[]}
}
async function search(env,now,health,usage,signal){
 const {primary,query:q,domains,fallback}=searchPlan(now,health)
 usage.fallbackDomains=fallback
 usage.searchDomains=domains
 if(!domains.length)throw Error('No active search domains');
 const r=await fetch('https://api.tavily.com/search',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+env.TAVILY_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({query:q,topic:primary?'general':'news',time_range:'day',include_published_date:true,include_usage:true,search_depth:'basic',auto_parameters:false,max_results:15,include_domains:domains,include_answer:false,include_raw_content:false}),signal});
 if(!r.ok){await r.body?.cancel();throw Error('Tavily HTTP '+r.status)}
 const data=JSON.parse(await limitedText(r));usage.credits=data.usage?.credits??null
 if(!Array.isArray(data.results))throw Error('Invalid search payload')
 return data.results.map(x=>({url:url(x.url),title:clean(x.title),label:domain(x.url,primary?PRIMARY:NEWS),feed:false,searchDescription:clean(x.content).slice(0,700),searchTime:pubTime(x.published_date)})).filter(x=>x.url&&x.title&&x.label);
}
// Atomic reservation before every API request; failed requests count conservatively.
export async function reserveSearch(env,now){
 const month=new Date(now).toISOString().slice(0,7),key='auto-v5-tavily-'+month;
 const configured=Number(env.TAVILY_MONTHLY_CAP??750);
 const cap=Number.isFinite(configured)?Math.max(0,Math.min(750,Math.floor(configured))):750;
 if(!cap)return false;
 const r=await env.DB.prepare('INSERT INTO ledger_documents(key,value) VALUES (?,1) ON CONFLICT(key) DO UPDATE SET value=CAST(CAST(ledger_documents.value AS INTEGER)+1 AS TEXT) WHERE CAST(ledger_documents.value AS INTEGER) < ?').bind(key,cap).run();
 return !!r.meta?.changes;
}
const agency=a=>a.wire||/\b(?:reuters|associated press|pti|afp|bloomberg|press trust of india|ians|ani|dow jones)\b/i.test([a.author,a.feedAuthor,a.description?.slice(0,100)].join(' '));
const family=h=>/^bbc/.test(h)?'bbc':h==='nseindia.in'?'nseindia.com':h;
const host=u=>domain(u,[...PRIMARY,...NEWS])
const publisher=u=>family(host(u))
const worldFeeds=[
 ['BBC World','https://feeds.bbci.co.uk/news/world/rss.xml'],
 ['Al Jazeera','https://www.aljazeera.com/xml/rss/all.xml'],
 ['France 24','https://www.france24.com/en/rss'],
 ['Guardian World','https://www.theguardian.com/world/rss']
]
const backups=[
 ['Business Standard Markets','https://www.business-standard.com/rss/markets-106.rss'],
 ['Business Standard Economy','https://www.business-standard.com/rss/economy-102.rss']
]
const additions=[
 ['Business Standard Finance','https://www.business-standard.com/rss/finance-103.rss'],
 ['India Today Economy','https://www.indiatoday.in/rss/1206513'],
 ['Bank of England','https://www.bankofengland.co.uk/rss/news']
]
const expansion=[
 ['Investing.com Indicators','https://www.investing.com/rss/news_95.rss'],
 ['Finshots','https://finshots.in/archive/rss/'],
 ['CoinDesk','https://www.coindesk.com/arc/outboundfeeds/rss/'],
 ['Investing.com Crypto','https://www.investing.com/rss/news_301.rss'],
 ['Investing.com News','https://www.investing.com/rss/news.rss'],
 ['Decrypt','https://decrypt.co/feed']
]
export const feeds=[...FEEDS,['BSE announcements','https://www.bseindia.com/data/xml/announcements.xml'],...NEWS_FEEDS,...expansion,...worldFeeds,...backups,...additions]
// Probe new providers once on upgrade, then rotate every enabled source fairly.
// Always advance past blocked feeds. Never issue duplicate requests within a tick.
export function feedPlan(cursor,health,now,lastChecked){
 const active=([name])=>!(health[name]?.retryAt>now)
 const upgrades=[...worldFeeds,...backups,...additions,...expansion]
 const group=lastChecked?upgrades.filter(f=>active(f)&&!health[f[0]]&&!lastChecked[f[0]]).slice(0,3):[]
 const skipped=[],recentProbes=[]
 const rotationMs=Math.floor(feeds.filter(active).length/4)*300000
 let next=cursor%feeds.length
 for(let i=0;i<feeds.length&&group.length<4;i++){
  const f=feeds[next]
  next=(next+1)%feeds.length
  if(!active(f)){skipped.push(f[0]);continue}
  if(group.includes(f))continue
  // An out-of-order upgrade probe can hit its normal slot again before wraparound.
  if(upgrades.includes(f)&&Date.parse(lastChecked?.[f[0]])>now-rotationMs)recentProbes.push(f)
  else group.push(f)
 }
 group.push(...recentProbes.slice(0,4-group.length))
 return {next,skipped,group:group.map(([name,u])=>[name,
  name==='Moneycontrol'&&health[name]?.failures>0&&health[name]?.failures%2===0?'https://www.moneycontrol.com/rss/latestnews.xml':
  name==='Financial Express'&&health[name]?.failures%2===1?'https://www.financialexpress.com/market/feed/':u])}
}
const exchange=h=>['nseindia.com','bseindia.com'].includes(family(h))

const usable=a=>!!url(a.url)&&!!clean(a.title)&&(Number.isFinite(a.time)||dated(a))&&!a.dateConflict&&(a.pageMatched||a.feedOnly);
const independentText=a=>clean(a.description||a.body||'').slice(0,600);
function identity(rule,title,date){let t=norm(title),h=2166136261;for(let c of t){h=Math.imul(h^c.charCodeAt(0),16777619)}return norm(rule[1]).replace(/ /g,'-')+'-'+(h>>>0).toString(36)+'-'+date}
export function corroborates(a,b){
 const h1=domain(a.url,NEWS)||domain(a.url,PRIMARY),h2=domain(b.url,NEWS)||domain(b.url,PRIMARY);
 if(!Number.isFinite(a.time)||!Number.isFinite(b.time)||highRisk(a)||!h1||!h2||family(h1)===family(h2)||!a.pageMatched||!b.pageMatched||!usable(a)||!usable(b)||Math.abs(a.time-b.time)>RECOVERY||agency(a)||agency(b)||highRisk(b))return false;
 const t=independentText(a),u=independentText(b);
 if((!a.author&&!domain(a.url,PRIMARY))||(!b.author&&!domain(b.url,PRIMARY))||norm(a.author)===norm(b.author)||words(t).size<8||words(u).size<8||similarity(t,u)>.8||norm(a.title)===norm(b.title))return false;
 if(/\b(?:not|no|denies|denied|rejects?|refutes?|false|without|cancelled)\b/i.test([a.title,b.title,t,u].join(' ')))return false;
 const direction=x=>/\b(?:rises?|rose|up|raises?|increases?|gains?|buys?)\b/i.test(x)?1:/\b(?:falls?|fell|down|cuts?|reduces?|drops?|sells?)\b/i.test(x)?-1:0;
 const units=x=>(x.toLowerCase().replace(/\busd\b/g,'$').replace(/\binr\b/g,'₹').replace(/\b(?:percent|per cent)\b/g,'%').match(/[$₹€£%]|\b(?:usd|inr|eur|million|billion|trillion|crore|lakh|percent|per cent)\b/g)||[]).sort().join('|');
 if(units(a.title)!==units(b.title)||units(t)!==units(u))return false;
 const facts=x=>nums(x).split(',').filter(Boolean).map(Number).sort((a,b)=>a-b).join(',')
 if(direction(a.title)!==direction(b.title)||facts(a.title)!==facts(b.title)||facts(t)!==facts(u))return false;
 const r1=classifyCandidate(a,h1),r2=classifyCandidate(b,h2);
 const names=x=>x.split(' | ')[0].replace(/ - (?:The Economic Times|Reuters|WSJ|Mint)$/i,'').match(/\b[A-Z][a-zA-Z]{2,}\b/g)?.filter(w=>!/^(?:Sources|Report|Breaking|Exclusive|New|The|News|Markets|Today)$/.test(w))||[];
 return !!r1&&!!r2&&r1[0]===r2[0]&&r1[1]===r2[1]&&overlap(a.title,b.title)>=.55&&names(a.title).length>0&&names(a.title).every(w=>names(b.title).includes(w))&&similarity(t,u)>.12;
}
async function claimSearchHour(env,hour){const r=await env.DB.prepare("INSERT INTO ledger_documents(key,value) VALUES ('auto-v9-search-hour',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(ledger_documents.value AS INTEGER)<CAST(excluded.value AS INTEGER)").bind(String(hour)).run();return !!r.meta?.changes;}

// Direct publication requires provenance from the publisher. Search metadata
// and cross-publisher links are leads only, never first-party evidence.
const STATUS='v10-status.json', STATE='v10-state.json', WINDOW=2*HOUR
const iso=t=>new Date(t).toISOString()
const feedOrigins=new Map(feeds.map(([k,u])=>[k,publisher(u)]))
const keyOf=a=>a.listing?a.url+'#'+norm(a.title):a.url
const fingerprint=a=>JSON.stringify([a.label,a.feed,a.title,a.time,a.feedDays,a.feedDescription,a.feedConflict])
const newsKey=(title,day)=>day+'|'+norm(title.replace(/\s+(?:-|\|)\s+(?:The Economic Times|Reuters|WSJ|Mint|Stock Market News|Company Business News)$/i,''))
const reason=e=>/^(HTTP \d+|Tavily HTTP \d+|Response too large|Invalid search payload|Resource budget exhausted|Stale RSS|Invalid RSS|too many redirects|redirect missing target|Publisher mismatch|disallowed source|redirect limit|Unexpected document type|No page title|Unrelated page|Malformed XML|No valid feed links)$/.test(e?.message)?e.message:e?.name==='TimeoutError'?'Timeout':e?.name==='SyntaxError'?'Malformed response':'Request failed'
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n
function sourceTier(a){
 if(!host(a.url)||(!a.feed&&!(a.label?.startsWith('NSE ')&&publisher(a.url)==='nseindia.com')))return 3
 if(a.label==='NSE filing'&&publisher(a.url)==='nseindia.com')return 1
 if(feedOrigins.get(a.label)!==publisher(a.url))return 3
 return domain(a.url,PRIMARY)?1:2
}
function displayRule(a){
 return classifyCandidate(a,host(a.url))||[exchange(host(a.url))?'Companies':a.tier===1?'Economy':'Research',
 exchange(host(a.url))?'Exchange filing':'Source update',null,'Review the linked source for scope, effective dates and financial details.']
}
function makeStory(a,now,confirm,route){
 const global=route?.global
 const rule=route?.crypto?['Markets','Digital assets']:global?['Global',route.reason]:displayRule(a), d=a.releaseDay||ist(a.time)
 const basis=a.listing?'NSE RSS item · exchange listing only':a.pageMatched?'Publisher page':a.label==='NSE filing'?'Exchange metadata':'Publisher feed'
 const label=['','Primary source','Trusted publisher reporting','Corroborated reporting'][a.tier]
 const time=a.releaseDay?d+' (time undisclosed)':iso(a.time)
 const title=a.title.replace(/\b(Ltd|Limited)has\b/gi,'$1 has').slice(0,900)
 const tag=identity(rule,title,d)
 const placement=title===a.title&&route||editorial(title,a.tier,now-a.time)
 const rank=placement.score,importance=placement.urgent?'Critical':placement.routine?'Low':placement.main?'High':'Medium'
 const [summary,impact]=checkedBrief(title,clean(a.description),clean(a.feedDescription))
 const fields=[rule[1]+' · '+dateTag(d)+' · '+label,'event='+tag,'tier='+a.tier,'rank='+rank,'discovered='+a.queuedAt,'checked='+now,a.releaseDay?'dayOnly='+d:'published='+a.time]
 const modified=Math.max(a.modified||0,...(a.timestampEvidence||[]).filter(x=>/modified|updated/i.test(x.kind)&&Number.isFinite(x.time)).map(x=>x.time))
 if(a.time&&modified>=a.time&&modified<=now)fields.push('modified='+modified)
 fields.push('importance='+importance,'placement='+(placement.main?'dashboard':placement.routine?'routine':'archive'))
 const industry=route?.crypto?'Digital assets':sector(title);if(industry)fields.push('sector='+industry)
 if(a.company)fields.push('company='+clean(a.company).replace(/[|=]/g,' ').slice(0,80))
 return [rule[0],fields.join(' | '),title,summary,impact+(confirm?' Independent report '+confirm.url:''),label+' · '+host(a.url)+' · '+dateTag(d)+' · '+basis+' · '+time,a.url]
}
function assess(a,now){
 if(a.feedConflict||a.dateConflict)return 'Conflicting dates'
 if(a.releaseDay)return a.releaseDay===ist(now)?'ready':'Outside official day'
 if(!Number.isFinite(a.time))return 'Missing date'
 if(a.time>now)return 'Future timestamp'
 return a.time>=now-WINDOW||a.tier<3&&recent(a.time,now)&&editorial(a.title,a.tier,now-a.time).main?'ready':'Outside rolling window'
}
const bounded=(budget,ms,fn)=>timedRead(Math.min(ms,budget.deadline-Date.now()),fn)
async function inspect(a,budget,now,signal){
 const {response,url:finalURL}=await fetchSafe(a.url,budget,signal)
 if(!/html/i.test(response.headers.get('content-type')||'')){
  await response.body?.cancel()
  throw Error('Unexpected document type')
 }
 const info=articleInfo(await limitedText(response,1000000),host(finalURL))
 if(!info.title&&a.tier===3)throw Error('No page title')
 if(a.tier===3&&overlap(a.title,info.title)<.45)throw Error('Unrelated page')
 const releaseDay=info.days.length===1&&!Number.isFinite(info.time)?info.days[0]:null
 const conflict=info.dateConflict||info.days.length>1||info.days.some(d=>Number.isFinite(info.time)&&ist(info.time)!==d)
 return {...a,...info,url:finalURL,title:a.tier===3?info.title:a.title,releaseDay,dateConflict:conflict,
  timestampEvidence:[...info.timestampEvidence,...(a.feedTimes||[])],pageTitle:info.title,pageMatched:!!info.title,checkedAt:now}
}
// Only add work for active providers. Leave the primary cursor and cooldowns alone.
export function extraPlan(now,health,checked={},resume=false){
 const available=feeds.filter(([k])=>!/^(?:RBI |Business Standard|Moneycontrol|Financial Express)/.test(k)&&
  !(health[k]?.retryAt>now)&&(!checked[k]||Date.parse(checked[k])<=now-240000))
 available.sort(([a],[b])=>(Date.parse(checked[a])||0)-(Date.parse(checked[b])||0))
 const group=[]
 const take=re=>{
  const i=available.findIndex(([k])=>re.test(k))
  if(i>=0)group.push(...available.splice(i,1))
 }
 if(resume)take(/^BSE /)
 take(/^(BBC |Guardian World|Al Jazeera|France 24|CNBC World)/)
 take(/^(Mint|ET |Economic Times|India Today)/)
 if(group.length<3)take(/^(NSE |BSE |SEBI)/)
 while(group.length<4&&available.length)take(/./)
 return {group,skipped:[]}
}
// A held-out comparison against the preceding edition, before admitting these
// wires. Unmatched stories are review leads, not confirmed editorial mistakes.
export function compareCoverage(rows,edition,now){
 const sample=rows.filter(a=>a.feed&&recent(a.time,now)&&!isPrivate(a)&&
  /^(?:ET Markets|ET Economy|ET industry|Economic Times|Mint|Mint Companies|Mint Markets|BBC Business|CNBC World|Guardian World)$/.test(a.label)&&
  /\b(?:gdp|inflation|bond yields?|interest rates?|markets?|exports?|imports?|lending|banking|loans?|equities|tariffs?|taxes|sanctions|crude|ipo|debt|oil|capex|contract|funding|profits?)\b/i.test(a.title))
 const unique=new Map(sample.map(a=>[a.url,a]))
 const indexes=new Map(),review=[],bySource={}
 const priorLinks=new Set(edition.map(s=>s[6]))
 let matched=0,excluded=0,alreadyListed=0
 for(const a of [...unique.values()].sort((a,b)=>b.time-a.time).slice(0,30)){
  const family=publisher(a.url)
  const counts=bySource[a.label]??={sampled:0,matched:0,listed:0,excluded:0}
  counts.sampled++
  if(!indexes.has(family))indexes.set(family,new LedgerEvents(edition.filter(s=>publisher(s[6])!==family),true))
  if(indexes.get(family).find(['','News | published='+a.time,a.title,'','','',a.url])){matched++;counts.matched++;continue}
  if(priorLinks.has(a.url)){alreadyListed++;counts.listed++;continue}
  const r=editorial(a.title,2,now-a.time)
  if(!financial(a,r)){excluded++;counts.excluded++}
  if(review.length<6)review.push({headline:a.title.slice(0,150),source:a.label,decision:r.reason,public:!!r.public})
 }
 const sampled=Math.min(unique.size,30)
 return {at:iso(now),scope:'24h headlines vs preceding edition. Unmatched does not imply missed news.',sampled,matched,alreadyListed,unmatched:sampled-matched,unlisted:sampled-matched-alreadyListed,excluded,bySource,review}
}
// Keep whole entries, bound both input and retained text, disclose incomplete scans.
export async function bse11(response,now,stats,cache={},cursor=null){
 const reader=response.body.getReader(),decoder=new TextDecoder()
 let buf='',bytes=0,opened=false,done=false
 let anchor=cursor?.after||'',last='',skipping=!!anchor
 // Match a full item tail, not a numeric offset. Insertions at the head
 // cannot shift a continuation. A vanished anchor restarts on the next scan.
 const checkpoint=()=>{
  if(!cursor)return
  if(!stats.partial||skipping){delete cursor.after;if(skipping)stats.partial='anchor missing'}
  else if(last)cursor.after=last
  stats.hasMore=!!cursor.after
 }
 const rows=[],seen=new Set()
 // Limit how much enters the shared queue, independently of how far we read.
 const finish=()=>{
  checkpoint()
  rows.sort((a,b)=>a.rank-b.rank||b.time-a.time)
  stats.deferredByFeed=Math.max(0,rows.length-200)
  if(stats.deferredByFeed)stats.partial??='candidate limit'
  return rows.slice(0,200).map(x=>x.item)
 }
 Object.assign(stats,{rawItems:0,invalidItems:0,outsideRecovery:0,dateOnly:0,conflicts:0})
 try{
  while(!done){
   const part=await reader.read()
   done=part.done
   bytes+=part.value?.length||0
   if(bytes>(anchor?24000000:8000000)){stats.partial='byte limit';break}
   buf+=decoder.decode(part.value,{stream:!done})
   if(!opened)opened=/<rss\b/i.test(buf)
   if(skipping){
    const found=buf.indexOf(anchor)
    if(found<0){buf=buf.slice(-anchor.length);continue}
    stats.resumed=true
    buf=buf.slice(found+anchor.length);skipping=false
   }
   let end
   while((end=buf.search(/<\/item>/i))!==-1){
    if(!opened)throw Error('Invalid RSS')
    const item=buf.slice(0,end+7),counts={}
    buf=buf.slice(end+7)
    last=item.slice(item.search(/<item\b/i)).slice(-800)
    const items=feedItems(item,'BSE announcements',now,counts)
    if(counts.rawItems!==1)throw Error('Malformed XML')
    for(const k in counts)stats[k]=(stats[k]||0)+counts[k]
    for(const a of items){
     a.feed=publisher(stats.url||'https://www.bseindia.com/')===publisher(a.url)
     const prior=cache[keyOf(a)]
     if(prior?.until>now&&prior.signature===fingerprint(a)){stats.cached=(stats.cached||0)+1;continue}
     const id=a.url+'|'+a.title+'|'+a.time
     if(seen.has(id)){stats.repeated=(stats.repeated||0)+1;continue}
     seen.add(id)
     const route=editorial(a.title,1,now-a.time)
     if(route.removed){stats.removedNotices=(stats.removedNotices||0)+1;continue}
     if(Number.isFinite(a.time)&&a.time<now-WINDOW&&!route.main){
      stats.outsideWindow=(stats.outsideWindow||0)+1;continue
     }
     const rank=a.time>now||a.feedConflict?4:!a.time?3:route.main?0:route.routine?2:1
     rows.push({rank,time:a.time||0,item:a})
    }
    if(stats.rawItems>=(cursor?1100:4000)||cursor&&rows.length>=200){stats.partial=rows.length>=200&&cursor?'candidate limit':'item limit';return finish()}
   }
   if(buf.length>150000)throw Error('Malformed BSE item')
  }
  if(skipping&&opened)stats.partial="anchor missing"
  if(!opened||!stats.partial&&(!/<\/rss>/i.test(buf)||/<item\b/i.test(buf)))throw Error('Invalid RSS')
  return finish()
 }finally{await reader.cancel()}
}
// Only the schedule is sourced here. Neither forecasts nor previous readings
// are releases. Reject undated/local times instead of guessing their timezone.
export function economicEvents(data,now){
 if(!Array.isArray(data)||!data.length||data.length>1500)throw Error('Invalid calendar')
 const map=new Map()
 let valid=0
 const field=v=>typeof v==='number'&&Number.isFinite(v)?String(v):typeof v==='string'&&v.length<=40?clean(v):''
 for(const x of data){
  if(!x||typeof x.title!=='string'||typeof x.date!=='string'||!/^[A-Z]{3}$/.test(x.country)||!['High','Medium','Low','Holiday','Non-Economic'].includes(x.impact))continue
  const time=pubTime(x.date),title=clean(x.title).slice(0,160)
  if(!title||!Number.isFinite(time)||time<now-7*24*HOUR||time>now+14*24*HOUR)continue
  valid++
  if(!['High','Medium'].includes(x.impact)&&!(x.country==='INR'&&x.impact==='Low'))continue
  const id=[time,x.country,title.toLowerCase()].join('|')
  map.set(id,{at:iso(time),currency:x.country,title,impact:x.impact,forecast:field(x.forecast),previous:field(x.previous)})
 }
 if(!valid)throw Error('Invalid calendar')
 return [...map.values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(0,220)
}
// Official calendars publish UTC or explicitly named Eastern wall times.
// Validate the conversion on the release date, including daylight saving time.
const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23',minute:'2-digit'})
export function officialSchedule(body,source,now){
 if(!/^BEGIN:VCALENDAR/im.test(body)||!/^END:VCALENDAR/im.test(body))throw Error('Invalid calendar')
 const rows=new Map()
 for(const m of body.replace(/\r?\n[ \t]/g,'').matchAll(/BEGIN:VEVENT\b([\s\S]*?)END:VEVENT/gi)){
  const block=m[1]
  if(/^STATUS:CANCELLED/im.test(block))continue
  const title=clean(block.match(/^SUMMARY(?:;[^:\r\n]+)?:(.+)$/im)?.[1]?.replace(/\\([,;])/g,'$1')).slice(0,210)
  const start=block.match(/^DTSTART([^:\r\n]*):(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)\s*$/im)
  if(!title||!start)continue
  const [,attrs,y,mo,d,h,mi,ss,z]=start
  const stamp=pubTime(y+'-'+mo+'-'+d+'T'+h+':'+mi+':'+ss+'Z')
  if(!(stamp>=now-2*24*HOUR&&stamp<=now+46*24*HOUR))continue
  let t=stamp
  if(!z){
   if(!/;TZID="?(?:America\/New_York|US\/Eastern|Eastern Standard Time)"?(?:;|$)/i.test(attrs))continue
   const options=[stamp+4*HOUR,stamp+5*HOUR].filter(x=>eastern.format(x)===h+':'+mi)
   if(options.length!==1)continue
   t=options[0]
  }
  if(t<now-24*HOUR||t>now+45*24*HOUR)continue
  rows.set(t+'|'+title.toLowerCase(),{title,at:iso(t),source,currency:'USD'})
 }
 if(!rows.size)throw Error('Invalid calendar')
 return [...rows.values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(0,100)
}
const calendars={
 BLS:'https://www.bls.gov/schedule/news_release/bls.ics',
 BEA:'https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics',
 thisweek:'https://nfs.faireconomy.media/ff_calendar_thisweek.json'
}
async function calendarSnapshot(old,now,budget){
 const snapshot={...old,checked:iso(now),errors:[],checks:{...old?.checks}}
 delete snapshot.nextweek
 // Add official exports without re-requesting an already throttled provider.
 if(!old?.checks&&old?.checked)snapshot.checks.thisweek={at:old.checked,error:old.errors?.find(v=>v.startsWith('thisweek '))}
 for(const [source,url] of Object.entries(calendars)){
  const check=snapshot.checks[source],official=source!=='thisweek'
  if(!(Date.parse(check?.at)>now-(official?6:1)*HOUR)){
   if(budget.remaining<2||Date.now()>=budget.deadline){snapshot.errors.push(source+' delayed');continue}
   try{
    const rows=await bounded(budget,8000,async signal=>{
     budget.remaining--
     const response=await fetch(url,{redirect:'error',signal,headers:{Accept:official?'text/calendar, text/plain':'application/json'}})
     if(!response.ok){await response.body?.cancel();throw Error('HTTP '+response.status)}
     const body=await limitedText(response,600000)
     return official?officialSchedule(body,source,now):economicEvents(JSON.parse(body),now)
    })
    snapshot[source]={at:iso(now),rows}
    snapshot.checks[source]={at:iso(now)}
   }catch(e){
    snapshot.checks[source]={at:iso(now),error:source+' '+(e.message==='Invalid calendar'?e.message:reason(e))}
   }
  }
  if(snapshot.checks[source]?.error)snapshot.errors.push(snapshot.checks[source].error)
  if(Date.parse(snapshot[source]?.at)<now-48*HOUR)delete snapshot[source]
 }
 return snapshot
}
export function readingList(rows,now){
 const links=new Map()
 for(const a of rows){
  if(!a.feed||publisher(a.url)!=='finshots.in'||!/^https:\/\/(?:www\.)?finshots\.in\/archive\/[^/?#]+\/?(?:\?|$)/i.test(a.url)||
    !a.time||a.time>now||now-a.time>=7*24*HOUR||a.feedConflict||editorial(a.title,2).removed)continue
  const text=a.title+' '+a.feedDescription.slice(0,420)
  if(!/\b(?:markets?|invest\w*|funds?|share\w*|bank\w*|economic\w*|economy|finance|financial|tax\w*|inflation|gdp|trade|policy|profits?|revenue|business|companies|debt|bonds?|capital|stocks?|rupee|dollar|loans?|costs?|prices?|tariffs?|exports?|imports?|commodities|rates?|industr\w*|growth|money|wealth|crypto\w*|budget|rbi|sebi|ipo)\b/i.test(text))continue
  links.set(a.url,{url:a.url,title:a.title.slice(0,220),at:iso(a.time)})
 }
 return [...links.values()].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,5)
}
async function fetchFeed([label,u],budget,now,cache,cursor,signal){
 const {response,url:final}=await fetchSafe(u,budget,signal)
 if(label==='BSE announcements'){
  const stats={name:label,http:response.status,at:iso(now),url:final}
  const rows=await bse11(response,now,stats,cache,cursor)
  for(const a of rows)a.feed=publisher(final)===publisher(a.url)
  return {rows,stats:{...stats,count:rows.length}}
 }
 const raw=await limitedText(response,1500000)
 if(!/<(?:rss|rdf:RDF|feed)\b/i.test(raw)||!/<\/(?:rss|rdf:RDF|feed)>/i.test(raw))throw Error('Invalid RSS')
 const built=pubTime(xml(raw,'lastBuildDate'))
 if(domain(final,NEWS)&&built<now-7*24*HOUR)throw Error('Stale RSS')
 const stats={name:label,http:response.status,at:iso(now),url:final,build:Number.isFinite(built)?iso(built):null}
 let rows=feedItems(raw,label,now,stats)
 if(expansion.some(([name])=>name===label)){
  stats.needsPageTime=rows.filter(a=>!Number.isFinite(a.time)).length
  rows=rows.filter(a=>{
   if(publisher(a.url)!==publisher(final)){stats.offDomain=(stats.offDomain||0)+1;return false}
   a.title=a.title.replace(/\s+(?:By|[-|])\s+(?:Investing\.com|CoinDesk|Finshots)$/i,'')
   if(/\b(?:advertorial|sponsored|partner content|paid post|press release|promoted content|airdrop|presale)\b/i.test(a.title+' '+a.feedAuthor+' '+a.feedDescription.slice(0,90))||/\/(?:sponsored|press-releases?|brand-studio|partner-content)\//i.test(a.url)){
    stats.promotional=(stats.promotional||0)+1;return false
   }
   return true
  })
 }
 if(!stats.rawItems&&/<(?:item|entry)\b/i.test(raw))throw Error('Malformed XML')
 if(stats.rawItems&&stats.rawItems===stats.invalidItems)throw Error('No valid feed links')
 for(const a of rows)a.feed=publisher(final)===publisher(a.url)
 return {rows,stats:{...stats,count:rows.length}}
}
async function tavily(env,now,status,budget,health){
 const hour=Math.floor(now/HOUR),month=iso(now).slice(0,7)
 const usage={hour,month,reserved:0,credits:null,at:iso(now)}
 status.tavily=usage
 if(!env.TAVILY_API_KEY){usage.state='Unconfigured';status.errors.push('Tavily unconfigured');return []}
 if(!await claimSearchHour(env,hour)){
  const prior=await readJSON(env,'v10-tavily/'+hour,null)
  if(prior)status.tavily=prior
  else {usage.state='Earlier reservation unconfirmed';status.errors.push(usage.state)}
  return []
 }
 const save=()=>env.BUCKET.put('v10-tavily/'+hour,JSON.stringify(usage))
 try{
  budget.remaining--
  const {account,key}=await bounded(budget,8000,async signal=>{
   const res=await fetch('https://api.tavily.com/usage',{headers:{Authorization:'Bearer '+env.TAVILY_API_KEY},redirect:'error',signal})
  if(!res.ok){await res.body?.cancel();throw Error('Tavily HTTP '+res.status)}
   return JSON.parse(await limitedText(res,32000))
  })
  usage.accountUsed=account?.plan_usage
  usage.accountLimit=account?.plan_limit
  usage.keyUsed=key?.usage
  const ceiling=Math.min(1000,usage.accountLimit)
  if(!Number.isFinite(usage.accountUsed)||!Number.isFinite(usage.keyUsed)||!Number.isFinite(ceiling)||usage.accountUsed>=ceiling-10||
     Number.isFinite(key?.limit)&&key.limit>0&&key.usage>=key.limit){usage.state='Usage guard';status.errors.push('Tavily usage guard');return []}
  if(!await reserveSearch(env,now)){usage.state='Local cap';status.errors.push('Tavily local cap');return []}
  usage.reserved=1;usage.state='Reserved';await save()
  budget.remaining--
  const items=await bounded(budget,18000,signal=>search(env,now,health,usage,signal))
  usage.leadsByDomain={}
  for(const item of items)bump(usage.leadsByDomain,host(item.url))
  usage.results=items.length;usage.state=usage.credits===1?'Reported':'Check provider usage'
  if(usage.credits!==1)status.errors.push(usage.state)
  return items
 }catch(e){usage.state=reason(e);status.errors.push('Tavily '+usage.state);return []}
 finally{await save()}
}
const failure=(h,msg,now)=>{
 const failures=(h?.failures||0)+1
 return {failures,last:msg,at:iso(now),retryAt:now+Math.min(4*HOUR,300000*2**Math.min(6,failures-1))}
}
function queueItem(a,now){
 const tier=sourceTier(a)
 if(a.v10Ready&&a.checkedAt&&a.pageMatched&&tier===a.tier&&(tier!==3||a.confirm&&a.confirm.time>=now-WINDOW&&corroborates(a,a.confirm)))return a
 const timed=tier<3&&Number.isFinite(a.time)
 return {...a,url:url(a.url),tier,queuedAt:a.queuedAt||now,time:timed?a.time:null,
  releaseDay:tier<3&&!timed&&a.feedDays?.length===1?a.feedDays[0]:null,
  timestampEvidence:tier===3?[]:a.feedTimes||[]}
}
const isPrivate=a=>/\b[A-Z]{5}\d{4}[A-Z]\b/i.test([a.title,a.url,a.feedDescription,a.description].join(' ').replace(/_/g,' '))
function mergeQueue(old,incoming,now,status,cache){
 const map=new Map()
 for(const a of [...old,...incoming]){
  if(typeof a?.title!=='string'||!clean(a.title)||!url(a.url)||isPrivate(a)){bump(status.rejections,'Invalid or sensitive record');continue}
  const item=queueItem(a,now)
  if(item.tier===3&&item.feedConflict)item.feedConflict=false
  if(item.queuedAt<=now-RECOVERY){bump(status.rejections,'Expired queue item');continue}
  const k=keyOf(item),existing=map.get(k)
  if(cache[k]?.until>now&&cache[k].signature===fingerprint(item)){status.cached++;continue}
  if(existing){
   status.merged++
   if(existing.v10Ready||existing.tier<item.tier||existing.tier===item.tier&&((existing.time||0)>(item.time||0)||fingerprint(existing)===fingerprint(item)))continue
   item.queuedAt=existing.queuedAt
  }
  map.set(k,item)
 }
 return [...map.values()].sort((a,b)=>(b.time||b.searchTime||0)-(a.time||a.searchTime||0)||a.queuedAt-b.queuedAt)
}
export async function runAuto(env,ctx,now=Date.now()){
 if(env.AUTO_PUBLISH!=='true')return {state:'Automatic publishing disabled',disabled:true}
 const lock='auto-v9-lease',expires=String(Date.now()+240000)
 const acquired=await env.DB.prepare('INSERT INTO ledger_documents(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(ledger_documents.value AS INTEGER) < ?').bind(lock,expires,Date.now()).run()
 if(!acquired.meta?.changes)return {state:'Research already running',busy:true}
 try{
  return await cycle(env,ctx,now,expires)
 }catch(e){
  console.error('V10 cycle failed',e.name)
  await env.BUCKET.put('v10-last-error.json',JSON.stringify({at:iso(now),state:'Run failed. Check storage and Worker logs.',type:e.name}))
  throw e
 }finally{
  await env.DB.prepare('DELETE FROM ledger_documents WHERE key=? AND value=?').bind(lock,expires).run()
 }
}
async function cycle(env,ctx,now,expires){
 const slot=Math.floor(now/300000),hour=Math.floor(now/HOUR)
 const prev=await readJSON(env,STATUS,null)
 const state=await readJSON(env,STATE,null)
 const pending=state?.pending??await readJSON(env,'auto-v5-pending.json',[])
 if(!Array.isArray(pending))throw Error('Invalid queue')
 const health=state?.health||{}
 const cache=Object.fromEntries(Object.entries(state?.cache||{}).filter(([,v])=>v.until>now))
 const extra=!!env.supplemental
 const maxRequests=extra?16:12,budget={remaining:maxRequests,deadline:Number(expires)-155000}
 const bse={...state?.bse}
 const cursor=extra?{...bse}:{}
 const status={at:iso(now),hour,mode:'V12 finance desk',job:extra?'supplemental':'primary',maxRequests,phase:'continuous',window:{start:iso(now-WINDOW),end:iso(now)},
  sources:[],errors:[],rejections:{},queueInput:pending.length,merged:0,cached:0,attempts:0,pageRequests:0,
  newStories:0,accepted:[],market:prev?.market||{},tavily:prev?.tavily||null}
 // Scan four sources per tick within the same 12-request budget. The cursor advances only with a successful commit.
 const {group,next:nextCursor=state?.cursor||0,skipped}=extra?
  extraPlan(now,health,prev?.coverage?.lastChecked,!!bse.after):
  feedPlan(state?.cursor||0,health,now,prev?.coverage?.lastChecked)
 status.rotation={selected:group.map(f=>f[0]),skipped}
 status.calendar=prev?.calendar
 status.reading=(prev?.reading||[]).filter(x=>Date.parse(x.at)>now-7*24*HOUR)
 const incoming=[]
 const jobs=await Promise.allSettled(group.map(f=>bounded(budget,12000,signal=>fetchFeed(f,budget,now,cache,cursor,signal))))
 for(const [i,r] of jobs.entries()){
  const name=group[i][0]
  if(r.status==='rejected'){
   health[name]=failure(health[name],reason(r.reason),now)
   status.errors.push(name+' '+health[name].last)
  }else{
   if(name==='BSE announcements'){
    if(extra||!bse.after||!cursor.after)bse.after=cursor.after
    status.bse={at:iso(now),pending:!!bse.after,resumed:!!r.value.stats.resumed,parsed:r.value.stats.rawItems}
   }
   if(r.value.stats.partial)status.errors.push(name+' partial scan · '+r.value.stats.partial)
   if(name==='Finshots'){
    status.reading=readingList(r.value.rows,now)
    r.value.rows=r.value.rows.filter(a=>!a.time||now-a.time<RECOVERY)
   }
   delete health[name];status.sources.push(r.value.stats);incoming.push(...r.value.rows)
  }
 }
 status.bse??=prev?.bse
 status.benchmark=prev?.benchmark
 if(extra&&incoming.length){
  const sample=compareCoverage(incoming,(await read(env))?.stories||[],now)
  if(sample.sampled)status.benchmark=sample
 }
 if(!extra&&status.tavily?.hour!==hour&&budget.remaining>=2)incoming.push(...await tavily(env,now,status,budget,health))
 // Rotate exchange observations independently, retaining the last good snapshot on failure.
 const expand=prev?.market?.equities?.result===50&&budget.remaining>=5
 if(!extra&&env.AUTO_MARKET!=='false'&&(slot%3===1||expand)&&budget.remaining>=2){
  const kind=expand?'equities':['indices','equities','flows','filings'][Math.floor(slot/3)%4]
  const marketBudget={deadline:budget.deadline,remaining:Math.min(4,budget.remaining-1)},before=marketBudget.remaining
  const data=await collectMarket(env,now,marketBudget,incoming,[kind])
  budget.remaining-=before-marketBudget.remaining
  const result=data[kind]
  const ok=typeof result==='number'?result>0:typeof result==='string'&&/^\d{4}-\d\d-\d\d/.test(result)
  status.market[kind]={at:iso(now),result,ok,previousClose:data.previousClose,asOf:data.sessionDate||data.previousClose?.asOf||(['indices','flows'].includes(kind)&&ok?result:null),results:data.results,lastGood:ok?iso(now):status.market[kind]?.lastGood}
  if(!ok&&!data.previousClose||data.results?.failed||data.results==='Import failed')status.errors.push('Check exchange '+kind)
 }
 if(!extra&&env.V10_EXECUTOR==='worker'&&budget.remaining>=3&&Date.now()<budget.deadline&&
    (!status.calendar?.checks||!(Date.parse(status.calendar?.checked)>now-HOUR))){
  status.calendar=await calendarSnapshot(status.calendar,now,budget)
  for(const error of status.calendar.errors)status.errors.push('Economic calendar '+error)
 }
 const all=mergeQueue(pending,incoming,now,status,cache)
 const placements=new Map()
 const ready=[],next=[],pages=[],evidence=(state?.evidence||[]).filter(x=>x.time>=now-WINDOW)
 const survivingEvidence=evidence.length
 const remember=(a,n)=>{cache[keyOf(a)]={until:now+n,signature:fingerprint(a)}}
 const reject=(a,why)=>{
  bump(status.rejections,why)
  status.rejectionDetails??=[]
  if(status.rejectionDetails.length<25)status.rejectionDetails.push({reason:why,source:host(a.url),tier:a.tier,time:a.time,day:a.releaseDay,fields:a.timestampEvidence?.slice(0,4)})
  if(why!=='Future timestamp'&&!(a.releaseDay>ist(now)))remember(a,why==='Outside official day'?12*HOUR:30*60000)
 }
 for(const a of all){
  const route=editorial(a.title,a.tier,now-a.time)
  if(route.removed){bump(status.rejections,'Removed corporate notices');remember(a,WINDOW);continue}
  placements.set(a,route)
  if(a.retryAt>now){next.push(a);continue}
  const decision=assess(a,now)
  // Trusted RSS keeps the publisher headline on page inspection. Skip
  // fetching undated material already excluded by that same headline.
  if(decision==='Missing date'&&!a.listing){
   if(a.tier===2&&expansion.some(([name])=>name===a.label)&&!financial(a,route)){
    bump(status.rejections,'Off topic');remember(a,WINDOW);continue
   }
   pages.push(a);continue
  }
  status.attempts++
  if(decision==='ready')ready.push(a)
  else reject(a,decision)
 }
 // Distribute page requests across publishers before allowing a second slot.
 const seen=new Set(),first=[],later=[]
 for(const a of pages){
  const k=publisher(a.url)
  ;(seen.has(k)?later:first).push(a);seen.add(k)
 }
 const ordered=[...first,...later],limit=Math.min(extra?9:5,Math.max(0,budget.remaining-(extra?2:0)))
 next.push(...ordered.slice(limit))
 for(let start=0;start<limit;start+=4)await Promise.all(ordered.slice(start,Math.min(start+4,limit)).map(async a=>{
  if(Date.now()>=budget.deadline){next.push(a);return}
  status.attempts++;status.pageRequests++
  try{
   const result=await bounded(budget,12000,signal=>inspect(a,budget,now,signal))
   const why=assess(result,now)
   if(why!=='ready'||isPrivate(result)){
    reject(a,why==='ready'?'Sensitive record':why)
    if(a.tier===2&&why==='Outside rolling window'&&Number.isFinite(result.time)&&result.time<now-WINDOW&&expansion.some(([name])=>name===a.label))remember(a,12*HOUR)
    return
   }
   if(a.tier===3){
    remember(a,WINDOW)
    if(!result.pageMatched||!Number.isFinite(result.time)||!classifyCandidate(result,host(result.url))){reject(a,'Insufficient Tier 3 evidence');return}
    const {body,searchDescription,...proof}=result
    evidence.push({...proof,description:(proof.description||body||'').slice(0,700),risk:highRisk(result)})
   }else ready.push(result)
  }catch(e){
   const msg=reason(e)
   status.errors.push(host(a.url)+' '+msg)
   if(msg==='Resource budget exhausted'){next.push(a);return}
   if((a.attempts||0)<2&&/Timeout|Request failed|HTTP (429|5\d\d)/.test(msg)){
    next.push({...a,attempts:(a.attempts||0)+1,retryAt:now+300000*2**(a.attempts||0)})
   }else reject(a,msg)
  }
 }))
 status.expiredEvidence=(state?.evidence||[]).length-survivingEvidence
 const proof=[...new Map(evidence.map(a=>[a.url,a])).values()].sort((a,b)=>b.time-a.time)
 const waiting=[],paired=new Set()
 for(const a of proof){
  if(paired.has(a.url))continue
  const b=proof.find(x=>!paired.has(x.url)&&corroborates(a,x)&&corroborates(x,a))
  if(b){paired.add(b.url);paired.add(a.url);ready.push({...a,confirm:b})}
  else waiting.push(a)
 }
 status.awaitingCorroboration=waiting.length
 status.tierCounts=[1,2,3].map(tier=>({tier,queued:all.filter(a=>a.tier===tier).length}))
 status.rawItems=status.sources.reduce((n,r)=>n+r.rawItems,0)
 status.outsideRecovery=status.sources.reduce((n,r)=>n+r.outsideRecovery,0)
 // Do not let a bulk release consume every publication slot.
 const rank=new Map(ready.map(a=>{
  const r=placements.get(a)||editorial(a.title,a.tier,now-a.time)
  placements.set(a,r)
  return [a,r.main?0:r.routine?2:1]
 }))
 ready.sort((a,b)=>rank.get(a)-rank.get(b)||(b.time||0)-(a.time||0)||a.tier-b.tier)
 // Give deferred stories a chance on the next tick even on a busy day.
 const heldReady=ready.filter(a=>a.v10Ready).slice(0,8)
 if(heldReady.length)ready.splice(0,ready.length,...ready.filter(a=>!heldReady.includes(a)))
 ready.splice(12,0,...heldReady)
 status.candidates=all.length
 status.health=Object.fromEntries(Object.entries(health).filter(([k])=>feedOrigins.has(k)||k.startsWith('host:')))
 status.searchOnly=['Indian Express Business']
 status.worldFeeds=worldFeeds.map(([name])=>name)
 status.linkCheck=prev?.linkCheck
 // Optional details are budgeted separately and never gate trusted publication.
 const backlog=(state?.enrich||[]).filter(x=>recent(x.time,now))
 const retries=[],patches=[],tried=new Set()
 status.enrichment={attempted:0,matched:0,errors:[],recovered:0,expired:(state?.enrich||[]).length-backlog.length}
 const mayFetch=()=>Date.now()<budget.deadline&&env.V10_EXECUTOR==='worker'&&budget.remaining>=2&&status.enrichment.attempted<(extra?5:3)
 async function enhance(a){
  status.enrichment.attempted++;tried.add(a.url)
  try{
   const page=await bounded(budget,12000,signal=>inspect(a,budget,now,signal))
   if(!page.pageMatched||publisher(page.url)!==publisher(a.url)||page.dateConflict||isPrivate(page)||
      Number.isFinite(page.time)&&Math.abs(page.time-a.time)>3600000||
      page.releaseDay&&page.releaseDay!==ist(a.time)||overlap(a.title,page.pageTitle)<.55||
      nums(a.title)!==nums(page.pageTitle)||revision(a.title)!==revision(page.pageTitle)){
    status.enrichment.errors.push('Insufficient matching metadata');return
   }
   const detail=[page.description,page.body].filter(Boolean).map(x=>clean(x).slice(0,1200))
    .find(x=>!a.title.toLowerCase().includes(x.toLowerCase())&&!isPrivate({description:x})&&!/Headline only|No further details/.test(checkedBrief(a.title,x)[0]))
   if(!detail){status.enrichment.errors.push('No usable excerpt');return}
   status.enrichment.matched++
   return detail
  }catch(e){status.enrichment.errors.push(reason(e))}
 }
 // Reserve one opportunity for older work before processing fresh headlines.
 async function retry(x){
  if(!mayFetch()||x.due>now){retries.push(x);return}
  const detail=await enhance(x)
  if(detail){
   const [summary,impact]=checkedBrief(x.title,detail)
   patches.push({url:x.url,title:x.title,event:x.event,summary,impact,at:now})
   status.enrichment.recovered++
  }else if(x.attempts<2)retries.push({...x,attempts:x.attempts+1,due:now+15*60000})
  else status.enrichment.exhausted=(status.enrichment.exhausted||0)+1
 }
 const due=backlog.findIndex(x=>x.due<=now)
 if(due>=0)await retry(backlog.splice(due,1)[0])
 for(const a of ready){
  if(!mayFetch())break
  if(a.tier!==2||!a.feed||a.pageMatched||a.listing||!financial(a,placements.get(a))||tried.has(a.url)||/\.(pdf|xml|zip)($|\?)/i.test(a.url)||(a.feedDescription||'').length>90&&a.feedDescription!==a.title&&!/Headline only|No further details/.test(checkedBrief(a.title,a.feedDescription)[0]))continue
  const detail=await enhance(a)
  if(detail)a.description=detail
 }
 for(const x of backlog)await retry(x)
 const probe=ready.find(a=>!a.pageMatched&&!a.listing&&a.feed)
 if(Date.now()<budget.deadline&&!extra&&probe&&budget.remaining>=3&&env.V10_EXECUTOR==='worker'){
  const result={at:iso(now),url:probe.url}
  try{
   await bounded(budget,12000,async signal=>{
   const {response}=await fetchSafe(probe.url,budget,signal)
   result.http=response.status
   result.type=response.headers.get('content-type')?.split(';')[0]||'unknown'
   result.mismatch=/\.(pdf|xml|zip)($|\?)/i.test(probe.url)&&result.type==='text/html'
   await response.body?.cancel()
   })
  }catch(e){result.error=reason(e)}
  status.linkCheck=result
 }
 status.fetches=maxRequests-budget.remaining
 status.networkWindowUsedMs=Date.now()-(Number(expires)-240000)
 if(Date.now()>=budget.deadline)status.errors.push('Network deadline reached · unfinished work retained')
 status.coverage={total:feeds.length,lastChecked:{...prev?.coverage?.lastChecked}}
 status.coverage.details={...prev?.coverage?.details}
 for(const s of status.sources){
  status.coverage.lastChecked[s.name]=s.at
  if(expansion.some(([name])=>name===s.name))status.coverage.details[s.name]=s
 }
 status.coverage.alternatives=backups.map(([name],i)=>({
  source:i?'Financial Express':'Moneycontrol',alternative:name,at:status.coverage.lastChecked[name]||null,
  available:!health[name]&&Date.parse(status.coverage.lastChecked[name])>now-HOUR
 }))
 status.coverage.recent=feeds.filter(([name])=>Date.parse(status.coverage.lastChecked[name])>now-HOUR).length
 // Positive-only lookup for titles already observed in committed history.
 // Never infer absence. Unknown titles always take the full historical path.
 const dates=[now,now-RECOVERY].map(t=>dateTag(ist(t)).toLowerCase()+'|')
 const recentTitles=new Set((state?.recentTitles||[]).filter(k=>dates.some(d=>k.startsWith(d))))
 const outcome=await atomic({...env,collectionLease:expires},async tx=>{
  if(Date.now()>=Number(expires))throw Error('Expired lease')
  const record=structuredClone(status),carry=next.slice(),committedCache={...cache}
  const known=new Set(recentTitles),newest=new Set(),enrich=retries.slice()
  let hits=0
  const audit=(a,why)=>{
   if(a.tier>2||isPrivate(a)||!recent(a.time,now))return
   record.review??=[]
   if(record.review.length<10)record.review.push({source:a.label,reason:why,headline:a.title.slice(0,160)})
  }
  // Cheap filter before any archive read or full-text identity work.
  const eligible=[]
  for(const a of ready){
   const mark=()=>{committedCache[keyOf(a)]={until:now+WINDOW,signature:fingerprint(a)}}
   if(!financial(a,placements.get(a))){mark();bump(record.rejections,'Off topic');audit(a,placements.get(a)?.reason||'Off topic');continue}
   if(directory(a.url)&&!a.listing){mark();bump(record.rejections,'Directory without listing');continue}
   const s=makeStory(a,now,a.confirm,placements.get(a))
   const cachedTitle=newsKey(s[2],dateOf(s))
   if(known.has(cachedTitle)){newest.add(cachedTitle);mark();hits++;bump(record.rejections,'Duplicate');continue}
   eligible.push({a,s,mark})
  }
  // Reuse the same parsed archive and metadata in staging. This snapshot
  // lives inside a single transaction and is rebuilt on a revision conflict.
  const snapshot=eligible.length?{archive:await archiveRead(tx),current:await read(tx),expired:await readJSON(tx,'expired-event-index-v1.json',[])}:null
  const rows=snapshot?[...snapshot.archive.stories,...(snapshot.current?.stories||[]),...snapshot.expired]:[]
  const titles=new Set(),events=new Set(),links=new Set(),aliases=new Set(),urls=new Set()
  // Titles and links are date-scoped. Keep event IDs across the entire
  // archive and check confirmation URLs everywhere, including expired items.
  const days=new Set(eligible.map(x=>dateOf(x.s)))
  const checkURLs=eligible.some(x=>x.a.confirm)
  const aliasDays=new Set(eligible.map(x=>alias(x.s)).filter(Boolean).map(x=>x.slice(0,10)))
  for(const s of rows){
   const e=s[1].match(/ \| event=([^|]+)/i)?.[1].trim()
   if(e)events.add(e)
   if(checkURLs)urls.add(s[6])
   if(aliasDays.size&&aliasDays.has(e?.slice(-10))){const a=alias(s);if(a)aliases.add(a)}
   const d=dateOf(s)
   if(!days.has(d))continue
   const key=newsKey(s[2],d);titles.add(key);if(newest.size<1600)newest.add(key)
   links.add(s[6]+'|'+d+'|'+norm(s[2]))
  }
  // Prefer a written source over the publisher's shorter video recap
  // even when the video carries a newer RSS timestamp. Keep rank otherwise.
  if(eligible.some(x=>/\/video/i.test(x.a.url)||/\b(?:strikes?|airstrikes?|attacks?)\b/i.test(x.a.title))){
   const clips=new LedgerEvents().recapRows(eligible.map(x=>x.s))
   eligible.sort((a,b)=>Number(clips.has(a.s))-Number(clips.has(b.s)))
  }
  let published
  const fresh=[],accepted=[],clusters=new Map()
  for(const {a,s} of eligible){
   const id=newsKey(s[2],dateOf(s))
   if(!clusters.has(id))clusters.set(id,new Set())
   clusters.get(id).add(a.url)
  }
  for(const {a,s,mark} of eligible){
   if(a.confirm&&(urls.has(a.confirm.url)||urls.has(a.url))){mark();bump(record.rejections,'Duplicate');continue}
   const titleKey=newsKey(s[2],dateOf(s))
   if(titles.has(titleKey)){mark();bump(record.rejections,'Duplicate');continue}
   const supporting=[...(clusters.get(titleKey)||[])].find(u=>url(u)&&!directory(u)&&publisher(u)!==publisher(a.url)&&u.length<600)
   if(supporting&&!a.confirm&&s[4].length<1300)s[4]+=' Also reported by '+host(supporting)+' '+supporting
   if(!valid(s)){bump(record.rejections,'Invalid story format');continue}
   const k=newsKey(s[2],dateOf(s)),event=meta(s).event,link=s[6]+'|'+dateOf(s)+'|'+norm(s[2])
   // Exact historical checks first; only build a semantic index when needed.
   if(aliases.has(alias(s))||events.has(event)||titles.has(k)||links.has(link)||a.confirm&&urls.has(a.confirm.url)||
    (published??=LedgerEvents.forCandidates(rows,eligible.map(x=>x.s))).find(s)){
    mark();bump(record.rejections,'Duplicate');continue
   }
   if(fresh.length>=(extra?64:40)){
    delete committedCache[keyOf(a)]
    const {body,...held}=a
    carry.push({...held,v10Ready:true});continue
   }
   mark()
   if(alias(s))aliases.add(alias(s))
   published.add(s);titles.add(k);events.add(event);links.add(link);urls.add(s[6]);fresh.push(s)
   newest.add(k)
   if(env.V10_EXECUTOR==='worker'&&a.tier===2&&a.feed&&!a.pageMatched&&recent(a.time,now)&&!/\.(pdf|xml|zip)($|\?)/i.test(a.url)&&
      (/Headline only|No further details|headline does not confirm|The feed gives no/.test(s[3])||norm(s[3].replace(/^Summary: /,''))===norm(s[2]))){
    enrich.push({url:a.url,title:s[2],time:a.time,tier:2,event,attempts:tried.has(a.url)?1:0,due:now+(tried.has(a.url)?600000:0)})
   }
   accepted.push({url:a.url,tier:a.tier,source:a.label,time:a.time,day:a.releaseDay,firstSeen:a.queuedAt,
    checkedAt:now,timestamps:a.timestampEvidence?.slice(0,8),confirmation:a.confirm?.url,supporting})
  }
  const staged=fresh.length?await stageEdition({...tx,v10:true},fresh,true,snapshot):{added:[],notifications:[]}
  if(staged.added.length!==fresh.length)throw Error('Edition consistency failure')
  record.enrichment.pending=enrich.length
  if(patches.length){
   const prior=await readJSON(tx,'v12-briefs.json',[])
   await tx.BUCKET.put('v12-briefs.json',JSON.stringify([...patches,...prior.filter(x=>x.at>now-14*RECOVERY)].slice(0,500)))
  }
  record.archiveWork={indexHits:hits,scanned:rows.length,eligible:eligible.length,semanticIndex:!!published};record.quality={dashboard:fresh.filter(s=>meta(s).placement==='dashboard').length,routine:fresh.filter(s=>meta(s).placement==='routine').length,recovered:fresh.filter(s=>Number(meta(s).published)<now-WINDOW).length,sample:fresh.length,headlineOnly:fresh.filter(s=>s[3].includes('Headline only')).length,unknownImpact:fresh.filter(s=>/does not establish|Market impact: Unclear/.test(s[4])).length,directoryOnly:fresh.filter(s=>directory(s[6])).length}
  record.quality.global=fresh.filter(s=>s[0]==='Global').length
  record.accepted=accepted;record.newStories=fresh.length;record.deferredCandidates=carry.length
  record.state=(record.errors.length||!['Reported','Already claimed'].includes(record.tavily?.state)||Object.keys(record.health).length||Object.values(record.market).some(x=>!x.ok&&!x.previousClose)?'Degraded':'Checked')+' · '+fresh.length+' published · '+waiting.length+' awaiting corroboration'
  const hourly=prev?.hour===hour?structuredClone(prev.hourly):{published:0,attempts:0,batches:0,rejections:{},pageRequests:0}
  for(const [k,n] of Object.entries(record.rejections))bump(hourly.rejections,k,n)
  hourly.batches++;hourly.published+=fresh.length;hourly.attempts+=record.attempts;hourly.pageRequests+=record.pageRequests
  hourly.remaining=carry.length+waiting.length
  hourly.rejected=Object.values(hourly.rejections).reduce((a,b)=>a+b,0)
  record.hourly=hourly
  const date=ist(now),daily=prev?.daily?.date===date?{...prev.daily}:{date}
  const totals={...record.quality,
   primaryChecks:Number(!extra),extraChecks:Number(extra),indexHits:hits,
   fullScans:Number(rows.length>0),bseContinuations:Number(record.bse?.at===record.at&&record.bse.resumed),
   pageRequests:record.pageRequests,briefAttempts:record.enrichment.attempted,briefRecovered:record.enrichment.recovered,
   briefExhausted:record.enrichment.exhausted||0,noticesRemoved:(record.rejections['Removed corporate notices']||0)+record.sources.reduce((n,x)=>n+(x.removedNotices||0),0),
   offTopic:record.rejections['Off topic']||0,duplicates:record.rejections.Duplicate||0,
   review:fresh.filter(s=>s[4].includes('figures need review')).length,
   probes:Number(record.linkCheck?.at===iso(now)),linkWarnings:Number(record.linkCheck?.at===iso(now)&&!!(record.linkCheck.error||record.linkCheck.mismatch))}
  for(const [key,n] of Object.entries(totals))daily[key]=(daily[key]||0)+n
  record.daily=daily
  record.coverage.overdue=feeds.map(f=>f[0]).filter(k=>!(Date.parse(record.coverage.lastChecked[k])>now-2*HOUR))
  if(record.coverage.overdue.length)record.state=record.state.replace('Checked','Degraded')
  await tx.BUCKET.put('v102-quality/'+date,JSON.stringify(daily))
  // Bound the review history to one document per day, with enough detail
  // to distinguish a fresh lead from an already-listed story or a rejection.
  if(record.review?.length||record.benchmark?.at===record.at){
   const reviewKey='v12-review/day-'+date
   const samples=await readJSON(tx,reviewKey,[])
   samples.push({at:record.at,rejected:record.review||[],benchmark:record.benchmark?.at===record.at?record.benchmark:undefined})
   await tx.BUCKET.put(reviewKey,JSON.stringify(samples.slice(-48)))
  }
  await tx.BUCKET.put(STATE,JSON.stringify({pending:carry,bse,enrich,recentTitles:[...new Set([...fresh.map(s=>newsKey(s[2],dateOf(s))),...newest,...known])].slice(0,1600),health,cache:committedCache,evidence:waiting,cursor:nextCursor}))
  await tx.BUCKET.put(STATUS,JSON.stringify(record))
  if(accepted.length)await tx.BUCKET.put('v10-publications/'+now+'-'+crypto.randomUUID(),JSON.stringify(accepted))
  return {record,staged}
 })
 if(outcome.record.newStories){
  const stored=await read(env)
  const ids=new Set(stored?.stories.map(s=>meta(s).event))
  if(!outcome.staged.added.every(s=>ids.has(meta(s).event)))throw Error('Post-commit edition readback failed')
 }
 {
  const task=sendPush(env,outcome.staged.notifications).then(result=>
   (outcome.staged.notifications.length||result.matched||result.waiting||result.expired||result.failed)?env.BUCKET.put('v10-push.json',JSON.stringify({at:iso(now),...result})):null
  ).catch(async e=>{
   console.error('Push delivery failure',e.name)
   await env.BUCKET.put('v10-push.json',JSON.stringify({at:iso(now),error:e.name}))
  })
  if(ctx?.waitUntil)ctx.waitUntil(task);else await task
 }
 console.log(JSON.stringify({version:"12",job:status.job,at:status.at,counts:outcome.record.hourly,fetches:status.fetches,errors:status.errors}))
 return outcome.record
}
