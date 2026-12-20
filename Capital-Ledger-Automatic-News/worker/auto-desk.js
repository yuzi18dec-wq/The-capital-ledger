import {calendar,localStamp,indianAuthority,officialFields} from './dates.js';
import {collectMarket} from './market.js';
// Source-only independent desk. No AI calls. Keep the existing core, auth, storage and cron.
import {read,readJSON,archiveRead,publish,valid,equivalent,meta,withinRetention} from './core.js';
const PRIMARY=['nseindia.com','nseindia.in','bseindia.com','sebi.gov.in','rbi.org.in','federalreserve.gov','pib.gov.in','mospi.gov.in','sec.gov','treasury.gov','bls.gov','bea.gov','nsdl.co.in','icra.in','careratings.com','crisilratings.com','indiaratings.co.in','cci.gov.in','ibbi.gov.in','nclt.gov.in','mca.gov.in','dgft.gov.in','finmin.gov.in','adanienterprises.com','adani.com','ecb.europa.eu','imf.org','worldbank.org','bankofengland.co.uk','eia.gov'];
const NEWS=['livemint.com','economictimes.indiatimes.com','business-standard.com','reuters.com','apnews.com','moneycontrol.com','cnbctv18.com','ndtvprofit.com','thehindubusinessline.com','financialexpress.com','ft.com','bloomberg.com','cnbc.com','wsj.com','bbc.com','bbc.co.uk','bbci.co.uk','asia.nikkei.com'];
const FEEDS=[['NSE announcements','https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml'],['NSE financial results','https://nsearchives.nseindia.com/content/RSS/Financial_Results.xml'],['SEBI','https://www.sebi.gov.in/sebirss.xml'],['RBI press releases','https://rbi.org.in/pressreleases_rss.xml'],['RBI notifications','https://rbi.org.in/notifications_rss.xml'],['Federal Reserve','https://www.federalreserve.gov/feeds/press_all.xml'],['SEC','https://www.sec.gov/news/pressreleases.rss'],['ECB','https://www.ecb.europa.eu/rss/press.html']];
const NEWS_FEEDS=[['Business Standard companies','https://www.business-standard.com/rss/companies-101.rss'],['ET industry','https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms'],['Economic Times','https://economictimes.indiatimes.com/rssfeedstopstories.cms'],['ET Markets','https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms'],['Mint','https://www.livemint.com/rss/news'],['Mint Markets','https://www.livemint.com/rss/markets'],['Moneycontrol','https://www.moneycontrol.com/rss/business.xml'],['CNBC','https://www.cnbc.com/id/10001147/device/rss/rss.html'],['BBC Business','https://feeds.bbci.co.uk/news/business/rss.xml'],['ET Economy','https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms'],['Mint Companies','https://www.livemint.com/rss/companies'],['CNBC World','https://www.cnbc.com/id/100727362/device/rss/rss.html'],['Financial Express','https://www.financialexpress.com/feed/'],['Business Standard','https://www.business-standard.com/rss/home_page_top_stories.rss']];
const GROUPS=[['economictimes.indiatimes.com','livemint.com','business-standard.com','moneycontrol.com','thehindubusinessline.com'],['reuters.com','apnews.com','ft.com','bloomberg.com','wsj.com','bbc.com','asia.nikkei.com'],['cnbctv18.com','ndtvprofit.com','financialexpress.com','moneycontrol.com','business-standard.com']];
const QUERIES=['India NSE BSE corporate announcements material acquisition order capex funding earnings credit rating','India IPO SEBI DRHP RHP observations offer allotment listing','India RBI SEBI cabinet trade fiscal policy regulation government','India companies corporate earnings debt refinancing ratings governance exchange filings','Global Federal Reserve ECB US Treasury trade policy sanctions central bank economic releases','India financial regulation SEBI RBI NSE BSE prominent corporate announcement'];
const clean=x=>String(x??'').replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '})[m]).replace(/\s+/g,' ').trim();
const norm=x=>clean(x).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function domain(s,ds){try{const h=new URL(s).hostname;return ds.find(d=>h===d||h.endsWith('.'+d))||''}catch{return ''}}
function url(s){try{let u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.port||!domain(s,[...PRIMARY,...NEWS]))return '';u.hash='';for(let k of [...u.searchParams.keys()])if(/^utm_|^fbclid$/i.test(k))u.searchParams.delete(k);return u.href}catch{return ''}}
const ist=t=>new Date(t+19800000).toISOString().slice(0,10);
const dateTag=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export function pubTime(s){s=clean(s);
 if(/^\d{4}-\d\d-\d\d[T ]/.test(s)&&!calendar(s.slice(0,10)))return NaN;
 if(/\bIST$/i.test(s)&&Number.isFinite(localStamp(s)))return localStamp(s);if(/^(?:\d{10}|\d{13})$/.test(s))return Number(s)*(s.length===10?1000:1);
 s=s.replace(/\s*\([^)]*\)$/,'').replace(/\bIST$/i,'+0530').replace(/(\d) (GMT|UTC)$/i,'$1 +0000');
 if(!s||! /\d{1,2}:\d{2}/.test(s)||!/(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC|IST)(?:\s*\([^)]*\))?$/i.test(s))return NaN;return Date.parse(s.replace(/\bIST$/i,'+0530'))}
