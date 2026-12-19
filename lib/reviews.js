import {contactFields} from '../public/contact.js'
import {fail,createDeal,update,reviseDeal,finishCompany} from './crm.js'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const fields={save:['id','stage','before','note','due'],done:['id','task','taskTitle'],create:['name','event','company','companyName','kind','pipeline','stage','desc','contactName','contactPhone','contactEmail','contactLinkedin'],newEvent:['name']}
fields.archive=['id','version','original','originalEvent']
fields.edit=fields.archive
export function cleanChange(b){
 if(!Object.hasOwn(fields,b.action))fail('نوع طلب غير صالح')
 const payload={action:b.action}
 for(const k of fields[b.action]){
  if(b[k]!=null&&typeof b[k]!=='string')fail('بيانات غير صحيحة')
  payload[k]=String(b[k]??'').trim()
 }
 if(['save','done','archive','edit'].includes(b.action)&&!/^\d+$/.test(payload.id))fail('صفقة غير صحيحة')
 if(['edit','archive'].includes(b.action)){
 if(!payload.original||!payload.originalEvent||!Number.isFinite(Date.parse(payload.version)))fail('حدّثي الصفحة وراجعي بيانات الصفقة')
 if(b.action==='edit'){
 let count=0
 for(const [key,max] of Object.entries({name:160,event:100,kind:32,stage:100,desc:3000})){
 if(!Object.hasOwn(b,key))continue
 const prev='was_'+key
 if(typeof b[key]!=='string'||typeof b[prev]!=='string'||b[key].length>max)fail('راجعي بيانات التعديل')
 const value=b[key].trim()
 if(!value&&!['desc','kind'].includes(key))fail('الاسم والإيفنت والمرحلة مطلوبين')
 if(key==='kind'&&!['','Sponsor','Speaker','Company'].includes(value))fail('نوع غير متاح')
 if(value===b[prev])continue
 payload[key]=value;payload[prev]=b[prev];count++
 }
 if(!count)fail('مفيش تغييرات في الصفقة')
 }
 if(Buffer.byteLength(JSON.stringify(payload))>23500)fail('التعديل طويل جدًا. اختصري التفاصيل.')
 }
 if(b.action==='save'&&(!payload.before||!payload.stage||(!payload.note&&!payload.due)||payload.note.length>4000))fail('راجعي التحديث')
 if(b.action==='done'&&!/^\d+$/.test(payload.task))fail('مهمة غير صحيحة')
 if(['newEvent','create'].includes(b.action)&&(!payload.name||payload.name.length>160))fail('راجعي الاسم')
 if(b.action==='create'&&(payload.companyName.length>160||(payload.company&&(!/^\d+$/.test(payload.company)||payload.companyName))))fail('اختاري شركة واحدة أو اكتبي اسمها')
 if(b.action==='create')Object.assign(payload,contactFields(payload))
 return payload
}
export async function readRows(db,table,query){
 const all=[]
 for(;;){
 const rows=await db(table,query+'&limit=500&offset='+all.length)
 all.push(...rows)
 if(rows.length<500)return all
 }
}
export async function workflow(b,{admin,db}){
 const a=b.action
 const changes=(q='',opts={})=>db('relay_changes',q,opts)
 if(Object.hasOwn(fields,a)){
  if(b.confirmed!==true)fail('أكدي إرسال الطلب الأول',409)
  await changes('',{method:'POST',body:{payload:cleanChange(b)}})
  return {queued:true}
 }
 if(a==='activity'){
 const [requests,events]=await Promise.all([
 readRows(db,'relay_changes','?select=*,relay_members(name,email)&order=created_at.desc,id.desc'),
 admin?readRows(db,'relay_activity','?change_id=is.null&order=at.desc,id.desc'):[]
 ])
 return {requests,events}
 }
 if(a==='changes')return changes('?select=*,relay_members(name,email)&order=created_at.desc&status=in.(pending,check,sending,company_pending)')
 if(!admin)fail('للإدارة فقط',403)
 if(a==='syncCompanies'){
 const candidates=await changes('?select=id&status=eq.company_pending&result_id=not.is.null&order=id.asc')
 const id=(candidates.find(row=>row.id>b.after)||candidates[0])?.id
 if(!id)return {}
 const change=(before,status)=>changes('?id=eq.'+id+'&status=eq.'+before,{method:'PATCH',body:{status},headers:{Prefer:'return=representation'}})
 const [entry]=await change('company_pending','sending')
 if(!entry)return {}
 try{
 const done=await finishCompany(cleanChange(entry.payload),entry.result_id)
 await change('sending',done?'sent':'company_pending')
 return {linked:done,after:id}
 }catch(e){
 await change('sending',e.status===409?'check':'company_pending').catch(()=>{})
 throw e
 }
 }
 if(a==='assign'){
  if(!/^(contacts|companies|deals):[0-9]+$/.test(b.target))fail('جهة غير صالحة')
  if(!b.member)await db('relay_assignments','?target=eq.'+encodeURIComponent(b.target),{method:'DELETE'})
  else{
   if(!uuid.test(b.member))fail('عضو غير صالح')
   await db('relay_assignments','',{method:'POST',body:{target:b.target,member:b.member},headers:{Prefer:'resolution=merge-duplicates,return=minimal'}})
  }
  return {}
 }
 if(a!=='review'||!uuid.test(b.id)||b.confirmed!==true||!['accept','reject','retry'].includes(b.decision))fail('مطلوب تأكيد الإدارة',409)
 const retry=b.decision==='retry',send=b.decision!=='reject',from=retry?'check':'pending'
 const set=(before,status,result)=>changes('?id=eq.'+b.id+'&status=eq.'+before,{method:'PATCH',body:{status,...(result?{result_id:String(result)}:{}),reviewed_at:new Date().toISOString()},headers:{Prefer:'return=representation'}})
 if(send){
 const [pending]=await changes('?select=payload,result_id,reviewed_at&id=eq.'+b.id+'&status=eq.'+from,{method:'GET'})
 if(!pending)fail('الطلب اتراجع قبل كده. حدّثي الصفحة',409)
 if(retry&&(pending.payload.action!=='create'||pending.result_id||!pending.reviewed_at))fail('الطلب غير متاح لإعادة الإرسال',409)
 if(['archive','edit'].includes(pending.payload.action)&&b.confirmDeal!==pending.payload.action+':'+pending.payload.id)fail('أكدي الإجراء على الصفقة المحددة',409)
 }
 const [item]=await set(from,send?'sending':'rejected')
 if(!item)fail('الطلب اتراجع قبل كده. حدّثي الصفحة',409)
 if(!send)return {}
 try{
  const [author]=await db('relay_members','?id=eq.'+item.author)
  if(author?.status!=='approved')fail('العضو صلاحياته اتسحبت',409)
  const p=cleanChange(item.payload)
  let created
  if(p.action==='newEvent'){
   if(p.name.length>100)fail('اسم الإيفنت طويل')
   await db('relay_events','',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:{name:p.name}})
  }else if(p.action==='create')created=await createDeal(p,{retry})
  else if(p.action==='edit'||p.action==='archive')await reviseDeal(p)
  else await update(p,author)
  const [saved]=await set('sending',created?.companyPending?'company_pending':'sent',created?.id)
  if(!saved)fail('تعذر تأكيد حفظ النتيجة. راجعي HubSpot قبل إعادة الإرسال',409)
  return {sent:true,...(created||{})}
 }catch(e){
  await set('sending','check').catch(()=>{})
  throw e
 }
}
