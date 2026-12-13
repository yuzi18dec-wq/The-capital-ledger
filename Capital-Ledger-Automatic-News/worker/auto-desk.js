
// Independent source-only research engine. No AI calls.
import {
  read, readJSON, archiveRead, publish,
  valid, equivalent, meta, withinRetention
} from './core.js';

const PRIMARY = [
  'nseindia.com', 'nseindia.in', 'bseindia.com',
  'sebi.gov.in', 'rbi.org.in', 'federalreserve.gov',
  'pib.gov.in', 'mospi.gov.in', 'sec.gov',
  'treasury.gov', 'bls.gov', 'bea.gov',
  'nsdl.co.in', 'icra.in', 'careratings.com',
  'crisilratings.com', 'indiaratings.co.in',
  'cci.gov.in', 'ibbi.gov.in', 'nclt.gov.in',
  'mca.gov.in', 'dgft.gov.in', 'finmin.gov.in',
  'adanienterprises.com', 'adani.com', 'ecb.europa.eu'
];

const NEWS = [
  'livemint.com', 'economictimes.indiatimes.com',
  'business-standard.com', 'reuters.com',
  'apnews.com', 'moneycontrol.com',
  'cnbctv18.com', 'ndtvprofit.com',
  'thehindubusinessline.com', 'financialexpress.com',
  'ft.com', 'bloomberg.com', 'cnbc.com'
];

const FEEDS = [
  ['SEBI', 'https://www.sebi.gov.in/sebirss.xml'],
  ['RBI press releases', 'https://rbi.org.in/pressreleases_rss.xml'],
  ['RBI notifications', 'https://rbi.org.in/notifications_rss.xml'],
  ['Federal Reserve', 'https://www.federalreserve.gov/feeds/press_all.xml']
];

const QUERIES = [
  'India NSE BSE corporate announcements material acquisition order capex funding earnings credit rating',
  'India IPO SEBI DRHP RHP observations offer allotment listing',
  'India RBI SEBI cabinet trade fiscal policy regulation government',
  'India companies corporate earnings debt refinancing ratings governance exchange filings',
  'Global Federal Reserve ECB US Treasury trade policy sanctions central bank economic releases',
  'India financial regulation SEBI RBI NSE BSE prominent corporate announcement'
];

const clean = x => String(x ?? '')
  .replace(/<!\[CDATA\[|\]\]>/g, '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp);/g, m => ({
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&nbsp;': ' '
  })[m])
  .replace(/\s+/g, ' ')
  .trim();

const norm = x => clean(x)
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

function domain(s, ds) {
  try {
    const h = new URL(s).hostname;
    return ds.find(d => h === d || h.endsWith('.' + d)) || '';
  } catch {
    return '';
  }
}

function url(s) {
  try {
    let u = new URL(s);
    if (
      u.protocol !== 'https:' ||
      u.username || u.password || u.port ||
      !domain(s, [...PRIMARY, ...NEWS])
    ) return '';

    u.hash = '';

    for (let k of [...u.searchParams.keys()]) {
      if (/^utm_|^fbclid$/i.test(k)) u.searchParams.delete(k);
    }
    return u.href;
  } catch {
    return '';
  }
}

const ist = t =>
  new Date(t + 19800000).toISOString().slice(0, 10);

const dateTag = d =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });

function pubTime(s) {
  s = clean(s);
  if (!s) return NaN;
  return Date.parse(s);
}

const recent = (t, now) =>
  Number.isFinite(t) &&
  t <= now + 300000 &&
  t >= now - 48 * 3600000;

function xml(s, k) {
  return clean(
    s.match(
      new RegExp(
        '<' + k + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + k + '>',
        'i'
      )
    )?.[1] || ''
  );
}

