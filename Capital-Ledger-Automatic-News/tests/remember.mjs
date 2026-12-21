import {test} from 'node:test'
import assert from 'node:assert/strict'
import {guard,hash} from '../worker/auth.js'
import {setup} from './db.mjs'
function fixture(){
 const {env,sql}=setup()
 sql.exec('CREATE TABLE ledger_auth_attempts(bucket TEXT PRIMARY KEY,attempts INTEGER,expires INTEGER); ALTER TABLE ledger_users ADD COLUMN password_hash TEXT')
 const origin='https://example.test'
 const request=async(path,cookie='',body,source=origin)=>(await guard(new Request(origin+path,{method:body?'POST':'GET',headers:{origin:source,cookie},body}),env))
 const sign=async (remember,username='owner')=>{
  const {response}=await request('/login','',new URLSearchParams({username,password:env.OWNER_PASSWORD,remember}))
  assert.equal(response.status,303)
  return response.headers.get('set-cookie')
 }
 return {env,sql,request,sign}
}
test('30-day session works on return, skips sign-in and revokes on logout',async()=>{
 const {sql,request,sign}=fixture()
 const set=await sign('yes'),cookie=set.split(';')[0]
 for(const part of ['Secure','HttpOnly','SameSite=Lax','Max-Age=2592000','Path=/'])assert.ok(set.includes(part))
 assert.ok(Math.abs(sql.prepare('SELECT expires FROM ledger_sessions').get().expires-Date.now()/1000-2592000)<3)
 assert.ok((await request('/',cookie)).principal.owner)
 assert.equal((await request('/login',cookie)).response.headers.get('location'),'/')
 assert.equal((await request('/logout',cookie,'x','https://other.test')).response.status,403)
 assert.match((await request('/logout',cookie,'x')).response.headers.get('set-cookie'),/Max-Age=0/)
 assert.equal((await request('/',cookie)).response.headers.get('location'),'/login')
})
test('unchecked login creates a session cookie and expired sessions are refused',async()=>{
 const {sql,sign,request}=fixture()
 const set=await sign('no')
 assert.doesNotMatch(set,/Max-Age|Expires/i)
 sql.exec('UPDATE ledger_sessions SET expires=0')
 assert.equal((await request('/login',set.split(';')[0])).response.status,200)
})
test('remembered viewer cannot keep access after suspension',async()=>{
 const {env,sql,sign,request}=fixture()
 sql.prepare("INSERT INTO ledger_users VALUES ('v1','reader',1,1,?)").run(await hash('viewer-password-v1:'+env.OWNER_PASSWORD))
 const cookie=(await sign('yes','reader')).split(';')[0]
 assert.equal((await request('/',cookie)).principal.username,'reader')
 sql.exec('UPDATE ledger_users SET active=0')
 assert.equal((await request('/',cookie)).response.headers.get('location'),'/login')
})
