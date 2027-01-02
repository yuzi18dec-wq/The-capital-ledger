import {test} from 'node:test'
import assert from 'node:assert/strict'
import {editorial,financial,checkedBrief,presentEdition} from '../worker/brief.js'
import {LedgerEvents} from '../worker/events.js'
const now=Date.parse('2026-12-26T09:05:00Z')
test('Production-shaped NSE/BSE disclosures collapse, keeping substantive revisions and other issuers',()=>{
 const pairs=[
 ['Cyber Media (India) Limited','Cyber Media India Ltd (532640)','This is to inform that the trading window for dealing in Company securities shall remain closed till declaration of financial results.'],
 ['Somi Conveyor Beltings Limited','Somi Conveyor Beltings Ltd (533001)','Intimation of Closure of Trading Window.'],
 ['Denta Water and Infra Solutions Limited','Denta Water and Infra Solutions Ltd (544345)','Trading Window Closure.'],
 ['Ivalue Infosolutions Limited','Ivalue Infosolutions Ltd (544523)','iValue Infosolutions Limited has informed the Exchange regarding the Trading Window closure pursuant to SEBI Regulations, 2015'],
 ['Alpa Laboratories Limited','Alpa Laboratories Ltd (532878)','Intimation of Closure of Trading Window with effect from Friday, 01st January, 2027.'],
 ['Paras Petrofils Limited','Paras Petrofils Ltd (521246)','Intimation for closure of trading window'],
 ['Health X Platform Limited','Health X Platform Ltd (533259)','Please find attached the intimation of closure of trading window.'],
 ['Kaushalya Infrastructure Development Corporation Limited','Kaushalya Infrastructure Development Corporation Ltd (532925)','Please find intimation w.r.t Closure of Trading Window']
 ]
 let i=0;const story=(t,stamp=now)=>['Companies','News | event=test'+ ++i+' | published='+stamp,t,'','','','https://example.test/'+i]
 const index=new LedgerEvents()
 for(const [a,b,subject] of pairs){
  assert.ok(index.add(story(a+' — Trading Window-XBRL')),a)
  assert.equal(index.add(story(b+' — '+subject)),false,b)
  assert.ok(index.add(story(a+' — Revised Trading Window')),a)
  assert.ok(index.add(story(a+' — Reopening of Trading Window')),a)
  assert.ok(index.add(story(a+' — Trading Window-XBRL',now+86400000)),a)
 }
})
test('Materiality is independent of source credibility; routine and unwanted topics never surface on the main dashboard',()=>{
 const main=['Grasim Industries plans to raise up to ₹1,380 crore from ADB via NCD issue','PG Electroplast Limited — Commercial production starts at new factory','K&R Rail Engineering Ltd (514360) — Auditor ResignatioN Disclsoure','UltraTech Cement gets ₹42 crore GST relief, but faces ₹3.33 crore interest and penalty','RBI issues new liquidity rules for banks','Acme wins ₹250 crore contract from Indian Railways','Nifty falls 2% amid rising bond yields','Acme Ltd — Issue of secured debentures','SoftBank hits pause on SB Energy IPO']
 const routine=['Bandhan S&P BSE SENSEX ETF (540154) — Declaration of MF NAV as on 18th December 2026','Vineet Laboratories Limited — Clarification - Financial Results','Idbi Capital Markets & Securities Limited — Credit rating','Acme Ltd — Board meeting to consider issue of bonds','Acme Ltd — General Updates','Acme Ltd — Alteration Of Capital and Fund Raising-XBRL','Acme Ltd — Refer the attached document','Acme Ltd — Postal ballot voting results']
 const excluded=['Stock to buy under ₹100: Up 65% in 6 months! Highway Infra share retraces 14% from 52-week high; opportunity to buy?','This 21-year-old targets Rs 50 lakh in 10 years through mutual fund SIPs gold, silver ETFs and stocks. Is the portfolio on track?','Worst Nifty losers of 2026: Infosys, HDFC Bank, 8 others that dragged the benchmark lower. See full list','Banks report cyberattack incidents: What you can do','Man arrested for carrying liquor on train','Politician visits temple','Cricket team wins final','How to invest in bonds']
 for(const tier of [1,2,3]){
  for(const t of main)assert.ok(editorial(t,tier).main&&financial({title:t,tier}),t)
  for(const t of ['Acme announces acquisitions','Acme Q3 results profit rises 20%'])assert.ok(editorial(t,tier).routine,t)
  for(const t of routine)assert.ok(editorial(t,tier).removed&&!editorial(t,tier).routine&&!editorial(t,tier).public,t)
  for(const t of excluded)assert.ok(editorial(t,tier).excluded&&!financial({title:t,tier}),t)
 }
})