export function feedItems(raw, label, now) {
  return [...raw.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
    .slice(0, 30)
    .map(m => {
      let b = m[1];
      let t = pubTime(xml(b, 'pubDate') || xml(b, 'dc:date'));

      return {
        title: xml(b, 'title'),
        url: url(xml(b, 'link')),
        time: t,
        label,
        feed: true
      };
    })
    .filter(a =>
      a.title && a.url &&
      domain(a.url, PRIMARY) &&
      recent(a.time, now)
    );
}

const words = x => new Set(
  norm(x).split(' ').filter(w =>
    w.length > 2 &&
    ![
      'the', 'and', 'for', 'from', 'with', 'india',
      'limited', 'ltd', 'crore', 'update',
      'company', 'announces', 'announced'
    ].includes(w)
  )
);

function similarity(a, b) {
  let x = words(a), y = words(b);
  let n = [...x].filter(w => y.has(w)).length;
  return n / Math.max(x.size, y.size, 1);
}

const nums = x =>
  (String(x).match(/\d[\d,]*(?:\.\d+)?/g) || [])
    .map(s => s.replace(/,/g, ''))
    .sort()
    .join(',');

export function duplicate(s, rows) {
  return rows.some(o =>
    Array.isArray(o) &&
    o.length === 7 &&
    (
      equivalent(o, s) ||
      (url(o[6]) && url(o[6]) === url(s[6])) ||
      norm(o[2]) === norm(s[2]) ||
      (
        similarity(o[2], s[2]) >= .72 &&
        nums(o[2]) === nums(s[2])
      )
    )
  );
}

const RULES = [
  [
    'IPO', 'Filed · DRHP',
    /\b(?:files?|filed|submits?|submitted)\b.{0,70}\b(?:drhp|draft red herring prospectus|udrhp)\b/i,
    'The filing starts the regulatory review; fundraising is not assured. Monitor observations, mix of fresh issue and OFS, proceeds and final valuation.'
  ],
  [
    'IPO', 'Observations issued',
    /\b(?:sebi|regulator)\b.{0,90}\b(?:issues?|issued|receives?|receives|observation|observations)\b.{0,60}\b(?:ipo|observations?)\b|\bipo\b.{0,40}\bobservations issued\b/i,
    'Observations can advance the process but are not investment endorsement. Monitor the RHP and final price band.'
  ],
  [
    'IPO', 'Upcoming',
    /\bipo\b.{0,85}\b(?:price band|offer price)\b.{0,60}\b(?:fixed|set|announced|at|₹|rs)\b/i,
    'Final offer terms matter for dilution and valuation; compare earnings, fresh issue and OFS before assessing pricing.'
  ],
  [
    'IPO', 'Closed/Allotment',
    /\bipo\b.{0,75}\b(?:allotment finalised|allotment finalized|allotted|subscription closes|subscription closed)\b/i,
    'Actual subscription and allocation inform demand, not intrinsic value. Monitor verified listing and offer proceeds.'
  ],
  [
    'IPO', 'Listed',
    /\bipo\b.{0,70}\b(?:lists|listed|listing debut|debuts)\b/i,
    'Listing prices affect near-term valuation and liquidity; monitor subsequent cash generation and trading rather than assuming listing gains persist.'
  ],
  [
    'Companies', 'Debt desk · credit rating',
    /\b(?:downgrades?|downgraded|upgrades?|upgraded)\b.{0,80}\b(?:rating|credit|debt)\b|\b(?:credit rating|rating)\b.{0,80}\b(?:upgraded|downgraded|withdrawn)\b/i,
    'A rating change may affect borrowing costs and refinancing access. Monitor maturity schedules, cash generation and covenant headroom.'
  ],
  [
    'Companies', 'Capital raising',
    /\b(?:raises?|raised|approves?|approved|issues?|issued|allots?|allotted)\b.{0,90}\b(?:qip|rights issue|preferential issue|warrants|debentures|bonds|ncds?)\b/i,
    'New funding can improve liquidity but may increase leverage or dilute shareholders. Monitor final terms, use of proceeds and returns on capital.'
  ],
  [
    'Companies', 'Corporate action · acquisition',
    /\b(?:acquires?|acquired|approves? acquisition|approved acquisition|signs? (?:an? )?(?:agreement|deal) to acquire|merger approved|approves? merger)\b/i,
    'A transaction could change earnings, leverage and capital allocation. Monitor consideration, conditions, funding and integration costs.'
  ],
  [
    'Companies', 'Expansion · capex',
    /\b(?:approves?|approved|commissions?|commissioned|inaugurates?|inaugurated)\b.{0,80}\b(?:plant|capacity|capex|capital expenditure|expansion|manufacturing facility)\b/i,
    'Added capacity may support revenue but can raise capital intensity and execution risk. Monitor commissioning, utilisation, funding and incremental returns.'
  ],
  [
    'Companies', 'Corporate action · order win',
    /\b(?:wins?|won|secures?|secured|receives?|received|awarded)\b.{0,75}\b(?:order|contract)\b/i,
    'A confirmed order may improve revenue visibility, subject to execution. Monitor contract size, margins, milestones and working capital.'
  ],
  [
    'Companies', 'Filings & governance',
    /\b(?:auditor resigns|auditor resignation|resignation of (?:the )?(?:statutory )?auditor|fraud investigation|insolvency admitted|promoter pledge)\b/i,
    'Governance or solvency developments may raise risk premia and financing uncertainty. Monitor the official disclosure and any follow-up.'
  ],
  [
    'Economy', 'Regulation',
    /\b(?:sebi|rbi|reserve bank|cabinet|government|dgft)\b.{0,90}\b(?:notifies|notified|issues? (?:final|new|revised) (?:rules|regulations|directions|framework)|approves?|amends?|amended|imposes?|imposed|cuts?|raises?)\b/i,
    'A policy or rule change may affect compliance costs, financing or sector cash flows. Monitor effective dates and the published implementation terms.'
  ],
  [
    'Global', 'Monetary policy',
    /\b(?:federal reserve|fomc|ecb|central bank)\b.{0,100}\b(?:cuts?|raises?|lowers?|maintains?|holds?|increases?|reduces?|leaves? unchanged|issues? (?:fomc )?statement)\b/i,
    'Monetary policy may affect discount rates, dollar funding and capital flows. Monitor official rate settings and subsequent policy guidance.'
  ],
  [
    'Global', 'Global Politics',
    /\b(?:imposes?|imposed|lifts?|lifted|signs?|signed|approves?|approved)\b.{0,80}\b(?:sanctions|tariffs|trade agreement|trade deal|export restrictions)\b/i,
    'Trade or sanctions changes may affect input costs, export demand and supply chains. Monitor effective dates and affected products or counterparties.'
  ],
  [
    'Economy', 'Economy data',
    /\b(?:consumer price index|inflation|gross domestic product|gdp|unemployment rate|employment situation)\b.{0,90}\b(?:rises?|falls?|rose|fell|increases?|decreases?|released|at |%|percent)\b/i,
    'The release may change expectations for demand and interest rates. Monitor the official reporting period, revisions and next policy decision.'
  ]
];

export function classify(title, host) {
  if (
    !title || title.length < 22 || title.length > 240 ||
    /\b(?:may|could|might|likely|rumour|rumor|sources say|mulls|expected to|preview|opinion|explainer|what to expect|watch today|top stocks|stocks to buy|gmp|recap|last year|earlier|reportedly|in talks|proposal|proposed|draft consultation)\b/i.test(title)
  ) return null;

  for (let r of RULES) {
    if (r[2].test(title)) {
      if (
        r[0] === 'Economy' &&
        /^(federalreserve\.gov|ecb\.europa\.eu|bls\.gov|bea\.gov|treasury\.gov)$/.test(host)
      ) return ['Global', r[1], r[2], r[3]];

      if (
        r[0] === 'Companies' &&
        /^(sebi\.gov\.in|rbi\.org\.in|federalreserve\.gov|ecb\.europa\.eu)$/.test(host)
      ) continue;

      return r;
    }
  }
  return null;
}

async function limitedText(r, limit = 400000) {
  if (!r.body) return '';

  const rd = r.body.getReader();
  const dec = new TextDecoder();

  let size = 0, out = '';

  try {
    while (size < limit) {
      const { done, value } = await rd.read();
      if (done) break;
      size += value.length;
      out += dec.decode(value, { stream: true });
    }
    return out + dec.decode();
  } finally {
    try { await rd.cancel(); } catch {}
  }
}

async function fetchSafe(u) {
  for (let n = 0; n <= 2; n++) {
    if (!url(u)) throw Error('disallowed source');

    let r = await fetch(u, {
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: {
        Accept: 'text/html, application/rss+xml, application/xml, text/xml, */*'
      }
    });

    if (r.status >= 300 && r.status < 400) {
      let next = r.headers.get('location');

      if (!next) throw Error('redirect missing target');

      try { await r.body?.cancel(); } catch {}

      u = new URL(next, u).href;
      continue;
    }

    if (!r.ok) throw Error('HTTP ' + r.status);

    return { response: r, url: url(u) };
  }

  throw Error('too many redirects');
}

function attributes(tag) {
  let a = {};

  for (
    let m of tag.matchAll(
      /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g
    )
  ) {
    a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
  }

  return a;
}

export function articleInfo(html) {
  let title = '', dates = [];

  for (let m of html.matchAll(/<meta\b[^>]*>/gi)) {
    let a = attributes(m[0]);
    let k = (a.property || a.name || a.itemprop || '').toLowerCase();

    if (k === 'og:title' || k === 'twitter:title') {
      if (!title) title = clean(a.content);
    }

    if ([
      'article:published_time', 'datepublished',
      'pubdate', 'publish-date', 'publication_date',
      'parsely-pub-date', 'dc.date.issued'
    ].includes(k)) {
      dates.push(pubTime(a.content));
    }
  }

  for (let m of html.matchAll(/"datePublished"\s*:\s*"([^"]+)"/gi)) {
    dates.push(pubTime(m[1]));
  }

  if (!title) {
    title = clean(
      html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ||
      html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    );
  }

  let good = dates.filter(Number.isFinite);

  return {
    title,
    time:
      good.length &&
      Math.max(...good) - Math.min(...good) <= 86400000
        ? Math.min(...good)
        : NaN
  };
}

