import {questions} from './core.js'
const steps=['New','Contacted','Proposal Sent','Confirmed','Declined / No Response'].map((label,i)=>({id:String(i),label,closed:i>2}))
const date=n=>new Date(Date.now()+n*3600000).toISOString()
const orgs=['مدار','نواة','أفق','سحابة','بوصلة','جذور','نقطة','جسر'].map((name,i)=>({id:String(i),name}))
const deals=orgs.map(({name,id},i)=>{
 const n=[1,2,0,3,1,0,4,1][i]
 return {id,name,event:i<6?'يوم الابتكار':'ملتقى المطورين',kind:i===4?'Speaker':i===5?'Company':'Sponsor',stage:steps[n].label,stageId:String(n),steps,ids:[id],companies:[name],people:[['سلمى','آدم','نور','مالك','ليلى','يوسف','حسن','منى'][i]],logs:n?[{at:date(i===0?0:-48),text:'تواصل تجريبي مع الفريق',by:'preview'}]:[],tasks:[0,1,4].includes(i)?[{id,at:date([1,-24,0,0,30][i]),title:'متابعة '+name}]:[]}
})
const persons=[],events=[],pipes=[{id:'demo',name:'مسار الفريق',steps}]
const members=[{id:'a',name:'عضو تجريبي',email:'team@example.org',status:'pending'}]
export function preview(action,b){
 const d=deals.find(x=>x.id===b.id)
 switch(action){
 case 'me':return {admin:true,id:'preview',name:'GDGOC',status:'approved',ai:false}
 case 'board':return {orgs,deals,events,pipes,persons}
 case 'newEvent':events.push(b.name);return {name:b.name}
 case 'create':{
 const id=crypto.randomUUID()
 let org=orgs.find(c=>c.id===b.company)
 if(!org&&b.companyName){org={id:crypto.randomUUID(),name:b.companyName};orgs.push(org)}
 let person
 if(b.contactName||b.contactEmail||b.contactPhone||b.contactLinkedin){
 person=persons.find(p=>(b.contactEmail&&p.email===b.contactEmail)||(b.contactPhone&&p.phone===b.contactPhone)||(b.contactLinkedin&&p.linkedin===b.contactLinkedin))
 if(!person){person={id:crypto.randomUUID(),name:b.contactName||b.contactEmail||'بدون اسم',email:b.contactEmail,phone:b.contactPhone,linkedin:b.contactLinkedin};persons.push(person)}
 if(org)org.contacts=[...new Set([...(org.contacts||[]),person.id])]
 }
 deals.unshift({id,name:b.name,event:b.event,kind:b.kind||'أخرى',desc:b.desc,steps,stage:steps.find(s=>s.id===b.stage).label,stageId:b.stage,people:person?[person.name]:[],personIds:person?[person.id]:[],ids:org?[org.id]:[],companies:org?[org.name]:[],logs:[],tasks:[]})
 return {id}
 }
 case 'access':members.find(x=>x.id===b.id).status=b.status
 case 'members':return members
 case 'archive':if(d)deals.splice(deals.indexOf(d),1);return {}
 case 'edit':
 for(const key of ['name','event','kind','desc'])if(Object.hasOwn(b,key))d[key]=b[key]
 if(b.stage){d.stageId=b.stage;d.stage=d.steps.find(s=>s.id===b.stage).label}
 return {}
 case 'done':d.tasks=d.tasks.filter(t=>t.id!==b.task);return {}
 case 'save':
 if(b.note)d.logs.unshift({at:date(0),by:'preview',text:b.note})
 d.stageId=b.stage;d.stage=steps.find(s=>s.id===b.stage).label
 if(b.due)d.tasks.push({id:crypto.randomUUID(),at:b.due,title:'متابعة '+d.name})
 return {}
 case 'ask':return {answer:questions(b.text,deals,'preview')||'جربي «أنا كلمت مين النهارده؟» أو «مين لسه؟». الأسئلة المفتوحة تحتاج ربط Gemini.'}
 }
}

