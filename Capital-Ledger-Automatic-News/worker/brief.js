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
  if([...out,line].join(' ').length>500)break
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
 const amount=(filing?text:title).match(/(?:₹|Rs\.?\s*|\$|USD\s+)[\d,.]+(?:\s*(?:crores?|cr|lakh|million|billion|trillion|mn|bn))?\b/i)?.[0]
 const company=filing?issuer:title.match(/^(.{2,65}?)\s+(?:to invest|invests|plans to invest|to spend|announces|has secured|wins|secures|reports|posts|acquires|raises)\b/i)?.[1]
 const subjectName=company||'The company'
 let summary=detail,impact=''
 if(/declaration of NAV\b/i.test(title)){
  const nav=detail?.match(/as (?:on|of) ([A-Za-z]+ \d{1,2}, \d{4}) is (?:Rs\.?|₹)\s*([\d,]+(?:\.\d+)?)(?:\.|\s|$)/i)
  if(nav)summary=issuer+' reported a net asset value of ₹'+nav[2]+' per unit on '+nav[1]+'.'
  else summary||='The fund announced its net asset value per unit. The notice title does not include the amount.'
  impact=/\bETF\b/i.test(title)?'The NAV is a reference for comparing the ETF’s market price with its holdings at the same time. Without a matching quote, a premium or discount cannot be inferred.':'A single NAV shows the value per unit. A return requires an earlier NAV and any distributions.'
 }else if(/^Money Market Operations as on/i.test(title)){
  summary||='The RBI released its money market operations report for '+title.replace(/^Money Market Operations as on /i,'')+'.'
  impact='Overnight rates and net liquidity operations can indicate funding pressure at banks. The release title alone does not show whether liquidity tightened.'
 }else if(filing&&/trading window/i.test(subject)){
  summary||=issuer+' filed a notice about when designated insiders may trade its shares.'
  impact='The restriction concerns insiders at '+issuer+'. The notice alone gives no indication of earnings or a halt to public trading.'
 }else if(filing&&/newspaper (?:publication|advertisement)/i.test(subject)){
  summary||=issuer+' submitted a copy of a public notice published in the press.'
  impact='Republication alone does not change the financial terms of the original notice.'
  }else if(filing&&/\b(?:investment in|capital expenditure|capacity expansion)\b/i.test(text)){
  const facility=/pipe/i.test(text)?'pipe demand':/mill/i.test(text)?'mill utilisation':'demand for the additional output'
  impact=issuer+' may incur costs before new capacity generates revenue. Returns on '+(amount?'the '+amount+' investment':'the project')+' depend on '+facility+' and operating margins.'
 }else if(/\b(?:layoffs?|job cuts?|cuts? jobs|cutting jobs)\b/i.test(title)){
  impact='Severance payments can raise near-term costs. Payroll savings depend on how many roles are eliminated and whether the company replaces them.'
 }else if(/\b(?:stock split|share split|bonus issue)\b/i.test(title)){
  impact='The share count and price per share adjust together. The change alone does not add to the value of an existing holding.'
 }else if(/\b(?:share buyback|buyback|share repurchase)\b/i.test(title)){
  impact='A completed repurchase uses cash and reduces shares outstanding. Earnings per share may rise even if total profit stays flat.'
 }else if(/\b(?:tariffs?|import duty|export ban)\b/i.test(title)){
  impact='The effect on import costs and domestic competition depends on which goods are covered, exemptions and when the measure takes effect.'
 }else if(/\b(?:capex|to invest|invests|capital expenditure|capacity expansion|expansion plan)\b/i.test(title)&&!/(?:stock picks|how to invest|investors? to invest)/i.test(title)){
  impact=subjectName+' could face higher cash outflows during construction or expansion. '+(/steel/i.test(text)&&/pipe/i.test(text)?'Steel and pipe demand will determine how quickly new capacity earns a return.':'The return depends on utilisation and funding costs.')
  if(amount&&/to invest|capex of|invests/i.test(title))impact=impact.replace('higher cash outflows','higher cash outflows from the '+amount+' plan')
 }else if(/\b(?:nifty|sensex|dow jones|nasdaq|s&p 500)\b/i.test(title)){
  impact=/nifty bank|bank nifty/i.test(title)&&/drag|fall|down|slide/i.test(title)?'Weak bank shares can weigh on the broader index even when other sectors hold up. The bank index move alone does not establish a market-wide sell-off.':'The index reflects its largest constituents most heavily. A similar move in the equal-weight index would indicate broader participation.'
 }else if(/\b(?:wins?|secures?|bags?|bagging|receiving|awarded)\b.{0,60}\b(?:orders?|contracts?|projects?)\b/i.test(title)){
  impact=subjectName+' could recognise revenue as work is completed. '+(amount?'The '+amount+' headline figure':'Contract value')+' does not establish profit after execution costs.'
 }else if(/\b(?:acquires?|acquisition|takeover|merger|buyout)\b/i.test(title)){
  impact='For the buyer, financing costs and integration expenses could offset gains from the acquired business. The effect on earnings depends on the final terms.'
 }else if(/\b(?:allotment of securities|equity issuance|preferential issue|qip|rights issue)\b/i.test(title)){
  impact='If '+subjectName.replace(/^The company$/,'the issuer')+' issues new shares, existing holders may own a smaller percentage. The instrument and share count determine dilution.'
 }else if(/redemption|repayment of debt/i.test(title)){
  impact='Principal repayment reduces outstanding debt and uses cash. An interest payment alone leaves the principal unchanged.'
 }else if(/\b(?:profit|earnings|ebitda|quarterly results|net loss)\b/i.test(title)){
  impact=/profit (?:falls|drops|slips|declines)|loss widens/i.test(title)?'Weaker earnings may reduce cash available for dividends if operating cash flow also declines. One-off charges could limit the lasting effect.':'The effect on recurring earnings depends on whether operating margins or one-off gains drove the reported result.'
 }else if(/\bdividend\b/i.test(title)){
  impact='A cash dividend transfers funds to eligible shareholders. The share price may adjust on the ex-dividend date.'
 }else if(/\b(?:ipo|drhp)\b/i.test(title)){
  impact='Only fresh shares raise money for the issuer. Proceeds from shares sold by existing holders go to those sellers.'
 }else if(/\b(?:repo rate|rate cut|rate hike|interest rates?)\b/i.test(title)){
  impact='Floating-rate borrowing costs can change when lenders reset rates. Fixed-rate borrowers may see little immediate effect.'
 }else if(/\b(?:crude oil|brent crude|oil prices)\b/i.test(title)){
  impact='Higher crude costs can compress margins for fuel-intensive businesses such as airlines. Lower costs can ease that pressure, depending on hedges.'
 }else if(/\b(?:rupee|inr)\b/i.test(title)){
  impact='A weaker rupee raises unhedged dollar import costs and increases the rupee value of dollar receipts. Appreciation reverses those effects.'
 }
 if(!summary){
  const planned=title.match(/^(.{2,65}?) to invest (.{4,160})$/i)
  if(planned)summary=planned[1]+' plans to invest '+planned[2].replace(/\.$/,'')+'.'
  else if(/^stock market live:/i.test(title))summary=title.replace(/^stock market live:\s*/i,'').replace(/;/g,'.')+'.'
 }
 if(!summary)summary=filing?issuer+' filed “'+subject.replace(/-XBRL$/i,'')+'”. The listing provides no further detail.':'Headline only. The publisher supplied no additional summary.'
 if(!impact&&detail){
  const effect=detail.split(/(?<=[.!?])\s+/).find(x=>/\b(?:could|may|would|expected to|likely to|will) (?:raise|reduce|lower|increase|boost|cut|lift|weigh on|improve|hurt|support|expand|erode|hit)\b/i.test(x)&&/\b(?:revenue|earnings|costs?|margins?|demand|supply|debt|rates?|prices?|sales|capacity|profit|exports?|output)\b/i.test(x))
  if(effect&&detail!==effect&&detail.endsWith(effect)&&detail.length-effect.length>45){
    impact='The source reports: '+effect
    summary=detail.slice(0,-effect.length).trim()
  }
 }
 if(!impact)impact=filing?'The '+issuer+' filing provides too little detail to estimate a financial effect.':'The report does not establish a specific effect on earnings, prices or borrowing costs.'
 return ['Summary: '+summary,'Market impact: '+impact]
}
// Upgrade only auto-generated metadata placeholders in the API response. Leave D1 unchanged.
export function presentEdition(data,cache={}){
 if(!Array.isArray(data?.stories))return data
 return {...data,stories:data.stories.map(s=>{
  if(!Array.isArray(s)||!s[1]?.includes(' | tier='))return s
  if(/declaration of NAV\b|^Money Market Operations as on|bagging\/receiving of orders/i.test(s[2])&&!s[3].startsWith('Summary: Publisher')&&!s[4].includes(' Independent report ')){
   const pair=brief(s[2],s[3].replace(/^Summary: /,''))
   return [...s.slice(0,3),...pair,...s.slice(5)]
  }
  if(!/^Summary: (?:Publisher feed|Publisher page|Exchange metadata|NSE RSS item · exchange listing only) · /.test(s[3]))return s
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
