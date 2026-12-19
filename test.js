import {test} from 'node:test'
import assert from 'node:assert/strict'
import {questions,group,cairoTime,match} from './public/core.js'
import handler from './api/team.js'
import {update} from './lib/crm.js'
const d={name:'مدار',people:['نور'],companies:[],stage:'New',event:'A',logs:[],tasks:[]}
test('Cairo DST',()=>{
 assert.equal(cairoTime('2026-12-19T10:00'),'2026-12-19T08:00:00.000Z')
 assert.equal(cairoTime('2026-07-19T10:00'),'2026-07-19T07:00:00.000Z')
})

import {complete,historyOf,routes} from './lib/cloud.js'
import {readKey} from './public/key-format.js'
test('Gemini auth keys survive copy and paste on team and personal paths',()=>{
 const key='AQ.'+'x'.repeat(100)+'-Y_z'
 assert.equal(readKey('gemini','\u200f GEMINI_API_KEY="'+key+'" '),key)
 assert.deepEqual(routes({personal:{gemini:key}}),[['gemini',key]])
 assert.throws(()=>readKey('groq',key),/Groq/)
 assert.throws(()=>readKey('gemini','gsk_'+'x'.repeat(30)),/Groq/)
 assert.throws(()=>readKey('gemini','AQ....masked'),/ناقص/)
 assert.throws(()=>readKey('gemini',key+'\nmore'),/مسافات/)
})
import {ai} from './lib/crm.js'
test('team Gemini first, Groq on quota, both down request personal key, no secrets in prompts',async t=>{
 const orig=global.fetch,env={...process.env}
 const calls=[]
 let status=200,groqStatus=200
 Object.assign(process.env,{GEMINI_PRIVATE_DATA:'enabled',GEMINI_API_KEY:'fake-team-google',GROQ_API_KEY:'fake-team-groq'})
 const parts=[{text:'JSON'}]
 try{
 global.fetch=async(url,options)=>{
 const google=url.includes('googleapis.com')
 calls.push([new URL(url).host,options.headers,options.body])
 const code=google?status:groqStatus
 if(code!==200)return new Response('sensitive upstream error',{status:code})
 if(url.endsWith('transcriptions'))return Response.json({text:'بعت العرض'})
 const content=JSON.stringify({answer:'تمام'})
 return Response.json(google?{candidates:[{content:{parts:[{text:content}]}}]}:{choices:[{message:{content}}]})
 }
 await t.test('healthy Gemini skips Groq',async()=>{
 assert.equal((await complete({action:'ask'},parts)).provider,'gemini')
 assert.equal(calls.length,1)
 })
 await t.test('quota switches automatically',async()=>{
 status=429
 assert.equal((await complete({action:'ask'},parts)).provider,'groq')
 assert.deepEqual(calls.slice(-2).map(x=>x[0]),['generativelanguage.googleapis.com','api.groq.com'])
 assert.equal(calls.at(-1)[1].Authorization,'Bearer fake-team-groq')
 assert.equal(calls.at(-1)[1]['x-goog-api-key'],undefined)
 assert.doesNotMatch(calls.at(-1)[2],/fake-team/)
 })
 await t.test('voice fallback transcribes Egyptian audio',async()=>{
 const output=await ai({action:'audio',mime:'audio/webm',data:'AAAA'},{})
 assert.deepEqual(output,{text:'بعت العرض',provider:'groq'})
 assert.equal(calls.at(-1)[2].get('language'),'ar')
 })
 await t.test('both unavailable give one safe signal',async()=>{
 groqStatus=503
 await assert.rejects(complete({action:'ask'},parts),e=>e.unavailable&&e.status===503&&!e.message.includes('sensitive'))
 })
 await t.test('personal key test only calls selected service with synthetic data',async()=>{
 groqStatus=200
 const n=calls.length,key='gsk_'+'x'.repeat(32)
 assert.deepEqual(await ai({action:'checkKey',personal:{groq:key},text:'private-message'},{}),{provider:'groq'})
 assert.equal(calls.length,n+1)
 assert.equal(calls.at(-1)[1].Authorization,'Bearer '+key)
 assert.doesNotMatch(calls.at(-1)[2],/private-message|gsk_/)
 })
 }finally{global.fetch=orig;for(const k of ['GEMINI_PRIVATE_DATA','GEMINI_API_KEY','GROQ_API_KEY'])if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k]}
})
test('history excludes arbitrary fields and older messages',()=>{
 const items=Array.from({length:15},(_,i)=>({role:'human',text:String(i),apiKey:'hidden'}))
 assert.deepEqual(historyOf(items)[0],{role:'human',text:'7'})
 assert.equal(historyOf(items).length,8)
})
test('ambiguous people remain separate',()=>assert.equal(match('كلمت نور',[d,{...d,event:'B'}]).length,2))
test('no response and slots filled are not new leads',()=>{
 for(const stage of ['Approved - Slots Filled','Declined / No Response','Confirmed'])assert.equal(group({...d,stage}),'closed')
 assert.equal(group(d),'new')
})
test('personal and team reports differ',()=>{
 const ds=[{...d,logs:[{at:new Date(),by:'other'}]}]
 assert.doesNotMatch(questions('أنا كلمت مين النهارده',ds,'me'),/مدار/)
 assert.match(questions('التيم كلم مين النهارده',ds,'me'),/مدار/)
})
Object.assign(process.env,{SUPABASE_URL:'https://test.invalid',SUPABASE_ANON_KEY:'fake',SUPABASE_SERVICE_ROLE_KEY:'fake',ADMIN_EMAIL:'admin@example.org',ADMIN_USER_ID:'123',HUBSPOT_TOKEN:'fake'})
async function request(action,status,token='test',email='u@example.org'){
 const old=global.fetch
 let n=0
 global.fetch=async url=>{
 assert.ok(url.startsWith('https://test.invalid/'))
 return Response.json([{email,app_metadata:{relay_owner:email==='admin@example.org'},email_confirmed_at:'yes',id:'123'},[{email,status,id:'123'}],[]][n++])
 }
 const res={setHeader(){},status(s){this.code=s;return this},code:200,json(x){this.result=x}}
 try{await handler({method:'POST',body:{action},headers:{'content-type':'application/json','x-relay':'1',cookie:'relay='+token}},res);return res.code}finally{global.fetch=old}
}
import {teamKeys,manageKey} from './lib/team-keys.js'
test('only the verified GDG admin can change shared AI keys',async()=>{
 for(const action of ['saveTeamKey','removeTeamKey']){
  assert.equal(await request(action,'approved',''),401)
  for(const status of ['approved','pending','blocked'])assert.equal(await request(action,status),403)
 }
})
test('encrypted team keys work immediately, validate before replacement and never echo',async()=>{
 const master=process.env.RELAY_AI_MASTER,original=global.fetch
 process.env.RELAY_AI_MASTER='ab'.repeat(32)
 const rows=new Map()
 const db=async(table,path,opts)=>{
 assert.equal(table,'relay_ai_keys')
 assert.match(opts.headers['x-relay-proof'],/^[a-f0-9]{64}$/)
 if(opts.method==='POST'){
  rows.set(opts.body.provider,opts.body)
  return [{provider:opts.body.provider}]
 }
 if(opts.method==='DELETE'){rows.delete('gemini');return [{provider:'gemini'}]}
 return [...rows.values()]
 }
 const save={action:'saveTeamKey',provider:'gemini',key:'AQ.'+'x'.repeat(90)}
 const ok=()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify({answer:'ok'})}]}}]})
 try{
 global.fetch=async()=>ok()
 assert.deepEqual(await manageKey(db,save),{provider:'gemini'})
 assert.ok(!JSON.stringify([...rows.values()]).includes(save.key))
 assert.equal((await teamKeys(db)).gemini,save.key)
 global.fetch=async()=>new Response(null,{status:429})
 const replacement={...save,key:save.key+'1'}
 await assert.rejects(manageKey(db,replacement),{status:503})
 assert.equal((await teamKeys(db)).gemini,save.key)
 global.fetch=async()=>ok()
 await manageKey(db,replacement)
 assert.equal((await teamKeys(db)).gemini,replacement.key)
 let used
 global.fetch=async(url,opts)=>{used=opts.headers['x-goog-api-key'];return ok()}
 await complete({action:'ask'},[{text:'test'}],await teamKeys(db))
 assert.equal(used,replacement.key)
 assert.deepEqual(await teamKeys(async()=>[{...rows.get('gemini'),provider:'groq'}]),{})
 const remove={action:'removeTeamKey',provider:'gemini'}
 await assert.rejects(manageKey(db,remove),{status:409})
 await manageKey(db,{...remove,confirmed:true})
 assert.deepEqual(await teamKeys(db),{})
 }finally{global.fetch=original;if(master===undefined)delete process.env.RELAY_AI_MASTER;else process.env.RELAY_AI_MASTER=master}
})
import {leadWork} from './public/work.js'
test('lead owner, linked contacts, author and contributor are independent',()=>{
 const data={assignments:[{target:'contacts:3',name:'A',member:'1'},{target:'companies:2',name:'B',member:'2'}],credits:[{target:'deals:7',action:'save',actor_name:'Y'},{target:'deals:7',action:'create',actor_name:'Z'}]}
 const deal={id:'7',ids:['2'],personIds:['3']}
 assert.deepEqual(leadWork(deal,data).owners,['A','B'])
 data.assignments.push({target:'deals:7',name:'C',member:'3'})
 const result=leadWork(deal,data)
 assert.deepEqual(result.owners,['C'])
 assert.equal(result.added,'Z')
 assert.equal(result.last.actor_name,'Y')
 assert.equal(leadWork({id:'8'},data).history.length,0)
})
test('activity restricts internal events and pages through request history',async()=>{
 const calls=[]
 const db=async(table,q)=>{calls.push(table);return q.endsWith('offset=0')?Array(500).fill({}):[]}
 const result=await workflow({action:'activity'},{db,admin:false})
 assert.equal(result.requests.length,500)
 assert.deepEqual(calls,['relay_changes','relay_changes'])
 assert.equal(await request('activity','pending'),403)
 await workflow({action:'activity'},{db,admin:true})
 assert.ok(calls.includes('relay_activity'))
})
test('guest cannot access CRM',async()=>assert.equal(await request('board','pending',''),401))
test('pending or revoked member cannot read, write or invoke AI',async()=>{
 for(const s of ['pending','blocked'])for(const a of ['save','board','ask','audio','done'])assert.equal(await request(a,s),403)
})
test('only admin can review requests',async()=>{
 assert.equal(await request('members','approved'),403)
 assert.equal(await request('members','pending','t','admin@example.org'),200)
})
test('validates stage then writes associated note, stage and reminder',async()=>{
 const old=global.fetch,writes=[]
 global.fetch=async (url,opts)=>{
 if(opts.body){writes.push(JSON.parse(opts.body));return Response.json({properties:writes.at(-1).properties})}
 return Response.json(url.includes('pipelines')?{stages:[{id:'next'}]}:{properties:{dealstage:'old',pipeline:'p',hubspot_owner_id:'1'}})
 }
 try{
 const b={id:123,before:'old',stage:'next',note:'test',due:new Date(Date.now()+86400000).toISOString()}
 await assert.rejects(update({...b,before:'stale'},{}))
 await assert.rejects(update({...b,stage:'invalid'},{}))
 assert.equal(writes.length,0)
 await update(b,{id:'123',name:'member'})
 assert.equal(writes[0].associations[0].types[0].associationTypeId,214)
 assert.equal(writes[1].properties.dealstage,'next')
 assert.equal(writes[2].properties.hs_task_reminders,String(Date.parse(b.due)-900000))
 }finally{global.fetch=old}
})
test('does not report success on an unconfirmed stage change',async()=>{
 const old=global.fetch
 global.fetch=async (url,opts)=>Response.json(url.includes('pipelines')?{stages:[{id:'next'}]}:{properties:{dealstage:'old',pipeline:'p'}})
 try{
 await assert.rejects(update({id:12,before:'old',stage:'next',note:'Call'}, {id:'a',name:'b'}), e=>e.status===409)
 }finally{global.fetch=old}
})
import {createDeal} from './lib/crm.js'
test('create a new deal in selected event with company and stage',async()=>{
 const old=global.fetch, writes=[]
 global.fetch=async(url,opts)=>{
 if(opts.body){writes.push(JSON.parse(opts.body));return Response.json({id:'11'})}
 return Response.json({stages:[{id:'new'}]})
 }
 try{
 const b={name:'Example',event:'Spring',stage:'new',company:'12',pipeline:'default',kind:'Sponsor'}
 await assert.rejects(createDeal({...b,stage:'unknown'}))
 await assert.rejects(createDeal({...b,event:''}))
 assert.equal(writes.length,0)
 assert.equal((await createDeal(b)).id,'11')
 assert.equal(writes[0].properties.event_name,'Spring')
 assert.equal(writes[0].associations[0].to.id,'12')
 assert.equal(writes[0].properties.dealstage,'new')
 }finally{global.fetch=old}
})
test('manual company waits for review and is linked once, without duplicate names',async()=>{
 const previous=global.fetch,posts=[]
 const id='12345678-1111-4222-8888-111111111111'
 const input={action:'create',confirmed:true,name:'Project',event:'Spring',pipeline:'default',stage:'new',companyName:'  شركة النور  '}
 let row,companies=[]
 const db=async(table,q,o)=>{
 if(table==='relay_members')return [{status:'approved'}]
 if(o.method==='POST'){row={...o.body,author:'u',status:'pending'};return}
 Object.assign(row,o.body);return [row]
 }
 global.fetch=async(url,o)=>{
 if(url.includes('/pipelines/'))return Response.json({stages:[{id:'new'}]})
 if(o.method==='GET')return Response.json({results:companies})
 posts.push(JSON.parse(o.body))
 return Response.json({id:url.endsWith('/companies')?'77':'99'})
 }
 try{
 await assert.rejects(workflow({...input,company:'9'},{db,admin:false}))
 await workflow(input,{db,admin:false})
 assert.equal(row.payload.companyName,'شركة النور')
 assert.equal(posts.length,0)
 await workflow({action:'review',decision:'accept',confirmed:true,id},{db,admin:true})
 assert.equal(posts[0].properties.name,'شركة النور')
 assert.equal(posts[1].associations[0].to.id,'77')
 assert.equal(row.result_id,'99')
 companies=[{id:'88',properties:{name:'شركة   النور'}}]
 await createDeal(input)
 assert.equal(posts[2].associations[0].to.id,'88')
 companies.push({id:'89',properties:{name:'شركة النور'}})
 await assert.rejects(createDeal(input),{status:409})
 assert.equal(posts.length,3)
 }finally{global.fetch=previous}
})
test('contact details stay pending until approval and link to the company and deal',async()=>{
 const old=global.fetch,calls=[]
 const req={action:'create',confirmed:true,name:'Demo',event:'Test',pipeline:'default',stage:'new',companyName:'Sample',contactName:'سلمى علي حسن',contactEmail:'Demo@example.org',contactPhone:'٠١٠٠٠٠٠٠٠٠٠'}
 let row,contacts=[]
 const db=async(table,path,options)=>{
 if(table==='relay_members')return [{status:'approved'}]
 if(options.method==='POST'){row={...options.body,author:'a',status:'pending'};return}
 Object.assign(row,options.body);return [row]
 }
 global.fetch=async(url,o)=>{
 const path=url.split('/crm/')[1].split('?')[0]
 calls.push({path,method:o.method,body:o.body&&JSON.parse(o.body)})
 if(o.method==='GET'){
 if(path.includes('pipelines'))return Response.json({stages:[{id:'new'}]})
 if(path.endsWith('contacts'))return Response.json({results:contacts})
 return Response.json({results:[],id:'22'})
 }
 if(o.method==='PUT')return new Response(null,{status:204})
 return Response.json({id:path.endsWith('companies')?'22':path.endsWith('contacts')?'33':'44'})
 }
 try{
 for(const bad of [{contactPhone:'abc'},{contactEmail:'invalid'}])await assert.rejects(workflow({...req,...bad},{db,admin:false}),{status:400})
 await workflow(req,{db,admin:false})
 assert.equal(row.payload.contactEmail,'demo@example.org')
 assert.equal(row.payload.contactPhone,'01000000000')
 assert.equal(calls.length,0)
 const review={action:'review',confirmed:true,decision:'accept',id:'12345678-1111-4222-8888-111111111111'}
 await assert.rejects(workflow(review,{db,admin:false}),{status:403})
 assert.equal(calls.length,0)
 await workflow(review,{db,admin:true})
 assert.equal(row.status,'sent')
 assert.deepEqual(calls.at(-3).body.properties,{firstname:'سلمى',lastname:'علي حسن',email:'demo@example.org',phone:'01000000000'})
 assert.equal(calls.at(-2).path,'v4/objects/contacts/33/associations/default/companies/22')
 assert.equal(calls.at(-2).method,'PUT')
 assert.deepEqual(calls.at(-1).body.associations.map(a=>[a.to.id,a.types[0].associationTypeId]),[['22',5],['33',3]])
 const existing={...req,company:'22',companyName:''}
 contacts=[{id:'88',properties:{email:'demo@example.org',firstname:'سلمى',lastname:'علي حسن'}}]
 calls.length=0
 await createDeal(existing)
 assert.equal(calls.at(-3).method,'PATCH')
 assert.deepEqual(calls.at(-3).body.properties,{phone:'01000000000'})
 assert.equal(calls.at(-1).body.associations[1].to.id,'88')
 contacts.push({id:'99',properties:{phone:'+20 1000000000'}})
 calls.length=0
 await assert.rejects(createDeal(req),{status:409})
 assert.ok(calls.every(c=>c.method==='GET'))
 }finally{global.fetch=old}
})
test('optional contact fields work alone, with overseas phones and tracked LinkedIn links',async()=>{
 const old=global.fetch,posts=[]
 const deal={name:'Test',event:'Event',stage:'new',pipeline:'default'}
 let contacts=[]
 global.fetch=async(url,o)=>{
 if(o.method==='GET')return Response.json(url.includes('pipelines')?{stages:[{id:'new'}]}:{results:contacts})
 posts.push(JSON.parse(o.body))
 return Response.json({id:'55'})
 }
 try{
 await createDeal(deal)
 assert.equal(posts.length,1)
 assert.equal(posts[0].associations,undefined)
 for(const [key,value,field,expected] of [
 ['contactName','نور','firstname','نور'],
 ['contactEmail','demo@example.org','email','demo@example.org'],
 ['contactPhone','+44 20 7946 0000','phone','+44 20 7946 0000'],
 ['contactPhone','0234567890','phone','0234567890'],
 ['contactLinkedin','linkedin.com/in/example-test/?trk=abc','hs_linkedin_url','https://www.linkedin.com/in/example-test']
 ]){
 await createDeal({...deal,[key]:value})
 assert.equal(posts.at(-2).properties[field],expected)
 assert.equal(posts.at(-1).associations[0].to.id,'55')
 }
 contacts=[{id:'99',properties:{firstname:'بدون اسم',hs_linkedin_url:'https://linkedin.com/in/example-test/'}}]
 await createDeal({...deal,contactLinkedin:'www.linkedin.com/in/example-test',contactName:'نور'})
 assert.deepEqual(posts.at(-2).properties,{firstname:'نور'})
 assert.equal(posts.at(-1).associations[0].to.id,'99')
 await assert.rejects(createDeal({...deal,contactLinkedin:'https://linkedin.com.example.org/in/demo'}),{status:400})
 }finally{global.fetch=old}
})
test('missing company scope still saves the deal and contact, then links both without recreating either',async()=>{
 const original=global.fetch,requests=[]
 const id='12345678-1111-4222-8888-111111111111'
 const payload={name:'Sample',event:'Opening',action:'create',stage:'new',pipeline:'default',companyName:'Sample Inc',contactEmail:'demo@example.org'}
 const row={id,status:'pending',author:'m',payload}
 let allowed=false
 const db=async(table,q,o={})=>{
 if(table==='relay_members')return [{status:'approved'}]
 if(!q.includes('status=eq.'+row.status))return []
 if(o.method==='PATCH')Object.assign(row,o.body)
 return [structuredClone(row)]
 }
 global.fetch=async(url,o)=>{
 const path=url.split('/crm/')[1].split('?')[0]
 requests.push(o.method+' '+path)
 if(path.includes('/pipelines/'))return Response.json({stages:[{id:'new'}]})
 if(o.method==='GET'){
 if(path.endsWith('deals/44'))return Response.json({properties:{dealname:'Sample',event_name:'Opening'},associations:{contacts:{results:[{id:'33'}]}}})
 if(path.endsWith('contacts/33'))return Response.json({properties:{email:'demo@example.org'}})
 return Response.json({results:[]})
 }
 if(o.method==='PUT')return new Response(null,{status:204})
 if(path.endsWith('companies')&&!allowed)return Response.json({category:'MISSING_SCOPES'},{status:403})
 return Response.json({id:path.endsWith('companies')?'22':path.endsWith('contacts')?'33':'44'})
 }
 const sync={action:'syncCompanies'}
 try{
 await assert.rejects(workflow(sync,{db,admin:false}),{status:403})
 assert.equal((await workflow({action:'review',id,confirmed:true,decision:'accept'},{db,admin:true})).companyPending,true)
 assert.equal(row.status,'company_pending')
 assert.equal(row.result_id,'44')
 assert.equal((await workflow(sync,{db,admin:true})).linked,false)
 allowed=true
 assert.equal((await workflow(sync,{db,admin:true})).linked,true)
 assert.equal(row.status,'sent')
 assert.deepEqual(await workflow(sync,{db,admin:true}),{})
 for(const type of ['contacts','deals'])assert.equal(requests.filter(x=>x==='POST v3/objects/'+type).length,1)
 assert.ok(requests.includes('PUT v4/objects/deals/44/associations/default/companies/22'))
 assert.ok(requests.includes('PUT v4/objects/contacts/33/associations/default/companies/22'))
 }finally{global.fetch=original}
})
test('match an unnamed HubSpot company by both typed name and contact domain',async()=>{
 const original=global.fetch,links=[]
 global.fetch=async(url,o)=>{
 if(url.includes('/pipelines/'))return Response.json({stages:[{id:'new'}]})
 if(o.method==='GET')return Response.json({results:url.includes('/companies')?[{id:'22',properties:{name:null,domain:'sample.org'}}]:[]})
 if(o.method==='PUT'){links.push(url);return new Response(null,{status:204})}
 if(url.endsWith('/deals')){
 assert.equal(JSON.parse(o.body).associations[0].to.id,'22')
 return Response.json({id:'44'})
 }
 assert.ok(url.endsWith('/contacts'))
 return Response.json({id:'33'})
 }
 try{
 await createDeal({name:'Demo',event:'Opening',stage:'new',pipeline:'default',companyName:'Sample',contactEmail:'demo@sample.org'})
 assert.ok(links.some(url=>url.endsWith('/contacts/33/associations/default/companies/22')))
 }finally{global.fetch=original}
})
test('pending member cannot create deals or events',async()=>{
 for(const action of ['create','newEvent'])assert.equal(await request(action,'pending'),403)
})
import {draft,category} from './public/egypt.js'
import {preview} from './public/demo.js'
test('Egyptian draft keeps the board unchanged until confirmation',()=>{
 const {deals}=preview('board',{})
 const row=deals.find(d=>d.people.includes('نور'))
 const before=structuredClone(row)
 const result=draft('كلمت نور وبعت العرض وهتابع بكرة الساعة ٣ ونص العصر',deals,'',new Date('2026-12-18T10:00Z'))
 assert.deepEqual(result,{id:row.id,stage:'2',due:'2026-12-19T15:30'})
 assert.deepEqual(row,before)
 assert.equal(draft('كلمت نور ومردوش',deals).stage,'')
 assert.equal(draft('كلمت نور',deals,'1').id,'')
 assert.equal(draft('كلمت نور وهتابع بكرة الساعة ٣',deals).due,'')
 assert.equal(draft('كلمت نور',deals.concat({...row,id:'another'})).id,'')
})
test('each outreach category has a separate preview',()=>{
 const {deals}=preview('board',{})
 assert.deepEqual([...new Set(deals.map(category))].sort(),['Company','Speaker','Sponsor'])
})
import {narrate} from './lib/crm.js'
test('approved member still needs explicit confirmation to save',async()=>{
 assert.equal(await request('save','approved'),409)
 for(const a of ['access','members'])assert.equal(await request(a,'approved'),403)
 for(const status of ['pending','blocked'])for(const a of ['speak','parse','create','newEvent','members'])assert.equal(await request(a,status),403)
})
test('only a verified admin can grant, revoke and restore access',async()=>{
 const old=global.fetch,id='00112233-4455-6677-8899-aabbccddeeff'
 let verified=false,status='pending',email='admin@example.org'
 global.fetch=async (url,opts)=>{
  assert.ok(url.startsWith('https://test.invalid/'))
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'123',email,app_metadata:{relay_owner:email==='admin@example.org'},email_confirmed_at:verified?'yes':null})
  if(url.endsWith('eq.123'))return Response.json([{id:'123',email,status:'approved'}])
  if(opts.method==='PATCH'){assert.ok(url.endsWith('eq.'+id));status=JSON.parse(opts.body).status;return Response.json([{id,status}])}
  return Response.json([{id,status}])
 }
 async function review(next){
  const res={setHeader(){},code:200,status(s){this.code=s;return this},json(x){this.data=x}}
  await handler({method:'POST',headers:{cookie:'relay=x','content-type':'application/json','x-relay':'1'},body:{action:'access',id,status:next}},res)
  return res
 }
 try{
  assert.equal((await review('approved')).code,403)
  verified=true
  for(const s of ['approved','blocked','approved'])assert.equal((await review(s)).data[0].status,s)
  email='member@example.org'
  assert.equal((await review('blocked')).code,403)
  assert.equal(status,'approved')
 }finally{global.fetch=old}
})
test('speech uses only the supplied reply and never sends CRM credentials',async()=>{
 const old=global.fetch
 Object.assign(process.env,{GEMINI_API_KEY:'fake-speech',GEMINI_TTS_MODEL:'test',GEMINI_PRIVATE_DATA:'disabled'})
 try{
  await assert.rejects(narrate('أهلاً'),{status:403})
  process.env.GEMINI_PRIVATE_DATA='enabled'
  global.fetch=async (url,opts)=>{
   assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions')
   const body=JSON.parse(opts.body)
   assert.equal(body.store,false)
   assert.equal(body.input[0].content[0].text,'أهلاً')
   assert.doesNotMatch(opts.body,/fake|records|notes/)
   return Response.json({steps:[{type:'model_output',content:[{type:'audio',data:'UklGRg=='}]}]})
  }
  assert.deepEqual(await narrate('أهلاً'),{audio:'UklGRg=='})
 }finally{global.fetch=old}
})
test('signup never sends confirmation when auto-confirm is disabled',async()=>{
 const old=global.fetch
 let calls=[]
 global.fetch=async url=>{calls.push(url);return Response.json({mailer_autoconfirm:false})}
 const res={setHeader(){},status(code){this.code=code;return this},json(){}}
 try{
 await handler({method:'POST',headers:{'content-type':'application/json','x-relay':'1'},body:{action:'signup',email:'user@example.org',password:'test123456789'}},res)
 assert.equal(res.code,503)
 assert.deepEqual(calls,['https://test.invalid/auth/v1/settings'])
 }finally{global.fetch=old}
})
import {workflow} from './lib/reviews.js'
test('only administrator approval sends a queued CRM change once',async()=>{
 const old=global.fetch
 const id='12345678-1111-4222-8888-111111111111'
 let request,writes=0,reads=0
 const db=async(table,path,options)=>{
  if(table==='relay_members')return [{id:'member',name:'Test',status:'approved'}]
  assert.equal(table,'relay_changes')
  if(options.method==='POST'){request={...options.body,author:'member',status:'pending'};return}
  if(!path.endsWith('eq.'+request.status))return []
  Object.assign(request,options.body);return [structuredClone(request)]
 }
 global.fetch=async(url,opts)=>{
  if(opts.method==='GET'){reads++;return Response.json({properties:{dealstage:'a'}})}
  writes++;return Response.json({id:'123'})
 }
 try{
 const review={action:'review',id,decision:'accept',confirmed:true}
 const save={action:'save',id:'9',before:'a',stage:'a',note:'Test',confirmed:true,author:'spoof'}
 await workflow(save,{db,admin:false})
 assert.equal(request.payload.author,undefined)
 await assert.rejects(workflow(review,{db,admin:false}),{status:403})
 await assert.rejects(workflow({...review,confirmed:false},{db,admin:true}),{status:409})
 await workflow({...review,decision:'reject'},{db,admin:true})
 assert.equal(writes+reads,0)
 await workflow(save,{db,admin:true})
 assert.equal(writes+reads,0)
 await workflow(review,{db,admin:true})
 assert.equal(request.status,'sent')
 await assert.rejects(workflow(review,{db,admin:true}),{status:409})
 assert.equal(writes,1)
 }finally{global.fetch=old}
})
test('deal edits and archives require matching administrative review, reject stale versions and never delete associations',async()=>{
 const old=global.fetch,requests=[]
 const id='12345678-1111-4222-8888-111111111111',version='2026-12-18T12:00:00.000Z'
 let row
 const db=async(table,path,o)=>{
 if(table==='relay_members')return [{status:'approved'}]
 if(o.method==='POST'){row={author:'member',status:'pending',...o.body};return}
 if(!path.endsWith('eq.'+row.status))return []
 if(o.method==='PATCH')Object.assign(row,o.body)
 return [structuredClone(row)]
 }
 const payload={id:'456',original:'Lead',originalEvent:'Launch',version,confirmed:true}
 const accept={action:'review',id,decision:'accept',confirmed:true}
 global.fetch=async(url,o)=>{
 requests.push({url,method:o.method,body:o.body})
 if(o.method==='DELETE')return new Response(null,{status:204})
 return Response.json({id:'456',updatedAt:version,properties:{dealname:'Lead',event_name:'Launch',description:'Old'}})
 }
 try{
 const archive={...payload,action:'archive'}
 const edit={...payload,action:'edit',name:'New',was_name:'Lead',desc:'',was_desc:'Old',company:'55'}
 for(const p of [edit,archive]){
 await assert.rejects(workflow({...p,confirmed:false},{db,admin:false}),{status:409})
 await workflow(p,{db,admin:false})
 await assert.rejects(workflow(accept,{db,admin:false}),{status:403})
 await assert.rejects(workflow(accept,{db,admin:true}),{status:409})
 await workflow({...accept,decision:'reject'},{db,admin:true})
 assert.equal(requests.length,0)
 }
 await workflow(edit,{db,admin:false})
 await workflow({...accept,confirmDeal:'edit:456'},{db,admin:true})
 assert.equal(requests.at(-1).method,'PATCH')
 assert.deepEqual(JSON.parse(requests.at(-1).body),{properties:{dealname:'New',description:''}})
 await workflow({...archive,version:'2026-01-01T12:00:00Z'},{db,admin:false})
 await assert.rejects(workflow({...accept,confirmDeal:'archive:456'},{db,admin:true}),{status:409})
 assert.equal(row.status,'check')
 await workflow(archive,{db,admin:false})
 await workflow({...accept,confirmDeal:'archive:456'},{db,admin:true})
 assert.equal(row.status,'sent')
 await assert.rejects(workflow({...accept,confirmDeal:'archive:456'},{db,admin:true}),{status:409})
 assert.deepEqual(requests.filter(x=>x.method==='DELETE'),[{url:'https://api.hubapi.com/crm/v3/objects/deals/456',method:'DELETE',body:undefined}])
 }finally{global.fetch=old}
})
test('member cannot assign people or push deals, tasks or events directly',async()=>{
 const db=async()=>{throw Error('should not write')}
 await assert.rejects(workflow({action:'assign'},{admin:false,db}),{status:403})
 for(const action of ['save','create','done','newEvent'])await assert.rejects(workflow({action},{admin:false,db}),{status:409})
})
test('Egyptian negations never move a deal and dialect times work',()=>{
 const {deals}=preview('board',{})
 for(const text of ['لسه مكلمناش نور','ما بعتش العرض لنور','مكلمتش نور','مش هكلم نور'])assert.equal(draft(text,deals,'2').stage,'')
 const r=draft('اتصلت بنور وهتابع بكرا الساعة ثلاثة العصر',deals,'',new Date('2026-12-18T10:00Z'))
 assert.equal(r.id,'2')
 assert.equal(r.due,'2026-12-19T15:00')
})
