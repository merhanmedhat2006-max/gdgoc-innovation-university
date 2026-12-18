import {readKey} from '../public/key-format.js'
const providers=['gemini','groq']
export function teamProviders(keys){
 if(keys)return providers.filter(p=>keys[p])
 return providers.filter(p=>process.env[p.toUpperCase()+'_API_KEY']&&process.env.GEMINI_PRIVATE_DATA!=='disabled')
}
export function routes(b,keys){
 const list=b.action==='checkKey'||b.personal?[]:teamProviders(keys).map(p=>[p,keys?keys[p]:process.env[p.toUpperCase()+'_API_KEY']])
 for(const p of providers){
  const key=b.personal?.[p]
  if(key!==undefined)list.push([p,readKey(p,key)])
 }
 return list
}
export function historyOf(items){
 return Array.isArray(items)?items.slice(-8).filter(x=>['bot','human'].includes(x?.role)&&typeof x.text==='string')
  .map(x=>({role:x.role,text:x.text.slice(0,550)})):[]
}
async function generate(p,key,parts,signal){
 const audio=parts[1]?.inlineData
 const headers={'Content-Type':'application/json'}
 let url,body
 if(p==='gemini'){
  headers['x-goog-api-key']=key
  url='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'
  body=JSON.stringify({contents:[{parts}],generationConfig:{temperature:0,responseMimeType:'application/json'}})
 }else{
  headers.Authorization='Bearer '+key
  url='https://api.groq.com/openai/v1/'
  if(audio){
   url+='audio/transcriptions'
   delete headers['Content-Type']
   body=new FormData()
   body.set('model','whisper-large-v3')
   body.set('language','ar')
   body.set('file',new Blob([Buffer.from(audio.data,'base64')],{type:audio.mimeType}),'voice.'+audio.mimeType.split('/')[1])
  }else{
   url+='chat/completions'
   body=JSON.stringify({model:'openai/gpt-oss-120b',temperature:0,reasoning_effort:'low',response_format:{type:'json_object'},messages:[{role:'user',content:parts[0].text}]})
  }
 }
 const r=await fetch(url,{method:'POST',headers,body,signal,redirect:'error'})
 if(!r.ok)throw Object.assign(Error('provider unavailable'),{code:r.status})
 const data=await r.json()
 if(p==='groq'&&audio)return {text:data.text}
 return JSON.parse(p==='gemini'?data.candidates[0].content.parts.at(-1).text:data.choices[0].message.content)
}
export async function complete(b,parts,keys){
 const deadline=Date.now()+32000
 let code
 const list=routes(b,keys)
 for(const [provider,key] of list){
  try{
   const result=await generate(provider,key,parts,AbortSignal.timeout(Math.max(1,Math.min(14000,Math.floor((deadline-Date.now())/list.length)))))
   const field=b.action==='audio'?'text':b.action==='parse'?'stage':'answer'
   if(typeof result[field]!=='string'||(field!=='stage'&&!result[field].trim()))continue
   return {result,provider}
  }catch(e){code=e.code}
 }
 const reason=code===429?'الخدمة وصلت لحد الاستخدام. جربي بعد شوية أو راجعي الحصة المجانية.':code===401||code===403?'الخدمة رفضت المفتاح أو صلاحياته. لو جديد استني دقيقة وجربي تاني.':code===400?'الخدمة رفضت الطلب. راجعي صلاحية المفتاح وإعدادات المشروع.':'تعذّر اختبار المفتاح حاليًا. جربي بعد شوية.'
 throw Object.assign(Error(b.action==='checkKey'?reason:'الخدمات مش متاحة. افتحي إعدادات الذكاء الاصطناعي وجربي مفتاح شخصي.'),{status:503,unavailable:true})
}
