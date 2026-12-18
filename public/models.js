const models={
 whisper:{id:'Xenova/whisper-base',revision:'64da57285918e20ea79ea5c88eed7197933abaa8',files:{'config.json':2248,'generation_config.json':3776,'preprocessor_config.json':339,'tokenizer_config.json':282683,'tokenizer.json':2480466,'onnx/encoder_model_quantized.onnx':23200850,'onnx/decoder_model_merged_quantized.onnx':53707539}},
 e5:{id:'Xenova/multilingual-e5-small',revision:'761b726dd34fb83930e26aab4e9ac3899aa1fa78',files:{'config.json':658,'tokenizer_config.json':443,'tokenizer.json':17082730,'onnx/model_quantized.onnx':118308185}}
}
const cacheName='gdgoc-browser-models-1'
const total=Object.values(models).flatMap(m=>Object.values(m.files)).reduce((a,b)=>a+b)
const url=(m,f)=>'https://huggingface.co/'+m.id+'/resolve/'+m.revision+'/'+f
let loaded=0,last=-1
function progress(n){
 const percent=Math.min(99,Math.floor((loaded+n)*100/total))
 if(percent!==last){postMessage({percent});last=percent}
}
async function download(cache,m,file,size){
 const key=url(m,file)
 if(await cache.match(key)){loaded+=size;progress(0);return}
 const res=await fetch(key,{credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok)throw Error(file+' '+res.status)
 let n=0
 const stream=res.body.pipeThrough(new TransformStream({
  transform(chunk,ctrl){n+=chunk.length;progress(n);ctrl.enqueue(chunk)},
  flush(){if(n!==size)throw Error('incomplete '+file)}
 }))
 await cache.put(key,new Response(stream,{headers:{'Content-Type':file.endsWith('json')?'application/json':'application/octet-stream','Content-Length':String(size)}}))
 loaded+=size
}
const ready=new Set()
let libPromise
async function lib(){
 return libPromise??=import('/transformers.min.js').then(module=>{
 const {env}=module
 env.allowLocalModels=false
 env.useBrowserCache=false
 env.useCustomCache=true
 env.customCache={match:async key=>(await caches.open(cacheName)).match(key),put:async()=>{}}
 env.useWasmCache=false
 const base=self.location.origin+'/ort-wasm-simd-threaded.asyncify.'
 env.backends.onnx.wasm.wasmPaths={mjs:base+'mjs',wasm:base+'wasm'}
 env.backends.onnx.wasm.numThreads=1
 return module
 })
}
async function preload(){
 loaded=0;last=-1
 const cache=await caches.open(cacheName)
 for(const key of await cache.keys())if(key.url.includes('/Qwen3-0.6B-ONNX-OPT/'))await cache.delete(key)
 for(const [name,m] of Object.entries(models)){
  for(const [file,size] of Object.entries(m.files))await download(cache,m,file,size)
  ready.add(name);postMessage({ready:name})
 }
 postMessage({percent:100})
}
const start=()=>preload().catch(e=>postMessage({problem:e.message}))
if(navigator.locks)navigator.locks.request(cacheName,start);else start()
let whisper,encoder,vectors
const examples=[
 ['contacted','اتصلت بنور'],['contacted','رنيت على الشركة وكلمتهم في التليفون'],['contacted','عملنا مكالمة مع مسؤول التسويق'],
 ['proposal','بعتلهم العرض'],['proposal','أرسلت البروبوزال للشركة'],['proposal','بعت ملف الرعاية للعميل'],
 ['none','لسه مكلمناش حد'],['none','محدش رد عليا'],['none','متغيرش أي حاجة'],['none','أهلا عامل إيه'],
 ['remaining','فاضل مين لسه ما كلمناهوش'],['remaining','مين الشركات اللي ما بدأناش معاها'],
 ['today','كلمت مين النهارده'],['today','أنا اتواصلت مع مين اليوم'],
 ['tasks','عندي إيه محتاج متابعة'],['tasks','إيه المواعيد اللي عليا دلوقتي']
]
async function run(kind,value){
 const {pipeline}=await lib()
 const {id,revision}=models[kind]
 if(kind==='whisper'){
 whisper??=await pipeline('automatic-speech-recognition',id,{revision,dtype:'q8',device:'wasm'})
 const r=await whisper(value,{language:'ar',task:'transcribe',chunk_length_s:25,stride_length_s:4})
 return r.text.trim()
 }
 encoder??=await pipeline('feature-extraction',id,{revision,dtype:'q8',device:'wasm'})
 const encode=async texts=>(await encoder(texts.map(x=>'query: '+x),{pooling:'mean',normalize:true})).tolist()
 vectors??=await encode(examples.map(x=>x[1]))
 const [query]=await encode([value.slice(0,260)])
 const scores=vectors.map((vec,i)=>({label:examples[i][0],score:vec.reduce((sum,x,j)=>sum+x*query[j],0)})).sort((a,b)=>b.score-a.score)
 const first=scores[0],other=scores.find(x=>x.label!==first.label)
 return first.score>=0.80&&first.score-other.score>=0.012?first.label:'none'
}
let queue=Promise.resolve()
self.onmessage=({data:{kind,value,id}})=>{
 queue=queue.then(async()=>{
 try{postMessage({id,result:await run(kind,value)})}
 catch(e){postMessage({id,error:kind+': '+String(e.message||e).slice(0,450)})}
 })
}
