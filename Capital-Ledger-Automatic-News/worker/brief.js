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
 // Publisher widgets can join unrelated navigation and a live blog in
 // one sentence. Only use text before the widget when it ends cleanly.
 const fragments=raw.split(/\b(?:sign up for (?:the|our|a) |subscribe to (?:our|the) |get (?:our|the) (?:daily |free )?newsletter|continue reading on )/i)
 if(fragments.length>1&&!/[.!?]["”’]?\s*$/.test(fragments[0]))return ''
 const text=fragments[0].replace(/^(?:Summary:\s*)?Headline only\. No further details were provided\.$/i,'').replace(/\b(Ltd|Limited)has\b/gi,'$1 has').split(/\s*\|\s*SUBJECT\s*:/i)[0].replace(/&#(?:8377|x20b9);/gi,'₹').replace(/&(?:rsquo|lsquo);/gi,"'").replace(/&(?:ldquo|rdquo);/gi,'"').replace(/&(?:nbsp|#160);/gi,' ').replace(/\s+/g,' ').trim()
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
 if(/\b(?:bitcoin|btc|ether(?:eum)?|eth|crypto(?:currenc(?:y|ies))?|stablecoins?|digital assets?|usdt|usdc|tether|binance|coinbase|solana|xrp|defi)\b/i.test(title)&&/\b(?:hack(?:s|ed)?|breach|exploit(?:ed)?|stolen|theft|withdrawals?|depeg\w*|loses (?:its )?peg|insolvency)\b/i.test(title)){
  explain('Customers may face delays selling or redeeming assets on the affected platform.','Check the amount at risk and whether redemptions are available.')
 }else if(/\b(?:bitcoin|btc|ether(?:eum)?|eth|crypto(?:currenc(?:y|ies))?|stablecoins?|digital assets?|usdt|usdc|tether|binance|coinbase|solana|xrp|defi)\b/i.test(title)&&/\b(?:etfs?|funds?)\b/i.test(title)&&/\b(?:inflows?|outflows?|redemptions?)\b/i.test(title)){
  const net=title.match(/\b(?:see|sees|record|records|post|posts|report|reports)\s+(\$[\d.,]+\s*(?:million|billion|m|bn|b))\s+(?:in\s+)?net\s+(inflows|outflows)\b/i)
  if(!summary&&net&&!/\b(?:may|could|might|forecast|expected|would)\b/i.test(title)){
   const funds=title.slice(0,net.index).trim()
   summary=net[2].toLowerCase()==='outflows'?'Investors withdrew '+net[1]+' more than they put into '+funds+'.':'Investors put '+net[1]+' more into '+funds+' than they withdrew.'
  }
  explain('Fund flows show changes in demand through investment products.','Flows can reverse, so a single session is a poor guide to price direction.')
 }else if(/\b(?:bitcoin|btc|ether(?:eum)?|eth|crypto(?:currenc(?:y|ies))?|stablecoins?|digital assets?|usdt|usdc|tether|binance|coinbase|solana|xrp|defi)\b/i.test(title)&&/\b(?:rules?|sec|law|bill|regulat\w*|ban\w*|licen[sc]e)\b/i.test(title)){
  explain('The decision can change which firms can offer digital assets and who can access them.','The jurisdiction, scope and effective date determine the effect.')
 }else if(/\b(?:bitcoin|btc|ether(?:eum)?|eth|crypto(?:currenc(?:y|ies))?|stablecoins?|digital assets?|usdt|usdc|tether|binance|coinbase|solana|xrp|defi)\b/i.test(title)&&/\b(?:falls?|drops?|jumps?|surges?|rallies|plunges?|liquidations?)\b/i.test(title)){
  explain('Large price moves can trigger forced selling or short covering in leveraged positions.','Liquidations can amplify volatility in both directions.')
 }else if(/\bforce majeure\b/i.test(title)&&/\b(?:lng|crude|oil|gas|fuel|supplies|supply|exports?)\b/i.test(title)){
  explain('Buyers may have to replace contracted shipments at spot prices.','Check the volumes affected and how long the interruption lasts.')
 }else if(/\b(?:strait of hormuz|hormuz tankers?|red sea|suez canal|shipping lanes?|oil tankers?|black sea ports?|oil exports?|lng shipments?)\b/i.test(title)){
  explain('A change in route availability can move freight costs and delivery times.','Longer voyages or higher insurance costs could raise the landed cost of imports.')
 }else if(/\b(?:sanctions?|embargo|export controls?|export restrictions?)\b/i.test(title)){
  explain('Trade restrictions can change who can buy, sell or finance the affected goods.','The impact depends on the effective date, exemptions and alternative suppliers.')
 }else if(/\b(?:spending bill|funding bill|defen[cs]e spending|stimulus package|appropriations bill)\b/i.test(title)){
  explain('Public spending can change demand for government contracts and the amount the treasury needs to borrow.','The size and timing depend on final approval and how the spending is funded.')
 }else if(/\b(?:confidence vote|no confidence|coalition collaps\w*|elections?|military coup|prime minister resigns|budget bill|debt ceiling|government shutdown)\b/i.test(title)){
  explain('A change in political control or funding can alter the timing of taxes, spending and borrowing.','The policy impact depends on which measures actually take effect.')
 }else if(/\b(?:missiles?|airstrikes?|air strikes?|launch(?:es|ed)? strikes?|military attacks?)\b/i.test(title)&&/\b(?:taiwan|iran)\b/i.test(title)){
  if(/\btaiwan\b/i.test(title))explain('Chip buyers face a risk of delivery delays.','Check foundry output and shipping schedules before assuming a shortage.')
  else explain('Oil importers could face higher freight and insurance costs.','Check tanker traffic through Hormuz before assuming a supply loss.')
 }else if(/\b(?:ceasefire|peace deal|blockade|invasion|declaration of war|declare[sd]? war on)\b/i.test(title)){
  explain('Changes in conflict risk can affect energy supplies and transport insurance.','The effect depends on whether production or trade routes are disrupted.')
 }else if(/\b(?:cyber ?fraud|cyberattack|bank fraud|siphoning|data breach)\b/i.test(title)){
  summary||=title
  explain('Recoveries and reimbursement obligations determine the eventual cost.','The amount involved may differ from the final loss. Affected accounts may require additional controls.')
 }else if(/\b(?:begin|start|commence|begins|starts|commences) (?:commercial )?production\b/i.test(title)){
  summary||=title
  explain('The project could bring orders for equipment suppliers before production starts.','Delays in construction or funding could push back output and sales.')
 }else if(/\bipo\b.*\b(?:blueprint|lessons?|case study)\b/i.test(title)){
  summary||=title
  explain('This compares an earlier listing with future investments.','The earlier listing cannot predict returns on other investments.')
 }else if(/\b(?:downgraded?|downgrades|rating cut)\b/i.test(title)&&/\b(?:ratings?|s&p|fitch|crisil|icra|moody.s)\b/i.test(title)){
  explain('A lower credit rating can raise the cost of new borrowing.','The effect depends on upcoming refinancing and loan terms.')
 }else if(editorial(title).debt){
  if(filing&&/\ballot(?:s|ted|ment)\b/i.test(subject)&&/\b(?:ncds?|non[- ]convertible debentures?)\b/i.test(subject)&&(!summary||/informed the exchange|^allotment of/i.test(summary))&&!amount)
   summary=issuer.replace(/\s*\(\d{6}\)$/,'')+' allotted non-convertible debentures'+(/private placement/i.test(subject)?' through a private placement':'')+'. The notice headline does not state the amount.' 
  if(!filing||subject.length<45)summary||=title
  explain('New borrowing can fund operations or replace existing debt.','Interest costs and repayment dates matter. Refinancing may leave total debt unchanged.')
 }else if(editorial(title).nav){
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
 }else if(/\b(?:joint venture|jv)\b/i.test(title)&&/\b(?:invests?|capital injection|investment|funding)\b/i.test(title)){
  explain('New capital could help the partners fund their joint project.','Returns depend on when the money is paid in and the project starts earning.')
 }else if(/\b(?:data cent(?:er|re)s?|nuclear energy)\b/i.test(title)&&/\b(?:commits?|expansion|capex|invests?|investment)\b/i.test(title)){
  explain('Construction could generate equipment orders before the new sites earn revenue.','Power availability, financing costs and approval delays could reduce returns.')
 }else if(/\b(?:forex|currency|dollar|fx) swaps?\b/i.test(title)){
  explain('Swap pricing affects the cost of hedging foreign borrowing.','Borrowers could face higher costs when the hedge expires.')
 }else if(/\b(?:treasury|bond) selloff\b/i.test(title)){
  explain('Falling bond prices can lift yields and make new debt more expensive.','Longer-dated bonds are generally more sensitive to rate changes.')
 }else if(/\bipos?\b/i.test(title)&&/\bsebi\b/i.test(title)&&/\b(?:clears?|nod|approv\w*|observations)\b/i.test(title)){
  explain('The issuers can move closer to a public offering. Clearance does not set the listing price.','The timetable and how much cash goes to the companies depend on the final terms.')
 }else if(/\bguidance\b/i.test(title)&&/\b(?:revenue|profits?|pat|earnings)\b/i.test(title)){
  explain('Management’s outlook can change sales or earnings expectations.','Check actual results and operating cash flow before relying on the target.')
 }else if(/\b(?:fd|fixed deposit) rates?\b/i.test(title)){
  if(!summary&&/pays up to/i.test(title))summary='The reported maximum is '+title.split(/pays up to/i).pop().trim()+' for the '+(title.match(/\d+-day/i)?.[0]||'stated')+' deposit. Eligibility may vary.'
  explain('The revised rates affect returns on new deposits.','The top rate may apply only to certain customers.')
 }else if(/\b(?:inflation|consumer price index|cpi)\b/i.test(title)&&!/\b(?:ahead of|before|await\w*)\b/i.test(title)){
  explain('Inflation influences household purchasing power and the outlook for interest rates.','Food and fuel price swings can reverse the latest trend.')
 }else if(/\b(?:treasury|government bond|bond) yields?\b/i.test(title)){
  explain('Changes in yields affect borrowing costs and the value of existing bonds.','A rise in yields would lower existing bond prices.')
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
  
 }else if(/\b(?:stock|shares?)\b/i.test(title)&&moveSummary(title)){
  const rebound=/losing streak/i.test(title)&&/jump|surge|rise|rall|gain/i.test(title)
  const against=/despite (?:the )?sensex,? (?:and )?nifty fall/i.test(title)
  explain(against?'The stock outperformed both benchmarks despite a broader decline.':rebound?'The rebound interrupted a run of losses.':'The price move changes the market value of existing holdings.',rebound?'One strong session can reverse before the stock recovers its earlier losses.':'Earnings may be unchanged despite the move.')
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
 if(!summary)summary=moveSummary(title)
 if(!summary&&!filing&&!/[?]/.test(title)&&/\b(?:repo rate|inflation|bond yields?|gdp|rupee|pmi|payrolls|forex reserves)\b/i.test(title)&&/\d|\b(?:unchanged|cut|cuts|raises|eases|falls|rises)\b/i.test(title))summary=title
 if(!summary&&filing&&subject.length<=340&&/\b(?:commenced commercial production|secured an order|commissioned|signed a contract)\b/i.test(subject)){
  const who=issuer.replace(/\s*\(\d+\)$/,'')
  const fact=subject.replace(/^we (?:are pleased|wish) to inform you that /i,'')
   .replace(/^the company has /i,who+' has ').replace(/\bsuccessfully /i,'')
   .replace(/with effect from today i\.?e\.?\s*/i,'on ')
  summary=fact
 }
 if(!summary&&filing&&/^intimation of (?:the )?effective and appointed date of .*demerger/i.test(subject)){
  const business=subject.match(/in respect of the demerger of (.{3,90})[.]?$/i)
  if(business)summary=issuer.replace(/\s*\(\d+\)$/,'')+' reported the effective dates for separating its '+business[1].replace(/[.]$/,'')+'.'
 }
 // A filing subject may contain the full decision even when its body is absent.
 if(!summary&&filing&&subject.length>=45&&subject.length<=340&&/\b(?:allotted|approved|issued|entered into|received|scheduled|proposed|acquired|resigned|declared|completed|awarded)\b/i.test(subject)){
  const fact=subject.replace(/\b(Ltd|Limited)has\b/gi,'$1 has').replace(/^.{1,125}? has informed (?:the )?(?:BSE|NSE|exchange) that /i,'')
  summary=issuer.replace(/\s*\(\d+\)$/,'')+' — '+fact
 }
 if(!summary&&!filing&&/\b(?:s&p|moody.s|fitch|crisil|icra)\b/i.test(title)&&/\b(?:downgrades?|downgraded|rating cut)\b/i.test(title)&&!/[?]|\b(?:may|could|possible|potential downgrade|denies|if|after|risk of|no|not)\b/i.test(title)){
  const why=title.match(/\s+(?:because of|citing|due to|amid|as)\s+(.{12,160})$/i)
  if(why)summary=title.slice(0,why.index)+'. Reported context: '+why[1].replace(/\.$/,'')+'.'
 }
 if(!summary)summary=filing?'The company filed “'+subject.replace(/-XBRL$/i,'')+'”. No further details were provided.':'Headline only. No further details were provided.'
 if(!impact&&detail){
  const effect=detail.split(/(?<=[.!?])\s+/).find(x=>/\b(?:could|may|would|expected to|likely to|will) (?:raise|reduce|lower|increase|boost|cut|lift|weigh on|improve|hurt|support|expand|erode|hit)\b/i.test(x)&&/\b(?:revenue|earnings|costs?|margins?|demand|supply|debt|rates?|prices?|sales|capacity|profit|exports?|output)\b/i.test(x))
  if(effect&&effect.split(/\s+/).length<=24&&detail!==effect&&detail.endsWith(effect)&&detail.length-effect.length>45){
    impact='The source reports: '+effect
    summary=detail.slice(0,-effect.length).trim()
  }
 }
 if(!impact){
  if(/esop|stock options/i.test(title))explain('Option grants can help retain staff.','Exercised options may dilute current shareholders.')
  else if(/record date/i.test(title))explain('The date determines which holders qualify for the corporate action.','Buying too late can leave investors ineligible.')
  else if(/fund raising|fundraising/i.test(title))explain('New funding could improve cash availability.','Debt adds interest costs. New equity can dilute ownership.')
  else if(/resignation|change in director|cessation|appointment/i.test(title))explain('A leadership change may affect who oversees company decisions.','A slow handover could delay decisions.')
  else if(/insolvency|bankruptcy/i.test(title))explain('Creditors may have to accept less than they are owed.','Shareholders may recover little after creditors are paid.')
  else if(/analysts?\/institutional|investor meet/i.test(title))explain('The meeting may clarify management expectations.','A meeting notice alone gives no new guidance.')
  else if(/shareholders meeting|board meeting/i.test(title))explain('The outcome may affect which proposals proceed.','A meeting notice alone does not confirm approval.')
  else if(/shares? (?:jump|rise|surge|gain|fall|drop|sink|crash|up|down)/i.test(title))explain('The reported move changes the market value of existing holdings.','The price move alone cannot establish a change in earnings.')
 }
 const relative=text.match(/\b(\d+(?:\.\d+)?)%\s+of\s+(?:the\s+)?(?:company['’]s\s+)?(?:last (?:year['’]s|fiscal year['’]s) |annual |FY\d{2,4} )(?:revenue|turnover|sales)\b/i)
 if(relative&&/order win|wins? .*contract|secures? .*order/i.test(title))explain('The reported comparison is '+relative[0]+'. Delivery timing determines when sales are booked.','Order value is not profit. Costs and execution affect margins.')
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
  if(!s[1].includes(' | tier=1')&&(offTopic(s[2])||editorial(s[2]).worldNoise))return false
  const k=alias(s)
  if(!k)return true
  if(seen.has(k))return false
  seen.add(k)
  return true
 }).map(s=>{
  if(Array.isArray(s)&&directory(s[6])&&!s[5].includes('Directory only'))s=[...s.slice(0,5),s[5]+' · Directory only',...s.slice(6)]
  if(!Array.isArray(s)||!s[1]?.includes(' | tier='))return s
  if(/^(?:Summary: Headline only|Summary: The company filed)/.test(s[3])&&/\ballotment of\b/i.test(s[2])&&/\b(?:ncds?|debentures?)\b/i.test(s[2])){
   const [summary]=checkedBrief(s[2])
   if(summary.includes('allotted non-convertible debentures'))s=[...s.slice(0,3),summary,...s.slice(4)]
  }
  if(s[3].startsWith('Summary: Headline only')&&moveSummary(s[2])){
   const [summary,impact]=checkedBrief(s[2])
   s=[...s.slice(0,3),summary,s[4].includes('Large companies have more influence')?impact+(s[4].match(/ (?:Independent report|Also reported by) .+$/)?.[0]||''):s[4],...s.slice(5)]
  }
  if(/sign up for (?:the|our|a) |subscribe to (?:our|the) |get (?:our|the) (?:daily |free )?newsletter|continue reading on /i.test(s[3])||
    /^Summary: The company filed /.test(s[3])&&/\b(?:commenced commercial production|secured an order|commissioned|signed a contract|effective and appointed date)\b/i.test(s[2])){
   const [summary]=checkedBrief(s[2],/^Summary: The company filed /.test(s[3])?'':s[3].replace(/^Summary: /,''))
   s=[...s.slice(0,3),summary,...s.slice(4)]
  }
  if(s[4].includes('\nRisk: ')){
   if(/^Market impact: Unclear/.test(s[4])&&/\b(?:force majeure|joint venture|jv|data cent(?:er|re)s?|nuclear energy|swaps?|selloff|ipos?|guidance)\b/i.test(s[2])){
    const impact=checkedBrief(s[2],s[3].replace(/^Summary: /,''))[1]
    if(!/^Market impact: (?:Unclear|Financial figures need review)/.test(impact))
     return [...s.slice(0,4),impact+(s[4].match(/ (?:Independent report|Also reported by) .+$/)?.[0]||''),...s.slice(5)]
   }
   if(/^(?:Market impact: Unclear|Market impact: Only new shares)/.test(s[4])&&/\b(?:cyber ?fraud|cyberattack|bank fraud|siphoning|data breach|(?:begin|start|commence|begins|starts|commences) (?:commercial )?production|ipo\b.*\b(?:blueprint|lessons?|case study))\b/i.test(s[2])){
    const impact=checkedBrief(s[2],s[3].replace(/^Summary: /,''))[1]
    return [...s.slice(0,4),impact+(s[4].match(/ (?:Independent report|Also reported by) .+$/)?.[0]||''),...s.slice(5)]
   }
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

// Source trust and economic relevance are independent.
export function financial(a,r=editorial(a.title,a.tier)){
 return !r.excluded&&(r.public||r.routine)
}
export function priority(t){
 if(/\b(?:defaults?|insolvency|bankruptcy|fraud|repo rate|emergency rate|profit warning|trading suspension)\b/i.test(t))return [99,'Critical']
 if(/trading window|newspaper publication|declaration of nav|investor meet/i.test(t))return [65,'Low']
 if(/earnings|profit|financial results|merger|acqui[rs]|capex|capacity addition|takeover|credit rating|orders?\b|rate cut|rate hike|inflation|gdp|capital expenditure/i.test(t))return [94,'High']
 return [85,'Medium']
}
export function sector(t){
 for(const [re,label] of [[/\b(?:bank|nbfc|banking|banks|lender)\b/i,'Banking'],[/airlines?|aviation|airways/i,'Aviation'],[/pharma|biotech|drugmaker/i,'Healthcare'],[/steel|aluminium|mining/i,'Metals'],[/crude|petroleum|natural gas|oil prices/i,'Energy'],[/semiconductors?|software|chipmaker/i,'Technology'],[/automakers?|electric vehicles?|motors/i,'Automobiles']])if(re.test(t))return label
}
export function checkedBrief(title,...details){
 const pair=brief(title,...details)
 if(pair[1].includes('does not establish')){
  const fact=pair[0].slice(9)
  const subject=title.split(' — ').at(-1).replace(/-XBRL$/i,'')
  const hint=/press release|general updates?|^updates?$/i.test(subject)?'The notice does not quantify the effect.':/source|headline only/i.test(fact)?'Only the headline is available.':'The available details do not establish the financial effect.'
  pair[1]='Market impact: Unclear. '+hint+'\nRisk: No specific downside could be established from the source.'
 }
 const numbers=s=>s.replace(/(\d),(?=\d)/g,'$1').match(/\d+(?:\.\d+)?%?/g)||[]
 const source=new Set(numbers([title,...details].join(' ')))
 if(numbers(pair.join(' ')).some(n=>!source.has(n)))return ['Summary: '+title,'Market impact: Financial figures need review.\nRisk: The size of the effect is uncertain.']
 return pair
}

// Shared, deterministic routing. Keep self-contained for the browser.
export function editorial(title, tier=2, age=0){
 const split=String(title).split(/\s+[—–]\s+/)
 const filing=split.length>1&&!/\b(?:lending and deposit rates|monetary policy|interest rates|bond yields|inflation|gdp|federal reserve)\b/i.test(split[0])&&!/\b(?:president|government|parliament|tariff\w*|bill|election|cabinet|bank of england|reserve bank|sensex|nifty|why|how)\b/i.test(split[0])&&!/\b(?:issues?|raises?|wins?|bags?|secures?|approves?|reports?|posts?|acquires?|falls?|rises?|jumps?|cuts?|hikes?)\b/i.test(split[0])
 const subject=filing?split.at(-1):String(title)
 const t=(filing?subject:String(title)).replace(/[-–—_/]/g,' ').replace(/\s+/g,' ').trim()
 const personal=(reason,extra={})=>({main:false,public:false,routine:true,personal:true,nav:false,debt:false,funding:false,urgent:false,score:0,reason,...extra})
 const excluded=reason=>({main:false,public:false,routine:false,excluded:true,debt:false,funding:false,urgent:false,score:0,reason})
 // Removed notices must never be eligible, even for a matching instrument.
 const remove=(reason,extra={})=>({...excluded(reason),removed:true,personal:false,...extra})
 // Identify the document before reading the issuer name or statutory title as an event.
 const document=split.at(-1).replace(/[-–—_/]/g,' ').replace(/\s+/g,' ').trim()
 if(/^(?:(?:daily|mf|mutual fund|etf) )?(?:n\.?a\.?v\.?s?|net asset values?|unit movements?)(?:\s|:|$)/i.test(document)&&
    (split.length>1||/\b(?:as (?:of|on)|of|movement|\d{1,4})\b/i.test(document)))return remove('Fund disclosure',{nav:true})
 if(/\b(?:disclosures?|intimation|forms?) (?:received )?(?:under|pursuant to|as per) (?:regulation|reg\.?)\s*(?:29|10|31)\b/i.test(document)&&
    /\b(?:sast|substantial acquisition|takeovers?)\b/i.test(document)&&
    !/\b(?:acquired|purchased|sold|bought|increased|reduced|launched an open offer)\b/i.test(document))return remove('Statutory holding notice')
 if(/\b(?:commercial papers?|debentures?|bonds?)\b/i.test(document)&&/\b(?:used for (?:the )?purposes? as disclosed|utili[sz]ation of (?:the )?(?:funds|proceeds)|statement of deviation|confirmation of (?:interest|redemption))\b/i.test(document)&&
    !/\b(?:diversion|misuse|failed|defaulted|breach|misappropriation)\b/i.test(document))return remove('Use of proceeds certificate')
 if(split.length>1&&/^(?:de ?merger(?: xbrl)?|clarification (?:regarding|on) (?:revised )?valuation report\b.*)$/i.test(document))return remove('Administrative filing')
 // Broad news feeds also use "fraud" and "penalty" outside financial reporting.
 const unrelated=/\b(?:(?:voter|electoral|election|ballot|visa|immigration|academic|exam|identity|passport) fraud|death penalty|penalty shootout|penalty kick)\b/i.test(t)
 if(!filing&&unrelated&&!/\b(?:bond yields?|currency|stocks?|shares?|banking|bank fraud|trade|imposes? sanctions|exports?|imports?|debt|financial markets?|investor losses)\b/i.test(t))return {...excluded('Non-financial legal or political story'),worldNoise:true}
 // Fund names often contain index names and "IPO". Classify the filing first.
 if(/\b(?:declaration|disclosure|statement|publication|intimation)\s+(?:of\s+)?(?:(?:mf|mutual fund|isif|daily)\s+)?(?:n\.?a\.?v\.?s?\b|net asset values?\b)|\b(?:navs?|net asset values?)\s+(?:as (?:on|of)|for|dated|declaration|disclosure)\b|^(?:(?:mf|isif) )?nav$/i.test(subject))
  return remove('Fund NAV',{nav:true})
 if(/\b(?:mf|mutual fund|etf) (?:daily )?(?:navs?|net asset values?)\b|\b(?:navs?|net asset values?) (?:declaration|disclosures?|update|per unit|dated|as at)\b/i.test(t)||filing&&/^(?:daily )?(?:navs?|net asset values?)\b/i.test(t))return remove('Fund NAV',{nav:true})
 // A scheduled vote or an earnings call is paperwork even when the subject is funding or results.
 const meeting=!/\b(?:monetary policy committee|fomc|federal reserve|central bank)\b/i.test(t)&&/\b(?:agm|egm|annual general meetings?|extraordinary general meetings?|shareholders?['’]? meetings?|board meetings?|meeting of (?:the )?(?:board|directors|shareholders|members|committee)|committee meetings?|(?:analysts?|investors?|institutional investors?|earnings|results?) (?:meet\w*|calls?|concall|conference|presentation)|con(?:ference)?\.? call|concall|postal ballots?|voting results?|scrutini[sz]er|meeting intimation)\b/i.test(t)
 const outcome=meeting&&/\b(?:approves?|approved|declares?|declared|issues|issued|allots?|allotted|sanctions|sanctioned|raises|raised|rejects?|rejected|cancels?|cancelled|defaults?|defaulted|completed|signed|reports?|posts?)\b/i.test(t)&&!/\b(?:to consider|will consider|scheduled|proposed|to approve|already issued|previously issued)\b/i.test(t)
 if(/\b(?:trading window|window closure|closure of (?:the )?window|conference call|concall|transcripts?|audio recording|investor presentation|compliance (?:certificate|report|notice|statement)|certificate of compliance|secretarial compliance|newspaper (?:publication|advertisement)|copy of newspaper|loss of share|duplicate share|scrutini[sz]er|notice of (?:the )?(?:agm|egm|board meeting|annual general meeting)|clarification (?:on |regarding |of )?(?:the )?(?:unaudited |audited )?financial results)\b/i.test(t))return remove('Corporate paperwork')
 if(meeting&&(!outcome||/\b(?:notice|intimation|agenda|minutes of|proceedings of)\b/i.test(t)&&!/\b(?:approved|declared|allotted|raised|signed|completed)\b/i.test(t)))return remove('Meeting notice')
 if(/^(?:exchange notice|corporate announcement|securities notice|notice|intimation|general updates?|updates?|press release|compliance|announcement|credit rating)(?: xbrl)?[. ]*$/i.test(t))return remove('Routine corporate announcement')
 if(filing&&/\b(?:compliance with|notice to (?:members|shareholders)|clarifications? (?:on |regarding )?(?:acquisition|financial results)|newspaper advertisement|dispatch of (?:the )?annual report|postal ballot|investor relations calendar)\b/i.test(t)&&!/\b(?:defaulted|failed to pay|missed payment|allotted|raised)\b/i.test(t))return remove('Compliance notice')
 // A board agenda is not an approval. Scheduled coupon payments are
 // routine, while a default or a change of terms needs reporting.
 if(filing&&/\bto consider and (?:approve|discuss|evaluate)\b/i.test(t)&&!/\b(?:approved|rejected|raised|issued|signed|allotted|declared|defaulted)\b/i.test(t))return remove('Board agenda')
 if(filing&&/\b(?:intimation|confirmation|certificate|notice) (?:of |for |regarding )?(?:the )?payment of (?:monthly |quarterly |annual )?(?:interest|coupon)\b/i.test(t)&&!/\b(?:default\w*|fail\w*|miss\w*|delayed|non payment|revised|overdue|deferred|restructur\w*)\b/i.test(t))return remove('Routine coupon payment')
 if(filing&&/\bimposition of penalty(?: by (?:bse|nse)(?: and (?:bse|nse))?)?[. ]*$/i.test(t)&&!/(?:₹|rs\.?|inr)\s*\d|\b(?:fraud|default|suspension|insolvency)\b/i.test(t))return personal('Unquantified penalty filing')
 if(!filing&&/\b(?:where to invest|what to buy|experts? favou?r|report card|this week.s news in numbers|ahead of (?:the )?union budget)\b/i.test(t)&&!/\b(?:reported|approved|raised|imposed|launched|announced|hiked|signed|defaulted|allotted|filed)\b/i.test(t))return excluded('Preview or retrospective')
 if(!filing&&/\b(?:man|woman|shopper|customer|buyer|user)\s+(?:buys|orders|purchases)\b.{0,65}\b(?:gold coin|phone|watch|food|cake|pizza)\b/i.test(t))return excluded('Individual purchase')
 // Reject the framing, not the person or the company. Preserve actual transactions.
 const headline=String(title).replace(/[-–—_]/g,' ').replace(/\s+/g,' ')
 const hype=/\b(?:if you (?:had )?(?:bought|invested|put)|had you invested|would be worth today|could have made|must (?:have|own|buy) stocks?|(?:top |\d+ )(?:\d+ )?(?:stocks?|shares?|picks?) (?:to buy|to own|you need|for your portfolio)|stocks? that will (?:double|triple)|top (?:\d+ )?(?:stock picks?|stocks? to buy)|next multibagger|richest (?:man|woman|person)|(?:net worth|personal fortune|billionaire wealth) (?:falls?|rises?|jumps?|drops?|surges?|shrinks?|plunges?|grows?)|(?:billion|million) (?:richer|poorer))\b/i.test(headline)
 const guru=/\b(?:buffett|munger|market guru|market pundit|ace investor|oracle of omaha|expert who predicted|predicted the last crash)\b/i.test(headline)&&/\b(?:advice|tips?|secret|lessons?|predicts?|wisdom|favourite|favorite|recommends?|says you|warns of|would buy|stock picks?)\b/i.test(headline)
 const omen=/\b(?:indicator|signal|pattern|death cross|golden cross|chart)\b.{0,65}\b(?:flashes|flashing|predicts?|never failed|always right|warns of|guarantees?)\b/i.test(headline)
 const puzzle=/\b(?:paradox|defies logic|makes no sense|phillips curve (?:is )?broken)\b/i.test(headline)
 if((hype||guru||omen||puzzle)&&!/\b(?:files for bankruptcy|defaults on|raises? .{0,22}crore|wins? .{0,50}contract|signed an agreement|imposes sanctions|cuts repo rate|acquires? a stake)\b/i.test(headline))return remove('Promotional or speculative framing')
 if(!filing&&/\b(?:eps|earnings per share)\b/i.test(t)&&/\b(?:beats?|misses|expectations|rose|rises|grew|growth|falls?|jumps?|quarterly)\b/i.test(t))return personal('Financial results')
 if(/^settlement order\b/i.test(t)&&/\b(?:delay in|delayed|late|non filing)\b.{0,35}\b(?:intimation|disclosure|filing)\b/i.test(t)&&!/\b(?:fraud|default|suspension|insider trading|manipulation)\b/i.test(t))return remove('Administrative settlement')
 if(!filing&&/^(?:of a law tweak and|how (?:does|will) .{1,50} plan to|what to know about)\b/i.test(t)&&!/\b(?:approved|enacted|imposes|announces|changes rules|takes effect)\b/i.test(t))
  return {...excluded('Background without a new decision'),worldNoise:true}
 // Distinguish a transaction from a union pay vote or a personal visa fee.
 if(!filing&&/\b(?:green card|immigration rules|visa fees?|visa checks?)\b/i.test(t)&&
   !/\b(?:it firms?|exporters?|revenues?|earnings|hiring costs?|remittances?|trade pact|foreign investment|tariffs?)\b/i.test(t))
  return {...excluded('Personal immigration guidance'),worldNoise:true}
 if(!filing&&/\b(?:pay rise|wage increase|pay deal)\b/i.test(t)&&/\b(?:union|members|workers|drivers)\b/i.test(t)&&
   !/\b(?:operating costs?|profits?|guidance|nationwide strike|production halt)\b/i.test(t))
  return {...excluded('Workplace vote without a corporate transaction'),worldNoise:true}
 // Personal coverage overrides score, including high-ranked exchange copies.
 const acquisition=/\b(?:acq|acqn|acqui(?:re[sd]?|ring|sitions?)|takeovers?|take over|buyouts?|buy out|open offer to buy)\b/i.test(t)&&!/\b(?:customer|user|talent|subscriber) acquisition (?:cost|rate|strategy)/i.test(t)
 const stake=/\b(?:buy(?:s|ing)?|bought|picks? up|takes?|purchases?|eyes|snaps? up|agrees? to buy)\b.{0,70}\b(?:stake|equity interest|controlling interest|majority interest)\b|\bstake (?:purchase|buy)\b/i.test(t)
 const reported=/\b(?:financials|earnings story)$/i.test(t)||/\b(?:profit|loss|revenue|earnings|pat|ebitda) (?:rises?|jumps?|falls?|dips?|climbs?|drops?|up|down|grows?|surges?|slips?) (?:by )?\d|\b(?:q[1-4]|fy\d{2,4}) (?:numbers|performance)\b/i.test(t)||/\b(?:(?:financial|quarterly|annual|audited|unaudited|standalone|consolidated|interim|half yearly|q[1-4](?:\s*fy\s*\d{2,4})?|fy\s*\d{2,4})\s+(?:financial\s+)?(?:results?|earnings|profits?|loss(?:es)?|revenue|pat|net profit)|earnings (?:release|report|update|beat|miss)|results? (?:for|of) (?:the )?(?:quarter|half year|year|q[1-4])|(?:reports?|posts?|posted|reported|records?|clocks?|announces?)\b.{0,50}\b(?:profit|loss|pat|ebitda|earnings|revenue)|(?:net profit|quarterly profit|pat|ebitda|profit after tax|net loss)\s+(?:at|of|rises?|jumps?|grows?|climbs?|surges?|declines?|falls?|slips?|drops?|up|down))\b/i.test(t)||/^(?:results?|earnings)(?:\s|$)/i.test(subject.replace(/[-_]/g,' '))||/\b(?:q[1-4]|fy)\s*(?:fy)?\d{0,4}\b.{0,50}\b(?:results?|earnings|pat|profit|loss|revenue)\b/i.test(t)
 if(acquisition||stake||reported||/\b(?:buys?|bought|purchases?)\s+.{2,65}\s+(?:for|in a deal worth)\s+(?:₹|\$|Rs\.?|USD|INR)/i.test(t))return personal(reported?'Financial results':'Acquisition')
 if(filing&&/^(?:alteration of capital and fund raising|change in directors(?: kmp smp auditor rta)?|resignation of director(?: kmp smp)?|general updates?|regulation 30|press release|refer the attached document|other corporate announcement)(?: xbrl)?$/i.test(t))return remove('Routine corporate announcement')
 // Provenance determines trust. Relevance still needs an identifiable event.
 if(filing){
  // Exchange topic labels alone cannot distinguish a new factory from a branch opening.
  if(/^commencement of commercial production(?: operations)?(?: xbrl)?[. ]*$/i.test(t))return remove('Generic operations notice')
  const paperwork=/\b(?:committee meeting|meeting (?:of (?:the )?)?[\w ]{0,30}committee|intimation of meeting|public advert\w*|advertisement|post buy ?back|notice (?:for|of)|newspaper|publication of|minutes of|corrigendum to notice|annual compliance|compliance report|certificate (?:under|pursuant)|notice to (?:bond|debenture)|closure of trading window)\b/i.test(t)
  const executed=/\b(?:allotted|approved|issued|completed|signed|executed|declared|raised|sanctioned|cancelled|defaulted|failed to pay|received (?:an? )?order|commenced production)\b/i.test(t)&&!/\b(?:to consider|will consider|proposed|scheduled|already issued|previously issued)\b/i.test(t)
  if(paperwork&&!executed)return remove('Corporate paperwork')
  const admin=/\b(?:isd for buyback|post buyback public announcement|meeting of (?:debenture|bond|unit) holders|debenture holders meeting|quarterly disclosures? by listed entities of defaults|disclosures? by listed entities of defaults on payment|disclosure of material issue|compliance with regulation)\b/i.test(t)||/\bbuyback\b/i.test(t)&&/\bdaily (?:report|disclosure|update)\b/i.test(t)
  const actual=/\b(?:defaulted|has defaulted|failed to pay|missed payment|outstanding default|default amount|approved (?:a |the )?buyback|buyback (?:approved|cancelled)|defaults on (?:a |its )?₹)\b/i.test(t)
  if(admin&&!actual)return remove('Periodic disclosure or meeting')
  if(/^(?:update )?(?:amalgamation (?:or )?merger|other restructuring|corporate insolvency resolution process|initiation of insolvency proceedings update|intimation of upgrade in credit rating)(?: xbrl)?[. ]*$/i.test(t))return remove('Filing without transaction details')
 }
 if(!filing){
  if(/^(?:new year,? new tariffs?|(?:why|how) did .* end \d{4} in red)\b/i.test(t)&&!/\d+%/.test(t))return excluded('Retrospective without a new decision')
  if(/\b(?:refund guide|who qualifies|this week.s news in numbers|cake orders?|food orders?|orders? of (?:cakes?|pizzas?))\b/i.test(t)&&!/\b(?:turnover|net revenue|earnings|operating margin|quarterly sales)\b/i.test(t))return excluded('Consumer feature or retrospective')
  // A recommendation does not become a policy decision because it cites tariffs.
  if(/\b(?:names?|named|picks?|reveals?|flags?|lists?|highlights?|recommends?|selects?) (?:its |their |his |her |the )?(?:top|best|favou?rite|preferred) (?:[\w&]+ ){0,3}(?:stocks?|shares?|picks?|bets?)\b|\b(?:top|best) (?:[\w&]+ ){0,3}(?:stocks?|shares?) to (?:buy|own|watch)\b/i.test(t))return remove('Investment recommendation')
  const promotion=/\b(?:stock picks?|stop loss|target (?:price|returns|sl)|brokerages? (?:remain|turn)|remain bullish|should you (?:stay|invest|buy|sell)|buy[ ,]+sell or hold|multibaggers?|do you own|shark tank|rsi|vwap|technical (?:outlook|analysis|signal)|price prediction|prediction for|can bulls|what will determine|stock market tips?|trading strategies|top stocks? to|expert views?|check target|what went wrong|what.s driving|what triggered the turnaround|here.s why|inside india newsletter|where .{1,60} story is playing out)\b/i.test(t)
  const calendar=/\b(?:markets?|bse|nse|sensex|nifty|trading)\b.{0,48}\b(?:open or (?:shut|closed)|closed or open|trading on or off|open (?:today|tomorrow)|closed (?:today|tomorrow))\b/i.test(t)||/\b(?:stock )?markets?\b.{0,55}\b(?:holidays?|open on (?:new year|christmas|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|closed on|open tomorrow|holiday calendar)\b/i.test(t)
  const ticker=/\b(?:stock markets?|sensex|nifty|wall street|dow jones) (?:today )?live(?: updates?)?\b/i.test(t)
  if(calendar||promotion||ticker&&!/\b(?:trading halted|trading suspended|circuit breaker|market crash)\b/i.test(t))return excluded('Tips, calendar, or live ticker')
  if(/\b(?:sports?|soccer|football|cricket|actor|celebrity|tournament|championship|death penalty|penalty shootout|prison sentence|murder|winning lottery|scorecard|gold medal|olympics?|wins? (?:an? )?(?:award|prize)|wins? gold|fashion|dating|box office)\b/i.test(t)&&!/\b(?:sponsorship|broadcast rights|revenue|ipo|bond issue|share price|market cap)\b/i.test(t))return excluded('No financial event')
 }
 const issue=/\b(?:issu(?:es?|ed|ance|ing)|allot(?:s|ment|ted)?|rais(?:e[sd]?|ing)|float(?:s|ed)?|launch(?:es|ed)?|approv(?:es?|ed|al)|placement|borrow(?:ing|s|ed)?|proposes?)\b/i.test(t)
 const debt=issue&&/\b(?:debentures?|ncds?|bonds?|senior notes?|secured notes?|convertible notes?|commercial paper|debt|borrowings?|term loans?|masala bonds?|ecbs?)\b/i.test(t)&&!/\b(?:redemption|interest payment|payment of interest|record date for interest)\b/i.test(t)
 const funding=debt||/\braise[sd]? (?:₹|\$)\s*\d/i.test(t)||/\b(?:fund ?raising|capital raising|rights issue|preferential issue|qualified institutional placement|qip|raises? (?:rs|usd)|ipo|drhp|rhp)\b/i.test(t)
 const urgent=/\b(?:defaults?|insolvency|bankruptcy|fraud|repo rate|profit warning|trading suspension|moratorium|auditor resign\w*|downgrad\w*)\b/i.test(t)
 const decision=/\b(?:acqui[rs]\w*|divest\w*|merger|demerger|takeover|buybacks?|stock split|bonus issue|capex|capital expenditure|capacity expansion|order win|wins? (?:a |an )?.{0,35}(?:contract|order)|penalt(?:y|ies)|restructuring|dividend (?:declared|approved)|declares? .{0,25}dividend)\b/i.test(t)
 const notice=/\b(?:clarification(?:s)? (?:on |of |regarding )?(?:the )?(?:unaudited |audited )?financial results|declaration of (?:mf |mutual fund )?nav|credit ratings?|rating reaffirm\w*|reply to clarification|clarification sought|trading window|window closure|investor (?:meet\w*|call|presentation)|analysts? (?:meet\w*|call)|conference call|earnings (?:call|concall)|concall|audio recording|transcripts?|agm|egm|annual general meeting|extraordinary general meeting|shareholders?['’]? meet\w*|board meeting|meeting of (?:the )?(?:board|shareholders)|postal ballot|scrutinizer|voting results?|newspaper|loss of share|duplicate share|compliance certificate|disclosure under regulation|declaration of nav|book closure|record date|trading approval|intimation of meeting)\b/i.test(t)
 const correction=/\b(?:rating upgrade[sd]?|upgrades? (?:the )?(?:credit )?rating|upward revision|restatement|restated|material correction|revised (?:net )?profit|material misstatement|rating cut|rating lowered)\b/i.test(t)
 const administrative=filing&&(/\b(?:l[o]dr|regulation[s]?|reg \d+|insider trading|closure of (?:the )?window|units? allotted for|intimation|enclosed|compliance|daily buyback|scrutini[sz]er)\b/i.test(t)||/^(?:updates?|general updates?|press release|[.\s]+)$/i.test(subject))
 const administrativeOnly=filing&&/^(?:[a-z ]{0,35} )?(?:trading window|window closure|closure of trading window|newspaper (?:publication|advertisement)|notice of (?:board|shareholder|annual general) meeting|investor (?:call|meet|presentation)|conference call|transcript|postal ballot|voting results|record date|book closure|esop allotment)(?:\b|$)/i.test(t)
 if(administrativeOnly&&!correction&&!urgent&&!/\b(?:approved|declared|default|penalty|new contract|issue of (?:ncd|debenture|bond))\b/i.test(t))return remove('Routine corporate announcement')
 const routine=filing&&/\b(?:daily buyback|buyback daily|daily report on buyback)\b/i.test(t)&&!urgent&&!correction||(notice||administrative)&&!correction&&!urgent&&!decision&&!funding
 if(routine||!filing&&/\b(?:trading window|securities notice)\b/i.test(t))return remove('Routine corporate announcement')
 // Require a concrete digital asset event, not a forecast or a price ticker.
 if(!filing&&/\b(?:bitcoin|btc|ether(?:eum)?|eth|crypto(?:currenc(?:y|ies))?|stablecoins?|digital assets?|usdt|usdc|tether|binance|coinbase|solana|xrp|defi)\b/i.test(t)){
  if(/\b(?:sponsored|partner content|airdrops?|presale|pre sale|memecoins?|meme coins?|price predictions?|predictions?|price targets?|could|might|may hit|forecast\w*|to watch|analysts? (?:say|predict\w*|see\w*)|price today|technical analysis|best coins?|next big|how to|bullish|bearish)\b|\b\d+x\b|\?/i.test(t))return excluded('Crypto promotion or speculation')
  const incident=/\b(?:hack(?:s|ed)?|breach|exploit(?:ed)?|stolen|theft|depegs?|depegged|loses (?:its )?peg|freeze[sd]? withdrawals|halts? withdrawals|suspends? withdrawals|bankruptcy|insolvency|defaults?|seizes?|laundering|fraud|liquidations?)\b/i.test(t)
  const policy=/\b(?:sec|cftc|rbi|regulator\w*|congress|court|government|parliament|senate|central bank|rules?|legislation|law|bill|license|licence|ban|tax)\b/i.test(t)&&/\b(?:approv\w*|reject\w*|imposes?|bans?|banned|files?|sues?|charges?|fines?|passes|passed|adopts?|enacts?|sets?|announces?|issues?|tightens?|lifts?|grants?|blocks?|signs?|rules against|takes? effect|settles?)\b/i.test(t)
  const flow=/\b(?:etfs?|funds?|reserves?|treasur(?:y|ies)|holdings?|exchange\w*)\b/i.test(t)&&/\b(?:inflows?|outflows?|withdrawals?|redemptions?|adds?|added|sold|sells?|buys?|bought|launch\w*|approv\w*|reject\w*|lists?|delists?)\b/i.test(t)
  const move=/\b(?:surges?|jumps?|rises?|rose|rallies|gains?|up|down|falls?|fell|drops?|declines?|tumbles?|slides?|plunges?|sinks?|slumps?)\s+(?:(?:more than|nearly|over|by)\s+)?(?:[5-9]|\d{2,})(?:\.\d+)?\s*%|\b(?:all time high|record (?:high|low))\b/i.test(t)
  if(incident||policy||flow||move)return {main:true,public:true,crypto:true,routine:false,urgent:incident,score:incident?91:policy?84:flow?78:70,reason:incident?'Digital asset risk':policy?'Crypto regulation':flow?'Crypto funds':'Crypto market move'}
  if(!debt&&!funding)return excluded('No material crypto development')
 }
 const marketEvent=!filing&&/\b(?:cyber ?attacks?|cybersecurity breach|data breach|institutional capital|institutional inflows?|bond yields?|market crash|capital inflows?|capital outflows?|bank deposits?|banking crisis|fpi flows?|fii flows?|foreign investment|gold prices?|silver prices?|oil prices?|policy rates?|central banks?|export curbs?|import duties|customs duty|monetary easing|liquidity injection|margin squeeze)\b/i.test(t)
 const investment=!filing&&/(?:₹|\$|\b(?:rs\.?|usd|inr)\s*)\s*[\d,.]+/i.test(t)&&/\b(?:investments?|invests?|expansion|plants?|funds?|orders?|contracts?|projects?)\b/i.test(t)
 const broad=marketEvent||investment||/\b(?:inflation|gdp|monetary policy|rate (?:cut|hike)|interest rates?|tariffs?|sanctions?|fiscal deficit|union budget|central bank|federal reserve|rbi|sebi|currency|rupee|crude oil|brent|nifty|sensex|nasdaq|treasury yields?)\b/i.test(t)
 const results=/\b(?:earnings|profits?|losses|sales|revenues?|financial results|guidance|credit rating|margin[s]?|exports?|imports?|production|funding|stake sale|stake in|ceo resign\w*)\b/i.test(t)
 const commentary=/\b(?:stocks? to buy|why you should|how to|top picks|should you|price target|multibagger|explained|preview|what to expect|blueprint|case study|lessons from)\b/i.test(t)
 const hardAdvice=/\b(?:stocks? to buy|stock recommendations?|opportunity to buy|do you own\b.{0,35}target price|(?:price|return) targets? for your|your (?:portfolio|sip|investment)|(?:portfolio|sip) on track|best mutual funds|what you can do|how to invest|how to make money|worst (?:nifty|sensex|stock) (?:losers|performers) of|top (?:nifty|sensex|stock) (?:gainers|performers) of|year[ -]end(?:er)?|year in review)\b/i.test(t)
 if(hardAdvice)return excluded('Advice or retrospective')
 const education=/\b(?:how to|stocks? to buy|why you should|should you buy|top picks|multibagger|best stocks|target prices?|stock recommendations?|buy or sell|what to expect|blueprint|case study|lessons from)\b/i.test(t)
 if(!filing&&/\b(?:markets? holidays?|markets? (?:open|closed) (?:today|tomorrow)|holiday calendar|stocks? to (?:watch|be in focus))\b/i.test(t)&&!debt&&!urgent)return excluded('Calendar or preview')
 // Require an economic event rather than incidental finance vocabulary.
 if(!filing&&/\b(?:wins? (?:the )?(?:league|title|tournament|cup|match)|gold medal|box office|football|cricket|sports?|film star|bollywood|actor|actress|celebrity|horoscope|movie|wedding|concert|recipe|lifestyle)\b/i.test(t)&&
  !/\b(?:earnings|revenue|royalties|broadcast rights|sponsorship|listed company|ebitda|operating profit|share price|market cap|stock exchange|ipo|tax revenue|insolvency|bankruptcy)\b/i.test(t))
  return excluded('No direct economic event')
 if(!filing&&/\b(?:shares? (?:his|her|their|a (?:photo|video|story))|police (?:orders?|contract)|court orders?)\b/i.test(t)&&
  !/\b(?:banks?|markets?|investors?|tax|securities|penalty|fine|debt|bonds?|funding|payment|shares? of|compensation|regulator|settlement|refinancing)\b/i.test(t))
  return excluded('Unrelated use of financial terms')
 // Restrict politics to consequential outcomes, policy decisions or actual disruptions.
 const politics=!filing&&!/\b(?:club|fifa|icc|football|cricket)\b/i.test(t)&&/\b(?:elections?|runoff|confidence vote|no confidence|government shutdown|government|parliament|coalition|president|prime minister|congress|senate|cabinet|resigns?|ousted|coup)\b/i.test(t)
 const routes=/\b(?:oil|crude|refiner\w*|gas|lng|ports?|shipping|pipeline|tankers?|strait of hormuz|suez canal|red sea|grain exports?|airspace|semiconductors?)\b/i.test(t)
 const physical=/\b(?:ports?|terminals?|routes?|shipping|pipelines?|tankers?|strait|canal|sea|exports?|airspace|supply|refiner\w*|production|flows?|shipments?|infrastructure|facilit\w*)\b/i.test(t)
 const supplyShock=/\b(?:copper|lithium|wheat|rice|fertili[sz]er|rare earths?|aluminium|aluminum|iron ore|coal|nickel|cobalt|potash)\b/i.test(t)&&
  /\b(?:exports?|imports?|supply|shipments?|production|output|mine|smelter)\b/i.test(t)&&
  /\b(?:halts?|halted|suspends?|suspended|stops?|restarts?|disrupted|resumes?|shuts?|curbs?|bans?|blocks?|cuts?)\b/i.test(t)
 const forceMajeure=/\b(?:invok(?:es?|ed)|declar(?:es?|ed)|lifts?|lifted|ends?|ended) force majeure\b/i.test(t)&&/\b(?:lng|oil|gas|fuel|supplies|supply|exports?|shipments?|ports?|production)\b/i.test(t)
 const disruption=supplyShock||forceMajeure||routes&&physical&&/\b(?:blockades?|blocked|blocks|shuts?|shutdown|closes?|closed|halts?|halted|disrupt\w*|attack\w*|strikes?|resumes?|reopens?|suspends?|rerout\w*)\b/i.test(t)
 const enacted=/\b(?:approv\w*|signs?|signed|impos\w*|slaps?|levies|adopt\w*|lifts?|passes|passed|reject\w*|suspend\w*|tighten\w*|restrict\w*|bans?|banning|banned|revok\w*|introduc\w*|agrees?|agreed|takes? effect|ends?|announc\w*)\b/i.test(t)
 const fiscal=politics&&enacted&&/\b(?:budget|debt ceiling|tax\w*|spending|stimulus|funding bill|government shutdown|subsid\w*|pension reform|privati[sz]ation)\b/i.test(t)
 const transition=politics&&(!/\b(?:wins?|won|defeats?|loses?|lost)\b/i.test(t)||/\b(?:elections?|runoff|majority|confidence vote|referendum|seats?|presidency|second term|third term)\b/i.test(t))&&!/\b(?:vice president|company president|bank president|president of the board|president of the company|president of the bank)\b/i.test(t)&&/\b(?:presidential|parliamentary|general|national|snap) election\w*\b|\b(?:prime minister|president|ruling coalition|confidence vote|no confidence|military coup|ruling party|parliamentary majority|opposition party)\b/i.test(t)&&/\b(?:wins?|won|defeats?|loses?|lost|resigns?|resigned|ousted|collaps\w*|topples?|overthrown|takes power|falls)\b/i.test(t)
 // Direct interstate escalation at an energy or semiconductor chokepoint
 // is a supply risk. Never infer that traffic or prices have actually changed.
 const theatre=t.replace(/\bu\.s\./gi,'US')
 const actionable=/\b(?:launch(?:es|ed)?|resum(?:e[sd]?)|conduct(?:s|ed)?|carr(?:y|ies|ied) out|fire[sd]?)\s+(?:(?:major|fresh|joint|new|military|missile|air|ballistic|retaliatory|large scale) ){0,3}(?:attacks?|strikes?|airstrikes?|missiles?) (?:at|on|against|into|targeting)\b/i.test(theatre)
 const escalation=actionable&&(/\biran\b/i.test(t)&&/\b(?:us|u\.s|israel|israeli|united states)\b/i.test(theatre)||
  /\btaiwan\b/i.test(t)&&/\b(?:china|chinese)\b/i.test(t))&&
  !/\b(?:alleged|denied|plans?|likely|will|forecast|simulat\w*|exercises?|drill|rehears\w*|warns?|fears?|not|doubts?|unconfirmed|cyber|verbal|political|last year|years ago)\b|\?/i.test(t)
 if(!filing&&!disruption&&!fiscal&&/\bceasefire\b/i.test(t)&&/\b(?:accus\w*|missile alerts?|blame\w*|talks|rumou?rs?)\b/i.test(t)&&!/\b(?:oil|exports?|energy|metals?|grain|shipping|sanctions?|gas prices?)\b/i.test(t))
  return {...excluded('Conflict commentary without a new economic event'),worldNoise:true}
 if(!filing&&/\bceasefire\b/i.test(t)&&/\b(?:rebel|militia|insurgents?|armed group)\b/i.test(t)&&!/\b(?:trade|ports?|oil|exports?|copper|metals?|mines?|grain|shipping|sanctions?|gas|pipeline)\b/i.test(t))
  return {...excluded('Local truce without a reported trade effect'),worldNoise:true}
 const conflict=escalation||/\b(?:ceasefire|peace (?:deal|agreement)|embargo|export controls?|export restrictions?|trade pact|defence spending|defense spending|sanctions?|tariffs?|asset freeze|money transfers)\b/i.test(t)&&enacted||/\b(?:declares? war on|declared war on|launches (?:a )?(?:full scale )?invasion of|ceasefire (?:begins|collapses|expires))\b/i.test(t)
 const speculation=/\b(?:if|could|might|may|polls? suggest|poll shows|opinion|explainer|expected to|what (?:would|if)|projected to|campaign|rumou?rs?|claims?|weighs|considers?|threatens?|reportedly|denies|seeks?|urges?)\b/i.test(t)
 if(!filing&&!education&&!commentary&&!speculation&&!/\b(?:football|cricket|sports?|film|award show|local election)\b/i.test(t)&&(disruption||conflict||transition||fiscal)){
  const urgent=escalation||disruption||/\b(?:coup|government shutdown|blockade)\b/i.test(t)
  return {main:true,public:true,routine:false,urgent,debt,funding,global:true,score:urgent?96:85,reason:disruption?'Trade and energy disruption':fiscal?'Fiscal policy':transition?'Political transition':'Geopolitics'}
 }
 // A confirmed supply interruption remains relevant even alongside a speculative political clause.
 if(!filing&&/\b(?:tankers?|refineries|pipelines?|oil terminals?)\b.{0,40}\b(?:ablaze|on fire|destroyed|damaged|sunk)\b/i.test(t)&&!/\b(?:could|might|may|claim\w*|if|denies|reportedly)\b/i.test(t))
  return {main:true,public:true,routine:false,urgent:true,debt,funding,global:true,score:96,reason:'Energy supply disruption'}
 const materialMove=/\b(?:nifty|sensex|nasdaq|dow jones|s&p 500|stocks?|shares?|equities|bond yields?|rupee|dollar|gold|silver|crude oil|brent|bitcoin|crypto|commodities)\b.{0,100}\b(?:rises?|rose|falls?|fell|jumps?|surges?|drops?|slides?|slips?|gains?|rall(?:y|ies)|sinks?|climbs?|weakens?|strengthens?|hits?|trade[sd]?|ends?|closes?|opens?|down|up|record|selloff|higher|lower|steady)\b/i.test(t)||/\b(?:market rally|stock market crash|equity selloff|bond selloff|market correction|currency intervention)\b/i.test(t)
 const tradeCommentary=/\b(?:tariffs?|sanctions?|embargo|trade war)\b/i.test(t)&&/\b(?:experts?|analysts?|failure|opinion|commentary|could|might|would|explainer|predictions?|debate|critici[sz]\w*|threatens?|weighs|considers?)\b/i.test(t)
 if(!filing&&tradeCommentary&&!materialMove&&!disruption&&!/\b(?:exports?|imports?|revenue|prices?|trade deficit)\b.{0,50}\d/i.test(t))return {...excluded('Trade commentary without a fresh development'),worldNoise:true}
 if(politics&&speculation&&!materialMove&&!fiscal&&!disruption)return excluded('Political speculation')
 // An isolated price jump is useful for movers but does not explain a financial event.
 const benchmark=/\b(?:nifty|sensex|nasdaq|dow jones|s&p 500|ftse|hang seng|nikkei|world shares|global stocks|wall street|bond yields?|treasur(?:y|ies)|rupee|dollar|yen|euro|gold|silver|copper|natural gas|oil|brent|bitcoin|currency)\b/i.test(t)
 const macroMove=benchmark&&!/\b(?:shares? (?:his|her|their|how|photos?|pictures?|video|story)|gold medal|gold award)\b/i.test(t)&&/\b(?:rose|fell|falls?|gains?|rall(?:y|ies)|drops?|dip[s]?|slips?|closes?|ends?|hits?|slides?|soars?|crashes|plunges?|strengthens?|weakens?|rises?|climbs?|jumps?|sinks?|up|down|higher|lower|surges?|tumbles?|selloff)\b/i.test(t)
 const catalyst=/\b(?:bagging|winning|securing)\b.{0,75}\b(?:contract|order|deal)\b/i.test(t)||/\b(?:supply deal|contract|wins? (?:a |an )?.{0,45}orders?|plant|default|funding|capex|financing|approval|tariffs?|sanctions?|production|regulator|resigns?|invests?|expansion|penalty|bankruptcy|buyback|merger|launches?|rate (?:hike|cut)|output cut)\b/i.test(t)
 const singleStock=/\b(?:stock|stocks|shares?|share price)\b/i.test(t)&&!/\b(?:world shares|global stocks|stock market|us stocks|indian stocks|asian stocks|european stocks)\b/i.test(t)
 if(!filing&&singleStock&&materialMove&&!catalyst&&!/^(?:stocks|shares) (?:fall|rise|gain|rally|drop|jump|sink|slide|slip|surge)\b/i.test(t)&&!/\b(?:crash\w*|plung\w*|tumble\w*|market cap wiped out)\b/i.test(t))
  return {main:false,public:true,routine:false,urgent:false,score:45,reason:'Price movement'}
 const macro=/\b(?:inflation|gdp|industrial output|retail sales|unemployment|payrolls|trade deficit|foreign exchange reserves|fiscal deficit|consumer price index|wholesale price index|monetary policy|repo rate|interest rates?|policy rates?|economic growth|housing sales|exports?|imports?)\b.{0,90}\b(?:rises?|rose|falls?|fell|grew|grow|shrinks?|slows?|accelerates?|cuts?|hikes?|holds?|retains?|forecast|revis\w*|report\w*|data|release[sd]?|at|to|hit|record|(?:per cent|percent))\b/i.test(t)||/\b(?:rate cut|rate hike|cuts? rates?|hikes? rates?|fomc statement|monetary policy committee|union budget|fiscal package|trade (?:deal|agreement)|tax (?:cut|hike|reform)|tariffs?|export (?:ban|curbs?)|import dut(?:y|ies)|sanctions?)\b/i.test(t)
 const regulatory=/\b(?:rbi|sebi|sec|fed|federal reserve|ecb|central bank|government|regulator|bank of japan|bank of england)\b.{0,100}\b(?:issues?|approv\w*|bans?|imposes?|tightens?|eases?|raises?|cuts?|directs?|proposes?|releases?|orders?|amends?|rules?|framework|directions?|regulations?|circulars?|policy|levies|penal\w*|settles?|fines?)\b/i.test(t)&&/\b(?:bank\w*|financial|securit\w*|invest\w*|credit|funds?|capital|lending|loans?|rate\w*|trade|debt|markets?|exchange|gold|bullion|deposit\w*|tax|tariff\w*|monetary|inflation|broker\w*|payment\w*|liquidity|insurance)\b/i.test(t)
 const operations=/\b(?:bagging|winning|securing)\b.{0,75}\b(?:contract|order|deal)\b/i.test(t)||/\b(?:wins?|won|secures?|secured|bags?|bagged|awarded|signs?|signed)\b.{0,75}\b(?:contracts?|orders?|projects?|deal)\b|\b(?:capex|capital expenditure|capacity expansion|expansion plan|production cuts?|cuts? (?:oil|gas|steel) production|commercial production|plant shutdown|factory shutdown|starts? production|begin\w* production|layoffs?|job cuts?|stake sale|divestment|demerger|merger|restructuring|buyback|stock split|bonus issue|dividend declared|declares? .{0,25}dividend)\b/i.test(t)
 const financialRisk=/\b(?:default(?:s|ed)? on (?:(?:₹|Rs\.?|INR|\$|USD)\s*[\d,.]+\s*(?:crore|lakh|million|billion|cr)?\s+)?(?:debt|dues|payments?|loans?|bonds?|debentures?|NCDs?)|insolvency|bankruptcy|fraud|cyber ?fraud|bank run|profit warning|liquidity stress|trading suspension|moratorium|auditor resign\w*|rating (?:cut|lowered|downgrad\w*|upgrad\w*)|(?:downgrad\w*|upgrad\w*).{0,30}rating|settlement order|financial penalty|penal\w*|cyber ?attack|data breach)\b/i.test(t)
 if(/\b(?:board meeting|notice of meeting|meeting of (?:the )?board)\b/i.test(t)&&/\b(?:to consider|scheduled|will consider|notice|intimation)\b/i.test(t)&&!/\b(?:approved|declared|issued|raised|allotted)\b/i.test(t))return remove('Meeting notice')
 const corporateFinance=(debt||funding)&&!/\b(?:ipo calendar|ipo list|upcoming ipos?|funding options|how to|ipo stocks?|ipo watch|ipo preview)\b/i.test(t)
 const financialContext=/\b(?:stock prices?|share prices?|market cap|bond yields?|equities|credit ratings?|financial results|earnings|ebitda|capital markets?|debt financing|investment|invests?|funding|revenue|profits?|banking|banks?|loans?|credit|deposits?|insurance|securities|exchange filing|foreign investment|capital inflows?|capital outflows?|institutional inflows?|fpi flows?|fii flows?|institutional capital|mortgages?|supply chain|shipping costs|freight rates|oil production|tariffs?|exports?|imports?|gas prices|food prices|electricity prices)\b/i.test(t)
 const actualBusiness=/\b(?:broadcast rights|sponsorship)\b.{0,45}\b(?:lift|boost|grow|raise|increase|revenue|deal|sale)\w*\b/i.test(t)||financialContext&&/\b(?:raises?|cuts?|reduces?|grows?|plans?|announces?|signs?|launches?|starts?|changes?|expands?|warns?|faces?|bans?|sells?|closes?|reports?|increases?|declines?|falls?|rises?|invests?|recovery|recovers?|boosts?|approv\w*|release[sd]?|rules?|tax|rate|prices?|inflows?|outflows?|yields?)\b/i.test(t)
 const nonFinancial=/\b(?:football|cricket|olympic|wfi|aiff|bollywood|wedding|temple|celebrity|film|actor|actress|election campaign|poll campaign|assembly polls|arrested|arrest|liquor smuggling|railway passenger|road accident|bus crash|weather forecast|horoscope|recipe|entertainment|travel tips)\b/i.test(t)
 const priced=/(?:₹|\$|€|£|\b(?:rs|usd|inr)\.?\s*)\s*[\d,.]+/i.test(t)
 const contextualRisk=financialRisk&&(filing||financialContext||priced||/\b(?:insolvency|bankruptcy|default(?:s|ed)? on|bank run|trading suspension|liquidity stress|profit warning|auditor resign\w*|rating|financial penalty|settlement order|bank|rbi|sebi|lender|listed firm)\b/i.test(t))
 const actionableCapital=corporateFinance&&(debt||priced||/\b(?:files?|filed|opens?|closes?|sets?|approv\w*|launch\w*|raises?|lists?|listing|debuts?|price band|subscribed|drhp|rhp|postpones?|withdraws?|delays?|hits pause|rights issue|qip|preferential issue)\b/i.test(t))
 const concreteOperation=operations&&(filing||priced||/\b(?:wins?|won|signs?|signed|secures?|bags?|announces?|buys?|launches?|approv\w*|opens?|closes?|starts?|cuts?|plans?|invests?|expands?|begins?|declares?|halts?|shuts?|merg\w*|restructur\w*|production|factory shutdown|job cuts?|layoffs?|stake sale|stock split|bonus issue|dividend declared)\b/i.test(t))
 const policyData=!filing&&/\blending and deposit rates of scheduled commercial banks\b/i.test(t)||!filing&&/\b(?:gdp|inflation|cpi|ppi|pmi|iip|wpi|payrolls|jobless claims|unemployment|industrial production|fiscal deficit|current account deficit|trade (?:surplus|deficit)|repo rate|bond yields?|interest rates?|forex reserves|factory output|fpi|fii|foreign investors?)\b/i.test(t)&&/\b(?:eases?|accelerates?|buy|sell|pulls?|rise[sn]?|rises?|fell|fall[sn]?|dips?|grows?|growth|slows?|contracts?|shrinks?|declines?|surges?|widens?|narrows?|adds?|cuts?|hikes?|unchanged|holds?|keeps?|maintains?|bps|basis points|inflows?|outflows?|net buyers?|net sellers?)\b|\d(?:\.\d+)?%/i.test(t)
 if(!filing&&!macroMove&&!policyData&&!enacted&&/\b(?:weighing|considers?|considering|mulls?|threatens?|calls for|urges?|weighs)\b/i.test(t)&&/\b(?:tariffs?|sanctions?|export curbs?|export controls?|trade deal|monetary policy|tax reform)\b/i.test(t))return excluded('Unconfirmed policy proposal')
 // Boilerplate often repeats "SEBI", "funds" or "securities". That does
 // not make a private issuer a regulator or its letter a new regulation.
 if(filing&&!contextualRisk&&!correction&&!debt&&!concreteOperation&&!actionableCapital&&!/\b(?:approved|awarded|entered into|signed|order win|commissioned|commenced|capacity expansion|commercial production)\b/i.test(t))
  return remove('Issuer update without a material decision')
 const strong=policyData||macroMove||materialMove&&(!singleStock||catalyst)||macro||regulatory||concreteOperation||contextualRisk||actionableCapital||investment||/\b(?:refinery|oil producer|opec)\b.{0,35}\b(?:cuts?|reduces?|raises?|increases?)\b.{0,20}\b(?:oil )?(?:production|output)\b/i.test(t)
 if(nonFinancial&&!strong&&!/\b(?:broadcast rights|sponsorship|revenue|earnings|market cap|share price|financial loss)\b/i.test(t))return excluded('Non-financial news')
 if(education&&!materialMove&&!regulatory&&!financialRisk)return excluded('Advice, preview or evergreen content')
 // Exclude generic wrappers without an identifiable event.
 if(filing&&!strong&&!actualBusiness&&!correction)return remove('Other corporate announcement')
 if(!strong&&!actualBusiness&&!correction)return excluded('No specific financial development')
 if(!filing&&!macroMove&&!policyData&&/\b(?:predictions?|rumou?rs?|opinion|newsletter|weighs|weighing|may consider|what to expect|preview|explainer|explained|could|might)\b/i.test(t)&&!regulatory&&!contextualRisk)return excluded('Analysis without a confirmed event')
 // A forecast can help readers understand expectations without becoming a news alert.
 const outlook=/\b(?:survey|of ceos plan|of companies plan)\b/i.test(t)&&/\b(?:outlook|expect|plan)\b/i.test(t)||/\b(?:forecast(?:s|ed)?|expected to|likely to|projected to|predicted to|seen (?:at|rising|falling|slowing|moderating)|analysts? (?:flag|expect|predict)|sees? limited hit|to weigh on|may (?:ease|rise|fall|grow|slow)|could (?:rise|fall|reach|hit))\b/i.test(t)
 const result=/\d\s*%\s*,?\s*(?:versus|vs\.?|against|compared with)\s+(?:an? |the )?(?:expected|forecast|consensus|estimate)\b/i.test(t)||/\b(?:beat[s]?|miss(?:es|ed)?|exceed(?:ed|s)?|above|below|versus|vs\.?|against|in line with|compared (?:with|to))\s+(?:the |an? )?(?:consensus|estimate|forecast|expectation|expected|analysts?['’]? estimates?)|\b(?:raises?|cuts?|revises?|lowers?) (?:its |the )?(?:growth |earnings |inflation )?(?:guidance|forecast)\b/i.test(t)
 if(outlook&&!result&&!contextualRisk&&!/\b(?:raises|raised|allotted|approved|issues|issued|signed|imposed|voted|kept|held|hiked|cuts|hikes|keeps|holds|delivered|cut rates by)\b/i.test(t.split(/\b(?:expected to|likely to|projected to|forecast to|seen at)\b/i)[0]))
  return {main:false,public:true,routine:false,urgent:false,score:38,forecast:true,reason:'Outlook'}
 // Routine price commentary is context only. Keep discrete developments and large shocks.
 const recap=(macroMove||materialMove)&&!filing&&!contextualRisk&&!concreteOperation&&!actionableCapital&&!policyData&&!catalyst&&!regulatory&&
  !/\b(?:circuit breaker|trading halt|record high|record low|all time|devaluation|crash\w*|plunges?|biggest|steepest)\b/i.test(t)&&
  (/\b(?:sentiment|jitters|profit booking|optimism|risk appetite|investor hopes|investor fears|investors? (?:cheer|welcome|digest|worry|hope|fear)|positive cues|negative cues|amid uncertainty|bargain hunting|on cues|mixed cues|key factors|reasons why|market mood|edges?|inches?|marginally|flat|little changed)\b/i.test(t)||/\b(?:rises?|falls?|up|down|gains?|slips?|drops?|rose|fell|higher|lower)\s+(?:by )?0\.\d+\s*%/i.test(t))
 if(recap&&!/(?<![\d.])(?:[2-9]|\d{2,})(?:\.\d+)?\s*%/.test(t))return {main:false,public:true,routine:false,urgent:false,quiet:true,score:24,reason:'Price recap'}
 const high=(strong||correction)&&!/\b(?:beyond tariff cuts|what the deal unlocks|what it means for|explainer)\b/i.test(t)
 // Rank decisions ahead of a price recap. A year, ticker or filing number adds no weight.
 const score=Math.min(100,(high?62:40)+(contextualRisk?20:regulatory||policyData||macro?14:concreteOperation||actionableCapital?10:macroMove?2:6)+(Number(tier)===1?7:Number(tier)===2?4:2)+(priced||/\d(?:[.\d]*)\s*(?:%|basis points|bps|MW\b)/i.test(t)?5:0)+(age<=7200000?6:age<=86400000?3:0))
 return {main:high,public:true,routine:false,debt,funding,urgent:contextualRisk&&urgent||/\b(?:emergency rate|repo rate)\b/i.test(t),score,reason:contextualRisk?'Financial risk':debt?'Debt financing':corporateFinance?'Capital raising':policyData||regulatory||macro?'Economy & policy':macroMove||materialMove?'Market movement':operations||investment?'Corporate development':'Financial news'}
}

export function moveSummary(t){
 const move=t.match(/\b(jumps?|gains?|surges?|rallies|rises?|drops?|falls?|slumps?|slides?|plunges?)\s+(?:by\s+)?(\d+(?:\.\d+)?%)/i)
 if(!move||/could|may |might |potential|target of|forecast|expected to|up to |would |can |will /i.test(t))return ''
 const streak=t.match(/(?:snapped|ends?|breaks?) (?:a )?(\d+)[ -]day (losing|winning) streak/i)
 const entity=t.split(move[0])[0].replace(/^why\s+/i,'').split(/\b(?:snapped|ends?|breaks?|after|as|on)\b/i)[0].replace(/[, :\-]+$/,'').trim()
 const subject=entity&&entity.length<68?entity[0].toUpperCase()+entity.slice(1):'The stock'
 return subject+(/^(drop|fall|slump|slide|plunge)/i.test(move[1])?' fell ':' rose ')+move[2]+(streak?', ending a '+streak[1]+'-day '+streak[2]+' streak':'')+(/despite sensex, nifty fall/i.test(t)?' even as the Sensex and Nifty fell':'')+'. The headline does not confirm the cause.'
}

// Shared with the browser. Only use the reported title, summary and explicit source links.
// A comparison is a source claim, never a consensus inferred from coverage frequency.
export function readingNote(s,route={}){
 const title=String(s[2]||''),raw=String(s[3]||'').replace(/^Summary:\s*/i,'').trim()
 let summary=/^(?:Headline only|Publisher (?:page|feed) ·|The company filed |No further details|The company reported a new order\. The feed gives no order value)/i.test(raw)||!raw||raw.replace(/[. ]+$/,'')===title.replace(/[. ]+$/,'')?'':raw
 if(!summary){
  const reserves=title.match(/^India['’]s forex reserves (rise|fall) to (\$[\d,.]+ (?:billion|million|trillion))$/i)
  if(reserves)summary='India’s foreign exchange reserves '+(reserves[1].toLowerCase()==='rise'?'rose':'fell')+' to '+reserves[2]+'. The headline gives no breakdown of the change.'
 }
 const sourceText=title+'\n'+summary
 const pair=String(s[4]||'').split(/\s+(?:Independent report|Also reported by) https:\/\//)[0].split(/\nRisk:\s*/)
 const url=link=>{try{const u=new URL(link);if(u.protocol==='https:'&&!u.username&&!u.password)return u}catch{}}
 const original=url(s[6]),second=url(String(s[4]||'').match(/\b(?:Independent report|Also reported by) (https:\/\/\S+)/)?.[1])
 const host=u=>u?.hostname.replace(/^www\./,'')||''
 const basis=/\btier=1\b/.test(s[1])?'Primary source':/\btier=3\b/.test(s[1])?'Corroborated report':'Publisher report'
 const compare=sourceText.match(/\b(\d+(?:\.\d+)?)\s*%\s*,?\s*(?:vs\.?|versus|against|compared (?:with|to))\s+(?:an? |the )?(?:consensus (?:estimate |forecast )?of |(?:market |analysts?['’]? |consensus )?(?:forecast|estimate|expectation) of |(?:an? )?expected )(\d+(?:\.\d+)?)\s*%(?!\s*(?:to|[-–—]|or)\s*\d)/i)
 const comparison=compare&&!/(?:[+\-–−]|\d\s*[-–]|\b(?:from|minus|negative|forecast of|expected at|estimate of|between|contraction of|fell by|down by|decline of))\s*$/i.test(sourceText.slice(0,compare.index))&&!route.forecast?compare[0]:''
 const projection=route.forecast||!route.main&&/\b(?:forecast(?:s|ed)?|expects? to|expected to|predicts?|likely to|projected to|seen (?:at|moderating)|analysts? expect|estimates? that|could (?:rise|fall)|sees? limited hit)\b/i.test(title)&&!comparison&&!/\b(?:beats?|misses|above|below|in line with)\b/i.test(title)
 const planned=/\b(?:plans? (?:to|\d+%)|proposes?|proposed|approval sought|considers?|aims? to|to launch|to raise|in talks)\b/i.test(title)
 const move=/\b(?:shares?|stock|nifty|sensex|rupee|dollar|oil|gold(?! loans?)|yields?|nasdaq|s&p 500|index|brent)\b.{0,75}\b(?:jump\w*|surge\w*|gain\w*|fall\w*|fell|slip\w*|soar\w*|crash\w*|rall\w*|ris\w*|rose|drop\w*|slide\w*|tumble\w*|decline\w*|up|down|higher|lower)\b/i.test(title)
 const caution=move&&!projection?'The timing alone cannot explain the price move.':projection?'This is an expectation. Check it against the next release.':planned?'Terms may change before completion.':''
 const topic=(label,question,effect='',risk='')=>({label,question,effect,risk})
 let lens
 if(/\b(?:order win|order inflows?|wins?|won|bags?|bagging|secures?|secured|signs?|signed|awarded)\b.{0,95}\b(?:contracts?|orders?|supply agreement|deal)\b/i.test(title)&&!/(?:executive order|signs? (?:an? )?order to|tariff order|court order|trade deal|tariffs?)/i.test(title))
  lens=topic('Orders','How large is the order relative to annual sales, and when will it be delivered?','Delivery can add sales over the contract period.','Costs and delays can reduce the profit on the order.')
 else if(/\b(?:cyber ?fraud|data breach|digital fraud|security breach|cyber ?attack)\b/i.test(title))
  lens=topic('Operational risk','Who bears the losses, and what do the rules require banks or companies to change?')
 else if(/\b(?:defaults?|defaulted|insolvency|bankruptcy|downgrad\w*)\b/i.test(title))
  lens=topic('Credit risk','How much cash is available against the next repayment?')
 else if(route.debt||/\b(?:debentures?|ncds?|commercial paper|bond issue|issues? bonds?)\b/i.test(title))
  lens=topic('Borrowing','Does the funding replace older debt, and at what interest rate?','Borrowing changes the company’s funding mix.','A higher refinancing rate can reduce cash available to shareholders.')
 else if(/\b(?:tariffs?|sanctions?|import duties|export (?:controls|ban)|embargo|prohibit money transfers)\b/i.test(title))
  lens=topic('Trade & policy','Which products or transactions are covered, and when do restrictions take effect?','The rules can change costs for businesses that rely on the affected trade or payment routes.','Exemptions or delays could change the scale of the effect.')
 else if(/\b(?:repo rate|interest rates?|central bank|fed rates?|monetary policy|rate cut|rate hike)\b/i.test(title))
  lens=topic('Rates','How does the decision compare with expectations, and which loans will reprice first?')
 else if(/\b(?:loan growth|credit growth|gold loans?)\b/i.test(title))
  lens=topic('Bank lending','Did the number of borrowers change, or did existing customers take larger loans?')
 else if(/\b(?:rupee|usd\/?inr|dollar|currency)\b/i.test(title))
  lens=topic('Currency',/rupee|usd\/?inr/i.test(title)?'Did other currencies move with the dollar, or was the change specific to the rupee?':'Was the move broad across currencies or specific to this pair?')
 else if(/\b(?:oil|hormuz|shipping|tankers?|brent|opec|gas supplies)\b/i.test(title)&&!/\b(?:nifty(?:50)?|sensex|stocks?|yields?)\b/i.test(title))
  lens=topic('Energy','Have shipments or inventories actually changed, or is the market pricing a possible disruption?')
 else if(!move&&/\b(?:inflation|gdp|cpi|pmi|payrolls|growth forecast|jobs data)\b/i.test(title))
  lens=topic('Economic data','How does the figure compare with the forecast for the same period and the prior reading?')
 else if(/\b(?:capacity expansion|commissioned|commercial production|capex)\b/i.test(title))
  lens=topic('Capacity','What share of the new capacity has customers, and when will sales start?')
 else if(route.reason==='Acquisition'||/\b(?:takeover|merger|demerger|stake sale)\b/i.test(title))
  lens=topic('Ownership','What changes for each shareholder after financing and approvals?')
 else if(/\b(?:eps|earnings per share)\b/i.test(title))
  lens=topic('Earnings','Did profit grow, or did fewer shares lift EPS? Check cash flow and one-offs. Was the estimate cut during the quarter?')
 else if(route.reason==='Financial results'||/\b(?:earnings|net profit|ebitda)\b/i.test(title))
  lens=topic('Earnings','Did operating cash flow follow profit, or did one-off items affect the result?')
 else if(move)
  lens=topic('Market move','How did the broader market and comparable assets move over the same period?')
 else if(/\b(?:ipo|funding round|capital raise|raises?)\b/i.test(title)&&!/\b(?:rates?|tax|duty)\b/i.test(title))
  lens=topic('Funding','How much cash goes to the business, and what ownership do existing holders retain?')
 else if(route.global)
  lens=topic('Global events','Which trade flows, costs or government decisions have already changed?')
 else lens=topic(route.reason||'Report','Which figure in the next primary release would change this assessment?')
 // Reading prompts are questions, never attributed opinions or forecasts.
 function perspective(){
  const tests={
   Orders:['Delivery period','Could costs rise faster than the contract payments?'],
   Borrowing:['Next maturity','Will refinancing lower the interest bill or simply postpone repayment?'],
   Earnings:['Next few quarters','Would profit still be growing without one-off gains and buybacks?'],
   Capacity:['Several years','Could new supply push prices down before the plant pays for itself?'],
   Ownership:['After completion','Could financing costs outweigh the expected savings?'],
   Rates:['Next rate cycle','Would borrowers feel the change if banks kept lending rates steady?'],
   'Trade & policy':['After implementation','Could buyers switch suppliers or qualify for exemptions?'],
   'Bank lending':['Next few quarters','Are larger balances masking slower growth in borrower numbers?'],
   'Economic data':['Next release','Would a revision or a different comparison period change the trend?'],
   'Credit risk':['Next payment','Could available cash cover the obligation without new borrowing?'],
   Energy:['Coming months','Could inventories or alternative routes absorb the disruption?'],
   'Operational risk':['Next disclosure','Could insurance or reimbursement shift who bears the cost?'],
   Funding:['After funding','Could dilution offset the benefits to existing shareholders?']
  }
  const test=Object.hasOwn(tests,lens.label)?tests[lens.label]:null
  const fleeting=move&&!test&&!route.urgent
  const [horizon,challenge]=projection?['Next release','What actual result would contradict this forecast?']:fleeting?['Current session','If the price reversed tomorrow, what would still have changed for the business or economy?']:test||['Longer view','A year from now, what evidence would show that this mattered?']
  const series=projection?'':/\brbi\b/i.test(title)&&/\brepo rate\b/i.test(title)?'RBI repo rate':/\bindia(?:n)?\b/i.test(title)&&/\b(?:retail inflation|cpi)\b/i.test(title)?'India CPI':
   /\bindia(?:n)?\b/i.test(title)&&/\bgdp\b/i.test(title)?'India GDP':
   /\bindia(?:n)?\b/i.test(title)&&/\btrade deficit\b/i.test(title)?'India trade deficit':
   /\b(?:fed|federal reserve|fomc)\b/i.test(title)&&/\b(?:interest rates?|fed funds|policy rates?|rates? (?:cuts?|hikes?)|(?:cuts?|holds?|raises?) rates?)\b/i.test(title)?'Federal Reserve rates':
   /\b(?:us|u\.s\.?|united states)\b/i.test(title)&&/\b(?:cpi|consumer price index)\b/i.test(title)?'US CPI':
   /\b(?:us|u\.s\.?|united states)\b/i.test(title)&&/\b(?:nonfarm |non-farm )?payrolls\b/i.test(title)?'US payrolls':
   /\b(?:ecb|european central bank)\b/i.test(title)&&/\b(?:policy |interest |deposit )?rates?\b/i.test(title)?'ECB rates':
   /\bbank of england\b/i.test(title)&&/\brates?\b/i.test(title)?'Bank of England rates':''
  return {horizon,challenge,series,recap:fleeting&&!projection}
 }
 const generic=/^(?:Unclear|No specific|The report does not establish|The filing gives no estimate|The available details|The (?:reported |price )?move (?:changes|alone)|The reported move|Review the linked)/i
 const impact=pair[0].replace(/^Market impact:\s*/,'').trim(),risk=(pair[1]||'').trim()
 return {kind:projection?'Outlook':planned?'Plan':move?'Market move':/\btier=1\b/.test(s[1])?'Official release':'Reported',summary,comparison,caution,
  impact:projection||move&&lens.label==='Market move'?'':lens.effect||(!generic.test(impact)?impact:''),
  risk:projection||move&&lens.label==='Market move'?'':lens.risk||(!generic.test(risk)?risk:''),
  ...perspective(),question:lens.question,topic:lens.label,basis,host:host(original),other:second&&original&&host(second)!==host(original)?second.href:''}
}
