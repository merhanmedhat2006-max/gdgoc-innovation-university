export function readKey(provider,value){
 const fail=message=>{throw Object.assign(Error(message),{status:400})}
 let key=typeof value==='string'?value.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,'').trim():''
 key=key.replace(/^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_API_KEY|GROQ_API_KEY)\s*=\s*/i,'').replace(/^Bearer\s+/i,'').trim()
 key=key.replace(/^(['"])(.*)\1$/,'$2').trim()
 if(!key||key.length<20||/…|\.\.\.|\*/.test(key))fail('المفتاح ناقص أو مخفي. استخدمي زر النسخ من صفحة المفاتيح.')
 if(provider==='groq'&&!key.startsWith('gsk_'))fail('مفتاح Groq بيبدأ بـ gsk_ . لو المفتاح من Google اختاري Gemini.')
 if(provider==='gemini'&&key.startsWith('gsk_'))fail('ده مفتاح Groq. حطيه في خانة Groq.')
 if(provider==='gemini'&&!/^(AQ\.|AIza)/.test(key))fail('انسخي مفتاح Gemini من Google AI Studio، مش اسم المشروع أو رقمه.')
 if(key.length>332||!/^[A-Za-z0-9._~-]+={0,2}$/.test(key))fail('الصقي المفتاح كامل لوحده من غير مسافات أو رابط.')
 return key
}