test('V11.7 selects consequential geopolitical, political and fiscal events',()=>{
 for(const title of [
  'Senate passes $500 billion spending bill','Drone attack halts oil tanker traffic in Red Sea',
  'Iran and Israel agree to a ceasefire','Japan election: ruling party wins majority',
  'Coalition collapses after confidence vote','EU imposes sanctions on Russian banks'
 ])assert.equal(editorial(title).global,true,title)
 for(const title of ['US president may impose new tariffs on China','Sports club president resigns','Election campaign draws crowd at rally',
 'US Stock markets holiday 31st Dec 2026: Are Nasdaq, S&P 500 and Dow Jones open or closed on New Year’s Eve?',
 'Example Limited — Trading Window','Example Limited — Acquisition','ABC ETF — MF NAV as on 30 December'])
 assert.equal(editorial(title).main,false,title)
})
test('V11.7 merges same event but keeps new figures, directions and reversals',()=>{
 const row=(i,t)=>['Global','Report | event=var'+i+' | published='+now,t,'','','','https://www.bbc.com/story/'+i]
 const idx=new LedgerEvents()
 const title='US Stock Market live: S&P 500, Nasdaq rise as AI stocks rebound ahead of Fed minutes'
 assert.ok(idx.add(row(0,title)))
 assert.equal(idx.add(row(1,title.replace('rise as','rise at open as'))),false)
 assert.ok(idx.add(row(2,title.replace('rise as','fall as'))))
 assert.ok(idx.add(row(3,'European Union imposes 10% tariffs on steel')))
 assert.equal(idx.add(row(4,'EU slaps 10% tariffs on steel')),false)
 assert.ok(idx.add(row(5,'EU lifts 10% tariffs on steel')))
 assert.ok(idx.add(row(6,'EU imposes 20% tariffs on steel')))
})

test('World coverage distinguishes price changes from disruptions and explains fiscal decisions',()=>{
 const bill='Senate passes $500 billion spending bill'
 assert.match(checkedBrief(bill)[1],/treasury needs to borrow/)
 for(const t of ['Crude oil prices close higher','Gas stocks close lower','Bank president resigns','Vice president of operations resigns'])
  assert.ok(!editorial(t).global,t)
 for(const t of ['Ceasefire collapses following new clashes','Drone attack halts oil shipments at major port'])
  assert.ok(editorial(t).global,t)
})

test('World wire noise stays out of reader, placement and alerts without deleting history',()=>{
 const rows=["'Rig and die': Nigeria's controversial social media slogan against voter fraud",
 "Trump’s tariffs have been ‘abject failure’ in achieving any goals: Experts",
 'Court upholds death penalty in murder case'].map((t,i)=>['Research','Report | tier=2 | event=a'+i,t,'','','','https://www.bbc.com/'+i])
 for(const row of rows)assert.ok(!editorial(row[2]).public&&!financial({title:row[2],tier:2}))
 assert.equal(presentEdition({stories:rows},{}).stories.length,0)
 assert.equal(presentEdition({stories:rows}).stories.length,3)
 for(const h of ['Banks report ₹500 crore fraud','Sensex falls 1% on tariff threats','EU imposes sanctions after election fraud'])
  assert.equal(editorial(h).main,true,h)
})

