// Optional single scheduled execution on a private Node host. Do not install on the Worker.
import {readFileSync,createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import worker from '../worker/index.js'
async function run(){
 const cwd=process.cwd()
 const dir=process.env.V10_BACKUP_DIRECTORY
 if(!dir||process.env.V10_RUN!=='enabled')throw Error('disabled')
 const proof=JSON.parse(readFileSync(join(dir,'verified.json'),'utf8'))
 const digest=createHash('sha256')
 for await (const buf of createReadStream(join(dir,'database.sql')))digest.update(buf)
 if(proof.sha256!==digest.digest('hex')||!proof.counts?.ledger_documents)throw Error('backup')
 const toml=readFileSync(join(cwd,'runner.toml'),'utf8')
 if(!toml.includes('database_id = "'+proof.databaseId+'"')||!/^remote = true$/m.test(toml))throw Error('binding')
 const {getPlatformProxy}=await import('wrangler')
 const proxy=await getPlatformProxy({configPath:join(cwd,'runner.toml'),remoteBindings:true,persist:false})
 const tasks=[]
 try{
  const DB=proxy.env.DB
  const row=await DB.prepare('SELECT count(*) AS n FROM ledger_documents').first()
  if(!row?.n)throw Error('uninitialized')
  const env={DB,AUTO_PUBLISH:'true',TAVILY_API_KEY:process.env.TAVILY_API_KEY,TAVILY_MONTHLY_CAP:process.env.TAVILY_MONTHLY_CAP,
   TELEGRAM_ENABLED:process.env.TELEGRAM_ENABLED==='true'?'true':'false',TELEGRAM_PAIRING_KEY:process.env.TELEGRAM_PAIRING_KEY}
  await worker.scheduled({scheduledTime:Date.now()},env,{waitUntil:p=>tasks.push(p)})
 }finally{
  try{await Promise.all(tasks)}finally{await proxy.dispose()}
 }
}
run().catch(e=>{console.error('V10 runner stopped',e.name);process.exitCode=1})