const HOUR=3600000, RECOVERY=24*HOUR;
const highRisk=a=>a.risk||/\b(?:is believed to|is looking to|is in discussions|weighs|is exploring|might be|is said to|may reportedly|likely to|reportedly|is expected to)\b/i.test(a.title)||/\b(?:may|might|could|likely to|in talks to|said to|is considering|plans? reportedly|set to)\s+(?:be\s+)?(?:invest|acquire|merge|buy|raise|cut|increase|sell|launch|sign|take|approve|announce|impose|win|lay off|halt|exit|expand)\b/i.test([a.originalTitle,a.title].join(' '))||[a.originalTitle,a.title,a.description,a.feedDescription,a.body?.slice(0,600)].some(t=>/\b(?:anonymous|unnamed sources?|unconfirmed|alleg(?:ed|es|ations?)|reportedly|rumou?rs?|sources? (?:say|said|familiar|told)|people (?:familiar|with knowledge)|according to sources|mulls|may be considering|could (?:buy|sell|acquire|merge|launch|raise|take over)|denies|claims? that|according to people|insiders say|speculation|report suggests)\b/i.test(t||''));
const significant=a=>{
 const r=classifyCandidate(a,domain(a.url,[...PRIMARY,...NEWS]));
 return !!r&&!/Market snapshot|Liquidity operations/.test(r[1])&&!/weekly (?:loss|gain)|roundup|market today|week ahead/i.test(a.title);
};
const dated=a=>!!a.dateOnly&&indianAuthority(domain(a.url,PRIMARY))&&!!calendar(a.releaseDay);
const current=(a,now)=>dated(a)?a.releaseDay===ist(now):recent(a.time,now);
function eligibleTime(a,start,end){if(dated(a))return significant(a);return inWindow(a,start,end)||(Number.isFinite(a.time)&&a.time>=end-RECOVERY&&a.time<start&&significant(a));}
const recent=(t,now)=>Number.isFinite(t)&&t<=now&&t>now-RECOVERY;
function inWindow(a,start,end){return Number.isFinite(a.time)&&a.time>=start&&a.time<end;}
function priority(a,now){const host=domain(a.url,[...PRIMARY,...NEWS]);const r=classify(a.title,host);if(!a.feed&&recent(a.searchTime,now))a={...a,time:a.searchTime};return (Number.isFinite(a.time)&&now-a.time<=HOUR?200: Number.isFinite(a.time)&&now-a.time<=2*HOUR?100:0)+(r?40:0)+(r&&!/Market snapshot|Liquidity operations/.test(r[1])?20:0)+(domain(a.url,PRIMARY)?8:5)+(a.feed?5:0)+(a.queuedAt?Math.min(20,(now-a.queuedAt)/HOUR):0)+(Number.isFinite(a.time)?Math.max(0,10-(now-a.time)/HOUR):0);}

