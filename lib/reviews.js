import {fail,createDeal,update} from './crm.js'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const fields={save:['id','stage','before','note','due'],done:['id','task'],create:['name','event','company','kind','pipeline','stage','desc'],newEvent:['name']}
export function cleanChange(b){
 if(!Object.hasOwn(fields,b.action))fail('نوع طلب غير صالح')
 const payload={action:b.action}
 for(const k of fields[b.action]){
  if(b[k]!=null&&typeof b[k]!=='string')fail('بيانات غير صحيحة')
  payload[k]=String(b[k]??'').trim()
 }
 if(['save','done'].includes(b.action)&&!/^\d+$/.test(payload.id))fail('صفقة غير صحيحة')
 if(b.action==='save'&&(!payload.before||!payload.stage||(!payload.note&&!payload.due)||payload.note.length>4000))fail('راجعي التحديث')
 if(b.action==='done'&&!/^\d+$/.test(payload.task))fail('مهمة غير صحيحة')
 if(['newEvent','create'].includes(b.action)&&(!payload.name||payload.name.length>160))fail('راجعي الاسم')
 return payload
}
export async function workflow(b,{admin,db}){
 const a=b.action
 const changes=(q='',opts={})=>db('relay_changes',q,opts)
 if(Object.hasOwn(fields,a)){
  if(b.confirmed!==true)fail('أكدي إرسال الطلب الأول',409)
  await changes('',{method:'POST',body:{payload:cleanChange(b)}})
  return {queued:true}
 }
 if(a==='changes')return changes('?select=*,relay_members(name,email)&order=created_at.desc&status=in.(pending,check,sending)')
 if(!admin)fail('للإدارة فقط',403)
 if(a==='assign'){
  if(!/^(contacts|companies):[0-9]+$/.test(b.target))fail('جهة غير صالحة')
  if(!b.member)await db('relay_assignments','?target=eq.'+encodeURIComponent(b.target),{method:'DELETE'})
  else{
   if(!uuid.test(b.member))fail('عضو غير صالح')
   await db('relay_assignments','',{method:'POST',body:{target:b.target,member:b.member},headers:{Prefer:'resolution=merge-duplicates,return=minimal'}})
  }
  return {}
 }
 if(a!=='review'||!uuid.test(b.id)||b.confirmed!==true||!['accept','reject'].includes(b.decision))fail('مطلوب تأكيد الإدارة',409)
 const send=b.decision==='accept'
 const set=(before,status)=>changes('?id=eq.'+b.id+'&status=eq.'+before,{method:'PATCH',body:{status,reviewed_at:new Date().toISOString()},headers:{Prefer:'return=representation'}})
 const [item]=await set('pending',send?'sending':'rejected')
 if(!item)fail('الطلب اتراجع قبل كده. حدّثي الصفحة',409)
 if(!send)return {}
 try{
  const [author]=await db('relay_members','?id=eq.'+item.author)
  if(author?.status!=='approved')fail('العضو صلاحياته اتسحبت',409)
  const p=cleanChange(item.payload)
  if(p.action==='newEvent'){
   if(p.name.length>100)fail('اسم الإيفنت طويل')
   await db('relay_events','',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:{name:p.name}})
  }else if(p.action==='create')await createDeal(p)
  else await update(p,author)
  await set('sending','sent')
  return {sent:true}
 }catch(e){
  await set('sending','check').catch(()=>{})
  throw e
 }
}
