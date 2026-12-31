import {test} from 'node:test'
import assert from 'node:assert/strict'
import {brief,presentEdition} from '../worker/brief.js'
test('keeps material details longer than twenty words and preserves abbreviations',()=>{
 const lead='Dr. Lal Path Labs Ltd. reported that the proposed project could cost Rs. 450.5 crore over the next three years, subject to regulatory clearance.'
 const [s]=brief('Lab expansion planned',lead+' Management expects to use internal funds. Read more at our website.')
 assert.ok(s.includes(lead));assert.match(s,/internal funds/);assert.doesNotMatch(s,/Read more/)
})
test('matches impacts to events and keeps data from unrelated stories out',()=>{
 const [s,i]=brief('Shyam Metalics to invest ₹1,800 cr in pipe, steel manufacturing facilities')
 assert.match(i,/₹1,800 cr/);assert.match(s,/plans to invest/);assert.match(i,/Shyam Metalics/)
 const [other,risk]=brief('Rico Auto Industries Limited — Trading Window-XBRL')
 assert.match(other,/insiders/);assert.doesNotMatch(risk,/Metalics|₹/)
})
test('legacy metadata is replaced only in response and manual content survives',()=>{
 const row=['Companies','Event | tier=1','Dr. Lal Path Labs Ltd. — Copy of Newspaper Publication','Summary: Publisher feed · 2026-12-21T07:07:25.000Z · Dr.','Market impact: Review','source','url']
 const manual=[...row];manual[3]='Summary: authored'
 const view=presentEdition({stories:[row,manual]})
 assert.match(view.stories[0][3],/public notice/);assert.match(row[3],/Publisher feed/);assert.deepEqual(view.stories[1],manual)
})
test('no unsupported narrative with missing details',()=>{
 const [s,i]=brief('Unspecific update','Unspecific update')
 assert.match(s,/Headline only/);assert.match(i,/does not establish/)
})
test('NSE subject suffix does not hide the actual press release',()=>{
 const [s,i]=brief('Example Limited — Press Release','Example Limited announces &#8377;1,800 crore investment in a new pipe facility. |SUBJECT: Press Release')
 assert.match(s,/₹1,800 crore/);assert.doesNotMatch(s,/SUBJECT/);assert.match(i,/pipe demand/)
})
test('cached context requires matching URL, headline and original timestamp',()=>{
 const row=['Companies','Event | tier=2 | published=123','Example Ltd to invest ₹100 crore','Summary: Publisher feed · 2026-12-21T07:07:25.000Z','Market impact: Review','source','url']
 const view=time=>presentEdition({stories:[row]},{url:{signature:JSON.stringify(['Publisher',true,row[2],time,[],'The factory will make 500 units per month.'])}}).stories[0][3]
 assert.match(view(123),/500 units/);assert.doesNotMatch(view(124),/500 units/)
})
test('NAV disclosure takes priority over index name on both live and existing stories',()=>{
 const title='Sample Nifty 10 yr Benchmark G-Sec ETF — Declaration of NAV'
 const raw='The Net Asset Value per unit as on December 18, 2026 is Rs. 263.9951.'
 const pair=brief(title,raw)
 assert.match(pair[0],/₹263\.9951 per unit on December 18, 2026/);assert.match(pair[1],/premium or discount/)
 const row=['Companies','Event | tier=1',title,'Summary: '+raw,'Market impact: Index breadth','source','url']
 assert.deepEqual(presentEdition({stories:[row]}).stories[0].slice(3,5),pair)
})
test('headline value survives a missing description',()=>{
 const [s]=brief('Sterling and Wilson bags Rs 2,520 cr orders')
 assert.match(s,/2,520 cr/);assert.doesNotMatch(s,/no order value/)
})
test('software investment and factory expansion carry different risks',()=>{
 const [,i]=brief("IndiGo's VC arm invests in NuPlay AI to deploy AI across airline operations",'The companies are developing hiring and onboarding tools.')
 assert.match(i,/hiring/);assert.doesNotMatch(i,/capacity/)
 assert.match(brief('Tyre maker plans ₹6,000 crore investment to expand capacity by 25%')[1],/output/)
})
test('current view groups cross-format and publisher variants without hiding saved rows',()=>{
 const titles=["IndiGo's VC arm invests in NuPlay AI to deploy AI across airline operations","IndiGo Ventures invests in enterprise agentic AI company NuPlay AI","ABC Limited — Trading Window","ABC Limited — Trading Window-XBRL","ABC Limited — Revised Trading Window","WFI may end Olympic weight switch"]
 const stories=titles.map((t,i)=>['News','Event | event=x'+i+'-2026-12-21 | tier=2',t,'Summary: X','Market impact: X\nRisk: X','Source','https://example.org/'+i])
 assert.equal(presentEdition({stories},{}).stories.length,3)
 assert.equal(presentEdition({stories}).stories.length,6)
})
import {financial,priority,checkedBrief,sector} from '../worker/brief.js'
test('relevance independent of trust and analysis availability',()=>{
 for(const tier of [1,2,3]){
  for(const title of ['Team wins cricket final','Actor visits temple','Election campaign begins'])assert.equal(financial({title,tier}),false)
  for(const title of ['Corporate bond yields rise','Refinery cuts oil production','Cricket broadcast rights lift revenue'])assert.equal(financial({title,tier}),true)
 }
})
test('routine and critical filings have different importance',()=>{
 assert.equal(priority('Trading Window-XBRL')[1],'Low')
 assert.equal(priority('Bank declares insolvency')[1],'Critical')
 assert.equal(sector('New bank deposits'),'Banking')
 assert.match(checkedBrief('Sterling and Wilson bags Rs 2,520 cr orders')[0],/2,520/)
})
import {indexReport} from '../worker/market.js'
test('separate market reports show tracked sectors and delayed observations',()=>{
 for(const [hour,kind] of [['03','pre'],['06','intraday'],['10','close']]){
 const timestamp='2026-06-19T'+hour+':15:00Z'
 const r=indexReport({timestamp,data:['NIFTY 50','NIFTY IT','NIFTY BANK','INDIA VIX'].map((index,i)=>({index,last:300,percentChange:i-1.5}))},Date.parse(timestamp)+1800000)
 assert.equal(r.kind,kind);assert.match(r.analysis[0][1],/1 rose and 1 fell/);assert.match(r.limitations.at(-1),/Delayed/);assert.equal(r.analysis.length,2)
 }
})

