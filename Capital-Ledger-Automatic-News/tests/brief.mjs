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
