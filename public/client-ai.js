const status=document.querySelector('#models')
const label=status.querySelector('span'),bar=status.querySelector('progress'),retry=status.querySelector('button')
const pending=new Map(),ready=new Set()
let worker,next=0
function fail(){
 label.textContent='تحميل الموديلات متوقف. الكتابة متاحة.'
 retry.hidden=false
}
function boot(){
 retry.hidden=true
 label.textContent='تجهيز الذكاء المحلي · أول تنزيل حوالي ٢١٥ ميجا'
 worker?.terminate()
 worker=new Worker('/models.js',{type:'module'})
 worker.onerror=fail
 worker.onmessage=({data:m})=>{
  if(m.problem){fail();return}
  if(m.ready)ready.add(m.ready)
  if(m.percent!==undefined){
   bar.value=m.percent
   label.textContent=m.percent===100?'Whisper وE5 جاهزين على الجهاز':(ready.has('whisper')?'الصوت جاهز · تحميل E5':'تحميل موديلات الجهاز')+' · '+m.percent+'٪'
   if(m.percent===100)bar.hidden=true
  }
  if(pending.has(m.id)){
   const {resolve,reject,timer,kind}=pending.get(m.id)
   clearTimeout(timer);pending.delete(m.id)
   if(m.error){console.warn(m.error);reject(Error('تعذّر تشغيل '+kind+' على الجهاز. الكتابة متاحة.'))}
   else resolve(m.result)
  }
 }
}
retry.onclick=boot
if(window.Worker&&window.caches)boot();else fail()
export const available=kind=>ready.has(kind)
export function infer(kind,value){
 return new Promise((resolve,reject)=>{
 const id=++next
 const timer=setTimeout(()=>{pending.delete(id);reject(Error('التحليل أخد وقت طويل. جربي جملة أقصر.'))},90000)
 pending.set(id,{resolve,reject,timer,kind})
 worker.postMessage({kind,id,value},value instanceof Float32Array?[value.buffer]:[])
 })
}
export async function transcribe(blob){
 const ctx=new AudioContext({sampleRate:16000})
 try{
 const buf=await ctx.decodeAudioData(await blob.arrayBuffer())
 return await infer('whisper',buf.getChannelData(0).slice())
 }finally{await ctx.close()}
}