test('Finance desk rejects predictions, ticker churn and nonfinancial keyword collisions at any trust level',()=>{
 const noise=[
   'Stock market open or closed tomorrow on 1st day of New Year 2027? Sensex, Nifty trading on or off?',
   'NSE, BSE closed or open today? Check the list',
  'Nifty 50 prediction for tomorrow: Can bulls reclaim 25,500?',
  'Stock Market Live Updates: Sensex surges over 600 pts, Nifty above 25,250',
  'Is US stock market open on New Year’s Eve? Holiday details',
  'Bank shares jump 8% | Experts remain bullish; check target, stop-loss, returns',
  '6 stocks flashing RSI Trending Up signal',
  'Smallcap stocks strike back! 10 multibaggers that gave up to 462% returns',
  'Households warned energy bills will not drop much over cost of grid upgrades',
  'Team president wins international award','Actor shares how her rise to fame changed life',
  'Government weighs new export curbs on rare earths','Player wins gold medal after dramatic comeback'
 ]
 const finance=['Inflation eases to 3.2% in India','RBI keeps repo rate unchanged','Rupee falls 14 paise against US dollar',
   'Stock Market Highlights: Sensex ends 703 points higher','Tejas Networks shares surge 6% after signing a supply deal',
   'EU imposes sanctions on Russian banks','Iran war live: further Hormuz tankers ablaze',
   'Issuer Ltd (938630) — Allotment of secured redeemable NCDs on private placement basis',
   'Acme defaults on ₹20 crore loan','Adani Wind bags 1,000 MW orders']
 const reader=Function('return ('+editorial.toString()+')')()
 for(const tier of [1,2,3]){
  for(const t of noise)assert.ok(editorial(t,tier).excluded&&!reader(t,tier).public,t)
  for(const t of finance)assert.ok(editorial(t,tier).main&&reader(t,tier).main,t)
 }
})
test('Routine paperwork is removed and pure price moves remain secondary',()=>{
 for(const t of ['PG Electroplast Limited — Commencement of commercial production/operations','Monedo Financial Services Ltd (978469) — We hereby submit Intimation of Borrowing Committee Meeting.', 'Bluechip Tex Industries Ltd — Submission of Post-Buyback Public Advertisement under Regulation 30 of SEBI (Listing Obligations and Disclosure Requirements) Regulation, 2015', 'DCW Ltd (500117) — In relation to the captioned buyback the company submits the daily report pursuant to Regulation 18',
 'Acme — Post Buyback Public Announcement','ABC — ISD for Buyback-Tender Offer','Wipro Limited — Amalgamation OR Merger-XBRL',
 'Acme — Quarterly disclosures by listed entities of defaults on payment of interest',
 'Example Ltd — Debenture Trustee for NCDs issued on private placement basis has scheduled meeting of Debenture holders']){
  const r=editorial(t,1)
  assert.ok(r.removed&&!r.routine&&!r.public&&!r.urgent,t)
 }
 const price=editorial('Universal Cables shares jump 11% on volume surge')
 assert.ok(price.public&&!price.main)
 assert.match(checkedBrief('Acme Ltd (938630) — Allotment of NCDs')[0],/allotted non-convertible debentures/)
})
test('Group same-day debt wrappers for display but retain distinct source documents and changes',()=>{
 const row=(id,code,path,extra='')=>['Companies','Report | event='+id+' | published='+now,'Acme Ltd ('+code+') — Allotment of NCDs'+extra,'','','','https://www.bseindia.com/'+path+'.pdf']
 const archive=new LedgerEvents(),front=new LedgerEvents([],true)
 for(const index of [archive,front]){
  assert.ok(index.add(row(1,938630,'a')))
  assert.equal(index.add(row(2,938628,'a')),false)
  assert.equal(index.add(row(3,940947,'b')),index===archive)
  assert.ok(index.add(row(4,940948,'c',' Series 2')))
  assert.ok(index.add(row(5,940949,'d',' for ₹500 crore')))
 }
})
test('Group expanded tariff headlines in the reader, preserving reversals and rates',()=>{
 const idx=new LedgerEvents([],true)
 const add=(id,t)=>idx.add(['Global','Policy | event='+id+' | published='+now,t,'','','','https://www.bbc.com/'+id])
 assert.ok(add(1,'US to impose 15% tariff on copper imports'))
 assert.equal(add(2,'US to impose 15% tariff on imports of refined copper from January 1, 2027'),false)
 assert.ok(add(3,'US to impose 20% tariff on copper imports'))
 assert.ok(add(4,'US to lift 15% tariff on copper imports'))
})

test('Removed notices cannot bypass the filter via official exchange feeds',()=>{
 for(const title of ['Acme — Board meeting to consider financial results','Acme — Notice of AGM for approval of acquisition','Acme — Annual secretarial compliance report','Acme — Earnings call transcript for Q2 results','ABC ETF — Daily net asset value per unit','ABC ETF — Disclosure of MF NAV','Acme — Trading Window-XBRL','Acme — Analyst/Investor Meet Para A-XBRL']){
  const route=editorial(title,1)
  assert.ok(route.removed&&route.excluded&&!route.main&&!route.routine,title)
  assert.equal(financial({title,label:'NSE announcements',url:'https://nsearchives.nseindia.in/corporate/a.pdf',tier:1}),false,title)
 }
})

