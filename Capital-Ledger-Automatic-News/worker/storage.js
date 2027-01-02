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
 return {value,rev,parts:key==='event-archive.json'&&rev&&parts.length>=3&&
   results.some(r=>r.key===p+String(parts.length-1).padStart(7,'0'))?parts:null}
}
// A prepend shifts the first chunk and can change the timestamp at the
// end. Reuse the interior only after comparing every character under CAS.
function edges(value,prior){
 const parts=prior?.parts
 if(!parts)return null
 const head=parts[0].length+value.length-prior.value.length
 if(head<=0||head>pieceSize||/[\uD800-\uDBFF]/.test(value[head-1]))return null
 let pos=head
 for(let i=1;i<parts.length-1;i++){
  if(!value.startsWith(parts[i],pos))return null
  pos+=parts[i].length
 }
 if(value.length-pos!==parts.at(-1).length)return null
 return [[0,value.slice(0,head)],[parts.length-1,value.slice(pos)]]
}
function commands(db,writes,archive=null,receipts=null){
 const ranges=[],rows=[],ops=[]
 for(let [key,value] of writes){
  const p=prefix(key)
  const revision=crypto.randomUUID()
  receipts?.set(p+'rev',revision)
  const diff=key==='event-archive.json'&&edges(value,archive)
  if(diff){
   for(const [i,part] of diff)if(part!==archive.parts[i])rows.push([p+String(i).padStart(7,'0'),part])
   rows.push([p+'rev',revision])
   continue
  }
  ranges.push(p,p+'~')
  if(value.length>pieceSize){
   let n=0
   for(let i=0;i<value.length;){
    // Reserve headroom when rebuilding a large rolling archive.
    const room=!i&&key==='event-archive.json'&&value.length>2*pieceSize?pieceSize/2:pieceSize
    let end=Math.min(value.length,i+room)
    if(end<value.length&&/[\uD800-\uDBFF]/.test(value[end-1]))end--
    rows.push([p+String(n++).padStart(7,'0'),value.slice(i,end)])
    i=end
   }
   value=JSON.stringify({ledgerChunks:n})
  }
  rows.push([key,value],[p+'rev',revision])
 }
 if(ranges.length)ops.push(stmt(db,'DELETE FROM ledger_documents WHERE '+Array(ranges.length/2).fill('(key>=? AND key<?)').join(' OR '),...ranges))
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
   if(!reads.has(k))reads.set(k,env.collectionLease?
    timedRead(Math.min(25000,Number(env.collectionLease)-Date.now()),()=>load(db,k)):load(db,k))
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
  // Fence the final transaction even if the owner lost its lease while
  // waiting for D1. Never commit a stale cursor, edition or notification.
  if(env.collectionLease){
   if(Date.now()>=Number(env.collectionLease))throw Error('Expired lease')
   checks.push("EXISTS(SELECT 1 FROM ledger_documents WHERE key='auto-v9-lease' AND value=?)")
   values.push(env.collectionLease)
  }
  const guard=stmt(db,"SELECT CASE WHEN "+checks.join(' AND ')+" THEN 1 ELSE json('ledger conflict') END AS ok",...values)
  const receipts=new Map()
  const ops=[guard,...commands(db,writes,await reads.get('event-archive.json'),receipts)]
  try{await db.batch(ops);return result}
  catch(err){
   // A lost response is ambiguous. A unique revision from this atomic
   // batch proves commit. Never blindly resubmit writes or external calls.
   if(/network connection lost|connection reset|D1_ERROR:.*timed? ?out/i.test(String(err)+' '+String(err.cause))){
    const [key,rev]=receipts.entries().next().value
    const row=await timedRead(8000,()=>stmt(db,'SELECT value FROM ledger_documents WHERE key=?',key).first())
    if(row?.value===rev)return result
    throw err
   }
   if(!/malformed JSON/i.test(String(err)+' '+String(err.cause)))throw err
   if(env.collectionLease){
    const owner=await stmt(db,"SELECT value FROM ledger_documents WHERE key=?",'auto-v9-lease').first()
    if(owner?.value!==env.collectionLease)throw Error('Expired lease')
   }
   await new Promise(resolve=>setTimeout(resolve,5*(1+round)))
  }
 }
 throw Error('Concurrent update, please retry')
}

// Bound the complete read (headers, redirects and stream), not just fetch().
// Only use this with side-effect-free reads; D1 commits are never raced.
export async function timedRead(ms,operation){
 if(ms<=0)throw Error('Resource budget exhausted')
 const controller=new AbortController()
 let handle
 const limit=new Promise((_,reject)=>{
  handle=setTimeout(()=>{
   const e=new DOMException('Read deadline','TimeoutError')
   reject(e);controller.abort(e)
  },ms)
 })
 try{return await Promise.race([operation(controller.signal),limit])}
 finally{clearTimeout(handle)}
}