import {editorial} from '../worker/brief.js'
import {bse11} from '../worker/auto-desk.js'
test('V11 routing for debt, notices and substantive decisions',()=>{
 for(const t of ['Acme issues NCDs','ABC board meeting approves issue of ₹50 crore secured debentures','Acme raises $10 million','XYZ defaults on dues','Acme announces a merger']){
  assert.ok(editorial(t).main,t)
 }
 for(const t of ['Acme — Intimation pursuant to Regulation 57 of SEBI (LODR)','Acme — Report on daily buyback of shares','Acme — Trading Window-XBRL','Acme AGM notice','Acme shareholders meeting','Acme conference call on earnings','Reply to clarification - Financial results']){
  assert.ok(editorial(t).removed,t);assert.equal(editorial(t).main,false)
 }
 assert.ok(financial({title:'Acme issues NCDs',tier:2}))
 assert.equal(editorial('How to invest in bonds').main,false)
 assert.equal(editorial('Acme posts profit of ₹20 crore').main,false)
})
test('BSE reads past 1.5MB, distinguishes partial and broken feeds',async()=>{
 const t=Date.parse('2026-12-20T12:20:00Z')
 const item=date=>'<item><title>Company report</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/aa.pdf</link><description>'+'a'.repeat(3000)+'</description><pubDate>'+date+'</pubDate></item>'
 const now=item('20-Dec-2026 17:45:42'),stats={}
 const rows=await bse11(new Response('<rss>'+item('16-Dec-2026 17:45:42').repeat(510)+now+'</rss>'),t,stats)
 assert.equal(rows.length,1);assert.equal(stats.outsideRecovery,510)
 const limited={}
 assert.equal((await bse11(new Response('<rss>'+now.repeat(201)+'</rss>'),t,limited)).length,1)
 assert.equal(limited.repeated,200)
 const burst=Array.from({length:220},(_,i)=>now.replace('aa.pdf',i+'.pdf').replace('Company report','Trading window '+i)).join('')
 const late=now.replace('Company report','Acme issues ₹500 crore in debentures')
 const scan={}
 const chosen=await bse11(new Response('<rss>'+burst+late+'</rss>'),t,scan)
 assert.equal(scan.rawItems,221)
 assert.equal(chosen.length,1);assert.equal(scan.removedNotices,220)
 assert.match(chosen[0].title,/debentures/)
 assert.equal(scan.deferredByFeed,0)
 await assert.rejects(bse11(new Response('<rss>'+now),t,{}),/Invalid RSS/)
})
test('V11 live headline regressions and unchanged source records',()=>{
 const ipo="Jungle Ventures sees Atomberg's $1 billion IPO as blueprint for AI startups"
 assert.equal(editorial(ipo).main,false)
 assert.ok(editorial('Acme files DRHP for IPO').main)
 for(const [title,want] of [['Cyber fraud at Bank of Maharashtra exposes weak links in security',/recoveries/i],['Gwalior telecom manufacturing zone to begin production in H1 2028: Scindia',/equipment/i]]){
  const original=['Companies','Title | tier=2',title,'Summary: '+title,'Market impact: Unclear.\nRisk: Unknown.','Publisher','https://www.livemint.com/a']
  assert.match(checkedBrief(title)[1],want)
  assert.match(presentEdition({stories:[original]}).stories[0][4],want)
  assert.ok(original[4].includes('Unclear'))
 }
})
test('11.1 routine versus material examples',()=>{
 for(const t of ['Vineet Laboratories Limited — Clarification - Financial Results','Bandhan S&P BSE SENSEX ETF (540154) — Declaration of MF NAV as on 18th December 2026','Idbi Capital Markets & Securities Limited — Credit rating']){
  assert.equal(editorial(t).removed,true);assert.equal(editorial(t).main,false)
 }
 assert.ok(editorial('ABC credit rating downgraded').main)
 const [summary,impact]=checkedBrief('Why small-cap renewable energy stock snapped 7-day losing streak, jumps 9% despite Sensex, Nifty fall? Target, returns')
 assert.match(impact,/outperformed both benchmarks/)
 assert.match(summary,/rose 9%.*7-day losing streak/)
})

test('V11.4 personal filings override ranking and funding signals',()=>{
 for(const t of ['Elgi Rubber Company Limited — Acquisition','Somany Ceramics Limited — Acquisition (including agreement to acquire)-XBRL','Max Estates — Update-Acquisition','BF Utilities Ltd (532430) — Results_Unaudited Consolidated financial Results_for quarter ended 30/06/2026','Acme Q3 FY27 results: profit rises 20%','Acme acquires Beta for ₹100 crore','Acme posts net profit of Rs 100 crore','Acme issues bonds to acquire Beta']){
  for(const tier of [1,2,3]){
   const r=editorial(t,tier)
   assert.ok(!r.main&&r.routine,t)
  }
 }
 assert.ok(editorial('Acme issues ₹500 crore in secured debentures',1).main)
})
