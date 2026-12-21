// Only merge narrow, same-day event identities. Preserve revisions.
export function alias(row){
 const [,meta,t]=row
 const date=meta?.match(/event=[^| ]*?(\d{4}-\d\d-\d\d)\b/)?.[1]
 if(!date||!meta.includes(' | tier=')||/revised|update|amend|correct|further|additional|second|withdraw/i.test(t))return ''
 const name=t.toLowerCase().trim()
 if(/ — trading window(-xbrl)?$/.test(name))return date+' '+name.replace(/-xbrl$/,'')
 const m=name.match(/^([a-z0-9&.-]+)(?:'s vc arm| ventures)? invests in (?:enterprise |agentic |ai company |startup )*([a-z0-9.-]{5,} ai)(?: to .*|$)/)
 return m&&!/\d/.test(name)?[date,m[1],m[2]].join('|'):''
}
export function offTopic(t){
 return /\b(?:olympic|cricket|football|wfi|aiff|bollywood|wedding|temple|poll campaign|assembly polls|rule 267 notices)\b/i.test(t)&&!/\b(?:shares?|invests?|revenue|profits?|sponsor\w*|financ\w*|sales|contracts?|rights|tax|bonds?|ipo|budget|listed|stocks?|markets?)\b/i.test(t)
}
export function directory(u){
 return /^https:\/\/(?:www\.)?nseindia\.(?:in|com)\/companies-listing\/corporate-filings-announcements\/?(?:[?#]|$)/i.test(u)
}
// Extract only publisher sentences. Preserve amounts, attribution and qualifications.
const normal=s=>s.toLowerCase().replace(/[^\p{L}\p{N}%₹$]+/gu,' ').trim()
function excerpt(raw,title){
 const text=raw.split(/\s*\|\s*SUBJECT\s*:/i)[0].replace(/&#(?:8377|x20b9);/gi,'₹').replace(/&(?:rsquo|lsquo);/gi,"'").replace(/&(?:ldquo|rdquo);/gi,'"').replace(/&(?:nbsp|#160);/gi,' ').replace(/\s+/g,' ').trim()
 if(!text||/\|SUBJECT:|https?:\/\/|<[^>]+>|\b[A-Z]{5}\d{4}[A-Z]\b/i.test(text))return ''
 const parts=text.split(/(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|Ltd|Inc|Rs|[A-Z])\.)(?<!\b[A-Z]\.[A-Z]\.)(?<=[.!?])\s+(?=[A-Z0-9"“₹$])/)
 const out=[]
 for(const line of parts){
  if(!line||/^(?:read more|click here|subscribe|sign in|advertisement|also read|download|photo credit)\b/i.test(line)||/…$|\.\.\.$/.test(line))break
  if(line.length<24||normal(title).includes(normal(line))||out.includes(line))continue
  if(out.length&&!/^(?:but|however|unless|subject to|the company denied|the company has not|no |approval|the deal depends)/i.test(line)&&([...out,line].join(' ').split(/\s+/).length>36||!/(?:\d|fund|depend|subject to|pending|approval|unless|conditional|however|but |may |could |expects? |denied)/i.test(line)))break
  if(line.length>650)break
  out.push(line)
  if(out.length===2)break
 }
 return out.join(' ')
}
export function brief(title,...details){
 const [issuer,subject]=title.split(' — ')
 const filing=subject&&issuer.length<110&&/limited|ltd\.?(?: \(\d+\))?$|corp\.?$|industries$|bank$|technologies$/i.test(issuer)
 const detail=details.filter(Boolean).map(x=>excerpt(x,title)).find(Boolean)
 const text=title+' '+(detail||'')
 const amount=text.match(/(?:₹|Rs\.?\s*|\$|USD\s+)[\d,.]+(?:\s*(?:crores?|cr|lakh|million|billion|trillion|mn|bn))?\b/i)?.[0]
 const company=filing?issuer:title.match(/^(.{2,65}?)\s+(?:to invest|invests|plans to invest|to spend|announces|has secured|wins|secures|reports|posts|acquires|raises)\b/i)?.[1]
 const subjectName=company||'The company'
 let summary=detail?.replace(/^.{1,130}? has informed the (?:stock )?exchange (?:about|regarding) ['"]?(?:intimation regarding )?/i,'').replace(/['"]\.?$/,'').replace(/\bMTPA\b/gi,'million tonnes a year').replace(/\bYoY\b/gi,'year on year').replace(/\bQoQ\b/gi,'from the previous quarter')
 let impact='',risk=''
 const explain=(effect,downside)=>{impact=effect;risk=downside}
 if(/declaration of NAV\b/i.test(title)){
  const nav=detail?.match(/as (?:on|of) ([A-Za-z]+ \d{1,2}, \d{4}) is (?:Rs\.?|₹)\s*([\d,]+(?:\.\d+)?)(?:\.|\s|$)/i)
  if(nav)summary='The fund reported ₹'+nav[2]+' per unit on '+nav[1]+'.'
  else summary||='The fund announced its net asset value per unit. The notice title does not include the amount.'
  explain(/ETF/i.test(title)?'Compare the ETF price with this value per unit (NAV).':'NAV shows the value of one fund unit.',/ETF/i.test(title)?'The ETF may trade at a premium or discount to NAV.':'One day’s value cannot show your return.')
 }else if(/^Money Market Operations as on/i.test(title)){
  const row=/Amount in ₹ crore/i.test(detail)&&detail.match(/Overnight Segment\s*\([IV+]+\)\s+([\d,]+\.\d+)\s+([\d.]+|-)(?:\s|$)/i)
  const day=title.replace(/^Money Market Operations as on /i,'')
  summary=row?(Number(row[1].replace(/,/g,''))===0?'The RBI reported no overnight trades on '+day+'.':'Overnight trades totalled ₹'+row[1]+' crore on '+day+(row[2]==='-'?'':', at an average rate of '+row[2]+'%')+'.'):'The RBI published short-term lending data for '+day+'.'
  explain('Overnight rates show what banks pay for short-term funds.','One day of trading cannot confirm a funding shortage.')
 }else if(filing&&/trading window/i.test(subject)){
  if(!summary||(!/[0-9]/.test(summary)&&!/reopen|extended|cancel|withdraw|until|from |starting/i.test(summary)))summary=/closure|closing|closed/i.test(detail||'')?'The company announced a trading restriction for insiders.':'The notice covers when insiders can trade company shares.'
  explain('Public investors can still trade under this notice.','The notice does not predict earnings.')
 }else if(filing&&/newspaper (?:publication|advertisement)/i.test(subject)){
  summary||='The company filed a copy of a public notice.'
  explain('Reprinting a notice has no direct financial effect.','Any deadlines in the original notice still matter.')
  }else if(filing&&/acquisition of (?:industrial )?(?:property|land)/i.test(text)){
  if(/^acquisition of industrial property for setting up of the proposed manufacturing and assembling facility\.?$/i.test(summary))summary='The company reported a property purchase for a proposed factory and assembly site.'
  explain('The site could support future production.','Construction delays could tie up cash before sales begin.')
 }else if(/\b(?:invests in|investment in)\b/i.test(title)&&/\b(?:ai|software|startup|technology platform)\b/i.test(title)){
  explain(/hiring|onboarding/i.test(text)?'Automating hiring could lower recruitment costs.':'The investment could give the buyer access to new technology.','Integration costs could outweigh any savings.')
 }else if(/\b(?:fd|fixed deposit) rates?\b/i.test(title)){
  if(!summary&&/pays up to/i.test(title))summary='The reported maximum is '+title.split(/pays up to/i).pop().trim()+' for the '+(title.match(/\d+-day/i)?.[0]||'stated')+' deposit. Eligibility may vary.'
  explain('The revised rates affect returns on new deposits.','The top rate may apply only to certain customers.')
 }else if(/\btreasury yields?\b/i.test(title)){
  explain('Steady yields suggest little change in benchmark borrowing costs.','A rise in yields would lower existing bond prices.')
 }else if(/\b(?:invests?|investment|capex|capacity addition|capacity expansion)\b/i.test(text)&&/\b(?:capacity|facilit(?:y|ies)|factory|plant|mill|manufacturing)\b/i.test(text)){
  const facility=/pipe/i.test(text)?'pipe demand':/mill/i.test(text)?'mill utilisation':'demand for the additional output'
  explain(subjectName+' could grow sales if the extra output sells.','Weak '+facility+' could delay returns on '+(amount||'the investment')+'.')
 }else if(/\b(?:layoffs?|job cuts?|cuts? jobs|cutting jobs)\b/i.test(title)){
  explain('A smaller workforce could lower payroll costs.','Severance payments could reduce near-term savings.')
 }else if(/\b(?:stock split|share split|bonus issue)\b/i.test(title)){
  explain('Shareholders get more shares at a lower price per share.','More shares alone do not increase your holding’s value.')
 }else if(/\b(?:share buyback|buyback|share repurchase)\b/i.test(title)){
  explain('Fewer shares could lift earnings per share.','Cash spent on the buyback leaves less for investment.')
 }else if(/\b(?:tariffs?|import duty|export ban)\b/i.test(title)){
  explain('Trade costs could change for affected goods.','Exemptions and start dates could change who pays more.')
 }else if(/\b(?:capex|capital expenditure|expansion plan)\b/i.test(title)&&!/(?:stock picks|how to invest|investors? to invest)/i.test(title)){
  explain(subjectName+' may need cash to fund the spending.','Weak '+(/pipe/i.test(text)?'pipe demand':'demand')+' could delay returns on '+(amount&&/to invest|capex of|invests/i.test(title)?amount:'the project')+'.')
  
 }else if(/\b(?:nifty|sensex|dow jones|nasdaq|s&p 500)\b/i.test(title)){
  explain(/nifty bank|bank nifty/i.test(title)&&/drag|fall|down|slide/i.test(title)?'Bank losses can pull the broader index lower.':'Large companies have more influence on the index.','Smaller stocks may move in a different direction.')
 }else if(/\b(?:wins?|secures?|bags?|bagging|receiving|awarded)\b.{0,60}\b(?:orders?|contracts?|projects?)\b/i.test(title)){
  if(amount&&(!summary||/^bagging\/receiving/i.test(summary)))summary='The reported order value is '+amount+'.'
  else if(!summary||(/^bagging\/receiving/i.test(summary)&&!amount&&!/crore|lakh|million/i.test(summary)))summary='The company reported a new order. The feed gives no order value.'
  explain('The order could lift sales as work is completed.','Higher costs or delays could reduce profit.')
 }else if(/\b(?:acquires?|acquisition|takeover|merger|buyout)\b/i.test(title)){
  explain('The deal could expand the buyer’s business.','Borrowing and integration costs could reduce the benefits.')
 }else if(/\b(?:allotment of securities|equity issuance|preferential issue|qip|rights issue)\b/i.test(title)){
  explain('New shares could change ownership percentages.','Existing holders may own a smaller stake after the issue.')
 }else if(/redemption|repayment of debt/i.test(title)){
  if(!summary&&/confirmation of redemption/i.test(title))summary='The company filed a debt payment notice. The amount is unclear.'
  explain('Repaying principal lowers debt and uses cash.','Interest payments alone leave the debt unchanged.')
 }else if(/\b(?:profit|earnings|ebitda|quarterly results|net loss)\b/i.test(title)){
  explain(/profit (?:falls|drops|slips|declines)|loss widens/i.test(title)?'Weaker profit could limit dividend growth.':/profit (?:rises|jumps|grows|climbs|surges)/i.test(title)?'Higher profit could help fund growth.':'Earnings affect how much the company can reinvest.','One-time gains or expenses can distort the trend.')
 }else if(/\bdividend\b/i.test(title)){
  explain('Eligible shareholders receive cash if the dividend is paid.','The share price may fall when it starts trading without the dividend.')
 }else if(/\b(?:ipo|drhp)\b/i.test(title)){
  explain('Only new shares raise cash for the company.','Money from existing shares goes to selling shareholders.')
 }else if(/\b(?:repo rate|rate cut|rate hike|interest rates?)\b/i.test(title)){
  explain(/rate cut|cuts? rates/i.test(title)?'Floating-rate loans could get cheaper.':/rate hike|raises? rates/i.test(title)?'Floating-rate loans could cost more.':'Floating-rate loan payments may change.','Banks may take time to pass on the change.')
 }else if(/\b(?:crude oil|brent crude|oil prices)\b/i.test(title)){
  explain(/fall|drop|slide|down|decline/i.test(title)?'Cheaper fuel could help airlines.':'Rising fuel costs can squeeze airline profits.','Fixed fuel contracts can delay the effect.')
 }else if(/\b(?:rupee|inr)\b/i.test(title)){
  explain(/gain|rise|strengthen/i.test(title)?'A stronger rupee makes dollar imports cheaper.':'A weaker rupee makes dollar imports costlier.','Currency contracts can delay the effect.')
 }
 if(!summary){
  const planned=title.match(/^(.{2,65}?) to invest (.{4,160})$/i)
  if(planned)summary=planned[1]+' plans to invest '+planned[2].replace(/\.$/,'')+'.'
  else if(/^stock market live:/i.test(title))summary=title.replace(/^stock market live:\s*/i,'').replace(/;/g,'.')+'.'
 }
 if(!summary&&filing&&/^press release$/i.test(subject))summary='The company issued a press release. The feed did not include its contents.'
 if(!summary)summary=filing?'The company filed “'+subject.replace(/-XBRL$/i,'')+'”. No further details were provided.':'Headline only. No further details were provided.'
 if(!impact&&detail){
  const effect=detail.split(/(?<=[.!?])\s+/).find(x=>/\b(?:could|may|would|expected to|likely to|will) (?:raise|reduce|lower|increase|boost|cut|lift|weigh on|improve|hurt|support|expand|erode|hit)\b/i.test(x)&&/\b(?:revenue|earnings|costs?|margins?|demand|supply|debt|rates?|prices?|sales|capacity|profit|exports?|output)\b/i.test(x))
  if(effect&&effect.split(/\s+/).length<=24&&detail!==effect&&detail.endsWith(effect)&&detail.length-effect.length>45){
    impact='The source reports: '+effect
    summary=detail.slice(0,-effect.length).trim()
  }
 }
 if(!impact)impact='The report does not establish a direct market effect.'
 if(!risk)risk=filing?'The filing gives no estimate of financial exposure.':'No specific risk was reported.'
 if(summary)summary=summary[0].toUpperCase()+summary.slice(1)
 if(summary&&!/[.!?…”]$/.test(summary))summary+='.'
 return ['Summary: '+summary,'Market impact: '+impact+'\nRisk: '+risk]
}
// Upgrade only auto-generated metadata placeholders in the API response. Leave D1 unchanged.
export function presentEdition(data,cache={}){
 if(!Array.isArray(data?.stories))return data
 const current=arguments.length>1 // Only the current edition receives the source cache. Keep saved and archive views complete.
 const seen=new Set()
 return {...data,stories:data.stories.filter(s=>{
  if(!current||!Array.isArray(s)||!s[1]?.includes(' | tier='))return true
  if(!s[1].includes(' | tier=1')&&offTopic(s[2]))return false
  const k=alias(s)
  if(!k)return true
  if(seen.has(k))return false
  seen.add(k)
  return true
 }).map(s=>{
  if(Array.isArray(s)&&directory(s[6])&&!s[5].includes('Directory only'))s=[...s.slice(0,5),s[5]+' · Directory only',...s.slice(6)]
  if(!Array.isArray(s)||!s[1]?.includes(' | tier='))return s
  if(s[4].includes('\nRisk: ')){
   if(!/could grow sales with new capacity|does not establish|gives no order value/.test(s[4]+s[3]))return s
   const raw=s[3].replace(/^Summary: /,'')
   const pair=brief(s[2],/^(Headline only|The company reported a new order\. The feed gives no order value)/.test(raw)?'':raw)
   if(!/Headline only|gives no order value/.test(raw))pair[0]=s[3]
   pair[1]+=s[4].match(/ Independent report https:\/\/\S+$/)?.[0]||''
   return [...s.slice(0,3),...pair,...s.slice(5)]
  }
  const placeholder=/^Summary: (?:Publisher feed|Publisher page|Exchange metadata|NSE RSS item · exchange listing only) · /.test(s[3])
  if(!placeholder){
   if(!s[1].includes(' | checked=')&&!/declaration of NAV\b/i.test(s[2]))return s
   const raw=s[3].replace(/^Summary: /,'')
   const pair=brief(s[2],raw)
   if(pair[0].includes('Headline only')&&!raw.startsWith('Headline only'))pair[0]=s[3]
   pair[1]+=s[4].match(/ Independent report https:\/\/\S+$/)?.[0]||''
   return [...s.slice(0,3),...pair,...s.slice(5)]
  }
  const detail=s[3].replace(/^Summary: .*? · \d{4}-\d\d-\d\d(?:T\S+| \(time undisclosed\))(?: · )?/,'')
  let original=''
  const sig=cache[s[6]]?.signature
  if(sig){
   try{
    const [,feed,headline,time,,description]=JSON.parse(sig)
    if(feed&&headline===s[2]&&time&&s[1].includes('published='+time)&&typeof description==='string')original=description
   }catch{ /* An unreadable cache entry cannot establish attribution. */ }
  }
  const [summary,impact]=brief(s[2],original,detail)
  return [...s.slice(0,3),summary,impact+(s[4].match(/ Independent report https:\/\/\S+$/)?.[0]||''),...s.slice(5)]
 })}
}
