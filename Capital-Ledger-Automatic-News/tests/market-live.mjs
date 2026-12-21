import {collectMarket} from '../worker/market.js'
import {setup} from './db.mjs'
const original=globalThis.fetch
const {env,get}=setup()
globalThis.fetch=original
for(const kind of ['indices','equities','flows','filings']){
 const found=[],budget={remaining:4},now=Date.now()
 const result=await collectMarket(env,now,budget,found,[kind])
 console.log(JSON.stringify({at:new Date(now).toISOString(),local:true,kind,result,requests:4-budget.remaining,filings:found.length,quotes:(await get('nse-companies-v94.json'))?.rows.length,flows:(await get('company-intelligence-v1.json'))?.flows.length,reports:(await get('market-reports-v1.json'))?.reports.length}))
}
