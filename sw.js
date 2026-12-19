const key='wake-ai-v4'
const assets=['./','./index.html','./ai.html','./quote.js','./generate.js','./runtime.js','./wllama.wasm','./app.webmanifest','./180.png','./192.png','./512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.delete('wake-ai-v1').then(()=>clients.claim())))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(key).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))
})

