import {test} from 'node:test'
import assert from 'node:assert/strict'
import {brief,presentEdition} from '../worker/brief.js'
test('RBI table becomes a short dated sentence',()=>{
 const [s,i]=brief('Money Market Operations as on December 19, 2026','(Amount in ₹ crore, Rate in Per cent) MONEY MARKETS @ --> Volume Weighted Average Rate Range A. Overnight Segment (I+II+III+IV) 14,175.33 5.81 5.72')
 assert.match(s,/₹14,175.33 crore.*December 19, 2026.*5.81%/);assert.doesNotMatch(s,/Volume/);assert.match(i,/\nRisk: /)
})
test('shortens insider notices and separates risk',()=>{
 const [s,i]=brief('Example Limited — Trading Window-XBRL','EXAMPLE LIMITED has informed the Exchange about Closure of Trading Window')
 assert.match(s,/insiders/);assert.doesNotMatch(s,/Exchange/);assert.match(i,/Public investors.*\nRisk: .*earnings/)
})
test('retains approval caveat and discards boilerplate',()=>{
 const [s]=brief('Company announces potential acquisition','The company plans to buy a 40% stake for ₹250 crore. However, the deal still needs approval. Read more online.')
 assert.match(s,/40%.*₹250 crore.*approval/);assert.doesNotMatch(s,/Read more/)
})
test('reader preserves independent link and does not double-format',()=>{
 const data={stories:[['Companies','Event | tier=3 | checked=123','Example Limited — Press Release','Summary: Company announces an investment in a pipe factory.','Market impact: review Independent report https://example.com/info','source','url']]}
 const view=presentEdition(data);assert.deepEqual(view,presentEdition(view));assert.match(view.stories[0][4],/Risk: .*Independent report https:/)
})
