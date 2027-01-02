import {atomic} from './storage.js';
export const OWNER='independent-owner-v1';
const COOKIE='__Host-ledger_session', TTL=7*86400, REMEMBER=30*86400;
const enc=new TextEncoder();
export async function hash(s){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const random=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
const now=()=>Math.floor(Date.now()/1000);
const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args);
const ready=env=>!!env.DB&&typeof env.OWNER_PASSWORD==='string'&&env.OWNER_PASSWORD.length>=24;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin'};
const cookie=(v,age)=>COOKIE+'='+v+'; Path=/'+(age==null?'':'; Max-Age='+age)+'; Secure; HttpOnly; SameSite=Lax';
const redirect=(path,c)=>new Response(null,{status:303,headers:{...headers,Location:path,...(c?{'Set-Cookie':c}:{})}});
export const deny=(status=403)=>Response.json({error:status===401?'Sign in required':status===503?'Account service unavailable':'Forbidden'},{status,headers});
const page=(title,content,status=200,extra={})=>new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · The Capital Ledger</title><style>:root{color-scheme:light dark}body{font:16px system-ui;max-width:780px;margin:48px auto;padding:0 20px}h1{font-family:Georgia,serif}form{margin:16px 0}input,button{font:inherit;padding:10px;border:1px solid #888;border-radius:7px;margin:5px 0}input{max-width:100%;box-sizing:border-box}label{display:block}button{cursor:pointer}a{color:inherit}section{border:1px solid #8885;border-radius:10px;padding:14px;margin:12px 0}code{overflow-wrap:anywhere;user-select:all}small{opacity:.8}.actions form{display:inline-block;margin:0 6px 0 0}body:has(.remember){--paper:#fff;--ink:#181c20;--muted:#545e67;--line:#d8dce0;--field:#f6f7f9;background:#f3f5f7;color:var(--ink);width:min(100%,460px);margin:0 auto;padding:clamp(36px,10svh,106px) 16px 40px;box-sizing:border-box;letter-spacing:-.015em}
body:has(.remember) h1{font:680 25px system-ui;text-align:center;letter-spacing:-1px;margin:0 auto 26px}
body:has(.remember) h1:before{content:'CL';display:grid;place-items:center;width:64px;height:64px;border-radius:18px;background:linear-gradient(145deg,#108163,#054936);box-shadow:0 6px 15px #07543a24;color:white;font:600 26px Georgia,serif;margin:0 auto 14px}
body:has(.remember) main{background:var(--paper);padding:clamp(20px,6vw,34px);border-radius:26px;box-shadow:0 12px 44px #152d3e0b}
body:has(.remember) h2{font:700 28px system-ui;letter-spacing:-1px;margin:0 0 22px}
form:has(.remember){margin:0}
form:has(.remember) label{font:550 14px system-ui;margin-top:14px}
form:has(.remember) input:not([type=checkbox]){width:100%;font:16px system-ui;background:var(--field);border:1px solid var(--line);padding:14px;border-radius:13px;color:var(--ink);margin:7px 0 3px}
form:has(.remember) .remember{display:flex;align-items:center;gap:10px;font-weight:500;min-height:44px;cursor:pointer}
.remember input{width:20px;height:20px;accent-color:#10765a;flex:none}
.remember+small{display:block;margin:0 0 24px 30px;color:var(--muted);opacity:1}
form:has(.remember) button{width:100%;background:#07674d;color:white;min-height:50px;border-radius:25px;border:0;font-weight:600;cursor:pointer}
form:has(.remember) button:hover{background:#07513e}
p[role=alert]{color:#b33337}
input:focus-visible,button:focus-visible{outline:3px solid #258664;outline-offset:3px}
@media(prefers-color-scheme:dark){body:has(.remember){--paper:#1c1e21;--ink:#f3f4f5;--field:#27292e;--muted:#b3bac3;--line:#44474c;background:#101113}p[role=alert]{color:#ff9da2}}
</style></head><body><h1>The Capital Ledger</h1><main><h2>${esc(title)}</h2>${content}</main></body></html>`,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",...extra}});
const loginPage=(msg='',status=200)=>page('Sign in',`${msg?'<p role="alert">'+esc(msg)+'</p>':''}<form method="post" action="/login"><label>Username<br><input name="username" autocomplete="username" required maxlength="64"></label><label>Password<br><input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><label class="remember"><input type="checkbox" name="remember" value="yes">Remember this device for 30 days</label><small>Leave unchecked on a shared device.</small><button>Sign in</button></form>`,status);
function getToken(req){const v=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);return /^[ov]\.[0-9a-f]{64}$/.test(v||'')?v:null}
const tokenHash=(env,t)=>hash('ledger-session-v1:'+t+(t.startsWith('o.')?':'+env.OWNER_PASSWORD:''));
async function same(a,b){const [x,y]=await Promise.all([hash(a),hash(b)]);let diff=0;for(let i=0;i<x.length;i++)diff|=x.charCodeAt(i)^y.charCodeAt(i);return diff===0}
export async function authenticate(req,env){
 if(!ready(env))return null;
 const t=getToken(req);if(!t)return null;
 const key=await tokenHash(env,t);
 const row=await sql(env,'SELECT s.user_id,s.generation,u.username,u.active,u.generation AS current_generation FROM ledger_sessions s LEFT JOIN ledger_users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>?',key,now()).first();
 if(!row)return null;
 if(row.user_id===OWNER&&t.startsWith('o.'))return {id:OWNER,username:'owner',owner:true,key};
 if(t.startsWith('v.')&&row.active===1&&row.generation===row.current_generation)return {id:row.user_id,username:row.username,owner:false,key};
 return null;
}
async function login(req,env){
 if(!ready(env))return deny(503);
 if(req.method==='GET')return await authenticate(req,env)?redirect('/'):loginPage();
 if(req.method!=='POST')return deny();
 if(Number(req.headers.get('content-length')||0)>4096)return deny();
 const ip=req.headers.get('CF-Connecting-IP')||'unknown',t=now(),slot=Math.floor(t/900);
 // Hash network identifiers and store only temporary attempt counters.
 // Multiple IPs still share a global budget to limit distributed guessing.
 for(const [name,limit] of [[ip,10],['global',100]]){
  const k=await hash('login-rate:'+name+':'+slot+':'+env.OWNER_PASSWORD);
  const r=await sql(env,'INSERT INTO ledger_auth_attempts(bucket,attempts,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts',k,(slot+1)*900).first();
  if(r.attempts>limit)return loginPage('Too many attempts. Try again in 15 minutes.',429);
 }
 const f=await req.formData(),name=String(f.get('username')||'').trim().toLowerCase(),password=String(f.get('password')||'');
 if(name.length>64||password.length>256)return loginPage('Invalid username or password.',401);
 let user=null;
 if(name==='owner'){if(await same(password,env.OWNER_PASSWORD))user={id:OWNER,generation:1}}
 else{
  const r=await sql(env,'SELECT id,password_hash,active,generation FROM ledger_users WHERE username=?',name).first();
  const candidate=await hash('viewer-password-v1:'+password);
  if(await same(candidate,r?.password_hash||'0'.repeat(64))&&r?.active===1)user=r;
 }
 if(!user)return loginPage('Invalid username or password.',401);
 const token=(user.id===OWNER?'o.':'v.')+random();
 const remember=f.get('remember')==='yes';
 const old=getToken(req);if(old)await sql(env,'DELETE FROM ledger_sessions WHERE token_hash=?',await tokenHash(env,old)).run();
 await sql(env,'INSERT INTO ledger_sessions(token_hash,user_id,generation,expires) VALUES(?,?,?,?)',await tokenHash(env,token),user.id,user.generation,t+(remember?REMEMBER:TTL)).run();
 await sql(env,'DELETE FROM ledger_sessions WHERE expires<=?',t).run();
 await sql(env,'DELETE FROM ledger_auth_attempts WHERE expires<=?',t).run();
 return redirect('/',cookie(token,remember?REMEMBER:null));
}
const actionForm=(id,action,label)=>`<form method="post" action="/admin"><input type="hidden" name="id" value="${esc(id)}"><button name="action" value="${action}">${label}</button></form>`;
async function admin(req,env){
 if(req.method==='GET'){
  const {results=[]}=await sql(env,'SELECT id,username,active FROM ledger_users ORDER BY username').all();
  return page('Manage access',`<p><a href="/">Back to Ledger</a></p><p>Create an individual viewer account. Share its generated password privately. Suspending a user immediately invalidates their sessions.</p><form method="post" action="/admin"><label>New username (3–64 letters, numbers, dots, hyphens, underscores, or email)<br><input name="username" required maxlength="64"></label><button name="action" value="invite">Create account</button></form><h3>Invited users (${results.length}/50)</h3>${results.map(r=>`<section><strong>${esc(r.username)}</strong> · ${r.active?'Active':'Suspended'}<div class="actions">${actionForm(r.id,r.active?'suspend':'enable',r.active?'Suspend':'Re-enable')}${actionForm(r.id,'reset','Reset password')}${actionForm(r.id,'revoke','Sign out all devices')}</div></section>`).join('')||'<p>No invited users yet.</p>'}`);
 }
 if(req.method!=='POST')return deny();
 const f=await req.formData(),a=String(f.get('action')||''),id=String(f.get('id')||'');
 let username='',password='';
 if(a==='invite'){
  username=String(f.get('username')||'').trim().toLowerCase();
  if(username==='owner'||!/^[a-z0-9][a-z0-9._@+-]{2,63}$/.test(username))return page('Invalid username','<p><a href="/admin">Try another username</a></p>',400);
  password=random();const uid='viewer:'+crypto.randomUUID();
  const result=await sql(env,'INSERT OR IGNORE INTO ledger_users(id,username,password_hash,push_key,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM ledger_users)<50',uid,username,await hash('viewer-password-v1:'+password),await hash(uid),now()).run();
  if(!result.meta?.changes)return page('Account not created','<p>Username already taken or 50-account limit reached.</p><a href="/admin">Back</a>',409);
 }else{
  const r=await sql(env,'SELECT id,username FROM ledger_users WHERE id=?',id).first();if(!r)return deny();
  username=r.username;
  if(a==='reset'){password=random();await sql(env,'UPDATE ledger_users SET password_hash=?,generation=generation+1 WHERE id=?',await hash('viewer-password-v1:'+password),id).run()}
  else if(a==='suspend'||a==='enable')await sql(env,'UPDATE ledger_users SET active=?,generation=generation+1 WHERE id=?',a==='enable'?1:0,id).run();
  else if(a==='revoke')await sql(env,'UPDATE ledger_users SET generation=generation+1 WHERE id=?',id).run();
  else return deny();
  await sql(env,'DELETE FROM ledger_sessions WHERE user_id=?',id).run();
  if(a!=='enable'){
   const user=await hash(id)
   await atomic(env,async tx=>{
    const key='push-subscriptions-v1.json',obj=await tx.BUCKET.get(key)
    if(obj){const list=await obj.json();await tx.BUCKET.put(key,JSON.stringify(list.filter(x=>x.user!==user)))}
   })
  }
 }
 if(password)return page('Account credentials',`<p>Shown once. Share privately; do not post publicly.</p><section><p>Username: <code>${esc(username)}</code></p><p>Password: <code>${esc(password)}</code></p></section><a href="/admin">Done</a>`);
 return redirect('/admin');
}
const viewGet=new Set(['/api/desk-sources','/api/briefing-reads','/','/api/independent/status','/api/edition','/api/archive','/api/intelligence','/api/market-reports','/api/saved','/api/preferences','/api/notifications','/api/push/key','/ledger-sw.js','/ledger-icon.svg','/ledger-icon-192.png','/ledger-icon-512.png','/manifest.webmanifest']);
const viewPost=new Set(['/api/briefing-reads','/api/saved','/api/preferences','/api/notifications/read','/api/push/subscribe','/api/push/unsubscribe','/api/push/test','/api/push/status','/api/push/receipt']);
export async function guard(req,env){
 const u=new URL(req.url);
 if(!ready(env))return {response:deny(503)};
 if(!['GET','HEAD'].includes(req.method)&&req.headers.get('origin')!==u.origin)return {response:deny()};
 try{
  if(u.pathname==='/login')return {response:await login(req,env)};
  const p=await authenticate(req,env);
  if(!p)return {response:((req.method==='GET'||req.method==='HEAD')&&u.pathname==='/')?redirect('/login'):deny(401)};
  if(u.pathname==='/logout'&&req.method==='POST'){await sql(env,'DELETE FROM ledger_sessions WHERE token_hash=?',p.key).run();return {response:redirect('/login',cookie('',0))}}
  if(u.pathname==='/admin')return {response:p.owner?await admin(req,env):deny()};
  if(!p.owner&&!((['GET','HEAD'].includes(req.method)&&viewGet.has(u.pathname))||(req.method==='POST'&&viewPost.has(u.pathname))))return {response:deny()};
  return {principal:p};
 }catch{return {response:deny(503)}}
}
export function accountBar(html,p){
 if(!p.owner)html=html.replaceAll('ledger-saved-','ledger-saved-'+p.id+'-').replaceAll("'ledger-saved'","'ledger-saved-"+p.id+"'").replaceAll("'ledger-theme'","'ledger-theme-"+p.id+"'");
 return html.replace('</body>',`<footer style="padding:16px;text-align:center;border-top:1px solid #8885;font:14px system-ui">Signed in as ${esc(p.username)} · ${p.owner?'<a href="/admin" style="color:inherit">Manage access</a> · ':''}<form style="display:inline" method="post" action="/logout"><button type="submit">Sign out</button></form></footer></body>`);
}
// Automatic research deployment
