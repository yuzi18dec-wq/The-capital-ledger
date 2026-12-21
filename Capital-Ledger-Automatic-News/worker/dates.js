const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
export const indiaDay=t=>new Date(t+19800000).toISOString().slice(0,10)
export const indianAuthority=h=>['rbi.org.in','sebi.gov.in','nseindia.com','nseindia.in','bseindia.com'].includes(h)
export function calendar(raw){
 const s=String(raw??'').trim().replace(/(20\d\d)\s+(?:IST|[+]05:?30)$/i,'$1').replace(/^(?:mon|tue|wed|thu|fri|sat|sun)\w*,?\s+/i,'').replace(/\s+/g,' ')
 const m=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
 const n=s.match(/^(\d{1,2})(?:st|nd|rd|th)?[- .\/]([a-z]+|\d{1,2})[- .\/,]+(\d{4})$/i)
 const p=s.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?[, ]+(\d{4})$/i)
 if(!m&&!n&&!p)return null
 const month=m?.[2]||n?.[2]||p[1]
 const mm=Number(month)||months.indexOf(month.slice(0,3).toLowerCase())+1
 const day=[m?.[1]||n?.[3]||p[3],mm,m?.[3]||n?.[1]||p[2]].map(x=>String(x).padStart(2,'0')).join('-')
 return Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day?day:null
}
export function localStamp(raw){
 const m=String(raw??'').trim().match(/^(.+?)[T ,]+(\d{1,2}):(\d\d)(?::(\d\d))?\s*(AM|PM)?\s*(?:IST)?$/i)
 if(!m)return NaN
 const d=calendar(m[1]);let h=Number(m[2])
 if(!d||h>23||m[5]&&(h<1||h>12))return NaN
 if(m[5])h=h%12+(/pm/i.test(m[5])?12:0)
 return Date.parse(d+'T'+String(h).padStart(2,'0')+':'+m[3]+':'+(m[4]||'00')+'+05:30')
}
export function officialFields(html){
 const text=x=>x.replace(/<[^>]+>|&nbsp;|&#160;/ig,' ').replace(/\s+/g,' ').trim()
 const out=[]
 const main=html.replace(/<!--[^]*?-->/g,' ').replace(/<(script|style|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
 for(const m of main.matchAll(/<(td|span|div|p|time|h2|h3|h4)\b([^>]{0,300})>([^<>]{3,110})<\/\1>/gi)){
  const s=text(m[3])
  if(/updated|modified|effective|event|meeting|expiry/i.test(m[2]+' '+s))continue
  const label=/^(?:release date|date of (?:issue|release|publication)|published(?: on)?|date)\s*[:–-]?\s*/i
  if(/^h[234]$/i.test(m[1])&&calendar(s))out.push(s)
  if(!label.test(s)&&!/(?:publish|release|newsdate|pressdate|issuedate|datevalue|m_date|tdate|news_date|textdate|date_of_issue|date_of_publication|date_of_release)/i.test(m[2]))continue
  out.push(s.replace(label,''))
 }
 const tag=/(?:date of (?:issue|publication|release)|release date|published on|date\s*:)\s*(?:[:–-]\s*)?((?:\d{1,2}[- /]\w+[- /]|[a-z]{3,9} \d{1,2},? )20\d{2}|\d{4}-\d\d-\d\d)(?:[ ,]+(\d\d?:\d\d(?::\d\d)?(?:\s*[AP]M)?(?:\s*IST)?))?/ig
 const flattened=text(main).slice(0,5000)
 for(const m of flattened.matchAll(tag)){
  if(/(?:effective|last updated|modified|meeting|closing|due|auction|event|expiry|maturity|settlement|record|payment|reference|cut.off)\s*$/i.test(flattened.slice(0,m.index)))continue
  if(m.index&&/[a-z]/i.test(flattened[m.index-1]))continue
  out.push(m[1]+(m[2]?' '+m[2]:''))
 }
 return [...new Set(out)]
}
