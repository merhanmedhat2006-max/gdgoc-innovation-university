export function profile(value){
 const raw=String(value||'').trim()
 if(!raw)return ''
 try{
 const url=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw)
 if(!/^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(url.hostname)||url.username||url.password||url.port)return ''
 const path=url.pathname.match(/^\/in\/([^/]+)\/?$/i)
 if(!path)return ''
 const handle=decodeURIComponent(path[1])
 if(!/^[\p{L}\p{M}\p{N}._-]{1,150}$/u.test(handle))return ''
 return 'https://www.linkedin.com/in/'+encodeURIComponent(handle)
 }catch{return ''}
}
export function contactFields(b){
 const text=k=>String(b[k]??'').trim()
 const contactName=text('contactName').replace(/\s+/g,' ')
 const contactEmail=text('contactEmail').toLowerCase()
 const contactPhone=text('contactPhone').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/[\u200e\u200f\u061c]/g,'').trim()
 const invalid=message=>{throw Object.assign(Error(message),{status:400})}
 if(contactName.length>160)invalid('اسم الشخص طويل، اكتبي ١٦٠ حرف أو أقل')
 if(contactEmail&&(contactEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)))invalid('راجعي إيميل الشخص')
 if(contactPhone&&(contactPhone.length>40||!/^\+?[\d ()-]+$/.test(contactPhone)||!/^\d{7,15}$/.test(contactPhone.replace(/\D/g,''))))invalid('راجعي رقم التليفون واكتبي من ٧ لـ ١٥ رقم')
 const contactLinkedin=profile(text('contactLinkedin'))
 if(text('contactLinkedin')&&!contactLinkedin)invalid('اكتبي رابط بروفايل الشخص بالشكل linkedin.com/in/username')
 return {contactName,contactPhone,contactEmail,contactLinkedin}
}
