import {randomBytes,createCipheriv,createDecipheriv,createHmac} from 'node:crypto'
import {complete,routes} from './cloud.js'

function master(){
 const raw=process.env.RELAY_AI_MASTER
 if(!/^[0-9a-f]{64}$/.test(raw||''))throw Object.assign(Error('تخزين المفاتيح غير مفعّل'),{status:503})
 return Buffer.from(raw,'hex')
}
function headers(){
 return {'x-relay-proof':createHmac('sha256',master()).update('relay-ai-db-v1').digest('hex')}
}
function seal(provider,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',master(),iv)
 cipher.setAAD(Buffer.from(provider))
 const body=Buffer.concat([cipher.update(key,'utf8'),cipher.final()])
 return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64')
}
function open({provider,sealed}){
 const bytes=Buffer.from(sealed,'base64')
 const cipher=createDecipheriv('aes-256-gcm',master(),bytes.subarray(0,12))
 cipher.setAAD(Buffer.from(provider))
 cipher.setAuthTag(bytes.subarray(12,28))
 return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8')
}
export async function teamKeys(db){
 if(!process.env.RELAY_AI_MASTER)return undefined
 const rows=await db('relay_ai_keys','?select=provider,sealed',{headers:headers()})
 const keys={}
 for(const row of rows){
  try{keys[row.provider]=open(row)}catch{/* A corrupt record must not block the other provider. */}
 }
 return keys
}
export async function manageKey(db,b){
 const provider=b.provider
 if(!['gemini','groq'].includes(provider))throw Object.assign(Error('اختاري الخدمة'),{status:400})
 const options={headers:{...headers(),Prefer:'return=representation'}}
 const table='relay_ai_keys'
 if(b.action==='removeTeamKey'){
  if(b.confirmed!==true)throw Object.assign(Error('أكدي الإزالة'),{status:409})
  const rows=await db(table,'?provider=eq.'+provider+'&select=provider',{...options,method:'DELETE'})
  if(rows[0]?.provider!==provider)throw Object.assign(Error('المفتاح غير موجود. حدّثي الصفحة.'),{status:409})
 }else{
  const key=typeof b.key==='string'?b.key.trim():''
  const probe={action:'checkKey',personal:{[provider]:key}}
  if(!routes(probe).length)throw Object.assign(Error('راجعي المفتاح والخدمة المختارة'),{status:400})
  await complete(probe,[{text:'Return JSON {"answer":"ok"}'}])
  options.headers.Prefer='resolution=merge-duplicates,return=representation'
  const rows=await db(table,'?on_conflict=provider&select=provider',{...options,method:'POST',body:{provider,sealed:seal(provider,key)}})
  if(rows[0]?.provider!==provider)throw Object.assign(Error('تعذر تأكيد الحفظ'),{status:502})
 }
 return {provider}
}