function xml(s,k){return clean(s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+k+'>','i'))?.[1]||'')}
export function feedItems(raw,label,now,stats={}){
 const entries=[...raw.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)];
 Object.assign(stats,{rawItems:entries.length,invalidItems:0,outsideRecovery:0,dateOnly:0,conflicts:0});
 const rows=[];
 for(const [,tag,b] of entries){
  const links=[...b.matchAll(/<link\b[^>]*>/gi)].map(x=>attributes(x[0]));
  const link=url(xml(b,'link')||links.find(x=>x.href&&(!x.rel||x.rel==='alternate'))?.href||xml(b,'guid'));
  const title=xml(b,'title');
  if(!title||!link){stats.invalidItems++;continue;}
  const own=indianAuthority(domain(link,PRIMARY))
  const fields=['pubDate','dc:date','published','dcterms:issued','dc:issued','publicationDate'].map(k=>({kind:k,raw:xml(b,k)})).filter(x=>x.raw)
  const feedDays=own?[...new Set(fields.map(x=>calendar(x.raw)).filter(Boolean))]:[]
  const stamps=fields.map(x=>({...x,time:Number.isFinite(pubTime(x.raw))?pubTime(x.raw):own?localStamp(x.raw):NaN})).filter(x=>Number.isFinite(x.time));
  const times=stamps.map(x=>x.time);
  const conflict=times.length>1&&Math.max(...times)-Math.min(...times)>300000||feedDays.length>1||times.length>0&&feedDays.some(d=>d!==ist(Math.min(...times)));
  const time=times.length&&!conflict?Math.min(...times):null;
  if(time!==null&&!recent(time,now)){stats.outsideRecovery++;continue;}
  if(conflict)stats.conflicts++
  else if(time===null&&feedDays.length===1)stats.dateOnly++
  rows.push({title,url:link,time,feedDays,feedTimes:stamps,feedConflict:conflict,label,feed:true,feedDescription:(xml(b,'description')||xml(b,'summary')).slice(0,1500),feedAuthor:xml(b,'dc:creator')||xml(b,'name')});
 }
 return rows;
}
function sameApproval(a,b){
 const tokens=t=>norm(t).split(' ').filter(w=>w.length>3&&!/^(?:bank|stake|acquire|proposal|about|deal|approves|approved|gets|stock|market|news|business|today|shares|acquisition|approval|percent|limited)$/.test(w));
 const approval=t=>/\brbi\b/i.test(t)&&/\b(?:nod|approves?|approval|clears?)\b/i.test(t)&&/acqui|stake/i.test(t)&&!/\b(?:not|denied|withdrawn|revoked|rejects?|extends?|expired|seeks?|awaits?)\b/i.test(t);
 return approval(a)&&approval(b)&&nums(a)&&nums(a)===nums(b)&&new Set(tokens(a).filter(w=>tokens(b).includes(w))).size>=3;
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
function sameEvent(o,t,u,d){
 if(!Array.isArray(o)||o.length!==7)return false
 const prior=dateOf(o),day=d?.toLowerCase().replace(/^0/,'')
 const sameURL=url(o[6])===u,exact=norm(o[2])===norm(t)
 if(sameURL&&exact&&!(prior&&day&&prior!==day&&/market snapshot|closing bell|auction results|weekly statistical supplement|daily report/i.test(t)))return true
 if(prior&&day&&prior!==day)return Math.abs(Date.parse(prior)-Date.parse(day))<=86400000&&!!sameApproval(o[2],t)&&revision(t)===revision(o[2])
 if(exact)return true
 if(revision(t)!==revision(o[2])||nums(t)!==nums(o[2]))return false
 if(/\b(?:rise|rises|gains|up|increases|approves|acquires)\b/i.test(t)!==/\b(?:rise|rises|gains|up|increases|approves|acquires)\b/i.test(o[2])&&!sameApproval(o[2],t))return false
 return !!sameApproval(o[2],t)||overlap(o[2],t)>=(sameURL ? .67 : .80)
}
export function duplicate(s,rows){return rows.some(o=>equivalent(o,s)||sameEvent(o,s[2],url(s[6]),dateOf(s)))}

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
async function limitedText(r,limit=400000){if(!r.body)return '';const rd=r.body.getReader(),dec=new TextDecoder();let size=0,out='';try{while(size<limit){const {done,value}=await rd.read();if(done)break;const chunk=value.subarray(0,limit-size);size+=chunk.length;out+=dec.decode(chunk,{stream:true});}return out+dec.decode()}finally{try{await rd.cancel()}catch{}}}
async function fetchSafe(u,budget){for(let n=0;n<=2;n++){if(!url(u))throw Error('disallowed source');if(budget){if(budget.remaining<=0)throw Error('Resource budget exhausted');budget.remaining--;}let r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Accept:'text/html, application/rss+xml, application/xml, text/xml, */*'}});if(r.status>=300&&r.status<400){let next=r.headers.get('location');if(!next)throw Error('redirect missing target');try{await r.body?.cancel()}catch{};u=new URL(next,u).href;continue;}if(!r.ok){try{await r.body?.cancel()}catch{}throw Error('HTTP '+r.status);}return {response:r,url:url(u)}}throw Error('too many redirects')}
function attributes(tag){let a={};for(let m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))a[m[1].toLowerCase()]=m[2]??m[3]??m[4];return a}
export function articleInfo(html,host=''){
 const days=[],official=indianAuthority(host);
 let title='', dates=[], timestampEvidence=[], description='', author='', body='';
 const add=(kind,raw)=>{let time=pubTime(raw);
 if(official&&!Number.isFinite(time))time=localStamp(raw);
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
 const good=dates.filter(Number.isFinite),conflict=good.length>1&&Math.max(...good)-Math.min(...good)>300000;return {title,time:good.length&&!conflict?Math.min(...good):NaN,dateConflict:conflict,days:[...new Set(days)],timestampEvidence,description,author,body:body.slice(0,12000)};
}
async function search(env,now,primary,health){
 const hour=Math.floor(now/3600000); const q=primary?QUERIES[Math.floor(hour/4)%QUERIES.length]:["India corporate earnings acquisitions orders capital raising IPO actual announcements","India economy RBI SEBI fiscal policy trade inflation banking actual developments","Global economy central banks trade sanctions earnings financial markets actual developments"][hour%3];
 const domains=(primary?PRIMARY:GROUPS[Math.floor(hour/3)%GROUPS.length]).filter(h=>!(health['host:'+h]?.retryAt>now));
 if(!domains.length)throw Error('No active search domains');
 const r=await fetch('https://api.tavily.com/search',{method:'POST',headers:{Authorization:'Bearer '+env.TAVILY_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({query:q,topic:primary?'general':'news',time_range:primary?'week':'day',search_depth:'basic',auto_parameters:false,max_results:15,include_domains:domains,include_answer:false,include_raw_content:false}),signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Error('Tavily HTTP '+r.status);
 const data=await r.json();return (data.results||[]).map(x=>({url:url(x.url),title:clean(x.title),label:domain(x.url,primary?PRIMARY:NEWS),feed:false,searchDescription:clean(x.content).slice(0,700),searchTime:pubTime(x.published_date)})).filter(x=>x.url&&x.title&&x.label);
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
export function editorialScore(a,now){
 const host=domain(a.url,PRIMARY)||domain(a.url,NEWS),rule=classifyCandidate(a,host);
 if(!host||!rule||!current(a,now))return 0;
 const material=/Market snapshot|Liquidity operations/.test(rule[1])?3:4;
 const credibility=domain(a.url,PRIMARY)?5:4;
 const freshness=dated(a)?4:now-a.time<12*3600000?5:now-a.time<24*3600000?4:3;
 // Novelty is enforced separately by archive comparison; this is a rule-based proxy.
 const relevance=/Market snapshot|Liquidity operations/.test(rule[1])?3:5;
 return material*5+credibility*5+relevance*4+freshness*3+15;
}
const agency=a=>a.wire||/\b(?:reuters|associated press|pti|afp|bloomberg|press trust of india|ians|ani|dow jones)\b/i.test([a.author,a.feedAuthor,a.description?.slice(0,100)].join(' '));
const family=h=>/^bbc/.test(h)?'bbc':h;
const usable=a=>!!url(a.url)&&!!clean(a.title)&&(Number.isFinite(a.time)||dated(a))&&!a.dateConflict&&(a.pageMatched||a.feedOnly);
const independentText=a=>clean(a.description||a.body||'').slice(0,600);
function identity(rule,title,date){let t=norm(title),h=2166136261;for(let c of t){h=Math.imul(h^c.charCodeAt(0),16777619)}return norm(rule[1]).replace(/ /g,'-')+'-'+(h>>>0).toString(36)+'-'+date}
export function corroborates(a,b){
 const h1=domain(a.url,NEWS),h2=domain(b.url,NEWS)||domain(b.url,PRIMARY);
 if(!Number.isFinite(a.time)||!Number.isFinite(b.time)||!h1||!h2||family(h1)===family(h2)||!a.pageMatched||!b.pageMatched||!usable(a)||!usable(b)||Math.abs(a.time-b.time)>RECOVERY||agency(a)||agency(b)||highRisk(b))return false;
 const t=independentText(a),u=independentText(b);
 if(!a.author||(!b.author&&!domain(b.url,PRIMARY))||norm(a.author)===norm(b.author)||words(t).size<8||words(u).size<8||similarity(t,u)>.8||norm(a.title)===norm(b.title))return false;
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
export function story(a,now,confirm=null){
 const primary=domain(a.url,PRIMARY),host=primary||domain(a.url,NEWS);
 if(!host||!usable(a)||!current(a,now)||(highRisk(a)&&(!confirm||!corroborates(a,confirm))))return null;
 const rule=classifyCandidate(a,host);if(!rule)return null;
 const d=dated(a)?a.releaseDay:ist(a.time),title=a.title.replace(/\s+[|–-]\s+(?:SEBI|RBI|Federal Reserve Board)$/i,'').trim(),label=primary?'Primary source':confirm?'Corroborated reporting':'Trusted publisher reporting';
 const basis=a.feedOnly?'Publisher feed headline': 'Publisher page headline';
 const original=dated(a)?'Official release '+dateTag(d)+' (time undisclosed)':new Date(a.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'
 const details=clean(a.description||a.feedDescription||'')
 const brief=details&&details.length<=420&&words(details).size>=6&&norm(details)!==norm(title)&&
  [...words(title)].some(k=>k.length>=4&&words(details).has(k))&&!/subscribe|sign in|cookie|javascript enabled|paywall|access denied/i.test(details)?
  details.split(/(?<=[.!?])\s/)[0].split(/\s+/).length<=25?details.split(/(?<=[.!?])\s/)[0]:'':''
 const summary='Summary: '+(brief?host+' reports “'+brief+'”':basis+' from '+host+'. No additional details available.')+' · '+original+
  (dated(a)?' · Date-only notice':a.time<Math.floor(now/HOUR)*HOUR-2*HOUR?' · Recovered coverage.':'')
 const company=clean(a.company||title.match(/^(.{2,65}?)\s+(?:reports?|posts?|announces?|wins?|invests?|acquires?|raises?|secures?|files?|to invest|to acquire)\b/i)?.[1]||'').replace(/[|=]/g,' ')
 const stamps=' | discovered='+a.queuedAt+' | checked='+now+(dated(a)?' | dayOnly='+d:' | published='+a.time)
 const tags=stamps+' | rank='+editorialScore(a,now)+(company&&['Companies','IPO'].includes(rule[0])?' | company='+company.slice(0,80):'')

 const concept=/Earnings|Expansion|Corporate action/.test(rule[1])?'Cash flow, ROIC and valuation':/Debt|Credit|Liquidity|Monetary/.test(rule[1])?'Credit risk, yields and discount rates':/Politics|Policy|Supply|Regulation/.test(rule[1])?'Policy transmission, supply shocks and sector exposure':'Risk, demand and asset pricing';
 const impact='Market impact: '+rule[3]+' Related measure — '+concept+'.'+(primary?'':confirm?' Corroborating report: '+confirm.url+(domain(confirm.url,PRIMARY)?'. Official source matched.':'. Primary confirmation pending.'):' Publisher reporting; primary confirmation not established.')+' This is a rule-based watchpoint, not an issuer-specific forecast.';
 const s=[rule[0],rule[1]+' · '+dateTag(d)+' · '+label+' | event='+identity(rule,title,d)+tags,title,summary,impact,label+' · '+a.label+' · '+dateTag(d),a.url];return valid(s)&&withinRetention(s)?s:null;
}
async function writeStatus(env,status,updates=[]){
 const phaseKey='independent-research-'+status.phase+'.json';

 const other=await readJSON(env,'independent-research-'+(status.phase==='discovery'?'verification':'discovery')+'.json',null);
 const prev=await readJSON(env,'independent-research-status.json',null);
 const same=prev?.window?.end===status.window?.end&&prev.mode===status.mode;
 const hourly=same?{...prev.hourly}:{published:0,processed:0,batches:0,rejections:{}};
 if(status.phase==='verification'){hourly.published=(hourly.published||0)+status.newStories;hourly.processed=(hourly.processed||0)+(status.verifiedDocuments||0);hourly.batches=(hourly.batches||0)+1;hourly.rejections={...(hourly.rejections||{})};for(const [k,v] of Object.entries(status.rejections))hourly.rejections[k]=(hourly.rejections[k]||0)+v;}
 if(status.phase==='verification'){
  hourly.attempts=(hourly.attempts||0)+status.attemptedURLs.length;
  hourly.urls=[...new Set([...(hourly.urls||[]),...status.attemptedURLs])];
  hourly.distinctURLs=hourly.urls.length;
 }
 hourly.accepted=[...(hourly.accepted||[]),...(status.newStories?status.accepted:[])]
 hourly.matchedPages=(hourly.matchedPages||0)+(status.matchedPages||0)
 hourly.feedOnly=(hourly.feedOnly||0)+(status.feedOnly||0)
 hourly.remaining=status.deferredCandidates
 hourly.rejected=Object.values(hourly.rejections).reduce((a,b)=>a+b,0)
 const previousDiscovery=status.phase==='discovery'&&same?await readJSON(env,phaseKey,null):null;
 const discoveryStatus=previousDiscovery?.window?.end===status.window?.end?{...status,sources:[...previousDiscovery.sources,...status.sources],errors:[...previousDiscovery.errors,...status.errors],primaryCandidates:previousDiscovery.primaryCandidates+status.primaryCandidates,secondaryLeads:previousDiscovery.secondaryLeads+status.secondaryLeads,tavilyReserved:(previousDiscovery.tavilyReserved||0)+status.tavilyReserved,tavilyNote:status.tavilyReserved?status.tavilyNote:previousDiscovery.tavilyNote||status.tavilyNote,market:{...previousDiscovery.market,...status.market}}:status;
 const combined={...status,hourly,discovery:status.phase==='discovery'?discoveryStatus:(other?.window?.end===status.window?.end?other:null),verification:status.phase==='verification'?status:(other?.window?.end===status.window?.end?other:null)};
 const entries=[...updates,[phaseKey,JSON.stringify(status.phase==='discovery'?discoveryStatus:status)],['independent-research-status.json',JSON.stringify(combined)]]
 if(env.BUCKET.putMany)await env.BUCKET.putMany(entries)
 else for(const [k,v] of entries)await env.BUCKET.put(k,v)
 return combined;
}
function queueStamp(a,now){return {...a,queuedAt:Number.isFinite(a.queuedAt)&&a.queuedAt>0?a.queuedAt:now};}

async function runBatch(env,ctx,now,discovery,plan={}){
 let status={at:new Date(now).toISOString(),state:'checking',mode:'V9.5 CPU-bounded Trust-tier source-only (no AI)',phase:discovery?'discovery':'verification',newStories:0,sources:[],errors:[],rejections:{},primaryCandidates:0,secondaryLeads:0,secondaryAccepted:0};
 status.rejectionDetails=[];status.attemptedURLs=[];status.accepted=[];
 const examined=await readJSON(env,'auto-v94-examined.json',{}),decisions={}
 const signature=a=>{
  const content=JSON.stringify([a.title,a.time,a.feedTimes,a.feedDays,a.feedDescription,a.searchTime])
  let value=2166136261
  for(let i=0;i<content.length;i++)value=Math.imul(value^content.charCodeAt(i),16777619)
  return content.length+'-'+(value>>>0).toString(36)
 }
 const reject=(reason,a={},detail='')=>{
 if(a.url&&!discovery&&/No usable publication date|Official date outside|Stale or future|headline not classified|Non-HTML|Source headline mismatch/.test(reason)){
  const duration=/outside|Stale/.test(reason)?24:3
  decisions[a.originalURL||a.url]={until:now+duration*HOUR,reason}
 }
 status.rejections[reason]=(status.rejections[reason]||0)+1;if(reason!=='Individual recovery notice'&&status.rejectionDetails.length<60 && reason!=='Outside hourly window' && reason!=='Repeated discovery this cycle')status.rejectionDetails.push({reason,title:clean(a.title).slice(0,240),url:url(a.url),source:a.label||'',detail:String(detail).slice(0,180)});return null};
 if(env.AUTO_PUBLISH!=='true')return writeStatus(env,{...status,state:'Setup required: enable AUTO_PUBLISH'});
 try{
 const hour=Math.floor(now/HOUR), end=hour*HOUR;
 const start=end-2*HOUR;
 const budget={remaining:Math.max(3,Math.min(12,Number(env.AUTO_FETCH_BUDGET)||12))};
 const health=await readJSON(env,'auto-v81-source-health.json',{});
 const nextHealth={...health};
 status.window={start:new Date(start).toISOString(),end:new Date(end).toISOString()};
 let old=discovery?[]:[...((await read(env))?.stories||[]),...((await archiveRead(env)).stories||[]),...await readJSON(env,'expired-event-index-v1.json',[])];
 const feedStats={}
 let jobs=(discovery?plan.feeds||[]:[]).filter(([label])=>{if(Number(health[label]?.retryAt)>now){status.errors.push(label+' temporarily backed off');return false;}return true;}).map(([label,u])=>({label,work:async()=>{let {response,url:feedURL}=await fetchSafe(u,budget),body=await limitedText(response);if(!/<(?:rss|rdf:RDF|feed)\b/i.test(body))throw Error('not RSS');return feedItems(body,label,now,feedStats[label]={}).map(a=>({...a,feed:family(domain(feedURL,[...PRIMARY,...NEWS]))===family(domain(a.url,[...PRIMARY,...NEWS]))&&family(domain(u,[...PRIMARY,...NEWS]))===family(domain(feedURL,[...PRIMARY,...NEWS]))}))}}));
 status.tavilyReserved=0;
 if(!discovery)status.tavilyNote='Not scheduled in verification phase';
 else if(!plan.search)status.tavilyNote='Search scheduled separately';
 else if(!env.TAVILY_API_KEY)status.tavilyNote='API key missing';
 else if(!await claimSearchHour(env,hour))status.tavilyNote='Hourly search already claimed';
 else if(!await reserveSearch(env,now))status.tavilyNote='Internal monthly cap reached or disabled';
 else {const primary=hour%4===0;status.tavilyReserved=1;status.tavilyNote='Request reserved';budget.remaining--;jobs.push({label:primary?'Tavily Primary':'Tavily Secondary',work:()=>search(env,now,primary,health)});}
 let results=[],found=[];for(let i=0;i<jobs.length;i+=4)results.push(...await Promise.allSettled(jobs.slice(i,i+4).map(j=>j.work())));
 for(let i=0;i<results.length;i++){let r=results[i],name=jobs[i].label;if(r.status==='fulfilled'){status.sources.push({name,...feedStats[name],count:r.value.length,needsPageTime:r.value.filter(x=>x.feed&&!Number.isFinite(x.time)).length});found.push(...r.value);if(name.startsWith('Tavily'))status.tavilyNote='Search succeeded: '+r.value.length+' usable leads';delete nextHealth[name];}else {status.errors.push(name+' unavailable '+String(r.reason?.message||'').slice(0,60));if(name.startsWith('Tavily')){const msg=String(r.reason?.message||'');status.tavilyNote=/^Tavily HTTP \d{3}$/.test(msg)?msg:'Tavily request or response failed';}if(!name.startsWith('Tavily')){const failures=(health[name]?.failures||0)+1;nextHealth[name]={failures,retryAt:now+Math.min(4,2**Math.min(2,failures-1))*HOUR};}}}
 if(discovery&&plan.market&&env.AUTO_MARKET!=='false'){
  try{status.market=await collectMarket(env,now,budget,found,plan.market)}
  catch{status.errors.push('Market refresh failed independently')}
 }
 const pending=await readJSON(env,'auto-v5-pending.json',[]);
 status.queueInput=Array.isArray(pending)?pending.length:0;
 const queue=Array.isArray(pending)?pending:[];
 const batchSize=Math.max(1,Math.min(4,Number(env.AUTO_BATCH_SIZE)||2));
 const selected=discovery?[]:queue.slice(0,batchSize);
 const untouched=discovery?queue:queue.slice(batchSize);
 for(const a of selected){
   if(!a||typeof a!=='object'||typeof a.title!=='string'||typeof a.url!=='string'){reject('Invalid queue entry');continue;}
   if(!Number.isFinite(a.queuedAt)||a.queuedAt<=0||a.queuedAt>now){reject('Invalid queue timestamp',a);continue;}
   if(now-a.queuedAt>=RECOVERY||(Number.isFinite(a.time)&&now-a.time>=RECOVERY)){reject('Queue recovery expired',a);continue;}
   found.push({...a,carried:true});
 }
 found.sort((a,b)=>Number(!!b.carried)-Number(!!a.carried)||Number(!!b.feed)-Number(!!a.feed));
 const priorEvidence=(discovery?[]:await readJSON(env,'auto-v9-evidence.json',[])).filter(x=>recent(x.time,now)&&x.pageMatched);
 const held=new Map(priorEvidence.filter(x=>x.waiting).map(x=>[x.url,x]));
 const used=new Set();
 status.uniqueCandidates=0;
 const eligible=found.filter(a=>{
   const host=domain(a.url,[...PRIMARY,...NEWS]);
   if(!host||!url(a.url))return reject('Source not allowed',a);
   if(a.feed&&indianAuthority(host)&&a.feedDays?.length===1&&!a.feedConflict&&!Number.isFinite(a.time)&&a.feedDays[0]<ist(now))return reject('Historical official feed date',a,a.feedDays[0]);
   if(host==='sebi.gov.in'&&/\/enforcement\/recovery-proceedings\//i.test(a.url)&&/\bPAN\b|[a-z]{5}\d{4}[a-z]/i.test(a.title+' '+a.url))return reject('Individual recovery notice',a);
   if(/corporate filings|ratingdetails|stock tips|analyst calls|set to report|how to play/i.test(a.title))return reject('Directory, preview, opinion or routine data',a);
   if(held.has(a.url)&&[held.get(a.url).title,held.get(a.url).originalTitle].includes(a.title)&&(!a.feedDescription||held.get(a.url).feedDescription===a.feedDescription.slice(0,500)))return reject('Awaiting independent evidence',a);
   if(a.feed&&Number.isFinite(a.time)&&!a.carried&&!eligibleTime(a,start,end))return reject('Outside hourly window',a);
   const candidateDay=Number.isFinite(a.time)?dateTag(ist(a.time)):null;
   if(!discovery&&old.some(s=>candidateDay?sameEvent(s,a.title,a.url,candidateDay):url(s[6])===a.url&&norm(s[2])===norm(a.title)))return reject('Previously published',a);
   const cache=examined[a.url]
   if(!a.carried&&cache?.until>now&&cache.signature===signature(a)){
    status.cacheHits=(status.cacheHits||0)+1
    return false
   }
   if(used.has(a.url))return reject('Repeated discovery this cycle',a);
   if(a.feed&&Number.isFinite(a.time)&&!a.carried&&!eligibleTime(a,start,end))return reject('Outside hourly window',a);
   // Unclassified feed headlines may qualify after article inspection.
   status.uniqueCandidates++;
   used.add(a.url);if(!Number.isFinite(a.windowStart)||!Number.isFinite(a.windowEnd)){a.windowStart=start;a.windowEnd=end;}return true;
 }).map(a=>queueStamp(a,now));
 const ranked=eligible.map(a=>[a,priority(a,now)]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
 eligible.splice(0,eligible.length,...ranked);
 // No publisher quotas. Each outbound redirect also consumes the shared budget.
 const candidates=discovery?[]:eligible;
 status.primaryCandidates=eligible.filter(a=>domain(a.url,PRIMARY)).length;
 const queuedURLs=new Set(untouched.map(a=>a.url));
 const deferred=discovery?[...untouched,...eligible.filter(a=>!queuedURLs.has(a.url))]:untouched;
 // Save work before verification so a terminated invocation can recover it.
 // Queue and discovery cursor commit together in finish().
 status.secondaryLeads=found.filter(a=>domain(a.url,NEWS)).length;
 const items=[],retry=[];
 // Limit simultaneous outbound requests.
 const deadline=Date.now()+90000;
 for(let i=0;i<candidates.length;i+=4){
 if(budget.remaining<1||Date.now()>deadline){deferred.push(...candidates.slice(i).map(a=>({...a,queuedAt:a.queuedAt||now})));break;}
 const verified=await Promise.allSettled(candidates.slice(i,i+4).map(async a=>{
   status.attemptedURLs.push(a.url);
   const host0=domain(a.url,[...PRIMARY,...NEWS]);
   const feedFallback=()=>{
    if(!a.feed||a.feedConflict||highRisk(a))return null
    const day=indianAuthority(host0)&&a.feedDays?.length===1?a.feedDays[0]:null
    if(a.feedDays?.length>1||day&&Number.isFinite(a.time)&&ist(a.time)!==day)return null
    const source=day&&!Number.isFinite(a.time)?{...a,dateOnly:true,releaseDay:day,time:null}:a
    if(!current(source,now)||!eligibleTime(source,a.windowStart,a.windowEnd))return null
    return {...source,description:a.feedDescription,author:a.feedAuthor,feedOnly:true,label:host0,
      timestampEvidence:dated(source)?[{kind:'official feed date',day}]:a.feedTimes?.length?a.feedTimes:[{kind:'publisher RSS',time:a.time}]}
   };
   if(Number(nextHealth['host:'+host0]?.retryAt)>now){const fallback=feedFallback();if(fallback)return fallback;throw Error('Publisher backoff');}
   let fetched;try{fetched=await fetchSafe(a.url,budget);}catch(e){if(/^HTTP (401|403|429)$/.test(e.message)){nextHealth['host:'+host0]={retryAt:now+2*HOUR};const fallback=feedFallback();if(fallback)return fallback;}throw e;}
   const {response,url:finalURL}=fetched,host=domain(finalURL,[...PRIMARY,...NEWS]);
   if(family(host)!==family(host0)){await response.body?.cancel();return reject('Publisher changed on redirect',a);}
   if(!/html/i.test(response.headers.get('content-type')||'')){await response.body?.cancel();
    if((/pdf/i.test(response.headers.get('content-type')||'')||a.xml===a.url&&/xml/i.test(response.headers.get('content-type')||''))&&domain(a.url,PRIMARY)&&a.feed&&feedFallback())return feedFallback();
    return reject('Non-HTML document requires verification',a);}
   const html=await limitedText(response),info=articleInfo(html,host);
   if(a.feed&&indianAuthority(host)&&/^(?:reserve bank of india|rbi|sebi|securities and exchange board of india|press releases?|notifications?|circulars?|orders?)(?: *(?:[|–-]|:) *(?:reserve bank of india|rbi|sebi|press releases?|notifications?|circulars?|orders?))*$/i.test(info.title))info.title=''
   const rss=a.feed?(a.feedTimes?.length?a.feedTimes:Number.isFinite(a.time)?[{kind:'publisher RSS',time:a.time}]:[]):[];
   info.timestampEvidence.push(...rss);
   // A delayed feed must never make an older page appear new.
   if(!info.dateConflict&&Number.isFinite(info.time)){
    if(rss.some(x=>x.time<info.time-300000))info.dateConflict=true;
   }else if(a.feed&&!a.feedConflict&&Number.isFinite(a.time))info.time=a.time;
   if(indianAuthority(host)){
    const days=[...new Set([...info.days,...(a.feed?a.feedDays||[]:[])])]
    if(days.length>1||days.length&&Number.isFinite(info.time)&&days[0]!==ist(info.time))info.dateConflict=true
    if(days.length===1&&!Number.isFinite(info.time)&&!info.dateConflict&&!a.feedConflict){
     info.dateOnly=true;info.releaseDay=days[0];info.time=null
     info.timestampEvidence.push({kind:'official calendar date',day:days[0]})
     if(days[0]!==ist(now))return reject('Official date outside current IST day',a,days[0])
     if(!info.title&&a.feed){info.title=a.title;info.feedOnly=true}
    }
   }
   if(info.dateConflict||a.feedConflict&&a.feed){
    if(!a.timeRetry)retry.push({...a,timeRetry:true});
    return reject('Conflicting publication timestamps',a,JSON.stringify(info.timestampEvidence));
   }
   if(!current({...info,url:finalURL},now))return reject(Number.isFinite(info.time)?'Stale or future publication date':'No usable publication date',a,Number.isFinite(info.time)?new Date(info.time).toISOString():'No consistent original publication metadata');
   if(!eligibleTime({...a,...info},a.windowStart,a.windowEnd))return reject('Outside hourly window',a,'Original source time: '+(info.releaseDay||new Date(info.time).toISOString()));
   if(!info.title&&a.feed&&indianAuthority(host)&&Number.isFinite(info.time)&&!a.feedConflict){
    info.title=a.title;info.feedOnly=true
   }
   if(!info.title&&a.feed&&Number.isFinite(a.time)){
    const fallback=feedFallback();
    if(!fallback||highRisk({...a,...info,originalTitle:a.title}))return reject('No usable publisher headline',a);
    return {...fallback,time:info.time,timestampEvidence:info.timestampEvidence};
   }
   if(!info.title||!info.feedOnly&&overlap(a.title,info.title)<.45)return reject('Source headline mismatch',a);
   const wire=[...html.matchAll(/<meta\b[^>]*>/gi)].some(m=>{const x=attributes(m[0]);return /author|byline/i.test(x.name||x.property||'')&&/\b(reuters|associated press|pti|afp|bloomberg|press trust of india)\b/i.test(x.content||'')});
   return {...a,...info,originalTitle:a.title,pageMatched:!info.feedOnly,author:info.author||a.feedAuthor||'',url:finalURL,label:host,wire};
 }));
 for(const [j,r] of verified.entries()){if(r.status==='rejected'){const msg=String(r.reason?.message||'');if(msg==='Resource budget exhausted'){status.attemptedURLs.splice(status.attemptedURLs.lastIndexOf(candidates[i+j].url),1);deferred.push({...candidates[i+j],queuedAt:candidates[i+j].queuedAt||now});continue;}if((candidates[i+j].attempts||0)<2&&!/^(HTTP (401|403|404|410|429)|Publisher backoff)$/.test(msg))retry.push({...candidates[i+j],queuedAt:candidates[i+j].queuedAt||now,attempts:(candidates[i+j].attempts||0)+1});reject('Source fetch failed',candidates[i+j],/^HTTP \d{3}$/.test(msg)?msg:msg==='Publisher backoff'?msg:(r.reason?.name||'Fetch error'));}else if(r.value)items.push(r.value);}
 }
 if(JSON.stringify(nextHealth)!==JSON.stringify(health))await env.BUCKET.put('auto-v81-source-health.json',JSON.stringify(nextHealth));
 const remaining=[...retry,...deferred];status.deferredCandidates=remaining.length;status.fetchBudgetRemaining=budget.remaining;status.verifiedDocuments=items.length; // Legacy field counts eligible source records, not corroborated claims.
 status.matchedPages=items.filter(x=>x.pageMatched).length;
 status.feedOnly=items.filter(x=>x.feedOnly).length;
 const safe=[];
 const finish=async result=>{
  const updates=[]
  for(const a of candidates)if(decisions[a.url])examined[a.url]={...decisions[a.url],signature:signature(a)}
  if(Object.keys(decisions).length)updates.push(['auto-v94-examined.json',JSON.stringify(Object.fromEntries(Object.entries(examined).filter(([,x])=>x.until>now).sort((a,b)=>b[1].until-a[1].until).slice(0,2000)))])
  if(!discovery)updates.push(['auto-v5-pending.json',JSON.stringify(remaining.map(a=>queueStamp(a,now)))])
  else {updates.push(['auto-v5-pending.json',JSON.stringify(remaining.map(a=>queueStamp(a,now)))],['auto-v95-discovery.json',JSON.stringify({end,next:plan.next})]);if(plan.done)updates.push(['auto-v8-checkpoint.json',JSON.stringify({end})]);}
  return writeStatus(env,{...result,deferredCandidates:remaining.length},updates)
 };
 for(const a of items.filter(x=>domain(x.url,PRIMARY))){
   if(highRisk(a)){reject('High-risk primary claim requires independent review',a);continue;}

   if(!classifyCandidate(a,domain(a.url,PRIMARY))){reject('Primary headline not classified',a);continue;}
   if(editorialScore(a,now)<75){reject('Editorial score below threshold',a);continue;}
   const s=story(a,now);if(!s){reject('Primary story validation failed',a);continue;}
   if(duplicate(s,[...old,...safe])){reject('Duplicate event',a);continue;}safe.push(s);
 }
 const secondaries=items.filter(x=>domain(x.url,NEWS)).sort((a,b)=>Number(!!highRisk(a))-Number(!!highRisk(b)));
 const pool=new Map(priorEvidence.map(x=>[x.url,x]));
 for(const a of secondaries)if(a.pageMatched)pool.set(a.url,a);
 const evidencePool=[...pool.values(),...items.filter(x=>domain(x.url,PRIMARY)&&Number.isFinite(x.time)&&x.pageMatched&&!highRisk(x))];
 // Revisit held claims only when a different publisher supplies new evidence.
 for(const a of [...secondaries,...[...held.values()].filter(x=>!secondaries.some(y=>y.url===x.url)&&items.some(y=>corroborates(x,y)))]){
   if(!classifyCandidate(a,domain(a.url,NEWS))){reject('Secondary headline not classified',a);continue;}
   const candidateDay=Number.isFinite(a.time)?dateTag(ist(a.time)):a.releaseDay?dateTag(a.releaseDay):null;
   if([...old,...safe].some(s=>sameEvent(s,a.title,a.url,candidateDay))){a.waiting=false;reject('Duplicate event',a);continue;}
   const disputed=highRisk(a)||a.waiting;
   const confirm=disputed?evidencePool.find(b=>!b.waiting&&corroborates(a,b)):null;
   if(disputed&&!confirm){a.waiting=true;reject('Tier 3 requires independent corroboration',a);continue;}
   a.waiting=false;
   if(confirm&&[...old,...safe].some(s=>url(s[6])===confirm.url)){reject('Duplicate corroborated event',a);continue;}
   if(editorialScore(a,now)<75){reject('Editorial score below threshold',a);continue;}
   const s=story(a,now,confirm);if(!s){reject('Secondary story validation failed',a);continue;}
   if(duplicate(s,[...old,...safe])){reject('Duplicate event',a);continue;}safe.push(s);
 }
 if(!discovery){
  const cache=evidencePool.filter(x=>x.waiting||independentText(x)&&(x.author||domain(x.url,PRIMARY))&&!agency(x)).map(({body,searchDescription,...x})=>({...x,description:(x.description||body||'').slice(0,700),feedDescription:x.feedDescription?.slice(0,500),risk:highRisk({...x,body})}));
  await env.BUCKET.put('auto-v9-evidence.json',JSON.stringify(cache));
  status.awaitingCorroboration=cache.filter(x=>x.waiting).length;
 }
 status.secondaryAccepted=safe.filter(s=>/^(Trusted publisher reporting|Corroborated reporting)/.test(s[5])).length;
 if(discovery){status.discoveryProgress={completed:plan.next,total:plan.total};return await finish({...status,state:remaining.length?'Discovery complete; awaiting verification':status.errors.length?'No new candidates, some sources unavailable':'No new candidates this hour'});}
 if(!safe.length){return await finish({...status,state:status.rejections['Source fetch failed']&&!items.length?'All attempted sources unavailable':status.errors.length?'No verified new material events; some sources unavailable':'No verified new material events'});}
 let latest=(await read(env))?.stories||[],history=(await archiveRead(env)).stories||[],gone=await readJSON(env,'expired-event-index-v1.json',[]);
 let fresh=safe.filter(s=>!duplicate(s,[...latest,...history,...gone]));
 status.finalDuplicates=safe.length-fresh.length;
 if(!fresh.length){return await finish({...status,state:'No new events after final duplicate check'});}
 if(fresh.length>100){const overflow=new Set(fresh.slice(100).map(s=>s[6]));remaining.push(...items.filter(a=>overflow.has(a.url)).map(a=>({...a,queuedAt:a.queuedAt||now,carried:true})));fresh=fresh.slice(0,100);status.deferredCandidates=remaining.length;}
 status.accepted=fresh.map(s=>{const a=items.find(x=>x.url===s[6])||held.get(s[6]);return {url:s[6],basis:a?.feedOnly?'feed':'page',time:a?.time,releaseDay:a?.releaseDay,firstSeen:a?.queuedAt,checkedAt:now,ledgerAt:null,timestamps:a?.timestampEvidence?.slice(0,6)};});
 let p=await publish(env,fresh,ctx,true);
 let check=(await read(env))?.stories||[],archive=(await archiveRead(env)).stories||[];
 if(!fresh.every(s=>check.some(o=>equivalent(o,s))&&archive.some(o=>equivalent(o,s))))throw Error('Persisted edition/archive verification failed');
 for(const a of status.accepted)a.ledgerAt=p.updatedAt;
 return await finish({...status,state:'Published and read back',newStories:p.newEvents??fresh.length,telegram:p.telegram});
 }catch(e){console.error('Source-only research pipeline failed:',e?.name||'Error');return writeStatus(env,{...status,newStories:0,accepted:[],deferredCandidates:(await readJSON(env,'auto-v5-pending.json',[])).length,state:'Research failed; no success claimed',errors:[...status.errors,'Storage/publication or readback failed; inspect private Worker logs']});}
}

export function discoveryPlans(env){
 const feeds=[...FEEDS,...NEWS_FEEDS], plans=[];
 for(let i=0;i<feeds.length;i+=6)plans.push({feeds:feeds.slice(i,i+6)});
 plans.push({search:true});
 if(env.AUTO_MARKET!=='false')plans.push({market:['indices','flows']},{market:['equities','filings']});
 return plans;
}
// Schedule every five minutes. Atomic lease serializes discovery and verification.
export async function runAuto(env,ctx,now=Date.now()){
 if(env.AUTO_PUBLISH!=='true')return {state:'Setup required: enable AUTO_PUBLISH'};
 const lease=String(Date.now()+240000), key='auto-v9-lease';
 const lock=await env.DB.prepare('INSERT INTO ledger_documents(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(ledger_documents.value AS INTEGER) < ?').bind(key,lease,Date.now()).run();
 if(!lock.meta?.changes)return {state:'Research already running'};
 try{
 const end=Math.floor(now/HOUR)*HOUR;
 const checkpoint=await readJSON(env,'auto-v8-checkpoint.json',null);
 const discovery=Number(checkpoint?.end)!==end;
 if(discovery){
  const state=await readJSON(env,'auto-v95-discovery.json',null);
  const plans=discoveryPlans(env);
  const i=state?.end===end?state.next:0;
  if(i<plans.length)return await runBatch(env,ctx,now,true,{...plans[i],next:i+1,total:plans.length,done:i+1===plans.length});
 }

 const pending=await readJSON(env,'auto-v5-pending.json',[]);
 if(!pending.length)return {state:'No pending verification',newStories:0};
 return await runBatch(env,ctx,now,false);
 }finally{await env.DB.prepare('DELETE FROM ledger_documents WHERE key=? AND value=?').bind(key,lease).run();}
}

async function claimSearchHour(env,hour){const r=await env.DB.prepare("INSERT INTO ledger_documents(key,value) VALUES ('auto-v9-search-hour',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(ledger_documents.value AS INTEGER)<CAST(excluded.value AS INTEGER)").bind(String(hour)).run();return !!r.meta?.changes;}
