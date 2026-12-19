import {contactFields} from './contact.js'
import {actions,states,leadWork} from './work.js'
import {readKey} from './key-format.js'
import {today,group,questions,cairoTime,normalize} from './core.js'
import {preview} from './demo.js'
const $=s=>document.querySelector(s),root=$('#root'),panel=$('#panel')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
import {available,infer,transcribe} from './client-ai.js'
import {draft,category,stageFor,localIntent,clean} from './egypt.js'
let kind='',spoken=true
const kinds={'':'الكل',Speaker:'سبيكر',Sponsor:'سبونسر',Company:'شركات'}
let bank,currentAudio,voiceVersion=0
function responseClip(text){
 if(text.includes('معاكي'))return 'welcome'
 if(text.includes('اختاري الصفقة'))return 'choose'
 if(text.includes('راجعي التفاصيل')){
  if(/proposal|offer sent|ارسال العرض/i.test(text))return 'proposal'
  return /[0-9]{2}:[0-9]{2}/.test(text)?'follow':'draft'
 }
 if(text.includes('مفيش'))return 'none'
 if(text.includes('متابعات مستحقة'))return 'tasks'
 if(text.includes('لسه ما بدأناش'))return 'remaining'
 if(text.includes('النهارده')&&!text.includes('اسألي'))return 'today'
 return 'help'
}
function silence(){
 voiceVersion++
 currentAudio?.pause()
 currentAudio=null
 window.speechSynthesis?.cancel()
}
async function speak(text,clip=responseClip(text)){
 if(!spoken||!text)return
 silence()
 const version=voiceVersion
 if(user?.tts||personal?.gemini){
 try{
 const {audio}=await cloud('speak',{text:text.slice(0,500)})
 if(version!==voiceVersion)return
 currentAudio=new Audio('data:audio/wav;base64,'+audio)
 await currentAudio.play()
 return
 }catch{
 if(version!==voiceVersion)return
 toast('صوت Gemini مش متاح، هجرب صوت الجهاز')
 }
 }
 if($('#answer')&&window.speechSynthesis&&speechSynthesis.getVoices().some(v=>v.lang.startsWith('ar')))return browserSpeech(text)
 try{
 bank??=await (await fetch('/voice.json')).json()
 if(version!==voiceVersion)return
 currentAudio=new Audio('data:audio/mpeg;base64,'+bank[clip])
 await currentAudio.play()
 }catch{browserSpeech(text)}
}
function browserSpeech(text){
 if(!spoken||!window.speechSynthesis)return
 speechSynthesis.cancel()
 const msg=new SpeechSynthesisUtterance(text.slice(0,800))
 msg.lang='ar-EG'
 const voices=speechSynthesis.getVoices()
 const voice=voices.find(v=>v.lang==='ar-EG')||voices.find(v=>v.lang.startsWith('ar'))
 if(voice)msg.voice=voice
 msg.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))toast('الصوت مش متاح على الجهاز ده')}
 speechSynthesis.speak(msg)
}
let chat=[],personal=null
const service=p=>p==='gemini'?'Gemini':'Groq'
const teamAI=()=>user?.providers||[]
const hasAI=()=>!!(user?.ai||personal)
const canUseKey=()=>!demo&&!user?.local
function keyBox(){
 return `<section id="keyBox" hidden><p role="alert">Gemini وGroq مش متاحين دلوقتي. دخّل مفتاحك عشان تكمّل، أو استخدم المساعد المحلي.</p>
 <details id="keyForm"><summary style="cursor:pointer"><strong>＋ إدخال مفتاح API شخصي</strong></summary>
 <label>الخدمة<select id="provider"><option value="gemini">Gemini</option><option value="groq">Groq</option></select></label>
 <label>مفتاحك الشخصي<input type="password" dir="ltr" id="apiKey" maxlength="1024" autocomplete="off" spellcheck="false"></label>
 <small>استخدم حساب مجاني من غير فوترة. المفتاح بيمر بسيرفر الموقع للخدمة المختارة عند الحاجة فقط. بيفضل في ذاكرة الصفحة لحد التحديث أو الخروج. الاختبار بيستخدم طلب واحد.</small>
 <div class="bar">${btn('useKey','اختبار واستخدام المفتاح','','primary')}<a target="_blank" rel="noreferrer" href="https://aistudio.google.com/api-keys">Gemini</a><a target="_blank" rel="noreferrer" href="https://console.groq.com/keys">Groq</a></div></details></section>`
}
function needKey(){
 const box=$('#keyBox')
 if(box){box.hidden=false;box.scrollIntoView({block:'nearest'})}
}
async function refreshAI(){
 const active=user
 if(!active||!canUseKey())return
 const state=await api('aiStatus')
 if(user===active)Object.assign(user,state)
}
async function cloud(action,body){
 const rev=revision
 if(user?.ai){
 try{
 const response=await api(action,body)
 if(action!=='speak'&&$('#keyBox'))$('#keyBox').hidden=true
 return response
 }
 catch(e){if(!e.unavailable||rev!==revision)throw e}
 }
 if(personal&&rev===revision){
 try{return await api(action,{...body,personal})}
 catch(e){if(!e.unavailable||rev!==revision)throw e}
 }
 if(action!=='speak')needKey()
 throw Error('الخدمتين مش متاحين حاليًا')
}
let user,data,demo=false,page='home',event='',filter='all',query='',timer,recording,busy=false,revision=0
const paths={home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',org:'M4 21V4h11v17M15 10h5v11M2 21h20M8 8h3M8 12h3M8 16h3',pipe:'M3 4h18v16H3z M9 4v16M15 4v16',tasks:'M5 17h14l-1-3V9a6 6 0 0 0-12 0v5z M10 21h4',team:'M15 21v-2a6 5 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M17 4q6 3 0 7 M17 15q5 1 4 6',mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10a7 7 0 0 0 14 0 M12 17v5 M9 22h6',ask:'M10 3l2.5 7L20 13l-7.5 2.5L10 23l-2.5-7.5L1 13l6.5-3z M19 2v6 M16 5h6',sync:'M20 9a8 8 0 1 0 0 7M20 3v6h-6',add:'M12 4v16M4 12h16'}
const icon=k=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
const btn=(a,label,v='',cls='')=>`<button type="button" class="${cls}" data-act="${a}" data-v="${esc(v)}">${paths[a]?icon(a):''}${label}</button>`
const brand='<div class="brand" dir="ltr"><img src="/mark.svg" width="46" alt=""><div>GDGOC <small>Innovation University</small></div></div>'
const opt=(id,text,value)=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(text)}</option>`
const fmt=t=>new Date(t).toLocaleString('ar-EG',{timeZone:'Africa/Cairo',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
function toast(t){const el=panel.open?$('#msg'):$('#toast');el.textContent=t;clearTimeout(timer);timer=setTimeout(()=>el.textContent='',6500)}
async function api(action,b={}){
 if(demo)return preview(action,b)
 const auth=sessionStorage.getItem('desktop')
 const r=await fetch('/api/team',{method:'POST',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),'Content-Type':'application/json','X-Relay':'1'},body:JSON.stringify({...b,action})})
 const x=await r.json()
 if(!r.ok){if((r.status===401||r.status===403&&!['parse','audio','ask','speak'].includes(action))&&user){clear();login()}throw Object.assign(Error(x.error),{unavailable:x.unavailable})}
 return x
}
function clear(){personal=null;kind="";spoken=true;silence();chat=[];revision++;panel.close();user=data=null;event=query='';filter='all';page='home';demo=false;$('#toast').textContent=''}
function login(sign=false,desktopExpired=false){
 if(desktopExpired){
 root.innerHTML='<article class="wait">'+brand+'<h2>دي جلسة الجهاز المحلي</h2><a href="http://127.0.0.1:4180/">افتحي تسجيل دخول الفريق وطلب العضوية</a></article>'
 return
 }
 root.innerHTML=`<section class="login"><article>${brand}<h1>${sign?'طلب انضمام للفريق':'أهلًا بيك في الفريق'}</h1><p>إدارة الشراكات والفعاليات</p><form id="auth">${sign?'<label>الاسم<input name="name" maxlength="60" required></label>':''}<label>البريد الإلكتروني<input dir="ltr" type="email" autocomplete="email" name="email" required></label><label>كلمة المرور<input dir="ltr" type="password" autocomplete="${sign?'new':'current'}-password" name="password" minlength="10" required></label><button class="primary">${sign?'إرسال الطلب':'تسجيل الدخول'}</button></form>${btn(sign?'login':'signup',sign?'عندي حساب بالفعل':'طلب انضمام للفريق')}${btn('demo','استكشاف نسخة تجريبية','', 'soft')}<p id="info">${sign?'طلبك هيوصل لإدارة GDG مباشرة. الدخول بعد الموافقة، من غير رسالة تأكيد.':''}</p></article><div class="splash"><div class="orbit">${icon('mic')}</div><h1>كل محادثة ليها خطوة جاية.</h1><p>اتكلم، سجّل اللي حصل، وافتكر ميعاد المتابعة.</p></div></section>`
 $('#auth').onsubmit=async e=>{e.preventDefault();const submit=e.target.querySelector('button');submit.disabled=true;try{if(sign)await api('registrationReady');await api(sign?'signup':'login',Object.fromEntries(new FormData(e.target)));if(sign){login();$('#info').textContent='طلبك في انتظار موافقة إدارة GDG. بعد القبول سجّلي الدخول بنفس البيانات.'}else await start()}catch(err){toast(err.message)}finally{submit.disabled=false}}
}
async function start(){
 const rev=revision
 const me=await api('me')
 if(rev!==revision)return
 if(user&&user.id!==me.id){personal=null;chat=[]}
 user=me
 if(user.status!=='approved'){root.innerHTML=`<article class="wait">${brand}<h2>${user.status==='pending'?'طلبك في انتظار موافقة الإدارة':'الحساب غير متاح'}</h2>${btn('sync','تحقق من الحالة')}${btn('logout','خروج')}</article>`;return}
 root.innerHTML='<article class="wait">بنحمّل بيانات الفريق…</article>'
 try{data=await api('board')}catch(e){if(!user||revision!==rev)return;data={deals:[],orgs:[],error:e.message}}
 if(rev===revision&&user){render();if(data.waiting&&user.admin)void syncCompanies()}
}
const groups={all:'كل الصفقات',new:'لسه ما كلمناهمش',contacted:'تم التواصل',closed:'مغلقة',unknown:'تحتاج مراجعة',due:'متابعة مستحقة'}
const pages={home:'نظرة عامة',org:'دليل التواصل',pipe:'مسار الصفقات',tasks:'المتابعات',team:'إدارة الفريق'}
const byEvent=()=>data.deals.filter(d=>!event||d.event===event)
const scope=()=>byEvent().filter(d=>!kind||category(d)===kind)
const tasks=ds=>ds.flatMap(d=>d.tasks.map(t=>({...t,d}))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))
const due=t=>today(new Date(t.at))<=today()
const fits=(d,k)=>k==='all'||(k==='due'?d.tasks.some(due):group(d)===k)
const initials=n=>`<i>${esc(n.slice(0,1))}</i>`
function eventNames(){return [...new Set([...(data.events||[]),...data.deals.map(d=>d.event)])]}
function eventForm(){
 modal('إضافة إيفنت',`<label>اختاري إيفنت<select id="pickEvent">${opt('','كل الفعاليات',event)}${eventNames().map(n=>opt(n,n,event)).join('')}</select></label>${btn('pick','عرض الإيفنت','','soft')}<hr><label>اسم الإيفنت الجديد<input id="eventName" maxlength="100" placeholder="مثال — DevFest 2027"></label><small>${user.local?'اسم الإيفنت بيتحفظ على الجهاز وبيتسجل في HubSpot مع الصفقة الجديدة.':'بعد موافقة الإدارة، الإيفنت بيظهر في الفريق وبيوصل لـ HubSpot مع أول صفقة مرتبطة بيه.'}</small>${btn('storeEvent','حفظ الإيفنت','','primary')}`)
}
function dealForm(){
 modal('إضافة ديل',`<label>اسم الصفقة<input id="newName" maxlength="160" placeholder="اسم الشركة أو عنوان الاتفاق"></label>
 <label>الإيفنت<input id="newEvent" maxlength="100" list="eventOptions" value="${esc(event)}" placeholder="اختاري أو اكتبي اسم جديد"></label><datalist id="eventOptions">${eventNames().map(n=>opt(n,n,event)).join('')}</datalist>
 <label>شركة موجودة<select id="newOrg">${opt('','اختياري · اختاري من القائمة')}${data.orgs.map(c=>opt(c.id,c.name+' · #'+c.id)).join('')}</select></label>
 <label>أو اكتبي اسم الشركة<input id="companyName" maxlength="160" placeholder="مثال — شركة النور" dir="auto"></label>
 <small id="companyHint" role="status">لو الشركة جديدة هتتضاف بعد موافقة الإدارة.</small>
 <fieldset style="border:1px solid #d7dfe9;border-radius:14px;margin:16px 0;padding:12px">
 <legend>بيانات شخص التواصل · اختياري</legend>
 <label>اسم الشخص<input id="contactName" maxlength="160" dir="auto" autocomplete="off" placeholder="الاسم بالكامل"></label>
 <label>رقم التليفون<input id="contactPhone" type="tel" dir="ltr" maxlength="40" autocomplete="off" placeholder="رقم محلي أو دولي"></label>
 <label>البريد الإلكتروني<input id="contactEmail" type="email" dir="ltr" maxlength="254" autocomplete="off" placeholder="name@example.com"></label>
 <label>لينكدإن<input id="contactLinkedin" inputmode="url" dir="ltr" maxlength="1400" autocomplete="off" placeholder="linkedin.com/in/username"></label>
 <small>كل الخانات اختيارية. اكتبي المتاح أو سيبيها كلها فاضية. لو كتبتي رقم أو لينكدإن بس، الشخص الجديد هيتسجل مؤقتًا باسم «بدون اسم».</small>
 </fieldset>
 <label>نوع التواصل<select id="newType"><option value="">غير محدد</option><option>Sponsor</option><option>Speaker</option><option>Company</option></select></label>
 <label>المسار<select id="newPipe">${data.pipes.map(p=>opt(p.id,p.name)).join('')}</select></label>
 <label>المرحلة<select id="newStage"></select></label>
 <label>تفاصيل اختيارية<textarea id="newDesc" maxlength="3000"></textarea></label>
 ${btn('storeDeal',demo?'إضافة تجريبية':'إرسال للمراجعة','','primary')}`)
 const field=$('#companyName'),select=$('#newOrg'),hint=$('#companyHint')
 field.oninput=()=>{
 if(field.value.trim())select.value=''
 const matches=companyMatches(field.value)
 hint.textContent=!field.value.trim()?'اختاري شركة أو اكتبي اسمها.':matches.length>1?'فيه أكتر من شركة بنفس الاسم. اختاري من القائمة.':matches.length?'الشركة موجودة وهتترابط بالديل.':demo?'هتتضاف في التجربة فقط.':'هتتضاف شركة جديدة في HubSpot بعد موافقة الإدارة.'
 }
 select.onchange=()=>{if(select.value)field.value='';hint.textContent=select.value?'الديل هيتربط بالشركة المختارة.':'اختاري شركة أو اكتبي اسمها.'}
 if(demo)hint.textContent='التجربة مش بتغيّر بيانات HubSpot.'
 const refresh=()=>{$('#newStage').innerHTML=data.pipes.find(p=>p.id===$('#newPipe').value)?.steps.map(s=>opt(s.id,s.label)).join('')||''}
 $('#newType').value=kind;$('#newPipe').onchange=refresh;refresh()
}
function companyMatches(name){
 const key=s=>s.trim().replace(/\s+/g,' ').toLowerCase()
 return data.orgs.filter(c=>key(c.name)===key(name))
}
function chatLog(){return chat.map(m=>'<div class="bubble '+m.role+'">'+(m.source?'<small>'+esc(m.source)+'</small>':'')+esc(m.text)+'</div>').join('')}
function render(){
 const ds=scope(),count=tasks(ds).filter(due).length
 root.innerHTML=`<div class="shell"><aside>${brand}<nav>${Object.entries(pages).filter(([k])=>k!=='team'||user.admin).map(([k,v])=>btn(k,v,'',page===k?'active':'')).join('')}</nav><footer>${initials(user.name)}<div>${esc(user.name)}<small>${user.admin?'إدارة الفريق':'عضو'}</small></div>${btn('logout','خروج')}</footer></aside><section class="main">
 <div class="compactBrand">${brand}</div><header><div><small class="syncState">${demo?'وضع تجريبي • غير متصل بـ HubSpot':data.error?'الاتصال غير متاح':'آخر مزامنة مع HubSpot • '+fmt(new Date())}</small><h1>${pages[page]}</h1></div><div class="bar"><select id="event" aria-label="الفعالية">${opt('','كل الفعاليات',event)}${eventNames().map(x=>opt(x,x,event)).join('')}</select>${btn('sync','تحديث')}${btn('tasks',String(count),'','bell')}${btn('logout','خروج','','mobile')}</div></header>
 ${!data.error&&page!=='team'?`<div class="bar actions">${btn('createDeal',icon('add')+' إضافة ديل','','primary')}${btn('eventForm','＋ إضافة إيفنت','','soft')}${btn('ask','شات الفريق')}<small>${teamAI().map(service).join(' ← ')||(personal?'مفتاح شخصي':'مساعد مصري على جهازك')}</small></div>`:''}
 ${!demo&&!user.local?'<div class="bar actions">'+btn('inbox',user.admin?'مراجعة التعديلات':'طلباتي المعلقة','','soft')+btn('activity',user.admin?'سجل النشاط':'سجل طلباتي')+btn('aiSettings',user.admin?'مفاتيح الذكاء الاصطناعي للفريق':'إعدادات الذكاء الاصطناعي')+(user.admin?btn('password','تعيين كلمة المرور'):'')+'</div>':''}
 ${data.error?'<article>'+esc(data.error)+'</article>':''}
 ${page==='home'?`<section class="hero"><div><small>مساعد الفريق ✦</small><h2>إيه اللي حصل النهارده؟</h2><p>سجّل نتيجة المكالمة أو اسأل عن المتابعات الجاية.</p><div class="bar">${btn('mic','تسجيل تحديث','','lime')}${btn('ask','افتح الشات','','glass')}</div></div><div class="sound">${Array.from({length:33},(_,i)=>'<b style="height:'+Math.round(12+Math.abs(Math.sin(i*.55))*Math.sin(Math.PI*i/33)*95)+'px"></b>').join('')}</div></section>
 <div class='bar categories'>${Object.entries(kinds).map(([k,label])=>btn('kind',label+' · '+byEvent().filter(d=>!k||category(d)===k).length,k,kind===k?'primary':'soft')).join('')}</div><section class="stats">${['all','new','contacted','closed','due'].map(k=>btn('filter',`<small>${groups[k]}</small><strong>${ds.filter(d=>fits(d,k)).length}</strong>`,k,filter===k?'chosen':'')).join('')}</section>`:''}
 <section class="box"><div class="bar"><h3>${page==='home'?'صفقات الفريق':pages[page]}</h3>${page!=='team'?`<input type="search" id="search" placeholder="بحث باسم الشركة أو الشخص" value="${esc(query)}">${page==='home'?'<select id="filter">'+Object.entries(groups).map(([k,v])=>opt(k,v,filter)).join('')+'</select>':''}${btn('add','تحديث صفقة','','primary')}`:''}</div><div id="list"></div></section></section></div>`
 $('#event').onchange=e=>{event=e.target.value;chat=[];render()}
 if($('#search'))$('#search').oninput=e=>{query=e.target.value;list()}
 if($('#filter'))$('#filter').onchange=e=>{filter=e.target.value;render()}
 if(page==='team')members().catch(e=>toast(e.message));else list()
}
const badge=d=>`<span class="tag ${group(d)}">${esc(d.stage)}</span>`
function workLabel(d,full=false){
 if(demo||user.local)return ''
 const {owners,added,last,direct}=leadWork(d,data)
 const by=owners.length?owners.join('، '):'غير معيّن'
 return '<small class="leadOwner">'+(owners.length&&!direct?'مسؤول التواصل':'مسؤول الصفقة')+' · '+esc(by)+'</small>'+
 (d.pendingCompany?'<small>مستني ربط الشركة · '+esc(d.pendingCompany)+'</small>':'')+
 (added?'<small>أضافها · '+esc(added)+'</small>':'')+
 (last?'<small>'+(last.action==='done'?'آخر إتمام مهمة':'آخر تحديث')+' · '+esc(last.actor_name||'غير مسجّل')+(full?' · '+fmt(last.at):'')+'</small>':'')
}
function workHistory(d){
 const {history}=leadWork(d,data)
 if(!history.length)return ''
 return '<h3>نشاط الصفقة المعتمد</h3>'+history.map(c=>'<article><strong>'+esc(c.actor_name||'غير مسجّل')+'</strong> · '+esc(actions[c.action])+'<small>'+fmt(c.at)+'</small></article>').join('')
}
const row=d=>btn('detail',`<div class="who">${initials(d.name)}<div>${esc(d.name)}<small>${contactLabel(d)}</small>${workLabel(d)}</div></div><div>${esc(d.event)}<small>${esc(d.kind)}</small></div><div>${badge(d)}</div><div>${d.tasks.length?fmt(d.tasks[0].at):'—'}</div><span>‹</span>`,d.id,'row')
function list(){
 const hit=s=>normalize(s).includes(normalize(query)),ds=scope().filter(d=>hit([d.name,...d.companies,...d.people,d.kind,d.stage,...leadWork(d,data).owners,...leadWork(d,data).history.map(c=>c.actor_name)].join(' ')))
 let html=''
 if(page==='home'){
 const rows=ds.filter(d=>fits(d,filter))
 if(rows.length)html='<div class="row labels"><span>الصفقة / جهة الاتصال</span><span>الفعالية</span><span>المرحلة</span><span>المتابعة القادمة</span></div>'+rows.map(row).join('')
 }
 if(page==='org')html=directory()
 if(page==='pipe'&&ds.length)html='<div class="lanes">'+[...new Set(ds.map(d=>d.pipeline))].map(p=>{const list=ds.filter(d=>d.pipeline===p);return '<h4>'+esc(p||'مسار الفريق')+'</h4><div class="track">'+list[0].steps.map(s=>{const cards=list.filter(d=>d.stageId===s.id);return `<section><b>${esc(s.label)} · ${cards.length}</b>${cards.map(d=>btn('detail',esc(d.name)+'<small>'+esc(d.event)+'</small>'+workLabel(d),d.id)).join('')}</section>`}).join('')+'</div>'}).join('')+'</div>'
 if(page==='tasks')html=tasks(ds).map(t=>`<div class="task">${btn('detail',esc(t.title)+'<small>'+esc(t.d.name)+'</small>'+workLabel(t.d),t.d.id)}<span class="tag ${due(t)?'urgent':''}">${fmt(t.at)}</span>${btn('done','تمت',t.d.id+'|'+t.id,'soft')}</div>`).join('')
 $('#list').innerHTML=html||'<p class="empty">مفيش سجلات هنا حاليًا</p>'
}
async function members(b){
 const rows=await api(b?'access':'members',b)
 if(page!=='team'||!user?.admin)return
 const groups=[['pending','طلبات في انتظار الموافقة','مفيش طلبات جديدة'],['approved','أعضاء الفريق','لسه مفيش أعضاء مقبولين'],['blocked','طلبات مرفوضة وأعضاء موقوفين','مفيش حسابات موقوفة']]
 $('#list').innerHTML=groups.map(([status,title,empty])=>{
 const people=rows.filter(m=>m.status===status)
 return '<section class="membersGroup"><h3>'+title+' <span>'+people.length+'</span></h3>'+(
 people.map(m=>'<div class="memberRow"><div><strong>'+esc(m.name)+'</strong><small dir="ltr">'+esc(m.email)+'</small></div><div class="bar">'+
 (!demo&&!user.local?btn('memberWork','نشاط العضو',m.id,'soft'):'')+
 (status!=='approved'?btn('approve',status==='blocked'?'إعادة تفعيل':'قبول',m.id,'primary'):'')+
 (status!=='blocked'?btn('block',status==='approved'?'سحب الصلاحية':'رفض',m.id,'soft'):'')+
 '</div></div>').join('')||'<p>'+empty+'</p>')+'</section>'
 }).join('')

}
function modal(title,body){
 panel.innerHTML=`<header><h2>${esc(title)}</h2>${btn('close','✕')}</header>${body}<p id="msg" role="status"></p>`
 if(!panel.open)panel.showModal()
}
function detail(id){
 const d=data.deals.find(x=>x.id===id)
 modal(d.name,`${badge(d)}${workLabel(d,true)}${user.admin&&!demo&&!user.local?btn('assign','تعيين مسؤول الصفقة','deals:'+id,'soft'):''}<p>${esc([d.event,d.kind,...(d.companies||[]),...d.people].join(' · '))}</p><p class="text">${esc(d.desc)}</p><div class="bar">${btn('add','تسجيل تحديث',id,'primary')}${user.local?'':btn('editForm','تعديل الصفقة',id,'soft')+btn('archiveForm','حذف الصفقة',id,'danger')}</div><h3>المتابعات</h3>${d.tasks.map(t=>'<p>'+esc(t.title)+' · '+fmt(t.at)+'</p>').join('')||'لا توجد مهام'}${workHistory(d)}<h3>سجل الملاحظات</h3>${d.logs.map(l=>'<article><small>'+fmt(l.at)+'</small><p class="text">'+esc(l.text)+'</p></article>').join('')||'لا توجد ملاحظات'}`)
}
const editLabels={name:'اسم الصفقة',event:'الإيفنت',kind:'نوع التواصل',stage:'المرحلة',desc:'التفاصيل'}
function editForm(d){
 const kinds=['Sponsor','Speaker','Company']
 if(d.kind&&!kinds.includes(d.kind))kinds.unshift(d.kind)
 modal('تعديل الصفقة',`<label>اسم الصفقة<input id="edit-name" maxlength="160" value="${esc(d.name)}"></label>
 <label>الإيفنت<input id="edit-event" list="editEvents" maxlength="100" value="${esc(d.event)}"></label>
 <datalist id="editEvents">${eventNames().map(n=>opt(n,n)).join('')}</datalist>
 <label>نوع التواصل<select id="edit-kind">${opt('','غير محدد',d.kind)}${kinds.map(k=>opt(k,k,d.kind)).join('')}</select></label>
 <label>المرحلة<select id="edit-stage">${d.steps.map(s=>opt(s.id,s.label,d.stageId)).join('')}</select></label>
 <label>التفاصيل<textarea id="edit-desc" maxlength="3000">${esc(d.desc||'')}</textarea></label>
 <small>التعديل يخص الصفقة فقط. الشركة والأشخاص المرتبطين بيها هيفضلوا زي ما هم.</small>
 <div class="bar">${btn('edit',demo?'تعديل تجريبي':'إرسال التعديل للمراجعة',d.id,'primary')}${btn('detail','رجوع',d.id)}</div>`)
}
function archiveForm(d){
 modal('حذف الصفقة',`<h3>${esc(d.name)} · #${esc(d.id)}</h3><p>${esc(d.event)} · ${esc(d.stage)}</p>
 <p>${demo?'الحذف في المعاينة فقط.':'بعد موافقة الإدارة، الصفقة هتتنقل لسلة محذوفات HubSpot. الشركة وجهات الاتصال مش هيتحذفوا.'}</p>
 <div class="bar">${btn('archive',demo?'حذف تجريبي':'إرسال طلب الحذف',d.id,'danger')}${btn('detail','إلغاء',d.id)}</div>`)
}
async function manageDeal(action,id){
 const d=data.deals.find(x=>x.id===id)
 if(!d)throw Error('الصفقة مش موجودة. حدّثي الصفحة')
 if(action==='editForm')return editForm(d)
 if(action==='archiveForm')return archiveForm(d)
 const request={id,action,original:d.name,originalEvent:d.event,version:d.version,confirmed:true}
 if(action==='edit'){
 let changed=false
 for(const key of Object.keys(editLabels)){
 const before=key==='stage'?d.stageId:d[key]||''
 const value=$('#edit-'+key).value.trim()
 if(value===before.trim())continue
 if(!value&&!['kind','desc'].includes(key))throw Error('راجعي '+editLabels[key])
 request[key]=value;request['was_'+key]=before;changed=true
 }
 if(!changed)throw Error('مفيش تغييرات في الصفقة')
 }
 if(!confirm(reviewText(request)+'\n'+(demo?'تنفيذ في المعاينة؟':'إرسال الطلب لمراجعة الإدارة؟')))return
 await api(action,request)
 panel.close()
 if(demo){event='';kind='';filter='all';await start()}
 toast(demo?'تم في المعاينة فقط':'الطلب في انتظار موافقة الإدارة')
}
function editor(id='',ask=false){
 const ds=scope()
 modal(ask?'اسأل مساعد الفريق':'تسجيل تحديث',`<small>${demo?'تجربة مؤقتة • من غير ربط خارجي بالـ CRM':ask?'الأسئلة حسب الإيفنت المختار. الشات للقراءة فقط.':'راجعي الصفقة والمرحلة قبل إرسال الطلب للإدارة. التوقيت بتوقيت القاهرة.'}</small>
 ${ask?'<div class="bar">'+['أنا كلمت مين النهارده؟','مين لسه؟','إيه المتابعات؟'].map(q=>btn('quick',q,q,'soft')).join('')+'</div>':''}
 <textarea id="text" maxlength="4000" placeholder="${ask?'اسألي عن الفريق أو الصفقات…':'كلمت '+esc(ds[0]?.people[0]||'الشركة')+' وبعت العرض وعايز أتابع بكرة الساعة ١٠ الصبح'}"></textarea>
 <div class="bar">${demo&&!ask?btn('testModels','اختبار الموديلات'):''}${btn('speech',spoken?'إيقاف الرد الصوتي':'تشغيل الرد الصوتي')}${btn('voice',icon('mic')+' تسجيل صوتي') }${ask?btn('answer','اسأل','','primary'):btn('parse','فهم التحديث','','soft')}</div>
 <small>${hasAI()?'Gemini أولًا ثم Groq عند التعطّل. التسجيل والسؤال وآخر ٨ رسائل والتفاصيل اللازمة بتوصل للخدمة المستخدمة. الحفظ بعد موافقة الإدارة.':'التفريغ بـ Whisper على جهازك. راجعي الاسم والميعاد قبل إرسال الطلب.'}</small>
 ${canUseKey()?keyBox():''}
 ${ask?'<article class="text" id="answer">'+chatLog()+'</article>':`<label>الصفقة<select id="deal">${opt('','اختاري الصفقة',id)}${ds.map(d=>opt(d.id,d.name+' • '+d.event,id)).join('')}</select></label><label>المرحلة بعد التواصل<select id="stage"></select></label><label>متابعة اختيارية<input id="due" type="datetime-local"></label>${btn('save',demo?'حفظ تجريبي':'إرسال للمراجعة','','primary')}`}`)
 if(!ask){$('#deal').onchange=()=>steps();steps()}
}
function steps(stage){
 const d=scope().find(d=>d.id===$('#deal').value)
 $('#stage').innerHTML=opt('','بدون تغيير'+(d?' • '+d.stage:''),'')+(d?.steps||[]).map(s=>opt(s.id,s.label,stage)).join('')
}
async function understand(ask){
 const input=$('#text'),text=input.value.trim()
 if(!text)throw Error('اكتبي أو سجلي الأول')
 if(ask){
 let quick=questions(text,scope(),user.id)
 if(!hasAI()&&!quick&&!canUseKey()&&available('e5')){
 const intent=await infer('e5',text).catch(()=>'none')
 const report={tasks:'المتابعات',remaining:'مين لسه',today:'أنا كلمت مين النهارده'}[intent]
 if(report)quick=questions(report,scope(),user.id)
 }
 let answer=quick,source=''
 if(hasAI()){
 try{
 const response=await cloud('ask',{text,event,kind,history:chat.slice(-8)})
 answer=response.answer;source=service(response.provider)
 }catch(e){if(!$('#keyBox')||$('#keyBox').hidden)throw e}
 }else if(canUseKey())needKey()
 if(!source&&canUseKey()){
 if(answer&&input===$('#text')&&panel.open){
 chat.push({role:'human',text},{role:'bot',source:'محلي',text:answer})
 $('#answer').innerHTML=chatLog()
 }
 return
 }
 answer||='اسألي عن تواصل النهارده أو المتابعات أو مين لسه.'
 if(!source)source='محلي'
  if(input===$('#text')&&panel.open){
 speak(answer);chat.push({role:'human',text},{role:'bot',source,text:answer})
 chat=chat.slice(-30);$('#answer').innerHTML=chatLog();input.value='';$('#answer').scrollTop=$('#answer').scrollHeight
 }
 return
 }
 const selected=$('#deal'),chosen=selected.value
 const local=draft(text,scope(),chosen)
 let result=local,warning=''
 if(!hasAI()&&local.id&&!local.stage&&available('e5')&&localIntent(text).intent==='none'&&!/مش|ما |مفيش|رفض|محدش|لسه|متغيرش|مردوش|ش |الغي|بكره|هكلم|هبعت/.test(clean(text))){
 try{
 const guess=await infer('e5',text)
 if((guess==='proposal'&&/بعت|ارسل|sent/.test(clean(text)))||(guess==='contacted'&&/تليفون|رنّ?يت|مكالمه|ناقشت|قابلت|call/.test(clean(text))))result={...local,stage:stageFor(scope().find(d=>d.id===local.id),guess)}
 }catch{warning='استخدمت القواعد المحلية. '}
 }
 if(!hasAI()&&canUseKey())needKey()
 if(hasAI()){
 try{
 const remote=await cloud('parse',{text,event,chosen,kind})
 if(remote.id&&(!local.id||remote.id===local.id))result={...remote,due:local.due||remote.due}
 }catch{warning='استخدمت التحليل المحلي. '}
 }
 if(input!==$('#text')||input.value.trim()!==text||selected.value!==chosen)return
 const deal=scope().find(d=>d.id===result.id)
 selected.value=deal?.id||''
 steps(deal?result.stage:'')
 $('#due').value=cairoTime(result.due)?result.due:''
 const stage=deal?.steps.find(s=>s.id===result.stage)?.label
 const summary=warning+(deal?[deal.name,stage||'بدون تغيير المرحلة',result.clarification,$('#due').value.replace('T',' '),'راجعي التفاصيل وابعتي الطلب للإدارة'].filter(Boolean).join('، '):'اختاري الصفقة يدويًا لتجنب خلط الأسماء')
 toast(summary);speak(summary)
}
async function voice(button){
 if(recording){recording.stop();return}
 silence()
 const input=$('#text')
 const finish=async text=>{
 if(input!==$('#text'))return;recording=null;button.textContent='تسجيل صوتي'
 if(!panel.open||input!==$('#text'))return
 if(!text)return toast('الصوت مش واضح، جربي تاني أو اكتبي')
 input.value=(input.value+' '+text).trim()
 try{await understand(!!$('#answer'))}catch(e){toast(e.message)}
 }
 if(!hasAI()&&canUseKey())needKey()
 if(!hasAI()&&!available('whisper'))throw Error('استني لحد ما تحميل الصوت يخلص أو اكتبي التحديث')
 if((available('whisper')||hasAI())&&navigator.mediaDevices&&window.MediaRecorder){
 const stream=await navigator.mediaDevices.getUserMedia({audio:true})
 const release=()=>stream.getTracks().forEach(t=>t.stop())
 if(input!==$('#text')||!panel.open){release();return}
 try{
 const rec=new MediaRecorder(stream,{audioBitsPerSecond:64000}),parts=[]
 rec.ondataavailable=e=>parts.push(e.data)
 rec.onstop=async()=>{
 release();recording=null;button.textContent='جاري التفريغ…';button.disabled=true
 if(!panel.open||input!==$('#text'))return
 try{
 const blob=new Blob(parts,{type:rec.mimeType})
 if(!hasAI()&&available('whisper')){await finish(await transcribe(blob));return}
 const reader=new FileReader()
 const base64=await new Promise((ok,no)=>{reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=no;reader.readAsDataURL(blob)})
 const r=await cloud('audio',{data:base64,mime:rec.mimeType.split(';')[0]}).catch(async e=>{
 if(!available('whisper')||input!==$('#text'))throw e
 return {text:await transcribe(blob)}
 })
 await finish(r.text)
 }catch(e){button.textContent='تسجيل صوتي';toast(e.message)}finally{button.disabled=false}
 }
 rec.start();recording=rec;setTimeout(()=>{if(rec.state==='recording')rec.stop()},45000)
 }catch(e){release();throw e}
 }else{
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!Speech)throw Error('المتصفح مش بيدعم الإملاء. استخدمي الكيبورد أو فعّلي Gemini')
 const rec=new Speech();rec.lang='ar-EG';let transcript=''
 rec.onresult=e=>transcript=e.results[0][0].transcript
 rec.onend=()=>finish(transcript);rec.start();recording=rec
 }
 button.textContent='● إنهاء التسجيل'
}
panel.onclose=()=>{silence();recording?.stop();recording=null;panel.innerHTML=''}
function teamKeyControls(){
 return `<p>المفاتيح دي لكل أعضاء الفريق المقبولين. بنختبر كل مفتاح بطلب بسيط من غير بيانات الفريق قبل ما نحفظه مشفّر. استخدمي حسابات مجانية من غير فوترة.</p>
 ${['gemini','groq'].map(p=>`<article>
 <div class="bar"><strong>${service(p)}</strong><small id="status-${p}">${teamAI().includes(p)?'مضاف للفريق':'غير مضاف'}</small>
 <a target="_blank" rel="noreferrer" href="${p==='gemini'?'https://aistudio.google.com/api-keys':'https://console.groq.com/keys'}">إنشاء مفتاح</a></div>
 <label>مفتاح ${service(p)} للفريق<input dir="ltr" type="password" id="team-${p}" autocomplete="off" spellcheck="false" maxlength="1024" placeholder="API Key"></label>
 <div class="bar">${btn('saveTeamKey','اختبار وحفظ للفريق',p,'primary')}<span id="remove-${p}">${teamAI().includes(p)?btn('removeTeamKey','إزالة',p):''}</span></div>
 <small role="status" id="result-${p}"></small></article>`).join('')}
 <small>الحفظ بيستبدل مفتاح الخدمة دي بس. المفتاح المحفوظ مش بيظهر تاني. الإزالة بتوقف استخدامه هنا فقط.</small>`
}
async function click(a,v,button){
 if(['editForm','archiveForm','edit','archive'].includes(a))return manageDeal(a,v)
 if(['password','changePassword','inbox','acceptChange','retryCreate','denyChange','assign','assignSave'].includes(a))return adminAction(a,v)
 if(a==='activity'||a==='memberWork')return activity(v)
 if(a==='aiSettings'&&canUseKey()){
 await refreshAI()
 if(!user)return
 modal(user.admin?'مفاتيح الذكاء الاصطناعي للفريق':'إعدادات الذكاء الاصطناعي',`<p>الأولوية لـ Gemini، وبعده Groq تلقائيًا. لو الاتنين مش متاحين هتقدر تدخل مفتاحك وقت الطلب.</p>
 ${user.admin?teamKeyControls():['gemini','groq'].map(p=>'<p>'+service(p)+' — '+(teamAI().includes(p)?'مفتاح الفريق مضاف':'مفتاح الفريق مش مضاف')+'</p>').join('')}
 ${personal?btn('forgetKey','إزالة مفتاحي الشخصي'):''}${user.admin?'':keyBox()}`)
 if(!user.ai&&!personal&&!user.admin)needKey()
 return
 }
 if((a==='saveTeamKey'||a==='removeTeamKey')&&user.admin&&canUseKey()){
 const input=$('#team-'+v),out=$('#result-'+v),remove=a==='removeTeamKey'
 const key=remove?'':readKey(v,input.value)
 if(!remove&&!key)throw Error('دخّلي مفتاح '+service(v))
 if((remove||teamAI().includes(v))&&!confirm((remove?'إزالة':'استبدال')+' مفتاح '+service(v)+' للفريق كله؟'))return
 input.value='';input.disabled=true
 out.textContent=remove?'جاري الإزالة…':'جاري الاختبار والحفظ…'
 try{
 await api(a,remove?{provider:v,confirmed:true}:{provider:v,key})
 await refreshAI()
 if(!out.isConnected)return
 $('#status-'+v).textContent=teamAI().includes(v)?'مضاف للفريق':'غير مضاف'
 $('#remove-'+v).innerHTML=teamAI().includes(v)?btn('removeTeamKey','إزالة',v):''
 out.textContent=remove?'اتشال مفتاح الفريق.':'نجح الاختبار واتحفظ المفتاح للفريق.'
 render()
 }catch(e){out.textContent=e.message}finally{input.disabled=false}
 return
 }
 if(a==='useKey'&&canUseKey()){
 const field=$('#apiKey'),p=$('#provider').value,key=readKey(p,field.value)
 field.value=''
 button.textContent='بنجرب المفتاح…'
 const candidate={[p]:key}
 try{
 const result=await api('checkKey',{personal:candidate})
 if(field!==$('#apiKey')||!panel.open||result.provider!==p)return
 personal=candidate
 $('#keyBox').hidden=true
 render()
 if(!$('#text'))panel.close()
 toast('المفتاح اشتغل. جرّبي طلبك تاني.')
 }finally{button.textContent='اختبار واستخدام المفتاح'}
 return
 }
 if(a==='forgetKey'){personal=null;panel.close();render();toast('اتشال المفتاح الشخصي');return}
 if(a==='close'){panel.close();return}
 if(a==='demo'){clear();demo=true;return start()}
 if(a==='logout'){try{await api('logout')}finally{sessionStorage.removeItem('desktop');clear();login()}return}
 if(a==='signup'||a==='login')return login(a==='signup')
 if(a==='sync')return page==='team'?members():start()
 if(a==='kind'){kind=v;query='';filter='all';chat=[];render();return}
 if(a in pages){kind='';chat=[];page=a;query='';filter='all';render();return}
 if(a==='filter'){filter=v;list();$('#filter').value=v;document.querySelectorAll('.stats button').forEach(b=>b.classList.toggle('chosen',b.dataset.v===v));return}
 if(a==='eventForm')return eventForm()
 if(a==='createDeal')return dealForm()
 if(a==='pick'||a==='storeEvent'||a==='storeDeal'){
 let name=a==='pick'?$('#pickEvent').value:(a==='storeEvent'?$('#eventName'):$('#newEvent')).value.trim()
 if(a!=='pick'&&!name)throw Error('اكتبي اسم الإيفنت')
 name=eventNames().find(x=>normalize(x)===normalize(name))||name
 if(a==='storeEvent'&&!eventNames().includes(name))await api('newEvent',{name,confirmed:true})
 if(a==='storeDeal'){
 const typed=$('#companyName').value.trim().replace(/\s+/g,' '),matches=typed?companyMatches(typed):[]
 if(matches.length>1)throw Error('فيه أكتر من شركة بنفس الاسم. اختاري الشركة من القائمة.')
 const record={name:$('#newName').value.trim(),event:name,company:matches[0]?.id||$('#newOrg').value,companyName:matches.length?'':typed,kind:$('#newType').value,stage:$('#newStage').value,pipeline:$('#newPipe').value,desc:$('#newDesc').value.trim()}
 if(!record.name||!record.stage)throw Error('أكملي اسم الصفقة والمرحلة')
 const contact=contactFields({contactName:$('#contactName').value,contactPhone:$('#contactPhone').value,contactEmail:$('#contactEmail').value,contactLinkedin:$('#contactLinkedin').value})
 Object.assign(record,contact)
 if(Object.values(contact).some(Boolean)&&!record.company&&!record.companyName&&!confirm('مفيش شركة محددة. نربط الشخص بالديل بس؟'))return
 if(data.deals.some(d=>normalize(d.name)===normalize(record.name)&&d.event===name))throw Error('فيه صفقة بنفس الاسم في الإيفنت ده')
 await api('create',{...record,confirmed:true})
 }
 if(!demo&&a==='storeEvent'&&eventNames().includes(name))throw Error('الإيفنت ده موجود بالفعل')
 if(!demo&&a!=='pick'){panel.close();toast('الطلب في انتظار موافقة الإدارة');return}
 panel.close();kind='';event=name;chat=[];filter='all';page='home';query=''
 if(a==='pick')render();else{await start();toast(demo?'تمت الإضافة في المعاينة فقط':a==='storeDeal'?'اتسجلت الصفقة في HubSpot':'اتسجّل الإيفنت للفريق')}
 return
 }
 if(a==='detail')return detail(v)
 if(a==='approve'||a==='block'){if(confirm(a==='approve'?'السماح للعضو بالاطلاع على بيانات الفريق وإرسال طلبات تعديل؟':'تأكيد منع الوصول؟'))await members({id:v,status:a==='approve'?'approved':'blocked'});return}
 if(a==='ask'||a==='add'||a==='mic'){if(data.error)throw Error(data.error);if(!hasAI()&&canUseKey())await refreshAI();if(!user)return;editor(v,a==='ask');if(a==='mic')await voice($('[data-act=voice]'));return}
 if(a==='speech'){
 
 spoken=!spoken
 button.textContent=spoken?'إيقاف الرد الصوتي':'تشغيل الرد الصوتي'
 if(spoken)speak($('#answer')&&chat.length?chat.at(-1).text:'معاكي، اتفضلي')
 else silence()
 return
 }
 if(a==='testModels'){
 if(!available('whisper')||!available('e5'))throw Error('استني لما تحميل الموديلات يخلص')
 button.textContent='بنجرب التفريغ وفهم النص…'
 try{
 const voiceBank=await (await fetch('/voice.json')).json()
 const sample=new Blob([Uint8Array.from(atob(voiceBank.test),c=>c.charCodeAt(0))],{type:'audio/mpeg'})
 const transcript=await transcribe(sample)
 if($('#text'))$('#text').value=transcript
 button.textContent='تجربة تصنيف E5…'
 const guess=await infer('e5','اتصلت بنور')
 const negative=await infer('e5','لسه مكلمناش حد')
 const result=document.createElement('p')
 result.textContent='تجربة صوتية: كلمت نور وبعت العرض وهتابع بكرة الساعة تلاتة العصر. قارني الكلام بالنص المفرّغ فوق. تصنيف «اتصلت بنور»: '+(guess==='contacted'?'تم التواصل':'غير محدد')+'، وتصنيف «لسه مكلمناش حد»: '+(negative==='none'?'بدون تعديل':'راجعي النتيجة')
 panel.querySelector('.testResult')?.remove()
 result.className='testResult'
 button.closest('.bar').after(result)
 }finally{button.textContent='اختبار الموديلات'}
 return
 }
 if(a==='voice')return voice(button)
 if(a==='quick')$('#text').value=v
 if(['answer','quick','parse'].includes(a))return understand(a!=='parse')
 if(a==='done'){
 const [id,task]=v.split('|')
 if(!confirm('إرسال طلب إتمام المهمة للإدارة؟'))return
 await api('done',{id,task,taskTitle:data.deals.find(d=>d.id===id)?.tasks.find(t=>t.id===task)?.title||'',confirmed:true})
 }else if(a==='save'){
 if(recording||$('[data-act=voice]').disabled)throw Error('استني انتهاء التسجيل')
 const d=scope().find(d=>d.id===$('#deal').value)
 if(!d)throw Error('اختاري صفقة')
 const note=$('#text').value.trim(),due=cairoTime($('#due').value)
 if($('#due').value&&(!due||Date.parse(due)<=Date.now()))throw Error('اختاري وقتًا صحيحًا في المستقبل')
 if(!note&&!due)throw Error('أضيفي نتيجة المكالمة أو موعد متابعة')
 const stage=$('#stage').value||d.stageId
 if(!demo&&!confirm(['إرسال التحديث لمراجعة الإدارة',d.name+' • '+d.event,'المرحلة: '+(d.steps.find(s=>s.id===stage)?.label||d.stage),'المتابعة: '+(due?fmt(due):'بدون إضافة متابعة'),note].join('\n')))return
 button.textContent=demo?'جارٍ الحفظ…':'جارٍ إرسال الطلب…'
 try{await api('save',{id:d.id,before:d.stageId,stage,note,due,confirmed:true})}
 finally{button.textContent=demo?'حفظ تجريبي':'إرسال للمراجعة'}
 panel.close()
 }else return
 await start();toast(demo?'تم التعديل في المعاينة فقط':'الطلب في انتظار موافقة الإدارة');if(!demo)speak('طلب','queued')
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]')
 if(!b||busy)return
 busy=true;b.disabled=true
 try{await click(b.dataset.act,b.dataset.v,b)}catch(err){toast(err.message)}finally{busy=false;b.disabled=false}
})
let linking=false,nextLink=0,afterCompany=''
async function syncCompanies(){
 if(!user?.admin||demo||user.local||linking||!data?.waiting||Date.now()<nextLink)return
 const rev=revision
 linking=true;nextLink=Date.now()+60000
 try{
 const result=await api('syncCompanies',{after:afterCompany})
 afterCompany=result.after||''
 if(result.linked&&rev===revision&&user?.admin){
 const fresh=await api('board')
 if(rev===revision&&user?.admin&&!panel.open&&!busy){data=fresh;render();toast('تم ربط الشركة في HubSpot')}
 }
 }catch(e){if(rev===revision&&user)toast(e.message)}finally{linking=false}
}
setInterval(()=>{if(!document.hidden&&!panel.open&&!busy)void syncCompanies()},65000)
setInterval(async()=>{
 if(user&&data&&!busy&&!panel.open&&!document.hidden&&page!=='team'){
 const rev=revision
 try{const result=await api('board');if(rev===revision&&user&&!panel.open&&!busy&&!document.activeElement.matches('input,select')){data=result;render()}}catch(e){toast(e.message)}
 }
},180000)
setInterval(()=>{if(user?.admin&&page==='team'&&!document.hidden&&!busy&&!panel.open)members().catch(e=>toast(e.message))},30000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})
if(location.hash.includes('access_token'))history.replaceState(null,'','/')
async function boot(){
 if(location.hash.startsWith('#owner=')){
 const grant=location.hash.slice(7)
 history.replaceState(null,'','/')
 await api('ownerLogin',{grant})
 page='team'
 await start()
 if(user?.admin)await adminAction('password')
 return
 }
 if(location.hash.startsWith('#desktop=')){
 const grant=location.hash.slice(9)
 history.replaceState(null,'','/')
 const {session}=await api('desktop',{grant})
 sessionStorage.setItem('desktop',session)
 }
 return start()
}
boot().catch(e=>{if(e.message.includes('Start-GDGOC.cmd')){sessionStorage.removeItem('desktop');return login(false,true)}login();if(location.origin==='http://127.0.0.1:4173'&&e.message.includes('إعدادات تسجيل')){login();$('#auth').remove();$('[data-act=signup]').remove();$('#info').innerHTML='<a href="http://127.0.0.1:4180/">افتحي تسجيل دخول الفريق وطلب العضوية</a>'}else if(e.message.includes('إعدادات تسجيل'))$('#info').textContent='الدخول الحقيقي يحتاج إعداد الحساب. تقدري تستكشفي النسخة التجريبية دلوقتي.';else if(e.message!=='سجلي الدخول')toast(e.message)})

function responsible(type,item){
 const a=data.assignments?.find(x=>x.target===type+':'+item.id)
 return a?.name||(item.owner?'مسؤول HubSpot رقم '+item.owner:'غير معيّن')
}
function contactLabel(d){
 if(!d.personIds||!user.local)return esc(d.people.join('، ')||d.kind)
 return d.personIds.map(id=>data.persons.find(p=>p.id===id)).filter(Boolean).map(p=>esc(p.name)+' · '+esc(responsible('contacts',p))).join('<br>')||esc(d.kind)
}
function directory(){
 const hit=s=>normalize(s).includes(normalize(query))
 const renderEntry=(type,item)=>{
 const target=type+':'+item.id,owner=responsible(type,item)
 const linked=scope().filter(d=>(type==='contacts'?d.personIds:d.ids)?.includes(item.id))
 if((event&&!linked.length)||!hit([item.name,owner,...linked.map(d=>d.name)].join(' ')))return ''
 return '<div class="memberRow"><div><strong>'+esc(item.name)+'</strong><small>المسؤول · '+esc(owner)+'</small></div>'+
 (user.admin&&!demo?btn('assign','تعيين مسؤول',target,'soft'):'')+'</div>'+(linked.length?'<details><summary>الصفقات المرتبطة · '+linked.length+'</summary>'+linked.map(row).join('')+'</details>':'')
 }
 return [['companies','الشركات',data.orgs],['contacts','الأشخاص',data.persons||[]]].map(([type,title,entries])=>{
 const html=entries.map(x=>renderEntry(type,x)).join('')
 return html?'<section class="membersGroup"><h3>'+title+'</h3>'+html+'</section>':''
 }).join('')
}
function reviewText(p,past=false){
 p=Object.fromEntries(Object.entries(p).filter(([,value])=>typeof value==='string'))
 const deal=data.deals.find(d=>d.id===p.id)
 if(p.action==='archive'||p.action==='edit'){
 const title=actions[p.action]+' · '+p.original+' #'+p.id+' · '+p.originalEvent
 if(p.action==='archive')return title+'\nنقل الصفقة فقط لسلة محذوفات HubSpot'
 const value=(key,v)=>key==='stage'?(deal?.steps.find(s=>s.id===v)?.label||v):v||'فارغ'
 return [title,...Object.keys(editLabels).filter(k=>Object.hasOwn(p,k)).map(k=>editLabels[k]+' · من «'+value(k,p['was_'+k])+'» إلى «'+value(k,p[k])+'»')].join('\n')
 }
 const pipe=data.pipes?.find(x=>x.id===p.pipeline)
 const stage=(deal?.steps||pipe?.steps||[]).find(s=>s.id===p.stage)?.label||p.stage
 return [({save:'تحديث صفقة',create:'إضافة صفقة',done:'إتمام مهمة',newEvent:'إضافة إيفنت للفريق'})[p.action],
 p.id&&((deal?.name||'صفقة')+' #'+p.id),p.name,p.event||deal?.event,p.kind,deal?.people.join('، '),
 p.company&&('الشركة · '+(data.orgs.find(c=>c.id===p.company)?.name||p.company)+' #'+p.company),p.companyName&&('الشركة · '+p.companyName+(past?'':' (هتتضاف لو مش موجودة)')),pipe?.name,
 past?(p.before&&'المرحلة وقت الطلب · '+(deal?.steps.find(x=>x.id===p.before)?.label||p.before)):deal?.stage&&'المرحلة الحالية · '+deal.stage,stage&&'المرحلة المطلوبة · '+stage,p.task&&((deal?.tasks.find(t=>t.id===p.task)?.title||p.taskTitle||'مهمة')+' #'+p.task),
 p.contactName&&'شخص التواصل · '+p.contactName,p.contactPhone&&'التليفون · '+p.contactPhone,p.contactEmail&&'الإيميل · '+p.contactEmail,
 p.contactLinkedin&&'لينكدإن · '+p.contactLinkedin,
 !past&&(p.contactName||p.contactEmail||p.contactPhone||p.contactLinkedin)&&'بعد الموافقة هنربط الشخص بالديل'+(p.company||p.companyName?' والشركة':' فقط')+' ونكمّل البيانات الناقصة لو موجود.',
 p.due&&'المتابعة · '+fmt(p.due),p.note,p.desc].filter(Boolean).join('\n')
}
function adminEvent(e){
 const status={pending:'معلّق',approved:'مقبول',blocked:'موقوف'}
 if(e.action==='assign'){
 const [type,id]=e.target.split(':')
 const entries={contacts:data.persons,companies:data.orgs,deals:data.deals}[type]
 const label=entries?.find(x=>x.id===id)?.name||e.target
 return 'تغيير مسؤول '+label+' · من '+(e.previous||'غير معيّن')+' إلى '+(e.subject||'غير معيّن')
 }
 if(e.action==='member')return 'صلاحية '+e.target+' · من '+status[e.previous]+' إلى '+status[e.subject]
 return ({key_insert:'إضافة مفتاح ',key_update:'استبدال مفتاح ',key_delete:'إزالة مفتاح '})[e.action]+service(e.target)
}
async function activity(member=''){
 const {requests,events}=await api('activity')
 const items=requests.filter(r=>!member||r.author===member).map(r=>{
 const author=r.author_name||r.relay_members?.name||'غير مسجّل'
 const p=r.payload,body=reviewText(p,true)
 const decision=r.reviewed_at?(r.reviewer_name||'اسم المراجع غير مسجّل')+' · '+fmt(r.reviewed_at):''
 const line=author+' · '+actions[p.action]
 const email=user.admin?r.relay_members?.email:''
 return {at:r.reviewed_at||r.created_at,status:r.status,search:[line,email,body,decision,states[r.status],r.result_id].join(' '),
 html:'<article class="review"><span class="tag">'+esc(states[r.status])+'</span><p><strong>'+esc(line)+'</strong></p><small>'+esc(email||'')+' · أرسل الطلب '+fmt(r.created_at)+'</small><p class="text">'+esc(body)+(r.result_id?' #'+esc(r.result_id):'')+'</p>'+(decision?'<small>المراجعة · '+esc(decision)+'</small>':'')+'</article>'}
 })
 for(const e of events.filter(e=>!member||e.actor===member)){
 const line=adminEvent(e),name=e.actor_name||'غير مسجّل'
 items.push({at:e.at,status:'admin',search:name+' '+line,html:'<article class="review"><strong>'+esc(name)+'</strong><small>'+fmt(e.at)+'</small><p>'+esc(line)+'</p></article>'})
 }
 items.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
 modal(member?'نشاط العضو':user.admin?'سجل نشاط الفريق':'سجل طلباتي','<label>بحث بالاسم أو الصفقة أو التعديل<input type="search" id="activitySearch"></label><label>الحالة<select id="activityState">'+opt('','الكل','')+Object.entries(states).map(([k,v])=>opt(k,v,'')).join('')+(user.admin?opt('admin','إجراءات الإدارة',''):'')+'</select></label><div id="activityRows"></div>')
 const draw=()=>{
 const q=normalize($('#activitySearch').value),status=$('#activityState').value
 const rows=items.filter(r=>(!status||r.status===status)&&normalize(r.search).includes(q))
 $('#activityRows').innerHTML='<small>عدد النتائج · '+rows.length+'</small>'+rows.map(r=>r.html).join('')
 }
 $('#activitySearch').oninput=draw;$('#activityState').onchange=draw;draw()
}
let reviewItems=new Map()
async function inbox(){
 const rows=await api('changes')
 reviewItems=new Map(rows.map(r=>[r.id,r.payload]))
 modal(user.admin?'مراجعة التعديلات':'طلباتي المعلقة',rows.map(r=>{
 const pending=r.status==='pending',p=r.payload
 return '<article class="review"><strong>بعت الطلب · '+esc(r.author_name||r.relay_members?.name)+' · '+esc(r.relay_members?.email)+'</strong><small>'+fmt(r.created_at)+'</small><p class="text">'+esc(reviewText(p))+'</p>'+
 (r.status==='company_pending'?'<small>الديل اتضاف في HubSpot. ربط الشركة لسه مستني صلاحية إنشاء الشركات أو ظهور الشركة بنفس الاسم. المحاولة تلقائية مع فتح داش الإدارة.</small>':
 r.status==='check'&&p.action==='create'&&!r.result_id&&user.admin?'<small>اتأكدي إن الديل مش موجود في HubSpot قبل إعادة المحاولة. لو صلاحية إنشاء الشركات ناقصة، الربط هيكمل لاحقًا.</small>'+btn('retryCreate','إعادة محاولة الإضافة',r.id,'soft'):
 (pending&&user.admin?'<div class="bar">'+btn('acceptChange',p.action==='archive'?'تأكيد الحذف من HubSpot':p.action==='newEvent'?'تأكيد إضافة الإيفنت':'تأكيد وإرسال لـ HubSpot',r.id,p.action==='archive'?'danger':'primary')+btn('denyChange','رفض',r.id,'soft')+'</div>':'<small>'+(pending?'في انتظار الإدارة':r.status==='sending'?'جاري الإرسال أو التحقق':'راجعي السجل يدويًا قبل إعادة الطلب')+'</small>'))+'</article>'
 }).join('')||'<p>مفيش تعديلات في انتظار المراجعة.</p>')
}
async function adminAction(a,v){
 if(a==='inbox')return inbox()
 if(a==='acceptChange'||a==='retryCreate'||a==='denyChange'){
 const retry=a==='retryCreate',send=a!=='denyChange'
 const p=reviewItems.get(v)
 if(!p)throw Error('افتحي قائمة الطلبات من جديد')
 const specific=['edit','archive'].includes(p.action)
 if(!confirm(retry?'إعادة إضافة '+p.name+' بعد التأكد من عدم التكرار؟':send?(specific?reviewText(p)+'\n':'')+(p.action==='archive'?'تأكيد نقل الصفقة دي لسلة المحذوفات؟':'تنفيذ التعديل المعروض الآن؟'):'رفض التعديل من غير تنفيذه؟'))return
 let result
 try{result=await api('review',{id:v,confirmed:true,decision:retry?'retry':send?'accept':'reject',confirmDeal:send&&specific?p.action+':'+p.id:undefined})}
 catch(e){if(user&&panel.open)await inbox();throw e}
 panel.close()
 if(result.id){page='home';filter='all';kind='';event='';query='';chat=[]}
 await start()
 if(result.id&&!data?.deals?.some(d=>d.id===result.id))return toast('HubSpot أكّد الإضافة برقم '+result.id+'، حدّثي الداش بعد لحظات.')
 toast(result.companyPending?'اتضاف الديل. مستني ربط الشركة تلقائيًا.':send?'تم تنفيذ التعديل':'تم رفض الطلب')
 if(send&&p.action!=='newEvent'&&!result.companyPending)speak('إرسال','sent')
 return
 }
 if(a==='assign'){
 const rows=[user,...(await api('members')).filter(x=>x.status==='approved')]
 const current=data.assignments?.find(x=>x.target===v)?.member
 const item=(v.startsWith('deals:')?data.deals:v.startsWith('contacts:')?data.persons:data.orgs).find(x=>x.id===v.split(':')[1])
 modal((v.startsWith('deals:')?'مسؤول الصفقة · ':'مسؤول التواصل · ')+item.name,'<label>عضو الفريق<select id="memberChoice">'+opt('',v.startsWith('deals:')?'استخدام مسؤولي جهات الاتصال':'بدون تعيين',current)+rows.map(m=>opt(m.id,m.name+' • '+m.email,current)).join('')+'</select></label><small>تعيين داخلي في الفريق. لا يغيّر مالك السجل في HubSpot.</small>'+btn('assignSave','تأكيد التعيين',v,'primary'))
 return
 }
 if(a==='assignSave'){
 await api('assign',{target:v,member:$('#memberChoice').value})
 panel.close();await start();toast('تم تحديث مسؤول التواصل');return
 }
 if(a==='password'){
 modal('تعيين كلمة مرور حساب GDG','<p>اختاري كلمة مرور للتطبيق فقط، مختلفة عن كلمة مرور Gmail.</p><p dir="ltr"><strong>'+esc(user.email)+'</strong></p><label>كلمة المرور الجديدة<input id="pw1" type="password" autocomplete="new-password"></label><label>تأكيد كلمة المرور<input id="pw2" type="password" autocomplete="new-password"></label><small>١٢ حرف على الأقل. احتفظي بيها للدخول بعد كده.</small>'+btn('changePassword','حفظ كلمة المرور','','primary'))
 return
 }
 if(a==='changePassword'){
 const password=$('#pw1').value
 if(password.length<12||password!==$('#pw2').value)throw Error('راجعي الطول وتطابق كلمة المرور')
 const result=await api('password',{password})
 modal('تم تغيير كلمة المرور','<p>'+esc(result.verified?'تم اختبار تسجيل الدخول بكلمة المرور الجديدة بنجاح.':'تم الحفظ. سجلي الدخول بكلمة المرور الجديدة في المرة الجاية.')+'</p><p dir="ltr">'+esc(user.email)+'</p>'+btn('close','تمام','','primary'))
 }
}

