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
 const main=['Grasim Industries plans to raise up to ₹1,380 crore from ADB via NCD issue','PG Electroplast Limited — Commencement of commercial production/operations','K&R Rail Engineering Ltd (514360) — Auditor ResignatioN Disclsoure','UltraTech Cement gets ₹42 crore GST relief, but faces ₹3.33 crore interest and penalty','RBI issues new liquidity rules for banks','Acme wins ₹250 crore contract from Indian Railways','Nifty falls 2% amid rising bond yields','Acme Ltd — Issue of secured debentures','SoftBank hits pause on SB Energy IPO']
 const routine=['Bandhan S&P BSE SENSEX ETF (540154) — Declaration of MF NAV as on 18th December 2026','Vineet Laboratories Limited — Clarification - Financial Results','Idbi Capital Markets & Securities Limited — Credit rating','Acme Ltd — Board meeting to consider issue of bonds','Acme Ltd — General Updates','Acme Ltd — Alteration Of Capital and Fund Raising-XBRL','Acme Ltd — Refer the attached document','Acme announces acquisitions','Acme Q3 results profit rises 20%','Acme Ltd — Postal ballot voting results']
 const excluded=['Stock to buy under ₹100: Up 65% in 6 months! Highway Infra share retraces 14% from 52-week high; opportunity to buy?','This 21-year-old targets Rs 50 lakh in 10 years through mutual fund SIPs gold, silver ETFs and stocks. Is the portfolio on track?','Worst Nifty losers of 2026: Infosys, HDFC Bank, 8 others that dragged the benchmark lower. See full list','Banks report cyberattack incidents: What you can do','Man arrested for carrying liquor on train','Politician visits temple','Cricket team wins final','How to invest in bonds']
 for(const tier of [1,2,3]){
  for(const t of main)assert.ok(editorial(t,tier).main&&financial({title:t,tier}),t)
  for(const t of routine)assert.ok(editorial(t,tier).routine&&!editorial(t,tier).public,t)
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
