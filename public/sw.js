self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response('<html dir="rtl" lang="ar"><meta charset="utf-8">اتصلي بالإنترنت واعملي تحديث لعرض آخر بيانات الفريق.</html>',{headers:{'Content-Type':'text/html'}})))})
