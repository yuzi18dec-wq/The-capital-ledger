import {test} from 'node:test'
import assert from 'node:assert/strict'
import {editorial,checkedBrief} from '../worker/brief.js'
import {LedgerEvents} from '../worker/events.js'
test('fund names do not override NAV restrictions',()=>{
 for(const s of ['iSIF NAV as on 21-12-2026','Declaration of MF NAV','NAV as on December 21','Disclosure of Net Asset Value']){
  const r=editorial('Sample Select IPO Nifty ETF — '+s,1)
  assert.ok(r.nav&&r.routine&&!r.main)
 }
 assert.ok(editorial('Acme issues ₹250 crore in debentures',1).main)
})
test('merge reports while preserving agency, price and stage changes',()=>{
 const e=new LedgerEvents()
 let i=0
 const add=t=>e.add(['News','x | event='+ ++i+' | published='+(1797990000000+i*600000),t,'','','','https://example.org/'+i])
 assert.ok(add('S&P Global Ratings downgrades Nvidia as governance failures and export probes raise credit risks'))
 assert.ok(!add('Nvidia credit rating cut by S&P because of potential export control violations'))
 assert.ok(add('Nvidia credit rating cut by Fitch'))
 assert.ok(add('Nvidia shares slide after S&P downgrade'))
 assert.ok(add('Acme raises ₹200 crore via debentures'))
 assert.ok(!add('Acme Ltd raised Rs 200 cr through NCDs'))
 assert.ok(add('Acme raises ₹300 crore via debentures'))
 assert.ok(add('Acme plans to raise ₹200 crore via debentures'))
})
test('keep disclosed facts and reject unsupported claims',()=>{
 const s=checkedBrief('Example Ltd — The Board has approved the issue of 2500 NCDs on private placement basis')[0]
 assert.match(s,/2500/);assert.doesNotMatch(s,/No further details/)
 assert.match(checkedBrief('Unspecified announcement')[0],/Headline only/)
})
