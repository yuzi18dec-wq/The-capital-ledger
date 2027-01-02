import {appAsset,decorate} from './pwa.js';
import {runAuto} from './auto-desk.js';
import {guard,accountBar} from './auth.js';
import {withStorage} from './storage.js';
import core, {flushAlerts,readJSON,read,archiveRead,queryArchive,readIntelligence,readMarketReports,publish,publishIntelligence,publishMarketReports,processTelegram,pruneArticles,equivalent,valid,meta,storyDate,withinRetention,companyValid,flowValid,sectorValid,reportValid} from './core.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const domains=['decrypt.co','investing.com','finshots.in','coindesk.com','bbc.com','bbc.co.uk','aljazeera.com','france24.com','theguardian.com','indiatoday.in','indianexpress.com','bankofengland.co.uk','nseindia.com','nseindia.in','bseindia.com','sebi.gov.in','rbi.org.in','federalreserve.gov','pib.gov.in','mospi.gov.in','sec.gov','treasury.gov','bls.gov','bea.gov','nsdl.co.in','icra.in','careratings.com','crisilratings.com','indiaratings.co.in','cci.gov.in','ibbi.gov.in','nclt.gov.in','mca.gov.in','dgft.gov.in','finmin.gov.in','adanienterprises.com','adani.com','livemint.com','economictimes.indiatimes.com','business-standard.com','reuters.com','apnews.com','moneycontrol.com','cnbctv18.com','ndtvprofit.com','thehindubusinessline.com','financialexpress.com','ft.com','bloomberg.com','cnbc.com','ecb.europa.eu','imf.org','worldbank.org'];
const urlKey=x=>{try{let u=new URL(x);if(u.protocol!=='https:'||u.username||u.password)return '';u.hash='';return u.href}catch{return ''}};
function collectSources(result){
 const seen=new Set();
 for(const o of result.output||[]){
  if(o.type==='web_search_call')for(const s of o.action?.sources||[])if(urlKey(s.url))seen.add(urlKey(s.url));
  if(o.type==='message')for(const c of o.content||[])for(const a of c.annotations||[])if(a.type==='url_citation'&&urlKey(a.url??a.url_citation?.url))seen.add(urlKey(a.url??a.url_citation?.url));
 }
 return seen;
}
function sourceOK(url,seen){let key=urlKey(url);if(!key||!seen.has(key))return false;let host=new URL(key).hostname;return domains.some(d=>host===d||host.endsWith('.'+d))}
function dayIST(t=Date.now()){return new Date(t+19800000).toISOString().slice(0,10)}
export function gate(result,raw,archive,expired,now=Date.now()){
 const seen=collectSources(raw),stories=[],today=dayIST(now),cut=Date.parse(today)-2*86400000;
 for(const s of Array.isArray(result.stories)?result.stories:[]){
  if(!valid(s)||!meta(s).event||!s[3].startsWith('Summary:')||!s[4].startsWith('Market impact:')||!sourceOK(s[6],seen))continue;
  const d=storyDate(s);if(!Number.isFinite(d)||d<cut||d>Date.parse(today))continue;
  if([...archive,...expired,...stories].some(x=>equivalent(x,s)))continue;
  stories.push(s);
 }
 const intel=result.intelligence||{};
 return {stories:stories.slice(0,30),intelligence:{
 companies:(Array.isArray(intel.companies)?intel.companies:[]).filter(c=>companyValid(c)&&sourceOK(c.source.url,seen)),
 flows:(Array.isArray(intel.flows)?intel.flows:[]).filter(f=>flowValid(f)&&sourceOK(f.source.url,seen)),
 sectors:(Array.isArray(intel.sectors)?intel.sectors:[]).filter(s=>sectorValid(s)&&sourceOK(s.source.url,seen))
 },reports:(Array.isArray(result.reports)?result.reports:[]).filter(r=>reportValid(r)&&r.sessionDate===today&&r.sources.every(s=>sourceOK(s.url,seen)))};
}
const compact=s=>[s[0],s[1],s[2]];
async function desk(env,ctx){
 if(env.V10_EXECUTOR==='external')return {disabled:true,state:'External scheduler enabled. Check last run time.'}
 return runAuto(env,ctx);
}
async function applyDraft(env,ctx,draft){
 const old=(await read(env))?.stories||[],arc=await archiveRead(env),expired=await readJSON(env,'expired-event-index-v1.json',[]);
 const fresh=draft.stories.filter(s=>withinRetention(s)&&!arc.stories.some(o=>equivalent(o,s))&&!expired.some(o=>equivalent(o,s)));
 if(fresh.length)await publish(env,[...fresh,...old].slice(0,100),ctx);
 if(Object.values(draft.intelligence).some(a=>a.length))await publishIntelligence(env,draft.intelligence);
 if(draft.reports.length)await publishMarketReports(env,draft.reports);
 return {newStories:fresh.length};
}
export default {
 async fetch(req,env,ctx){
  try{return await handle(req,env,ctx)}
  catch(e){console.error('Request failed',e.name);return json({error:'Service unavailable'},503)}
 },
 async scheduled(event,env,ctx){
  if(env.V10_EXECUTOR==='external')return
  env=withStorage(env)
  // Independent triggers share the existing D1 leases. A failed collection
  // cannot cancel a delivery tick or claim a second search credit.
  const minute=new Date(event.scheduledTime).getUTCMinutes()%5
  if(event.cron&&(minute===1||minute===3)){
   if(env.TELEGRAM_ENABLED==='true'){
    const result=await flushAlerts(env)
    console.log(JSON.stringify({job:'telegram',...result}))
   }
   return
  }
  if(event.cron&&minute===2){await desk({...env,supplemental:true},ctx);return}
  try{await desk(env,ctx)}
  finally{
   if(!event.cron&&env.TELEGRAM_ENABLED==='true'){
    try{await flushAlerts(env)}catch(e){console.error('Telegram delivery pending',e.name)}
   }
   await maintenance(event,env)
  }
 }
}
async function maintenance(event,env){
 if(new Date(event.scheduledTime).getUTCMinutes()!==55)return
 const at=new Date().toISOString()
 try{
  const result=env.TELEGRAM_ENABLED==='true'?await processTelegram(env):await pruneArticles(env)
  await env.BUCKET.put('v10-maintenance.json',JSON.stringify({at,ok:env.TELEGRAM_ENABLED!=='true'||!!result.paired,result}))
 }catch(e){
  await env.BUCKET.put('v10-maintenance.json',JSON.stringify({at,ok:false,type:e.name}))
  throw e
 }
}
async function handle(req,env,ctx){
  env=withStorage(env);
  const asset=await appAsset(req,core,env,ctx);if(asset)return asset;
  const access=await guard(req,env); if(access.response)return access.response;
  const principal=access.principal,u=new URL(req.url);
  if(u.pathname==='/api/desk-sources'&&req.method==='GET'){
   const status=await readJSON(env,'v10-status.json',{})
   const schedule=status?.calendar
   const parts=[schedule?.thisweek,schedule?.BLS,schedule?.BEA].filter(x=>x?.at&&Date.parse(x.at)>Date.now()-48*3600000).sort((a,b)=>a.at.localeCompare(b.at))
   const events=new Map()
   for(const part of parts)for(const e of part.rows){
    if(Date.parse(e.at)<Date.now()-86400000)continue
    events.set([e.at,e.currency,e.title.toLowerCase()].join('|'),{...e,asOf:part.at})
   }
   return json({events:[...events.values()].sort((a,b)=>a.at.localeCompare(b.at)),asOf:parts.at(-1)?.at||null,
    partial:!!schedule?.errors?.length,
    unavailable:Object.entries({thisweek:'Forex Factory',BLS:'US Labor Statistics',BEA:'US Economic Analysis'}).filter(([id])=>schedule?.errors?.some(e=>e.startsWith(id+' '))).map(([,name])=>name),
    reading:(status?.reading||[]).filter(x=>Date.parse(x.at)>Date.now()-7*86400000)})
  }
  if(u.pathname.startsWith('/telegram')&&!principal.owner)return json({error:'Owner only'},403);
  if(u.pathname==='/desk-review'&&req.method==='GET')return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Research review</title><style>body{max-width:850px;margin:32px auto;padding:0 18px;font:16px system-ui;background:#f6f8f7;color:#152b24}button{font:inherit;padding:10px 15px;background:#153e32;color:white;border:0;border-radius:8px;margin:4px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:16px;border:1px solid #ddd;border-radius:10px}a{color:#155d49}</style><a href="/">Back to The Capital Ledger</a><h1>Independent research review</h1><p>Each run checks feeds and publishes trusted updates. Hourly totals include all completed runs.</p><button id="run">Check this hour</button><button id="reload">Refresh status</button><p id="status" role="status"></p><pre id="draft"></pre><script>const status=document.getElementById('status'),draft=document.getElementById('draft');async function responseData(r){
 if(!(r.headers.get('content-type')||'').includes('application/json'))throw Error('Expected JSON from desk, received HTTP '+r.status+'. Check your session and Worker logs.')
 const body=await r.json()
 if(!r.ok)throw Error(body.error||'Request failed')
 return body
}async function load(){try{let r=await fetch('/api/independent/status');const data=await responseData(r);status.textContent='Published this hour '+(data.hourly?.published||0)+' · Pending '+(data.hourly?.remaining||0)+' · '+data.state;draft.textContent=JSON.stringify(data,null,2)}catch(e){status.textContent=e.message;draft.textContent=""}}async function action(path){status.textContent='Working…';try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const d=await responseData(r);await load();if(d.busy||d.disabled)status.textContent=d.state}catch(e){status.textContent=e.message}}document.getElementById('run').onclick=()=>action('/api/independent/research');document.getElementById('reload').onclick=load;load()</script></html>`,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'}});
  if(u.pathname==='/api/independent/status'){
   const data=await readJSON(env,'v10-status.json',{state:'V10 awaiting initial run'})
   const last=await readJSON(env,'v10-last-error.json',null)
   if(last&&(!data.at||last.at>=data.at))data.state='Run failed · showing last recorded totals'
   else if(data.at&&Date.now()-Date.parse(data.at)>660000)data.state='Delayed · showing last recorded totals'
   if(data.hour!==Math.floor(Date.now()/3600000)&&data.hourly){
    data.previousHour=data.hourly
    data.hourly={published:0,remaining:data.hourly.remaining}
   }
   if(principal.owner){data.push=await readJSON(env,'v10-push.json',null);data.lastError=last;data.maintenance=await readJSON(env,'v10-maintenance.json',null)}
   const published=data.hourly?.published||0
   const summary={at:data.at,mode:data.mode,state:data.state,hourly:{published,remaining:data.hourly?.remaining??data.deferredCandidates??0}}
   return json(principal.owner?data:summary)
  }
  if(u.pathname==='/api/independent/draft'&&req.method==='GET')return json(await readJSON(env,'independent-draft.json',{}));
  if(u.pathname==='/api/independent/publish'&&req.method==='POST'){
   const d=await readJSON(env,'independent-draft.json',null);if(!d)return json({error:'No draft'},404);
   return json(await applyDraft(env,ctx,d));
  }
  if(u.pathname==='/api/independent/research'&&req.method==='POST'){try{const result=await desk(env,ctx);if(env.TELEGRAM_ENABLED==='true')ctx.waitUntil(flushAlerts(env).catch(e=>console.error('Telegram delivery pending',e.name)));return json(result)}catch(e){return json({error:'Research failed. Refresh for the last recorded totals.'},502)}}
  const headers=new Headers(req.headers);headers.delete('oai-authenticated-user-id');headers.delete('authorization');headers.set('oai-authenticated-user-id',principal.id);
  const res=await core.fetch(new Request(req,{headers}),env,ctx);
  const out=new Headers(res.headers);out.set('Cache-Control','private, no-store');out.set('X-Content-Type-Options','nosniff');out.set('X-Frame-Options','DENY');
  if (u.pathname === '/' && req.method === 'GET' &&
    res.headers.get('Content-Type')?.includes('text/html')) {

  const page = decorate(accountBar(await res.text(), principal));

  const researchPanel = `<script>
    (() => {
      const published = document.getElementById('status');
      if (!published) return;

      const group = document.createElement('div');
      published.parentNode.insertBefore(group, published);
      group.appendChild(published);

      const check = document.createElement('div');
      check.className = 'caption';
      check.style.marginTop = '4px';
      check.textContent = 'Last research check: Loading...';
      group.appendChild(check);

      async function refreshResearchStatus() {
        try {
          const response = await fetch('/api/independent/status', {
            cache: 'no-store'
          });

          if (!response.ok) throw new Error('Status unavailable');

          const data = await response.json();
          const date = new Date(data.at);

          const time = data.at && Number.isFinite(date.getTime())
            ? date.toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata'
              }) + ' IST'
            : 'Not recorded yet';

          check.textContent = 'Last research check: ' + time +
            ' | Published this hour ' + (data.hourly?.published||0) +
            ' | Pending ' + (data.hourly?.remaining||0) + (data.state ? ' | Latest batch · ' + data.state : '');

        } catch {
          check.textContent = 'Research status unavailable';
        }
      }

      refreshResearchStatus();

      setInterval(() => {
        if (!document.hidden) refreshResearchStatus();
      }, 60000);
    })();
  </script>`;

  return new Response(
    page.replace('</body>', researchPanel + '</body>'),
    {status: res.status, headers: out}
  );
}
  return new Response(res.body,{status:res.status,headers:out});
 }