async function search(env, now) {
  let q = QUERIES[Math.floor(now / 3600000) % QUERIES.length];

  let r = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.TAVILY_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      query: q,
      topic: 'news',
      time_range: 'day',
      search_depth: 'basic',
      max_results: 10,
      include_domains: [...PRIMARY, ...NEWS],
      include_answer: false,
      include_raw_content: false
    }),
    signal: AbortSignal.timeout(18000)
  });

  if (!r.ok) throw Error('Tavily HTTP ' + r.status);

  let data = await r.json();

  return (data.results || [])
    .slice(0, 10)
    .map(x => ({
      url: url(x.url),
      title: clean(x.title),
      label: domain(x.url, [...PRIMARY, ...NEWS]),
      feed: false
    }))
    .filter(x => x.url && x.title);
}

function identity(rule, title, date) {
  let t = norm(title), h = 2166136261;

  for (let c of t) {
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  }

  return norm(rule[1]).replace(/ /g, '-') +
    '-' + (h >>> 0).toString(36) +
    '-' + date;
}


export function corroborates(a, b) {
  const h1 = domain(a.url, NEWS);
  const h2 = domain(b.url, NEWS);

  if (!h1 || !h2 || h1 === h2 ||
      Math.abs(a.time - b.time) > 86400000) return false;

  if (norm(a.title) === norm(b.title) ||
      a.wire || b.wire) return false;

  const r1 = classify(a.title, h1);
  const r2 = classify(b.title, h2);

  return !!r1 && !!r2 &&
    r1[0] === r2[0] &&
    r1[1] === r2[1] &&
    similarity(a.title, b.title) >= .65 &&
    nums(a.title) === nums(b.title);
}

