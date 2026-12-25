import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LedgerEvents} from '../worker/events.js'
test('V11.4 groups duplicate exchange copies, preserves periods, revisions and values',()=>{
 let i=0
 const e=new LedgerEvents()
 const add=t=>e.add(['Companies','Exchange | event='+ ++i+' | published=1797990000000',t,'','','','https://example.org/'+i])
 assert.ok(add('Max Estates Limited — Acquisition'))
 assert.ok(!add('Max Estates Limited — Acquisition (including agreement to acquire)-XBRL'))
 assert.ok(add('Max Estates Limited — Update-Acquisition (including agreement to acquire)-XBRL'))
 assert.ok(add('Manba Finance Ltd (976758) — Intimation pursuant to Regulation 57'))
 assert.ok(!add('Manba Finance Ltd (977506) — Intimation pursuant to Regulation 57'))
 for(const x of ['June','September','Revised September'])assert.ok(add('BF Utilities Ltd — Financial results for '+x))
 for(const x of [100,200])assert.ok(add('Manba Finance Ltd — Intimation repayment of ₹'+x+' crore'))
})
