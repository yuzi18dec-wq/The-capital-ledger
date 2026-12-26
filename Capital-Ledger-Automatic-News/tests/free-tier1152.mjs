import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LedgerEvents} from '../worker/events.js'
import {searchPlan,runAuto} from '../worker/auto-desk.js'
import {setup} from './db.mjs'
const hour=3600000, now=Date.parse('2026-12-26T09:00:00Z')
const story=(id,title,stamp=now,url='https://www.livemint.com/'+id)=>['Companies','News | event='+id+' | published='+stamp,title,'','','',url]
test('Scoped semantic index matches full history for candidate windows and exact historical IDs',()=>{
 const historic=Array.from({length:5000},(_,i)=>story('old-'+i,'Historical company financing '+i,now-10*24*hour))
 const recent=[story('recent','Example Ltd wins ₹200 crore contract from Reliance',now-hour),story('other','Example Ltd wins ₹300 crore contract from Reliance',now-23*hour)]
 const cases=[story('new','Example wins ₹200 crore order from Reliance'),story('new2','Example wins ₹300 crore contract from Reliance'),story('old-10','Changed headline and date'),story('distinct','Example wins ₹900 crore contract from Reliance'),story('new3','Example Ltd wins ₹200 crore contract from Tata')]
 const source=[...recent,...historic],full=new LedgerEvents(source),compact=LedgerEvents.forCandidates(source,cases)
 for(const s of cases)assert.equal(!!compact.find(s),!!full.find(s),s[2])
 assert.ok(compact.ids.size<10)
 // The browser receives this class's source, not its module dependencies.
 const ReaderEvents=Function('return ('+LedgerEvents.toString()+')')()
 assert.equal(!!new ReaderEvents(recent).find(cases[0]),!!full.find(cases[0]))
})
test('Degraded source fallback reuses exactly one pre-budgeted hourly search',async()=>{
 const {env,responses,put}=setup()
 const t=now+(1-Math.floor(now/hour)%4+4)%4*hour
 const health={Moneycontrol:{failures:31,retryAt:t+hour},'Financial Express':{failures:31,retryAt:t+hour}}
 assert.deepEqual(searchPlan(t,health).fallback,['moneycontrol.com','financialexpress.com'])
 assert.deepEqual(searchPlan(t+3*hour,health).fallback,[])
 const start=Date.now;Date.now=()=>t
 try{
  env.TAVILY_API_KEY='fixture';await put('v10-state.json',{pending:[],health,cursor:0})
  responses.set('https://api.tavily.com/usage',()=>Response.json({account:{plan_usage:307,plan_limit:1000},key:{usage:307}}))
  let calls=0
  responses.set('https://api.tavily.com/search',opts=>{calls++;const p=JSON.parse(opts.body);assert.equal(p.search_depth,'basic');assert.equal(p.auto_parameters,false);assert.ok(p.include_domains.includes('moneycontrol.com'));return Response.json({usage:{credits:1},results:[]})})
  const s=await runAuto(env,null,t)
  assert.equal(s.tavily.credits,1);assert.equal(s.archiveWork.scanned,0);assert.equal(s.archiveWork.semanticIndex,false)
  Date.now=()=>t+300000;await runAuto(env,null,t+300000);assert.equal(calls,1)
 }finally{Date.now=start}
})
