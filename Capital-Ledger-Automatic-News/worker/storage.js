// Legacy documents remain readable. Large values use UTF-16-safe pieces under
// a private key prefix. One ordered SELECT reads a consistent document version.
const pieceSize=300000
const prefix=k=>'~94/'+encodeURIComponent(k)+'/'
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args)
async function load(db,key){
 const p=prefix(key)
 const {results}=await stmt(db,'SELECT key,value FROM ledger_documents WHERE key=? OR (key>=? AND key<?) ORDER BY key',key,p,p+'~').all()
 let rev='',value=null
 const parts=[]
 for(const r of results){
  if(r.key===key)value=r.value
  else if(r.key===p+'rev')rev=r.value
  else parts.push(r.value)
 }
 if(parts.length||value?.startsWith('{"ledgerChunks":')){
  if(JSON.parse(value)?.ledgerChunks!==parts.length)throw Error('Incomplete document')
  value=parts.join('')
 }
 return {value,rev}
}
function commands(db,writes){
 const ranges=[],rows=[],ops=[]
 for(let [key,value] of writes){
  const p=prefix(key)
  ranges.push(p,p+'~')
  if(value.length>pieceSize){
   let n=0
   for(let i=0;i<value.length;){
    let end=Math.min(value.length,i+pieceSize)
    if(end<value.length&&/[\uD800-\uDBFF]/.test(value[end-1]))end--
    rows.push([p+String(n++).padStart(7,'0'),value.slice(i,end)])
    i=end
   }
   value=JSON.stringify({ledgerChunks:n})
  }
  rows.push([key,value],[p+'rev',crypto.randomUUID()])
 }
 ops.push(stmt(db,'DELETE FROM ledger_documents WHERE '+Array(ranges.length/2).fill('(key>=? AND key<?)').join(' OR '),...ranges))
 while(rows.length){
  const pack=rows.splice(0,40)
  ops.push(stmt(db,'INSERT INTO ledger_documents(key,value) VALUES '+pack.map(()=>'(?,?)').join(',')+' ON CONFLICT(key) DO UPDATE SET value=excluded.value',...pack.flat()))
 }
 return ops
}
const obj=value=>value==null?null:{json:async()=>JSON.parse(value)}
export function withStorage(env){
 if(env.BUCKET)return env
 const db=env.DB
 return {...env,BUCKET:{
  async get(key){return obj((await load(db,key)).value)},
  async putMany(entries){await db.batch(commands(db,entries))},
  async put(key,value){await db.batch(commands(db,[[key,String(value)]]))}
 }}
}
// Only replay operations that have no external side effects. Compare read
// revisions inside the same D1 batch as the writes. Any mismatch rolls it back.
export async function atomic(env,fn){
 if(env.staged||!env.DB?.batch)return fn(env)
 const db=env.DB
 for(let round=0;round<6;round++){
  const reads=new Map(),writes=new Map()
  async function original(k){
   if(!reads.has(k))reads.set(k,load(db,k))
   return reads.get(k)
  }
  const local={...env,staged:true,BUCKET:{
   async get(k){return obj(writes.has(k)?writes.get(k):(await original(k)).value)},
   async put(k,v){await original(k);writes.set(k,String(v))}
  }}
  const result=await fn(local)
  if(!writes.size)return result
  const checks=[],values=[]
  for(const [k,r] of reads){
   checks.push("COALESCE((SELECT value FROM ledger_documents WHERE key=?),'')=?")
   values.push(prefix(k)+'rev',(await r).rev)
  }
  const guard=stmt(db,"SELECT CASE WHEN "+checks.join(' AND ')+" THEN 1 ELSE json('ledger conflict') END AS ok",...values)
  const ops=[guard,...commands(db,writes)]
  try{await db.batch(ops);return result}
  catch(err){
   if(!/malformed JSON/i.test(String(err)+' '+String(err.cause)))throw err
   await new Promise(resolve=>setTimeout(resolve,5*(1+round)))
  }
 }
 throw Error('Concurrent update, please retry')
}
