from playwright.sync_api import sync_playwright
import time, json, pathlib, os
os.chdir(os.environ["QA_DIR"])
now=int(time.time()*1000)
def story(i):
 cat=['Companies','Global','Economy','Markets','IPO','Research'][i%6]
 title=['Acme shares gain after dividend','Federal Reserve holds rates','RBI guidelines for banks','Nifty futures in India','Sample IPO','A study of debt'][i%6]
 return [cat,'Event · 20 Dec 2026 | event=story-'+str(i)+' | published='+str(now-i*600000)+' | rank='+str(80+i%20),title+' '+str(i),'Summary: Test summary of market activity and stock performance.','Market impact: example','Trusted publisher reporting · Business Standard','https://www.business-standard.com/'+str(i)]
rows=[story(i) for i in range(63)]
data={'/api/edition':dict(stories=rows[:12],updatedAt='2026-12-20T11:00:00Z'),'/api/archive':dict(stories=rows),'/api/saved':dict(stories=[rows[-1]]),'/api/preferences':dict(watch=['Acme'],mode='all'),'/api/notifications':dict(items=[],unread=0),'/api/intelligence':dict(companies=[],flows=[],sectors=[]),'/api/market-reports':dict(reports=[])}
# Duplicate archive row with a different event ID and tracking URL.
copy=rows[0].copy()
copy[1]=copy[1].replace('event=story-0','event=old-id')
copy[6]+='?utm_medium=duplicate'
data['/api/archive']['stories']=[*rows,copy]
def route(r):
 key=r.request.url.split('test')[-1].split('?')[0]
 if key=='/':return r.fulfill(path='home.html',content_type='text/html')
 r.fulfill(json=data.get(key,{}))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
 for w in [1366,390]:
  a=b.new_page(viewport=dict(width=w,height=900),has_touch=w==390)
  a.set_default_timeout(2200)
  errors=[];a.on('pageerror',lambda e:errors.append(str(e)))
  a.route('**/*',route);a.goto('https://test/');a.locator('#deskStrip').get_by_text('All news',exact=True).click();a.wait_for_function("document.querySelector('#count')?.innerText.includes('63 stories')")
  def count():return a.inner_text('#count')
  print(w,count(),a.evaluate('document.body.scrollWidth'))
  assert '63 stories' in count() and a.evaluate('document.body.scrollWidth')<=w
  assert a.locator('#deskStrip button').count()==7
  def topic(t):a.locator('#topics').get_by_text(t,exact=True).click()
  def go(t):a.locator('#deskStrip').get_by_text(t,exact=True).click()
  a.click('#show95');assert a.locator('#cards article').count()==63
  topic('Companies');assert '21 stories' in count(),count()
  topic('Markets');assert '21 stories' in count(),count()
  topic('All news');a.select_option('#sort','old');assert a.locator('#cards h3').first.inner_text().endswith('62')
  a.select_option('#sort','priority');assert a.locator('#cards h3').first.inner_text().endswith('19')
  a.click('#filterBtn');a.select_option('#time95','Last 2 hours');assert '12 stories' in count(),count()
  a.select_option('#region95','India');assert '4 stories' in count(),count()
  a.click('#reset95');a.click('#filterBtn');a.click('#density');a.locator('#cards').get_by_text('Read',exact=True).first.click()
  assert a.locator('.expanded>p').first.is_visible()
  a.fill('#q','acme');assert '11 stories' in count()
  go('Watchlist');assert '11 stories' in count()
  go('Saved');assert '1 story' in count()
  go('All news');topic('IPO');a.reload();go('All news');a.wait_for_function("document.querySelector('#count')?.innerText.includes('10 stories')")
  assert '10 stories' in count() and a.locator('#sort').input_value()=='priority' and a.locator('#cards.compact').count()
  a.click('#reset95')
  go('Dashboard')
  a.locator('#tools95 button').first.click()
  assert a.locator('#sourcepanel').is_visible()
  a.evaluate('''() => {
    stories=[...['Acme — Board meeting on 28 December 2099','Other — Trading window closure','Acme issues ₹200 crore in debentures','Acme — Acquisition','Acme — Acquisition (including agreement to acquire)-XBRL','Acme — Quarterly financial results','Elsewhere — Acquisition','Acme Nifty IPO ETF (544092) — NAV as on 21 December 2026'].map((t,i)=>['Companies','Report | event=x'+i+' | tier=1 | published='+Date.now(),t,'Summary: '+t,'Risk: Unknown','NSE','https://www.nseindia.in/'+i])]
    archive=[]
    intelligence.exchange={rows:[{ticker:'ACME',company:'Acme',price:100,change:2,asOf:new Date().toISOString()},{ticker:'ABC',company:'Other',price:99,change:-1,asOf:new Date().toISOString()}]}
    render()
  }''')
  assert '1 story' in count() and 'debentures' in a.inner_text('#cards'),count()
  go('Briefing');assert 'debentures' in a.inner_text('#cards')
  assert 'Acquisition' not in a.inner_text('#cards') and 'Quarterly financial results' not in a.inner_text('#cards')
  go('Watchlist');assert '4 stories' in count(),count()
  assert 'Elsewhere' not in a.inner_text('#cards') and 'Quarterly financial results' in a.inner_text('#cards')
  go('Calendar');assert '2099-12-28' in a.inner_text('#cards')
  a.evaluate("preferences.watch=['Other','Acme','Missing','NSE:IIFL']; intelligence.exchange.rows.push({ticker:'IIFL',company:'IIFL',price:100,change:-0.1,asOf:new Date().toISOString()})")
  go('Movers');assert '+2.00%' in a.inner_text('#cards') and '-1.00%' not in a.inner_text('#cards')
  assert 'debentures' in a.inner_text('#cards')
  assert 'ACME' in a.locator('#cards article').first.inner_text()
  assert 'Watchlist gainers' in a.inner_text('#cards')
  a.get_by_text('Losers',exact=True).click();assert '+2.00%' not in a.inner_text('#cards')
  assert 'IIFL · -0.10%' in a.inner_text('#cards')
  assert all(x in a.inner_text('#cards') for x in ['Watchlist losers','Prices unavailable'])
  assert 'Missing' in a.inner_text('#cards') and 'Your watchlist' in a.inner_text('#cards')
  go('All news');assert '1 story' in count() and 'NAV as on' not in a.inner_text('#cards')
  go('Watchlist');assert 'NAV as on' not in a.inner_text('#cards')
  a.evaluate("preferences.watch=['BSE:544092'];render()")
  assert 'NAV as on' in a.inner_text('#cards') and '1 story' in count()
  assert not errors,errors
  a.route('**/desk-review',lambda r:r.fulfill(path='review.html',content_type='text/html'))
  a.route('**/api/independent/status',lambda r:r.fulfill(status=502,content_type='text/html',body='<!doctype html>'))
  a.goto('https://test/desk-review')
  a.get_by_text('Expected JSON from desk, received HTTP 502',exact=False).wait_for()
  assert not errors,errors
  print('PASS',w,'mocked dashboard, navigation, filters and 502 HTML response')
  a.close()
 # Hold the archive until the edition is visible. Then simulate a failed refresh.
 a=b.new_page()
 a.set_default_timeout(4000)
 pending=[]
 a.route('**/*',route)
 a.route('**/api/archive',lambda r:pending.append(r))
 a.goto('https://test/',wait_until='domcontentloaded')
 a.locator('#deskStrip').get_by_text('All news',exact=True).click()
 a.wait_for_function("document.querySelector('#count').innerText.includes('12 stories')")
 assert pending
 pending.pop().fulfill(json=data['/api/archive'])
 a.wait_for_function("document.querySelector('#count').innerText.includes('63 stories')")
 a.route('**/api/archive',lambda r:r.fulfill(status=503,body='Unavailable'))
 a.locator('#refresh').click()
 a.wait_for_function("document.querySelector('#count').innerText.includes('Archive unavailable')")
 assert '63 stories' in a.inner_text('#count')
 print('PASS delayed archive, immediate edition, cached history during HTTP 503')
 b.close()
