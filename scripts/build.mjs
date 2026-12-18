import {copyFileSync} from 'node:fs'
import {join} from 'node:path'
const root=process.argv[2]||'node_modules'
for(const file of ['transformers.min.js','ort-wasm-simd-threaded.asyncify.wasm','ort-wasm-simd-threaded.asyncify.mjs']){
 copyFileSync(join(root,file.startsWith('transformers')?'@huggingface/transformers/dist':'onnxruntime-web/dist',file),join('public',file))
}
