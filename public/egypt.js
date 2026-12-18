import {normalize,today,cairoTime,match} from './core.js'
const tokens=new Set(normalize('انا احنا الفريق التيم كلمت كلمنا اتصلت اتكلمت تواصلت مع بعنا بعت بعتنا وبعت وبعتنا باعت بعتلهم ارسلت العرض عرض البروبوزال proposal sent follow up call اتفقنا واتفقنا قفلنا وقفلنا اكدوا أكد أكدوا واكدوا نهائي خلاص تم تمت تعاقدنا وافق وافقوا ووافقوا موافق موافقين مبدئيا لسه رفض رفضوا مش ما متفقناش ماوافقوش محدش مردوش رد ردوا ردش ما ردوش مفيش رد كلمني اكلمهم اكلمه اكلمها ارجعلهم ارجع اتصل عليهم تاني هتابع وهتابع نتابع تابع متابعة فكرني وفكرني ذكرني عايز عايزه بعد بكره وبكره بكرة النهارده اليوم غدا الصبح صباحا بالليل بليل مساء مساءً العصر عصرا الضهر الظهر المغرب الساعه الساعة على الساعه حوالي ونص وربع الا ربع واحده اتنين تلاته اربعه خمسه سته سبعه تمانيه تسعه عشره حداشر اتناشر دقيقه ساعه يوم يومين ايام اسبوع السبت الاحد الاتنين الاثنين التلات الثلاثاء الاربع الاربعاء الخميس الجمعه الجاي الجايه مين ايه عملنا فين ناقص باقي متابعات متاخره متابعه كلمتهم كلمناهم مكلمناش مكلمتش الشركات الصفقات الديل متى امتى من غير متعملش متسجلش متغيرش لا الغي مفيش تلغي').split(' '))
export const clean=s=>normalize(s).replace(/[٠-٩]/g,n=>'٠١٢٣٤٥٦٧٨٩'.indexOf(n)).replace(/[^\p{L}0-9:]+/gu,' ').trim()
export const intentWords=s=>clean(s).split(' ').filter(w=>tokens.has(w)||/^\d{1,2}(:\d\d)?$/.test(w)).slice(0,100).join(' ')
export const confirmed=s=>['اكد الحفظ','اكدي الحفظ','ايوه اكد الحفظ','ايوه احفظ','ايوه احفظي','تاكيد الحفظ'].includes(clean(s))
export function localIntent(s,now=new Date()){
 const q=clean(s).replace(/بكره|بكرا|بوقره/g,'بكره').replace(/ثلاثه|تلاتا/g,'تلاته')
 let intent='none',due=''
 if(/متغيرش|متسجلش|متعملش|الغي|مش موافق|مردوش|ما ردوش|محدش|ماوافقوش|رفض|مش هنبعت|مبعتش|مكلمتش|مكلمناش|لسه مكلمناش|ما كلمناش|ما بعتش|مبعتناش|ما اتصلتش|ماتصلتش|مش هكلم|مش هتواصل|لسه هنبعت|ما كلمتش/.test(q))return {intent,due}
 if(/قفلنا|تم الاتفاق النهائي|اكدوا نهائي/.test(q))intent='confirmed'
 else if(/(بعت|بعثت|ارسل|بعتلهم).*?(عرض|بروبوزال|بروپوزال|بروبوزل|proposal)/.test(q))intent='proposal'
 else if(/كلمت|كلمنا|اتصلت|تواصلت|اتكلمت/.test(q))intent='contacted'
 const days=/بعد بكره|بعد يومين/.test(q)?2:/بكره|غدا/.test(q)?1:/النهارده|اليوم/.test(q)?0:-1
 const hour=q.match(/(?:الساعه|ساعه) (\d{1,2}|واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|حداشر|اتناشر)(?::(\d\d))?/)
 if(days>=0&&hour&&/تابع|متابع|فكرني|ذكرني|اكلم|ارجع|اتصل/.test(q)&&!/مش هتابع|من غير متابع|متفكرنيش/.test(q)){
 let h=Number(hour[1])||'صفر واحده اتنين تلاته اربعه خمسه سته سبعه تمنيه تسعه عشره حداشر اتناشر'.replace('تمنيه','تمانيه').split(' ').indexOf(hour[1])
 const pm=/مساء|عصرا|العصر|الضهر|الظهر|المغرب|بالليل|بليل/.test(q)
 if(h<12&&pm)h+=12
 else if(h===12&&/الصبح|صباحا|بالليل|بليل/.test(q))h=0
 else if(h<13&&!pm&&!/الصبح|صباحا/.test(q))return {intent,due}
 const day=new Date(today(now)+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+days)
 const m=hour[2]||(/ونص/.test(q)?'30':/وربع/.test(q)?'15':'00')
 const val=today(day)+'T'+String(h).padStart(2,'0')+':'+m
 if(!/الا ربع/.test(q)&&Date.parse(cairoTime(val))>now.getTime())due=val
 }
 return {intent,due}
}
export function resolveDeal(text,rows,chosen){
 const aliases={domty:'دومتي',bika:'بيكا',oyo:'اويو',sahm:'سهم',clary:'كلاري',parkville:'باركفيل',juhayna:'جهينه',edita:'اديتا',mondelez:'مونديليز',cadbury:'كادبوري',etoile:'ايتوال',ahmed:'احمد',mahmoud:'محمود',farida:'فريده',nourhan:'نورهان',shady:'شادي'}
 const hits=match(clean(text).replace(/(اتصلت|تواصلت) ب(\S+)/g,'$1 $2'),rows.map(d=>{
 const words=[d.name,...d.companies,...d.people].join(' ').toLowerCase().split(/[^\p{L}]+/u)
 return {...d,alias:[...words.map(w=>aliases[w]).filter(Boolean),...d.people.map(n=>n.split(' ')[0]).filter(n=>n.length>2)]}
 }))
 if(chosen&&(!hits.length||hits.some(d=>d.id===chosen)))return chosen
 return !chosen&&hits.length===1?hits[0].id:''
}
export function stageFor(d,intent){
 const pattern={proposal:/proposal sent|offer sent|تم ارسال العرض/i,contacted:/^contacted|^تم التواصل|^initial contact/i,confirmed:/^confirmed$|^closed won$|^تم الاتفاق$/i}[intent]
 if(!pattern||!d||d.closed||/confirmed|declined|closed|slots filled/i.test(d.stage))return ''
 const idx=d.steps.findIndex(s=>pattern.test(s.label))
 return idx>d.steps.findIndex(s=>s.id===d.stageId)?d.steps[idx].id:''
}
export function draft(text,rows,chosen='',now=new Date()){
 const id=resolveDeal(text,rows,chosen)
 const {intent,due}=localIntent(text,now)
 return {id,stage:stageFor(rows.find(d=>d.id===id),intent),due}
}
export function category(d){
 const kind=normalize(d.kind)
 if(/speaker|سبيكر|متحدث/.test(kind))return 'Speaker'
 if(/sponsor|سبونسر|راعي|رعاه/.test(kind))return 'Sponsor'
 if(/company|شركه|شركات/.test(kind))return 'Company'
 return ''
}
