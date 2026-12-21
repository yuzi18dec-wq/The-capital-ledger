import {DatabaseSync} from 'node:sqlite'
import {feeds} from '../worker/auto-desk.js'
import {withStorage} from '../worker/storage.js'
import {readJSON} from '../worker/core.js'
const rss=body=>'<rss><channel>'+body+'</channel></rss>'
export function setup(){
 const sql=new DatabaseSync(':memory:')
 sql.exec('CREATE TABLE ledger_documents(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE ledger_sessions(token_hash TEXT,user_id TEXT,generation INTEGER,expires INTEGER); CREATE TABLE ledger_users(id TEXT, username TEXT, active INTEGER, generation INTEGER)')
 const count={queries:0,batches:0,calls:0}
 const DB={prepare(q){
  const s=sql.prepare(q)
  return {bind(...p){
   return {exec:()=>s.all(...p),run:()=>{count.queries++;return {meta:s.run(...p)}},first:()=>s.get(...p),all:()=>{count.queries++;return {results:s.all(...p)}}}
 }}},batch(stmts){
  count.batches++;sql.exec('BEGIN')
  try{const r=stmts.map(x=>x.exec());sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}
 }}
 const env=withStorage({DB,AUTO_PUBLISH:'true',OWNER_PASSWORD:crypto.randomUUID(),AUTO_MARKET:'false'})
 const responses=new Map()
 globalThis.fetch=async (u,opt)=>{
  count.calls++
  if(responses.has(u))return responses.get(u)(opt)
  if(feeds.some(x=>x[1]===u))return new Response(rss(''))
  throw Error('Unstubbed request')
 }
 return {sql,count,env,responses,get:k=>readJSON(env,k,null),put:(k,x)=>env.BUCKET.put(k,JSON.stringify(x))}
}