export function story(a, now, confirm = null) {
  const primary = domain(a.url, PRIMARY);
  const host = primary || domain(a.url, NEWS);

  if (!host || !recent(a.time, now)) return null;

  if (!primary &&
      (!confirm || !corroborates(a, confirm))) return null;

  const rule = classify(a.title, host);

  if (!rule || (!primary && rule[0] === 'IPO')) return null;

  const d = ist(a.time);

  const title = a.title
    .replace(/\s+[|–-]\s+(?:SEBI|RBI|Federal Reserve Board)$/i, '')
    .trim();

  const label = primary
    ? 'Primary source'
    : 'Secondary source';

  const summary = primary
    ? 'Summary: ' + a.label +
      ' published this notice on ' + dateTag(d) +
      ': ' + title + '.'
    : 'Summary: ' + host +
      ' reported on ' + dateTag(d) +
      ': ' + title +
      '. The underlying primary disclosure was not verified.';

  const impact = 'Market impact: ' + rule[3] +
    (primary
      ? ''
      : ' Report corroborated at ' + confirm.url +
        '. Primary confirmation remains pending.') +
    ' This is a rule-based watchpoint, not an issuer-specific forecast.';

  const s = [
    rule[0],
    rule[1] + ' · ' + dateTag(d) +
      ' · ' + label +
      ' | event=' + identity(rule, title, d),
    title,
    summary,
    impact,
    label + ' · ' + a.label + ' · ' + dateTag(d),
    a.url
  ];

  return valid(s) && withinRetention(s) ? s : null;
}

