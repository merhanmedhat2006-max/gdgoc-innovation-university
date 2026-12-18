export const today=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo'}).format(date)
export const normalize=s=>String(s||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/[ً-ْ]/g,'').trim()
export function group(d){
 if(d.closed||/confirmed|declined|slots filled|closed|no response|مغلق|مؤكد/i.test(d.stage))return 'closed'
 if(d.logs.length||d.last)return 'contacted'
 if(/^(new|lead|prospect|to contact|not contacted|identified|target|potential|جديد|لم يتم)/i.test(d.stage))return 'new'
 return 'unknown'
}
export function questions(q,deals,user){
 const s=normalize(q), mine=!/الفريق|التيم|كلمنا|اتكلمنا/.test(s)
 const list=deals.filter(d=>d.logs.some(l=>today(new Date(l.at))===today()&&(!mine||l.by===user)))
 const rest=deals.filter(d=>group(d)==='new')
 const due=deals.filter(d=>d.tasks.some(t=>today(new Date(t.at))<=today()))
 const line=(label,rows)=>label+' ('+rows.length+') — '+(rows.map(d=>d.name+' · '+d.event).join('، ')||'مفيش')
 const out=[]
 if(/النهارده|اليوم|كلمت مين|كلمنا مين/.test(s)&&!/متابع/.test(s))out.push(line(mine?'تواصلك المسجّل النهارده':'تواصل الفريق النهارده',list))
 if(/ناقص|لسه|باقي|مكلم/.test(s))out.push(line('لسه ما بدأناش',rest))
 if(/متابع|فولو/.test(s))out.push(line('متابعات مستحقة',due))
 return out.join('\n')
}
export function match(text,deals){
 const q=' '+normalize(text).replace(/[^\p{L}\d]+/gu,' ')+' '
 return deals.filter(d=>[d.name.split(' - ')[0],...d.people,...d.companies,...(d.alias||[])].some(n=>n&&q.includes(' '+normalize(n).replace(/[^\p{L}\d]+/gu,' ').trim()+' ')))
}
export function cairoTime(s){
 if(!s)return null
 const base=Date.parse(s+':00Z')
 if(!Number.isFinite(base))return null
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short'})
 for(const h of [2,3]){
 const t=new Date(base-h*3600000)
 if(fmt.format(t).replace(' ','T')===s)return t.toISOString()
 }
 return null
}
