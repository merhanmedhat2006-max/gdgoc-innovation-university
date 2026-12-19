import {teamKeys,manageKey} from '../lib/team-keys.js'
import {teamProviders} from '../lib/cloud.js'
import {workflow,readRows} from '../lib/reviews.js'
import {board,ai,fail} from '../lib/crm.js'
const env=process.env
async function sb(path,{method='GET',body,token,db=false,headers={},table="relay_members"}={}){
 const key=env.SUPABASE_ANON_KEY
 const r=await fetch(env.SUPABASE_URL+(db?'/rest/v1/'+table:'/auth/v1/')+path,{method,headers:{apikey:key,Authorization:'Bearer '+(token||key),'Content-Type':'application/json',...headers},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(12000)})
 if(!r.ok&&path==='user'&&method==='PUT'&&r.status!==401){
 const code=(await r.json().catch(()=>({}))).error_code
 fail(code==='same_password'?'كلمة المرور دي مستخدمة بالفعل':code==='reauthentication_needed'?'سجلي دخول جديد قبل تغيير كلمة المرور':r.status===429?'محاولات كتير، استني دقيقة':'تعذر الحفظ. اختاري كلمة مرور قوية ومختلفة',400)
 }
 if(!r.ok)fail(r.status===429?'محاولات كتير، جربي بعد شوية':db?'راجعي إعداد قاعدة البيانات':token?'سجلي الدخول تاني':'راجعي بيانات الحساب أو حالة الطلب مع الإدارة',token?401:400)
 return r.status===204||r.status===201&&!headers.Prefer?.includes('return=representation')?{}:r.json()
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 try{
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')||req.headers['x-relay']!=='1'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))fail('طلب غير مسموح',403)
 const b=req.body,a=b.action
 const cookie=(token,ttl)=>res.setHeader('Set-Cookie','relay='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+ttl+(env.VERCEL||req.headers['x-forwarded-proto']==='https'?'; Secure':''))
 if(a==='logout'){cookie('',0);return res.json({})}
 if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY||!env.ADMIN_EMAIL)fail('إعدادات تسجيل الدخول ناقصة. راجعي ملف التشغيل',503)
 if(a==='signup'||a==='registrationReady'){
 const settings=await sb('settings')
 if(settings.mailer_autoconfirm!==true)fail('التسجيل متوقف مؤقتًا لحين إيقاف تأكيد البريد. لو قدمت قبل كده طلبك محفوظ.',503)
 if(a==='registrationReady')return res.json({})
 }
 if(['signup','login'].includes(a)){
 const email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'')
 if(a==='signup'&&password.length<10)fail('كلمة المرور ١٠ حروف أو أكتر')
 const result=await sb(a==='signup'?'signup':'token?grant_type=password',{method:'POST',body:{email,password,...(a==='signup'?{data:{name:String(b.name||'').trim().slice(0,60)}}:{})}})
 if(a==='login'){if(!result.access_token)fail('راجعي بيانات الدخول');cookie(result.access_token,result.expires_in)}
 return res.json({})
 }
 const token=req.headers.cookie?.match(/(?:^|;\s*)relay=([^;]+)/)?.[1]
 if(!token)fail('سجلي الدخول',401)
 const user=await sb('user',{token})
 if(!user.email_confirmed_at)fail('راجعي الإدارة لتفعيل الحساب',403)
 const [m]=await sb('?id=eq.'+user.id,{db:true,token})
 if(!m||m.email!==user.email.toLowerCase())fail('راجعي إعداد العضويات',403)
 const admin=m.email===env.ADMIN_EMAIL.trim().toLowerCase()&&user.id===env.ADMIN_USER_ID
 if(a==='password'){
 if(!admin||typeof b.password!=='string'||b.password.length<12||b.password.length>128)fail('اختاري كلمة مرور بين ١٢ و١٢٨ حرف')
 await sb('user',{method:'PUT',token,body:{password:b.password}})
 const check=await sb('token?grant_type=password',{method:'POST',body:{email:user.email,password:b.password}}).catch(()=>null)
 const verified=!!check?.access_token&&check.user?.id===user.id
 if(verified)cookie(check.access_token,check.expires_in)
 return res.json({verified})
 }
 const db=(table,path='',options={})=>sb(path,{db:true,token,table,...options})
 if(a==='me'||a==='aiStatus'){
 const providers=admin||m.status==='approved'?teamProviders(await teamKeys(db).catch(()=>({}))):[]
 const state={providers,tts:providers.includes('gemini'),privateAudio:!!providers.length,ai:!!providers.length}
 if(a==='aiStatus')return res.json(state)
 return res.json({...m,admin,status:admin?'approved':m.status,...state})
 }
 if(a==='saveTeamKey'||a==='removeTeamKey'){
 if(!admin)fail('للإدارة فقط',403)
 return res.json(await manageKey(db,b))
 }
  if(!admin&&m.status!=='approved')fail('الحساب غير معتمد',403)
 if(a==='members'||a==='access'){
 if(!admin)fail('للإدارة فقط',403)
 if(a==='access'){
 if(!/^[a-f0-9-]{36}$/.test(b.id)||b.id===user.id||!['approved','blocked'].includes(b.status))fail('طلب غير صالح')
 const changed=await sb('?id=eq.'+b.id,{db:true,token,method:'PATCH',headers:{Prefer:'return=representation'},body:{status:b.status}})
 if(changed?.[0]?.status!==b.status)fail('تعذر تأكيد تغيير صلاحية العضو',409)
 }
 return res.json((await sb('?order=created_at.desc',{db:true,token})).filter(x=>x.id!==user.id))
 }
 if(a==='board'){
 const [crm,events,assignments,credits]=await Promise.all([board(),db('relay_events','?select=name&order=name'),db('rpc/relay_responsible','',{method:'POST',body:{}}),readRows(db,'relay_activity','?change_id=not.is.null&select=actor,actor_name,at,action,target,subject&order=at.desc,id.desc')])
 const waiting=await db('relay_changes','?status=eq.company_pending&select=result_id,payload,author_name,reviewed_at')
 for(const w of waiting){
 const d=crm.deals.find(x=>x.id===w.result_id)
 if(d){d.pendingCompany=w.payload.companyName;credits.push({target:'deals:'+d.id,action:'create',actor_name:w.author_name,at:w.reviewed_at})}
 }
 return res.json({...crm,events:events.map(e=>e.name),assignments,credits,waiting:waiting.length})
 }
 if(['newEvent','create','edit','archive','done','save','changes','activity','review','assign','syncCompanies'].includes(a))return res.json(await workflow(b,{admin,db}))
 if(['ask','parse','audio','speak','checkKey'].includes(a)){
 const owners=a==='ask'?await db('rpc/relay_responsible','',{method:'POST',body:{}}):[]
 const keys=b.personal||a==='checkKey'?undefined:await teamKeys(db)
 return res.json(await ai(b,m,owners,keys))
 }
 fail('عملية غير متاحة')
 }catch(e){res.status(e.status||502).json({...(e.unavailable?{unavailable:true}:{}),error:e.status?e.message:'تعذر التأكد من النتيجة. حدّثي الصفحة قبل إعادة المحاولة'})}
}
