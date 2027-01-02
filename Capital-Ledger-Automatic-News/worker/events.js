// Each index belongs to one transaction or one reader render. No deletion of stored rows.
// This class is also used verbatim in the reader, so keep it self contained.
export class LedgerEvents {
 static eventTime(s){
 const id=s[1].match(/(?:^| \| )event=([^|]+)/i)?.[1].trim().toLowerCase()
 const pub=Number(s[1].match(/(?:^| \| )published=(\d+)/i)?.[1])
 const date=s[1].match(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/i)
 const day=Number.isFinite(pub)?Math.floor((pub+19800000)/86400000):date?Date.parse(date[0]+' 00:00 GMT')/86400000:0
 return {id,pub,day}
 }
 // A candidate can match a different event ID only on the same/adjacent day
 // or by an explicit action within 24h. Keep exact historical IDs separately.
 static forCandidates(rows,candidates){
  if(!candidates.length)return new LedgerEvents()
  const spans=candidates.map(s=>this.eventTime(s))
  if(spans.some(x=>!x.day||!Number.isFinite(x.day)))return new LedgerEvents(rows)
  const low=Math.min(...spans.map(x=>x.day))-1, high=Math.max(...spans.map(x=>x.day))+1
  const wanted=new Set(spans.map(x=>x.id).filter(Boolean))
  return new LedgerEvents(rows.filter(s=>{
   const t=this.eventTime(s)
   return wanted.has(t.id)||!t.day||!Number.isFinite(t.day)||(t.day>=low&&t.day<=high)
  }))
 }
 constructor(rows=[],groupFilings=false){
  this.groupFilings=groupFilings
  this.ids=new Map()
  this.keys=new Map()
  this.memo=new WeakMap()
  for(const row of rows)this.add(row)
 }
 identity(s){
  if(this.memo.has(s))return this.memo.get(s)
  const {id,pub,day}=this.constructor.eventTime(s)
  let path=''
  try{
   const link=new URL(s[6])
   for(const k of [...link.searchParams.keys()])if(/^(?:utm_|at_|ref$|fbclid|gclid|mc_|output$|amp$|source$)/i.test(k))link.searchParams.delete(k)
   link.searchParams.sort()
   const p=link.pathname.replace(/^\/amp\//,'/').replace(/\/amp\/?$|\/$/,'')
   if(p.length>1&&!/corporate-filings-announcements|livecoverage/.test(p))path=link.hostname.replace(/^(www|m|amp)\./,'')+p+link.search
  }catch{path=''}
  let title=s[2].normalize('NFKC').toLowerCase()
   .replace(/\s+(?:\||[-–—])\s+(?:the economic times|et markets|business standard|reuters|wsj|mint|livemint|stock market news|company business news|today news|cnbc|bbc(?: news)?|financial express)\s*$/i,'')
   .replace(/^([a-z ]{5,80}):\s*([a-z]{2,8})\s+/,(full,prefix,abbr)=>{
    const words=prefix.trim().split(/\s+/)
    if(words.length<abbr.length||words.slice(0,abbr.length).map(w=>w[0]).join('')!==abbr)return full
    const rest=words.slice(abbr.length)
    return rest.every(w=>/^(?:acquisitions|news|updates|results)$/.test(w))?abbr+' ':full
   })
   .replace(/\b(sale|deal|transaction) (?:emerges (?:as )?(?:the )?marquee deal|leads)$/,'$1')
   .replace(/\b(?:rs\.?|inr)\s*(?=\d)/g,'₹').replace(/\busd\s*(?=\d)/g,'$')
   .replace(/(?<=\d),(?=\d)/g,'').replace(/\b(?:per cent|percent)\b/g,'%')
   .replace(/\bcr\.?\b/g,'crore').replace(/\bmn\b/g,'million').replace(/\bbn\b/g,'billion')
   .replace(/\b(?:limited|ltd|pvt|private)\b\.?/g,' ')
   .replace(/\b(?:gives? (?:its )?(?:nod|approval)(?: to)?|gets? (?:the )?(?:nod|approval)|greenlights?|clears?|approved|approves?|approval|nod)\b/g,'approve')
   .replace(/\b(?:buys?|bought|acquired|acquires?|acquisition|purchase[sd]?)\b/g,'acquire')
   .replace(/\b(?:raises?|raised)\b/g,'raise').replace(/\b(?:sells?|sold|divests?)\b/g,'sell')
   .replace(/\b(?:wins?|secures?|bags?|won|receives?)\b/g,'win')
   .replace(/\b(?:up to|upto|proposal|permission|stakeholding|shareholding)\b/g,w=>/holding/.test(w)?'stake':' ')
   .replace(/(\d)\.0+(?=\D|$)/g,'$1')
   .replace(/[^\p{L}\p{N}%₹$€£.]+/gu,' ').replace(/\.(?!\d)/g,' ').replace(/\s+/g,' ').trim()
  if(/\brbi\b/.test(title)&&/\bapprove\b/.test(title)&&/\bstake\b/.test(title))title=title.replace(/\bacquire\b/g,' ')
  // Publisher suffixes and live-blog opening labels are not new events.
  // Leave closes, futures, reversals, corrections and all figures intact.
  title=title.replace(/\s+(?:al jazeera|france 24|bbc news|the indian express)$/,'')
  if(/\b(?:nasdaq|sensex|nifty|s p 500|dow jones|stock market)\b/.test(title))
   title=title.replace(/^(?:us |india )?stock markets? live (?:updates? )?/,'').replace(/\b(?:at (?:the )?open|in early (?:trade|trading))\b/g,' ').replace(/\s+/g,' ').trim()
  if(/\b(?:sanctions|tariffs?|export controls?|trade restrictions?)\b/.test(title))
   title=title.replace(/\b(?:united states|u s)\b/g,'us').replace(/\beuropean union\b/g,'eu').replace(/\b(?:slaps?|imposes?|imposed|levies)\b/g,'impose').replace(/\b(?:removes?|lifts?|lifted)\b/g,'lift')
  const words=title.match(/[\p{L}]+/gu)||[]
  const facts=(title.match(/\d+(?:\.\d+)?|[%₹$€£]|\b(?:crore|million|billion|lakh|bps|trillion)\b/g)||[]).sort().join(',')
  const stages=Array.from(new Set(words.filter(w=>/^(?:impose|lift|ceasefire|correction|revised|revises|clarifies|amended|amends|withdraws|denies|rejects?|revoked|cancelled|not|no|may|likely|plans?|proposes?|seeks?|approves?|agrees?|completes?|completed|closes?|listed|listing|allotment|filed|files|opens?|falls?|drops?|cuts?|rises?|gains?|up|down|loss|profit|sell|acquire|raise|win)$/.test(w)))).sort().join(',')
  const tokens=new Set(words.filter(w=>w.length>=2&&!/^(?:the|by|in|to|of|on|from|for|and|with|an|as|its|at|after|gets?|news|announces?|announced|details|update|here|what|know|all|about|today|check|how|why|more|than|into|million|billion|crore|lakh|trillion)$/.test(w)))
  const recurring=/\b(?:daily|weekly|morning|closing|auction|report|roundup|snapshot|wrap|dividend|market today|trading window)\b/.test(title)
  // Match agency actions across time zones without merging market reactions or revisions.
  let action='',incident='',detail=0
  // Merge bare dispatches only. Named targets, later waves, commodity
  // reactions, and retaliation are separate developments.
  if(day&&!facts&&!s[2].includes('?')){
   const wire=title.replace(/\b(?:united states|u s)\b/g,'us').replace(/^(?:middle east crisis live |iran war live )?(?:trump says (?:the )?)?/,'')
   const response=/^(?:iran fires missiles at israel in retaliation to us israeli strikes|(?:us and israel|us israel|israel and us) launch (?:joint )?(?:strikes|attack) on iran (?:tehran|iran) (?:responds|retaliates) with missiles)$/.test(wire)
   const strike=wire.match(/^(us and israel|us israel|israel and us|us|israel|iran|china) (?:has |have )?(?:launch(?:es|ed)?|conduct(?:s|ed)?) (?:(?:joint|major|military|air) )*(?:strikes?|airstrikes?|attacks?) (?:on|against|targeting) (iran|israel|taiwan)(?: as trump (?:reignites conflict|issues new threat))?$/)
   if(!/\b(?:second|another|third|additional|follow[- ]up|correction|denies|revised|withdrawn)\b/i.test(s[3]||'')){
    // A short wire may omit a co-participant. Only let a more complete
    // report supersede it in the same window. Retaliation by itself is news.
    const combined=response&&wire.startsWith('us')&&wire.includes('israel')
    if(combined||strike&&strike[2]==='iran'&&strike[1].includes('us')){
     incident='us strikes iran'
     detail=combined?3:strike[1].includes('israel')?2:1
    }
    if(response)action=['strike',day,'iran','israel','response'].join('|')
    else if(strike&&!/\bretaliat\w*/i.test(s[3]||''))action=['strike',day,strike[1].includes('us')&&strike[1].includes('israel')?'us israel':strike[1],strike[2]].join('|')
   }
  }
  // Display only. Group a short tariff wire with its dated expansion.
  if(this.groupFilings&&day&&!s[2].includes('?')){
   // A repeated quote or tariff figure is one observation, even when explanations differ.
   const quote=title.match(/\brupee (?:starts 20\d\d in the red )?(falls?|drops?|gains?|rises?) (\d+(?:\.\d+)?) paise to (\d+\.\d+)\b/)
   if(quote&&!/\b(?:open\w*|clos\w*|end\w*|may|revised|correction|forecast|against (?:the )?(?:yen|pound|euro))\b/.test(title))
    action=['inr',day,/^(?:fall|drop)/.test(quote[1])?'down':'up',quote[2],quote[3]].join('|')
   // Only a plain increase. Exemptions, reversals, forecasts and revisions never match.
   // A short follow-up without a new rate is subordinate to a named
   // rate on the same day. Do not merge exemptions or a different measure.
   const wire=title.replace(/\b(?:cars?|vehicles?) tariffs?\b/g,'auto tariffs')
    .replace(/ why it s a major escalation of trade war$/,'')
    .replace(/^(?:trump|us) escalates trade war with (canada|china|india|mexico) over auto tariffs$/,'us raise $1 auto tariffs')
   const tariff=wire.match(/^(?:us|trump) (?:raise|boosts|hikes|increases) (?:us )?(?:(auto|steel|copper|aluminium|aluminum) tariffs? (?:from|on) (canada|mexico|china|india)|(canada|mexico|china|india) (auto|steel|copper|aluminium|aluminum) tariffs?|tariffs? on (canadian|mexican|chinese|indian) (autos?|cars|steel|copper|aluminium|aluminum)(?: and auto parts)?)(?: from \d+(?:\.\d+)?(?:\s*%)?)?(?: to (\d+(?:\.\d+)?)\s*%)?(?: reigniting trade war| in trade war escalation)?$/)
   if(tariff){
    const origin=tariff[2]||tariff[3]||({canadian:'canada',mexican:'mexico',chinese:'china',indian:'india'})[tariff[5]]
    const product=(tariff[1]||tariff[4]||tariff[6]).replace(/^(?:autos|cars)$/,'auto').replace('aluminum','aluminium')
    if((tariff[7]||!facts)&&!(!tariff[7]&&/(?:\d\s*%|\b(?:exempt\w*|revis\w*|suspend\w*|cancel\w*|retaliat\w*|delays?)\b)/i.test(s[3]||'')))action=['us tariff increase',day,origin,product,tariff[7]||''].join('|')
   }
   const policy=title.match(/^(us|eu|uk|india|china|canada|japan) (to )?(impose|lift) (\d+(?:\.\d+)?)\s*% tariffs? on (?:imports of )?(?:refined )?(copper|steel|aluminium|aluminum|gold|silver|oil)(?: imports)?(?: from (?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}(?: \d{4})?)?$/)
   if(policy)action=['policy',day,...policy.slice(1)].join('|')
  }
  const agency=title.match(/\b(s p|fitch|moody s|crisil|icra)\b/)?.[1]
  if(agency&&!facts&&!/\b(?:may|could|denies|after|if|no|not|risk of|revised|correction|outlook|bonds?|notes?|debt|facilit\w*|from|to|watch)\b/.test(title)&&!s[2].includes('?')){
   const issuer=title.match(/^(?:s p|fitch|moody s|crisil|icra)(?: global)?(?: ratings?)? downgrades? ([a-z]{4,})(?: (?:as|amid|due|citing|because|on)\b|$)/)?.[1]
    ||title.match(/^([a-z]{4,})(?: s)? (?:credit )?rating (?:cut|downgraded) by (?:s p|fitch|moody s|crisil|icra)\b/)?.[1]
   if(issuer)action=agency+'|downgrade|'+issuer
  }
  // Match priced events only with an explicit issuer, completed action and unit.
  if(facts&&!/\b(?:may|likely|plan\w*|propos\w*|up to|tranche|additional|revis\w*|amend\w*|not|denies|cancel\w*|correction|approval|seeks?|second|first|after|could)\b/i.test(s[2])&&!s[2].includes('?')){
   const hit=title.match(/^([a-z][a-z ]{2,48}?) (raise|win) (?:a |an )?(?:order |contract )?(?:worth )?([₹$€£])\s*(\d+(?:\.\d+)?) (crore|million|billion|lakh)\b/)
   if(hit){
    const kind=hit[2]==='win'?/\b(?:order|contract)\b/.test(title)&&'contract':/\b(?:ncds?|debentures?)\b/.test(title)?'ncd':/\bqip\b/.test(title)?'qip':/\bbonds?\b/.test(title)&&'bond'
    const counterparty=title.match(/\bfrom ([a-z ]+)$/)?.[1]?.trim()
    if(kind&&(kind!=='contract'||counterparty))action=[hit[1],kind,facts,counterparty||'',stages].join('|')
   }
  }
  // Invert an explicit award only when both parties and the complete
  // amount are known. An amendment, second tranche or estimate is a new event.
  if(!/[?]|\b(?:may|could|likely|planned|plans?|proposal|proposed|up to|nearly|revis\w*|cancel\w*|amend\w*|clarif\w*|denies|not|correction|second|additional|another|extension|renewal|expected|reportedly|alleged|seeks?|tranche)\b/i.test(s[2])){
   const award=title.match(/^([a-z][a-z ]{1,48}) awards? (?:a )?([₹$€£])\s*(\d+(?:\.\d+)?) (crore|million|billion|lakh) (?:contract|order) to ([a-z][a-z ]{1,48})$/)
   const win=title.match(/^([a-z][a-z ]{1,48}) win (?:a )?(?:contract |order )?(?:worth )?([₹$€£])\s*(\d+(?:\.\d+)?) (crore|million|billion|lakh) (?:contract |order )?from ([a-z][a-z ]{1,48})$/)
   const m=award||win
   if(m&&/\b(?:contract|order)\b/.test(title))action=['award',m[award?5:1],m[award?1:5],m[2],m[3],m[4]].join('|')
  }
  // SEBI approval wires put the total on either side of the issuer list.
  // Retain issuer names, currency, amount and unit. No filings or launch dates.
  if(/\bsebi\b/.test(title)&&/\bipos?\b/.test(title)&&!/\b(?:revised|updated|withdrawn|amended|suspended|additional|opens?|prices?|files?|up to|rejects?|not|denies|may|could)\b/i.test(s[2])){
   const plain=title.replace(/^(?:upcoming )?ipos? in 20\d\d /,'').replace(/ key details of both issues$/,'')
   const first=plain.match(/^sebi approve (₹\s*\d+(?:\.\d+)? (?:crore|lakh)) ipos? of ([a-z ]{3,110})$/)
   const last=plain.match(/^([a-z ]{3,110}?) gets? sebi approve to raise (₹\s*\d+(?:\.\d+)? (?:crore|lakh))$/)
   if(first||last){
    const [names,amount]=first?[first[2],first[1]]:[last[1],last[2]]
    action=['sebi ipo clearance',names.replace(/\band\b/g,' ').replace(/\s+/g,' ').trim(),amount.replace(/\s+/g,'')].join('|')
   }
  }
  // Group exchange wrappers within a single IST day. Keep the disclosure text,
  // amounts, reporting period, revisions and instrument references in the body.
  const split=s[2].normalize('NFKC').toLowerCase().split(/\s+[—–]\s+/)
  if(day&&split.length===2){
   const issuer=split[0].replace(/\s*\(\d{5,9}\)\s*$/,'').replace(/[- ]?\$\s*$/,'').replace(/\b(?:limited|ltd|pvt|private)\b\.?/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ')
   let subject=split[1].replace(/\s*[-–]?\s*xbrl\s*$/,'').replace(/^acquisition\s*\(including agreement to acquire\)$/,'acquisition').replace(/[\s_]+/g,' ').replace(/[. ]+$/,'').trim()
   if(this.groupFilings&&issuer&&subject.length>45&&/\b(?:orders?|contracts?|agreement|commissioned)\b/.test(subject))
    action=['filing',day,issuer,subject].join('|')
   // Multiple security codes may identify the same named issuer. A bare
   // "approved issue" is never enough without the subject issuer and value.
   if(/^[a-z&. ]{3,85} (?:limited|ltd\.?) shareholders? approved (?:a )?preferential issue of (?:warrants|shares)\b/.test(subject)&&/(?:rs\.?|₹|inr)\s*\d/.test(subject))
    action=['filing',day,'preferential issue',subject].join('|')
   const venture=subject.match(/\bthat ([a-z ]{5,85} limited),? joint venture of the company,? has successfully commenced commercial production with effect from (?:today )?i\.?e\.? (\d{1,2})(?:st|nd|rd|th)? ([a-z]+),? (20\d\d)$/)
   if(this.groupFilings&&venture)action=['filing',day,'venture production',...venture.slice(1)].join('|')
   // One attachment is often indexed under several security codes.
   // Group identical generic allotment notices across PDFs only in the
   // reader and alerts. Distinct documents stay in the underlying archive.
   if(issuer&&/\b(?:ncds?|non[- ]convertible debentures?)\b/.test(subject)&&/\ballotment\b/.test(subject)&&!/\b(?:series|tranche|amend\w*|correction|revised|further|additional|isin)\b|\d/.test(subject)&&path){
    action=['filing',day,issuer,subject,this.groupFilings?'allotments':path].join('|')
   }
   if(issuer&&/^amalgamation(?:\/| or )merger$/.test(subject))action=['filing',day,issuer,'merger wrapper'].join('|')
   // NSE's Trading Window-XBRL and BSE's verbose closure letter are the same
   // routine disclosure for an issuer/date. Keep genuine changes separate.
   if(/\btrading window\b|\bwindow (?:closure|closing)\b/.test(subject)&&!/\b(?:revis\w*|amend\w*|correct\w*|extend\w*|reopen\w*|withdraw\w*|cancel\w*|clarif\w*|update\w*|change\w*|earlier|further)\b/.test(subject)){
    if(/^(?:trading window|closure of (?:the )?trading window|intimation of (?:closure of )?(?:the )?trading window)$/.test(subject)||/\b(?:closure|closing|closed|restriction)\b/.test(subject))subject='trading window closure'
   }
   if(issuer&&subject&&(/^(?:acquisition|alteration of capital and fund raising|trading window)$/.test(subject)||/\b(?:regulation|intimation|financial results|compliance|insider trading|meeting|trading window|nav)\b/.test(subject))){
    action=['filing',day,issuer,subject].join('|')
   }
  }
  // A publisher often releases a short clip of an article under a
  // separate URL. Use a publisher + headline prefix index, never a site-wide scan.
  const video=/\/(?:videos?|video-news|videonews|videoshow|video-story)\//i.test(path)
  const stem=path&&words.length>=5&&tokens.size>=4?path.split('/')[0]+'|'+words.slice(0,5).join(' '):''
  const entry={action,incident,detail,pub,row:s,id,day,path,title,facts,stages,tokens,recurring,video,stem}
  this.memo.set(s,entry)
  return entry
 }
 recap(a,b){
  if(a.incident&&a.incident===b.incident&&a.detail<b.detail&&Math.abs(a.pub-b.pub)<=90*60000&&
    !/\d+\s*(?:%|missiles?|drones?|deaths?|injured|sites?|targets?)|\b(?:denial|retract\w*|contradict\w*|revers\w*|casualties|killed|damaged)\b/i.test(a.row[3]||''))return true
  if(!a.video||b.video||!a.stem||a.stem!==b.stem||a.facts!==b.facts||a.stages!==b.stages||
     !Number.isFinite(a.pub)||!Number.isFinite(b.pub)||Math.abs(a.pub-b.pub)>90*60000)return false
  if(!b.title.startsWith(a.title+' ')||a.title.length<Math.max(24,b.title.length*.45))return false
  // Keep new numbers, reversals and follow-ups from the clip.
  const clip=(a.row[3]||'').replace(/No further details were provided\.?/ig,''),article=b.title+' '+(b.row[3]||'')
  if(/\b(?:denies|revis\w*|correct\w*|updates?|withdraws?|cancels?|revers\w*|another|second|further|additional|new wave|fresh)\b/i.test(clip))return false
  const figures=new Set(article.replace(/,/g,'').match(/\d+(?:\.\d+)?%?/g)||[])
  return !(clip.replace(/,/g,'').match(/\d+(?:\.\d+)?%?/g)||[]).some(n=>!figures.has(n))
 }
 recapRows(rows){
  const paired=new Set()
  const written=new Map(),clips=[],wires=[]
  for(const row of rows){
   const a=this.identity(row)
   if(a.incident)wires.push(a)
   if(!a.stem)continue
   if(a.video){clips.push(a);continue}
   if(!written.has(a.stem))written.set(a.stem,[])
   written.get(a.stem).push(a)
  }
  for(const a of clips)if(written.get(a.stem)?.some(b=>this.recap(a,b)))paired.add(a.row)
  for(const a of wires)if(wires.some(b=>this.recap(a,b)))paired.add(a.row)
  return paired
 }
 matches(a,b){
  if(this.recap(a,b))return true
  if(a.action.startsWith('strike|')&&a.action===b.action)return Math.abs(a.pub-b.pub)<=90*60000
  if(a.action&&a.action===b.action&&(a.action.startsWith("filing|")||Math.abs(a.pub-b.pub)<=86400000))return true
  if(a.action.startsWith('us tariff increase|')&&a.action.endsWith('|')&&b.action.startsWith(a.action))return true
  const samePath=a.path&&a.path===b.path
  if(a.stages!==b.stages||a.facts!==b.facts)return false
  if(a.action?.startsWith('award|')&&b.action?.startsWith('award|')&&a.action!==b.action)return false
  if(samePath&&a.title!==b.title&&/\b(?:order|contract|debentures?|ncds?|funding|bonds?)\b/.test(a.title)&&
   (a.tokens.size!==b.tokens.size||[...a.tokens].some(t=>!b.tokens.has(t))))return false
  if(a.day!==b.day){
   if(!a.day||!b.day||Math.abs(a.day-b.day)>1||a.recurring||b.recurring)return false
   if(!samePath&&(!a.facts||a.tokens.size<4))return false
  }
  if(a.title===b.title)return true
  if(samePath&&a.stages===b.stages)return true
  const big=Math.max(a.tokens.size,b.tokens.size),small=Math.min(a.tokens.size,b.tokens.size)
  if(small<3||!a.day||!b.day)return false
  let shared=0
  for(const w of a.tokens)if(b.tokens.has(w))shared++
  if(shared===big)return true
  // A loose comparison needs both a common action and matching figures.
  // Do not conflate sibling issuers or facilities sharing a generic headline.
  if(!a.facts||!a.stages||shared<4||shared!==small)return false
  for(const w of (a.tokens.size>small?a.tokens:b.tokens)){
   if(!(a.tokens.has(w)&&b.tokens.has(w))&&!/^(?:bank|company|board|regulator|regulatory|companies|deal|stake|equity|worth|order|orders|shares|share|transaction|business|stock|stocks|market|group|india|indian)$/.test(w))return false
  }
  return true
 }
 buckets(a){
  const keys=['title:'+a.title]
  if(a.incident)keys.push('wire:'+a.incident)
  if(a.stem)keys.push('media:'+a.stem)
  if(a.action)keys.push('agency:'+a.action)
  if(a.action.startsWith('us tariff increase|')&&!a.action.endsWith('|'))keys.push('agency:'+a.action.slice(0,a.action.lastIndexOf('|')+1))
  if(a.path)keys.push('url:'+a.path)
  if(a.tokens.size>=3){
   const prefix='words:'+a.stages+'|'+a.facts+'|'
   keys.push(prefix+[...a.tokens].sort().join(' '))
   if(a.facts&&a.stages)keys.push('action:'+prefix)
  }
  return keys
 }
 // Resolve shorter wires against the complete reader selection, in either arrival order.
 // Archive insertion still uses add() and keeps the original source records.
 distinct(rows){
  if(!this.groupFilings)return rows.filter(row=>this.add(row))
  const specific=new Set(),incorporations=new Map(),wrappers=new Map()
  // NSE may send a generic XBRL category alongside a more informative PDF.
  // Pair only one-to-one, same issuer, same day and filing batch. Keep ambiguous pairs.
  for(const row of rows){
   if(!/^https:\/\/nsearchives\.nseindia\.in\/corporate\//i.test(row[6])||!row[2].includes(' — Acquisition'))continue
   const [issuer,subject]=row[2].split(' — ')
   const {pub,day}=this.constructor.eventTime(row)
   if(!Number.isFinite(pub)||!day)continue
   const key=day+'|'+issuer.trim().toLowerCase()
   if(subject==='Acquisition'&&/\.pdf$/i.test(row[6])&&/^Summary: Incorporation of (?:a )?wholly[- ]owned subsidiary(?: company)?\.?$/i.test(row[3])){
    if(!incorporations.has(key))incorporations.set(key,[])
    incorporations.get(key).push(pub)
   }else if(/^Acquisition of ['‘]to be incorporated companies['’]-XBRL$/i.test(subject)&&/\.xml$/i.test(row[6])&&/^Summary: Acquisition of to be incorporated companies\.?$/i.test(row[3]))wrappers.set(key,wrappers.has(key)?null:{pub,row})
  }
  const paired=new Set()
  for(const [key,entry] of wrappers){
   if(!entry)continue
   const {pub,row}=entry
   const times=incorporations.get(key)
   if(times?.length===1&&Math.abs(times[0]-pub)<=15*60000)paired.add(row)
  }
  for(const row of rows){
   if(!/tariff/i.test(row[2]))continue
   const {action}=this.identity(row)
   if(action.startsWith('us tariff increase|')&&!action.endsWith('|'))specific.add(action.slice(0,action.lastIndexOf('|')+1))
  }
  for(const row of this.recapRows(rows))paired.add(row)
  return rows.filter(row=>!paired.has(row)&&!specific.has(this.identity(row).action)&&this.add(row))
 }
 find(row){
  const a=this.identity(row)
  if(a.id&&this.ids.has(a.id))return this.ids.get(a.id)
  for(const k of this.buckets(a))for(const b of this.keys.get(k)||[])if(this.matches(a,b))return b.row
  return null
 }
 add(row){
  if(this.find(row))return false
  const a=this.identity(row)
  if(a.id)this.ids.set(a.id,row)
  for(const key of this.buckets(a)){
   if(!this.keys.has(key))this.keys.set(key,[])
   this.keys.get(key).push(a)
  }
  return true
 }
}
