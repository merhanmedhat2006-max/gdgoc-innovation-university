export const actions={create:'إضافة صفقة',save:'تحديث صفقة',done:'إتمام مهمة',newEvent:'إضافة إيفنت',edit:'تعديل بيانات صفقة',archive:'حذف صفقة'}
export const states={pending:'مستني الموافقة',sending:'جاري التنفيذ',sent:'اتنفّذ',rejected:'مرفوض',check:'محتاج مراجعة',company_pending:'الديل اتضاف · مستني ربط الشركة'}
export function leadWork(d,data){
 const target='deals:'+d.id
 const rows=data.assignments||[]
 const direct=rows.find(a=>a.target===target)
 const linked=new Set([...(d.ids||[]).map(id=>'companies:'+id),...(d.personIds||[]).map(id=>'contacts:'+id)])
 const assigned=direct?[direct]:rows.filter(a=>linked.has(a.target))
 const owners=[...new Map(assigned.map(a=>[a.member,a.name])).values()]
 const history=(data.credits||[]).filter(c=>c.target===target)
 const added=history.find(c=>c.action==='create')?.actor_name
 const last=history.find(c=>['save','done','edit'].includes(c.action))
 return {owners,added,last,history,direct:!!direct}
}
