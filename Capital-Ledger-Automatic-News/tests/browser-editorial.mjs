// Regression: execute the actual serialized copies after name-preserving bundling.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import vm from 'node:vm'
test('bundled editorial works in a browser scope, online and offline',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'ledger-editorial-'))
 try{
  const base=fileURLToPath(new URL('../',import.meta.url))
  const out=join(folder,'pwa.mjs')
  execFileSync(join(base,'node_modules/.bin/esbuild'),[join(base,'worker/pwa.js'),'--bundle','--keep-names','--format=esm','--outfile='+out],{stdio:'pipe'})
  const {decorate,appAsset}=await import(pathToFileURL(out))
  const page=decorate('<html><script>function route11(s){return editorial(s)}</script></body></html>')
  const start=page.indexOf('const editorial='),end=page.indexOf('function route11(',start)
  assert.ok(start>=0&&end>start)
  const snippets=[page.slice(start,end)]
  const response=await appAsset(new Request('https://ledger.test/ledger-sw.js'),{fetch:()=>new Response('')},{},{})
  const sw=await response.text()
  // Evaluate the service-worker's static offline reader payload only, not its network handler.
  const encoded=sw.match(/new Response\(("(?:[^"\\]|\\.)*"),\{headers:/)?.[1]
  assert.ok(encoded)
  const offline=JSON.parse(encoded)
  const from=offline.indexOf('const editorial='),to=offline.indexOf(';(function offline',from)
  assert.ok(from>=0&&to>from)
  snippets.push(offline.slice(from,to))
  for(const code of snippets){
   const run=title=>vm.runInNewContext(code+';editorial('+JSON.stringify(title)+',1)')
   assert.equal(run('Grasim Industries plans to raise up to ₹1,380 crore via NCD issue').main,true)
   assert.equal(run('Acme Ltd — Trading window closure').routine,true)
   assert.equal(run('Bandhan S&P BSE SENSEX ETF (540154) — Declaration of MF NAV as on 26 December 2026').main,false)
   assert.equal(run('How to invest in bonds').public,false)
  }
 }finally{rmSync(folder,{recursive:true,force:true})}
})