async function writeStatus(env, status) {
  await env.BUCKET.put(
    'independent-research-status.json',
    JSON.stringify(status)
  );

  return status;
}

export async function runAuto(env, ctx, now = Date.now()) {
  let status = {
    at: new Date(now).toISOString(),
    state: 'checking',
    mode: 'Source-only (no AI)',
    newStories: 0,
    sources: [],
    errors: []
  };

  if (env.AUTO_PUBLISH !== 'true') {
    return writeStatus(env, {
      ...status,
      state: 'Setup required: enable AUTO_PUBLISH'
    });
  }

  try {
    let slot = String(Math.floor(now / 3600000));

    let claim = await env.DB.prepare(
      "INSERT INTO ledger_documents(key,value) VALUES ('auto-hour-slot',?) " +
      "ON CONFLICT(key) DO UPDATE SET value=excluded.value " +
      "WHERE CAST(ledger_documents.value AS INTEGER)<CAST(excluded.value AS INTEGER)"
    ).bind(slot).run();

    if (!claim.meta?.changes) {
      return {
        state: 'Already checked this hour',
        newStories: 0
      };
    }

    let old = [
      ...((await read(env))?.stories || []),
      ...((await archiveRead(env)).stories || []),
      ...await readJSON(env, 'expired-event-index-v1.json', [])
    ];

    let jobs = FEEDS.map(([label, u]) => ({
      label,
      work: async () => {
        let { response } = await fetchSafe(u);
        let body = await limitedText(response);

        if (!/<(?:rss|rdf:RDF)\b/i.test(body)) {
          throw Error('not RSS');
        }

        return feedItems(body, label, now);
      }
    }));

    if (env.TAVILY_API_KEY) {
      jobs.push({
        label: 'Tavily',
        work: () => search(env, now)
      });
    } else {
      status.errors.push(
        'Tavily secret missing; official feeds only'
      );
    }

    let results = await Promise.allSettled(
      jobs.map(j => j.work())
    );

    let found = [];

    for (let i = 0; i < results.length; i++) {
      let r = results[i];
      let name = jobs[i].label;

      if (r.status === 'fulfilled') {
        status.sources.push({
          name,
          count: r.value.length
        });

        found.push(...r.value);
      } else {
        status.errors.push(name + ' unavailable');
      }
    }

    
let used = new Set();

let candidates = found.filter(a => {
  const host = domain(a.url, [...PRIMARY, ...NEWS]);

  if (
    !host ||
    !classify(a.title, host) ||
    used.has(a.url) ||
    old.some(s =>
      url(s[6]) === a.url ||
      norm(s[2]) === norm(a.title)
    )
  ) return false;

  used.add(a.url);
  return true;
}).sort((a, b) =>
  Number(!!domain(b.url, PRIMARY)) -
  Number(!!domain(a.url, PRIMARY))
).slice(0, 10);

status.primaryCandidates = candidates.filter(
  a => domain(a.url, PRIMARY)
).length;

status.secondaryLeads = found.filter(
  a => domain(a.url, NEWS)
).length;

let verified = await Promise.allSettled(
  candidates.map(async a => {
    const { response, url: finalURL } =
      await fetchSafe(a.url);

    const host = domain(finalURL, [...PRIMARY, ...NEWS]);

    if (!host) {
      await response.body?.cancel();
      return null;
    }

    if (a.feed && domain(finalURL, PRIMARY)) {
      await response.body?.cancel();
      return { ...a, url: finalURL };
    }

    if (!/html/i.test(
      response.headers.get('content-type') || ''
    )) {
      await response.body?.cancel();
      return null;
    }

    const html = await limitedText(response);
    const info = articleInfo(html);

    if (
      !recent(info.time, now) ||
      similarity(a.title, info.title) < .55
    ) return null;

    const wire = [...html.matchAll(/<meta\b[^>]*>/gi)]
      .some(m => {
        const x = attributes(m[0]);

        return /author|byline/i.test(
          x.name || x.property || ''
        ) &&
        /\b(reuters|associated press|pti|afp|bloomberg|press trust of india)\b/i
          .test(x.content || '');
      });

    return {
      ...a,
      ...info,
      url: finalURL,
      label: host,
      wire
    };
  })
);

let items = [];

for (let r of verified) {
  if (r.status === 'rejected') {
    status.errors.push('Source document unavailable');
  } else if (r.value) {
    items.push(r.value);
  }
}

let safe = [];

// Publish primary-source stories first.
for (let a of items.filter(x => domain(x.url, PRIMARY))) {
  const s = story(a, now);

  if (s && !duplicate(s, [...old, ...safe])) {
    safe.push(s);
  }
}

// Corroborate secondary reporting.
const secondaries = items.filter(
  x => domain(x.url, NEWS)
);

for (let a of secondaries) {
  const matchesPrimary = items.some(b =>
    domain(b.url, PRIMARY) &&
    similarity(a.title, b.title) >= .60
  );

  if (
    matchesPrimary ||
    [...old, ...safe].some(s =>
      similarity(s[2], a.title) >= .65 &&
      nums(s[2]) === nums(a.title)
    )
  ) continue;

  const confirm = secondaries.find(
    b => corroborates(a, b)
  );

  if (!confirm) continue;

  const s = story(a, now, confirm);

  if (s && !duplicate(s, [...old, ...safe])) {
    safe.push(s);
  }
}

status.secondaryAccepted = safe.filter(
  s => s[5].startsWith('Secondary source')
).length;


    let safe = [];

    for (let r of verified) {
      if (r.status === 'rejected') {
        status.errors.push('Primary document unavailable');
        continue;
      }

      if (!r.value) continue;

      let s = story(r.value, now);

      if (s && !duplicate(s, [...old, ...safe])) {
        safe.push(s);
      }
    }

    if (!safe.length) {
      return writeStatus(env, {
        ...status,
        state: status.errors.length
          ? 'No verified new material events; some sources unavailable'
          : 'No verified new material events'
      });
    }

    let latest = (await read(env))?.stories || [];
    let history = (await archiveRead(env)).stories || [];
    let gone = await readJSON(env, 'expired-event-index-v1.json', []);

    let fresh = safe.filter(
      s => !duplicate(s, [...latest, ...history, ...gone])
    );

    if (!fresh.length) {
      return writeStatus(env, {
        ...status,
        state: 'No new events after final duplicate check'
      });
    }

    let p = await publish(
      env,
      [
        ...fresh,
        ...latest.filter(s => withinRetention(s))
      ].slice(0, 100),
      ctx
    );

    let check = (await read(env))?.stories || [];
    let archive = (await archiveRead(env)).stories || [];

    if (!fresh.every(s =>
      check.some(o => equivalent(o, s)) &&
      archive.some(o => equivalent(o, s))
    )) {
      throw Error('Persisted edition/archive verification failed');
    }

    return writeStatus(env, {
      ...status,
      state: 'Published and read back',
      newStories: p.newEvents ?? fresh.length,
      telegram: p.telegram
    });

  } catch (e) {
    console.error(
      'Source-only research pipeline failed:',
      e?.name || 'Error'
    );

    return writeStatus(env, {
      ...status,
      state: 'Research failed; no success claimed',
      errors: [
        ...status.errors,
        'Storage/publication or readback failed; inspect private Worker logs'
      ]
    });
  }
}
