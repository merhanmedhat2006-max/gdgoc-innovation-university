const models={
 whisper:{id:'Xenova/whisper-base',revision:'64da57285918e20ea79ea5c88eed7197933abaa8',files:{'config.json':2248,'generation_config.json':3776,'preprocessor_config.json':339,'tokenizer_config.json':282683,'tokenizer.json':2480466,'onnx/encoder_model_quantized.onnx':23200850,'onnx/decoder_model_merged_quantized.onnx':53707539}},
 qwen:{id:'onnx-community/Qwen3-0.6B-ONNX-OPT',revision:'4799e655597b49210adb5c1ebe5b9d3bd04005a0',files:{'config.json':1770,'generation_config.json':249,'tokenizer_config.json':5051,'tokenizer.json':9117036,'onnx/model_q4.onnx':369635,'onnx/model_q4.onnx_data':403007488}}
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
 for(const [name,m] of Object.entries(models)){
  for(const [file,size] of Object.entries(m.files))await download(cache,m,file,size)
  ready.add(name);postMessage({ready:name})
 }
 postMessage({percent:100})
}
const start=()=>preload().catch(e=>postMessage({problem:e.message}))
if(navigator.locks)navigator.locks.request(cacheName,start);else start()
let whisper,qwen
async function run(kind,value){
 const {pipeline}=await lib()
 const {id,revision}=models[kind]
 if(kind==='whisper'){
 whisper??=await pipeline('automatic-speech-recognition',id,{revision,dtype:'q8',device:'wasm'})
 const r=await whisper(value,{language:'ar',task:'transcribe',chunk_length_s:25,stride_length_s:4})
 return r.text.trim()
 }
 qwen??=await pipeline('text-generation',id,{revision,dtype:'q4',device:'wasm'})
 const prompt='Classify Egyptian Arabic. Reply with one digit: 1 contacted, 2 sent offer or proposal, 0 other or negated. Text: '+value.slice(0,260)+' /no_think'
 const r=await qwen([{role:'user',content:prompt}],{max_new_tokens:12,do_sample:false,return_full_text:false})
 const output=r[0].generated_text
 const code=(Array.isArray(output)?output.at(-1).content:output).replace(/<think>[\s\S]*?<\/think>/g,'').trim()
 return ({1:'contacted',2:'proposal'})[code]||'none'
}
let queue=Promise.resolve()
self.onmessage=({data:{kind,value,id}})=>{
 queue=queue.then(async()=>{
 try{postMessage({id,result:await run(kind,value)})}
 catch(e){postMessage({id,error:kind+': '+String(e.message||e).slice(0,450)})}
 })
}
