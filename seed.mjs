import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
const snap=JSON.parse(fs.readFileSync(new URL('../seed/snapshot.json',import.meta.url),'utf8'));
const bucket='capital-ledger-independent';
const docs={'edition.json':snap.edition,'event-archive.json':{stories:snap.archive.stories,updatedAt:snap.archive.updatedAt,createdAt:snap.archive.updatedAt},'expired-event-index-v1.json':snap.archive.expiredEvents.map(x=>[x.category,x.tag,x.headline,'','','',x.sourceURL]),'company-intelligence-v1.json':snap.intelligence,'market-reports-v1.json':snap.reports};
if(!process.argv.includes('--empty-bucket-confirmed')){console.error('Only initialize a new, empty bucket. Pass --empty-bucket-confirmed after checking.');process.exit(1)}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ledger-seed-'));
try{for(const [key,val] of Object.entries(docs)){const f=path.join(temp,key);fs.writeFileSync(f,JSON.stringify(val));const r=spawnSync('npx',['wrangler','r2','object','put',bucket+'/'+key,'--file',f,'--remote'],{stdio:'inherit'});if(r.status!==0)throw Error('Failed at '+key)}}finally{fs.rmSync(temp,{recursive:true,force:true})}
