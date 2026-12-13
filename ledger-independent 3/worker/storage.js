// D1-backed compatibility layer for the existing document store.
export function withStorage(env){
 if(env.BUCKET)return env; // local test doubles only
 return {...env,BUCKET:{async get(key){const row=await env.DB.prepare('SELECT value FROM ledger_documents WHERE key = ?').bind(key).first();return row?{json:async()=>JSON.parse(row.value)}:null},async put(key,value){await env.DB.prepare('INSERT INTO ledger_documents(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,String(value)).run()}}};
}