import {readingNote} from '../worker/brief.js'
test('V11.9 separates projected values from releases and never invents expectations',()=>{
 const story=(title,summary='')=>['Economy','Report | tier=2',title,summary,'Market impact: Unclear.\nRisk: No specific downside.','Mint','https://www.livemint.com/one']
 for(const title of ['Inflation expected to rise to 5%','RBI expected to cut rates next year','GDP growth projected to rise 7%']){
  const r=editorial(title)
  assert.ok(r.forecast&&r.public&&!r.main&&!r.urgent,title)
  const n=readingNote(story(title),r)
  assert.equal(n.kind,'Outlook')
  assert.equal(n.comparison,'')
 }
 for(const title of ['India inflation eases to 3.2% vs consensus of 3.5%','RBI keeps repo rate unchanged','RBI raises repo rate by 25 bps as expected']){
  assert.ok(editorial(title).main,title)
 }
 const title='Inflation eases to 3.2% in India',r=editorial(title)
 for(const x of ['Inflation was 3.2% against 3.5% last year.','Two analysts agree.','Prices were down by 1.2% vs expected 2%.','3.2% vs expected 3.5% to 4%'])assert.equal(readingNote(story(title,x),r).comparison,'',x)
 assert.equal(readingNote(story(title,'Inflation was 3.2% versus an expected 3.5%.'),r).comparison,'3.2% versus an expected 3.5%')
})
test('V11.9 exchange wrappers, fund names and use-of-proceeds letters cannot masquerade as fresh developments',()=>{
 for(const title of ['NIFTY G-Sec Index Fund (9002032) — NAV 31 Dec 2026','HDFC Nifty G-Sec Index Fund — Unit Movement 31 Dec 2026','ABC ETF — NAV of 31st Dec 2026','Acme — The Exchange has received the disclosure under Regulation 29(2) of SEBI (Substantial Acquisition of Shares & Takeovers) Regulations','Company Ltd — We hereby confirm that the Commercial Papers issued by the company are used for purposes as disclosed in the Disclosure Document','Issuer Ltd — De-merger-XBRL']){
  assert.ok(editorial(title,1).removed,title)
 }
 assert.ok(editorial('Issuer Ltd — Allotment of secured redeemable NCDs on private placement basis',1).main)
 assert.ok(editorial('Acme buys a 15% stake in Beta').routine)
 assert.ok(editorial('Acme Q3 results: profit rises 5%').routine)
})
test('V11.9 explanations label timing, separate the second report and use safe URLs',()=>{
 const t='Ion Exchange shares gain 3% after bagging Rs 162 crore BPCL O&M order'
 const s=['Markets','News | tier=3',t,'Summary: Headline only. No further details were provided.','Market impact: Unclear.\nRisk: Unknown. Independent report https://www.bbc.com/news/test','Publisher','https://www.livemint.com/one']
 const r=editorial(t)
 assert.ok(r.main)
 const reader=Function('return ('+readingNote.toString()+')')()
 const n=reader(s,r)
 assert.deepEqual(n,readingNote(s,r))
 assert.equal(n.kind,'Market move')
 assert.match(n.caution,/timing/)
 assert.match(n.question,/annual sales/)
 assert.equal(n.summary,'')
 assert.equal(n.other,'https://www.bbc.com/news/test')
 assert.ok(!n.risk.includes('https'))
 for(const url of ['javascript:alert(1)','https://www.livemint.com/x','https://user@www.bbc.com/news']){
  s[4]='Market impact: Unclear. Independent report '+url
  assert.equal(reader(s,r).other,'')
 }
})
test('V11.9 repeated price narratives, joint releases and policy wires retain changes',()=>{
 const idx=new LedgerEvents([],true),archive=new LedgerEvents()
 let i=0
 for(const [title,show] of [
  ['Rupee falls 44 paise to 93.90 as oil jumps',true],
  ['Rupee starts 2027 in the red, falls 44 paise to 93.90 as oil surges',false],
  ['Rupee falls 47 paise to 93.93 as oil surges',true],
  ['Rupee rises 44 paise to 93.90 as oil surges',true],
  ['Trump hikes Canada auto tariffs to 35%',true],
  ['US raises tariffs on Canadian autos from 25 to 35 percent',false],
  ['US raises tariffs on Canadian autos from 35 to 40 percent',true],
  ['AAA Ltd — We inform you that Example Manufacturing Limited, joint venture of the company, has successfully commenced commercial production with effect from today i.e. 1st January, 2027',true],
  ['BBB Ltd — We inform you that Example Manufacturing Limited, joint venture of the company, has successfully commenced commercial production with effect from today i.e 1 January, 2027',false]
 ]){
  const s=['Markets','News | published='+now+' | event=t'+i,title,'','','','https://www.bbc.com/x'+i++]
  assert.equal(idx.add(s),show,title);assert.equal(archive.add(s),true,title)
 }
})
test('Reader prefers the tariff rate to a bare wire in either order without losing revisions',()=>{
 const row=(id,title,day=0)=>['Economy','News | published='+(now+day*86400000)+' | event='+id,title,'','','','https://example.org/news/'+id]
 const short=row(1,'Trump raises US auto tariffs on Canada in trade war escalation')
 const detail=row(2,'Trump boosts auto tariffs from Canada to 35%')
 const extra=[row(3,'US hikes Canada auto tariffs to 40%'),row(4,'US hikes Mexico auto tariffs'),row(5,'US hikes Canada steel tariffs'),row(6,'US hikes Canada auto tariffs',1),row(7,'US hikes Canada auto tariffs but exempts parts')]
 for(const rows of [[short,detail],[detail,short]]){
  assert.deepEqual(new LedgerEvents([],true).distinct(rows.concat(extra)),[detail,...extra])
  assert.deepEqual(new LedgerEvents().distinct(rows),rows)
 }
 assert.deepEqual(new LedgerEvents([],true).distinct([short]),[short])
})
test('Reader pairs adjacent generic NSE incorporation XML with an explicit PDF only',()=>{
 const row=(id,minutes,title,summary,ext)=>['Companies','Primary | tier=1 | event='+id+' | published='+(now+minutes*60000),'Example Limited — '+title,'Summary: '+summary,'','','https://nsearchives.nseindia.in/corporate/'+id+'.'+ext]
 const xml=row('a',6,"Acquisition of 'to be incorporated companies'-XBRL",'Acquisition of to be incorporated companies.','xml')
 const pdf=row('b',0,'Acquisition','Incorporation of wholly-owned subsidiary company.','pdf')
 const distinct=rows=>new LedgerEvents([],true).distinct(rows)
 assert.deepEqual(distinct([xml,pdf]),[pdf])
 assert.deepEqual(distinct([pdf,xml]),[pdf])
 assert.deepEqual(distinct([xml]),[xml])
 for(const [i,value] of [[2,'Other Limited — Acquisition'],[3,'Summary: Acquisition of another business.'],[1,'Primary | published='+(now-3600000)]]){
  const other=pdf.slice();other[i]=value
  assert.equal(distinct([xml,other]).length,2)
 }
 assert.equal(new LedgerEvents().distinct([xml,pdf]).length,2)
})
test('Filter distractions without hiding transactions or reported changes',()=>{
 for(const t of ['Nifty rises 0.3% on optimism','Jeff Bezos is $10 billion poorer','If you had bought Nvidia stock in 2010','Market guru predicts Nifty rally','Stock market indicator flashing red','Warren Buffett stock picks for January','Stocks rallied because of investor hopes','The stock market paradox','10 must-have stocks for 2027']){
  const r=editorial(t)
  assert.ok(!r.main&&(r.quiet||r.excluded),t)
 }
 assert.ok(editorial('Nifty rises 0.3% on optimism').quiet)
 const t='Acme beats expectations as EPS rose 40%'
 assert.ok(editorial(t).routine)
 assert.match(readingNote(['Company','',t],editorial(t)).question,/fewer shares/)
 assert.ok(editorial('RBI cuts repo rate by 25 bps').main)
 assert.ok(editorial('Sensex falls 3% amid uncertainty').main)
})
test('Reading horizon distinguishes market noise, forecasts and lasting developments',()=>{
 const note=t=>readingNote(['Market','',t],editorial(t))
 assert.ok(note('Sensex falls 300 points').recap)
 assert.equal(note('Tejas Networks shares gain 3% after bagging Rs 162 crore order').horizon,'Delivery period')
 assert.equal(note('Inflation expected to rise to 5%').horizon,'Next release')
 assert.equal(note('RBI holds repo rate steady').series,'RBI repo rate')
 assert.equal(note('India retail inflation eases to 3%').series,'India CPI')
 assert.equal(note('US CPI rises 1%').series,'US CPI')
 assert.equal(note('US CPI expected to rise to 3%').series,'')
 assert.equal(note('India GDP grows 6%').series,'India GDP')
 assert.match(note('RBI holds repo rate steady').challenge,/borrowers/)
})
test('V12 generic vehicle tariff follow-ups yield to an explicit rate, never a new change',()=>{
 const story=(id,title,summary='')=>['Global','News | published='+now+' | event='+id,title,summary,'','','https://www.bbc.com/'+id]
 const short=story(1,'Trump escalates trade war with Canada over vehicle tariffs')
 const comment=story(2,'Trump raises Canada car tariffs: Why it’s a major escalation of trade war')
 const priced=story(3,'Trump boosts auto tariffs from Canada to 35%')
 const revision=story(4,'US hikes Canada auto tariffs to 40%')
 const explicit=story(5,short[2],'Canada retaliates with a 15% duty on agricultural imports.')
 const delivered=new LedgerEvents([priced],true)
 assert.ok(delivered.find(short));assert.ok(delivered.find(comment))
 assert.ok(!delivered.find(revision));assert.ok(!delivered.find(explicit))
 assert.deepEqual(new LedgerEvents([],true).distinct([short,priced,comment,revision]),[priced,revision])
 assert.ok(!new LedgerEvents([short],true).find(priced))
})
test('V12 major energy and chip route risks are distinct from speculation and personal guidance',()=>{
 const good=['Iran fires missiles at Israel in retaliation to US-Israeli strikes','US and Israel launch strikes on Iran, Tehran responds with missiles','China launches missile strikes on Taiwan','Trump says the U.S. has launched airstrikes against Iran']
 for(const t of good)assert.ok(editorial(t).global&&editorial(t).main,t)
 assert.match(checkedBrief(good[0])[1],/tanker traffic/)
 for(const t of ['US may launch airstrikes on Iran','US will launch attacks on Iran','Israel denies plans to launch strikes on Iran','Russia, Ukraine accuse each other of violations as fragile New Year ceasefire ends','US immigration rules from January 2027: Higher Green Card investment, social media checks & new forms among key changes','Aslef members to vote on 18% pay rise for GWR train drivers in ‘buyout’ deal'])assert.ok(!financial({title:t,tier:2}),t)
 const row=(id,t)=>['Global','Report | event='+id+' | published='+now,t,'','','','https://www.bbc.com/story/'+id]
 const idx=new LedgerEvents([row(1,'US and Israel launch airstrikes against Iran as Trump reignites conflict')])
 assert.ok(idx.find(row(2,'US-Israel launch joint strikes on Iran')))
 assert.ok(!idx.find(row(3,good[0])))
 assert.ok(!idx.find(row(4,'US and Israel launch second wave of strikes on Iran')))
})
test('V12 supply disruption, financing risks and historical impact upgrades stay evidence based',()=>{
 const cases=[
  ['Petronet LNG invokes force majeure: Qatar supply uncertainty raises concerns',/spot prices/],
  ['TotalEnergies inks pact to invest Rs 1,550 cr more in Adani Green Energy JV',/joint project/],
  ['Sebi clears Rs 1,500-cr IPOs of Royal Chain, Shreejikrupa Project',/listing price/],
  ['Cheaper RBI forex swaps help India Inc raise $33.9 bn',/hedging/],
  ['US Treasury selloff drags India bonds to 2-month low',/yields/],
  ['Adani commits $100 bn to AI data centres in expansion plan',/equipment orders/],
  ['Cupid says FY27 revenue could exceed ₹880 crore guidance',/cash flow/]
 ]
 for(const [title,re] of cases){
  assert.match(checkedBrief(title)[1],re,title)
  const s=['Markets','Event | tier=2',title,'Summary: Original source text.','Market impact: Unclear.\nRisk: Unknown. Also reported by Mint https://www.livemint.com/test','BBC','https://www.bbc.com/story']
  const row=presentEdition({stories:[s]},{}).stories[0]
  assert.match(row[4],re,title);assert.match(row[4],/livemint/);assert.equal(row[3],s[3]);assert.match(s[4],/Unclear/)
 }
 assert.ok(editorial(cases[0][0]).main)
 assert.ok(!editorial('Petronet LNG could invoke force majeure on Qatar supplies').main)
 for(const t of ['Settlement Order in the matter of delay in intimation change by FPI QSF','DR Congo agrees one-month humanitarian ceasefire with rebel groups','How does India plan to tackle cyber threats and digital fraud? RBI Governor speaks'])assert.ok(!financial({title:t,tier:2}),t)
})
test('V12 repeated dispatches about a response do not repeat the original alert',()=>{
 const feed=['US and Israel launch airstrikes against Iran as Trump reignites conflict','US and Israel launch airstrikes against Iran as Trump issues new threat','Iran fires missiles at Israel in retaliation to US-Israeli strikes','US and Israel launch strikes on Iran, Tehran responds with missiles','US and Israel launch joint attack on Iran, Tehran retaliates with missiles','US and Israel launch second wave of strikes on Iran']
 const rows=feed.map((t,i)=>['Global','Report | event='+i+' | published='+now,t,'','','','https://www.bbc.com/story/'+i])
 assert.deepEqual(new LedgerEvents().distinct(rows),[rows[0],rows[2],rows[5]])
})
test('V12 short clip and written report group in either order without masking later news',()=>{
 const row=(id,t,media,at=now)=>['Global','Report | event='+id+' | published='+at,t,'','','','https://www.france24.com/en/'+(media?'video':'middle-east')+'/'+id]
 const title='India and Japan sign semiconductor trade pact'
 const clip=row('video',title,true,now+25*60000),full=row('text',title+', chipmakers welcome closer ties',false)
 for(const rows of [[clip,full],[full,clip]])assert.deepEqual(new LedgerEvents([],true).distinct(rows),[full])
 assert.ok(new LedgerEvents([full]).find(clip))
 assert.ok(!new LedgerEvents([clip]).find(full))
 for(const other of [row('late',title,true,now+4*3600000),row('change',title+' again after 24 hours',true),row('new',title,false)]){
  assert.ok(!new LedgerEvents([full]).find(other))
 }
 for(const info of ['A second wave of attacks was reported.','The ministry reports a 10% reduction in output.']){
  const copy=[...clip];copy[3]=info
  assert.ok(!new LedgerEvents([full]).find(copy))
 }
})
test('V12 one incident across four live reporting formats, later separate development preserved',()=>{
 const row=(i,t,at=now)=>['Global','Report | event='+i+' | published='+at,t,'Summary: A new wave of strikes was reported.','','','https://www.france24.com/en/'+(i===1?'video/':'world/')+i]
 const updates=['Middle East crisis live: Trump says US conducted major strikes on Iran','US and Israel launch strikes on Iran','US and Israel launch airstrikes against Iran as Trump reignites conflict','US and Israel launch strikes on Iran, Tehran responds with missiles'].map((t,i)=>row(i,t,now-i*480000))
 const latest=updates[3]
 assert.deepEqual(new LedgerEvents([],true).distinct(updates),[latest])
 assert.deepEqual(new LedgerEvents([],true).distinct(updates.slice().reverse()),[latest])
 assert.ok(new LedgerEvents([latest]).find(updates[0]))
 assert.ok(!new LedgerEvents([latest]).find(row(5,updates[0][2],now+7200000)))
 assert.ok(!new LedgerEvents([latest]).find(row(6,'US conducts second wave of strikes on Iran')))
 assert.ok(!new LedgerEvents([updates[0]]).find(latest))
})
test('V12 no signup widgets and better source-backed summaries for detailed filings',()=>{
 const sample=(t,s)=>['Companies','News | tier=1',t,'Summary: '+s,'Market impact: Unclear.\nRisk: Unknown.','Source','https://www.bseindia.com/story']
 const rows=[sample('Rail Ltd (123456) — We wish to inform you that Rail Wheels Limited has successfully commenced commercial production with effect from today i.e. 1st January, 2027','The company filed “Production”. No further details were provided.'),sample('Bank shares drop','Bank shares fell as the lender reported a rise in loan defaults. Sign up for our daily newsletter to learn more.'),sample('India’s forex reserves rise to $702.43 billion','Headline only. No further details were provided.')]
 const view=presentEdition({stories:rows},{}).stories.map(s=>readingNote(s).summary)
 assert.match(view[0],/Rail Wheels Limited has commenced commercial production on 1st January, 2027/)
 assert.match(view[1],/loan defaults/);assert.doesNotMatch(view[1],/Sign up/)
 assert.match(view[2],/702.43 billion/)
})
