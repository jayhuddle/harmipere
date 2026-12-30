// Ainult äpi enda failid. Leht ja config.js: kohe telefoni koopiast, uuendus taustal (22.12, kehva leviga ei jää avamine ootama);
// ikoonid ja manifest: võrk eelkõige, vahemälu varuks. fondid: telefoni koopiast (failid ei muutu). API ja Google'i login lähevad otse võrku.
const CACHE='pere-shell-v3',FILES=['index.html','config.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png',
 'fonts/outfit-latin-ext.woff2','fonts/outfit-latin.woff2','fonts/righteous-latin-ext.woff2','fonts/righteous-latin.woff2','fonts/sora-latin-ext.woff2','fonts/sora-latin.woff2','fonts/space-mono-400-latin-ext.woff2','fonts/space-mono-400-latin.woff2','fonts/space-mono-700-latin-ext.woff2','fonts/space-mono-700-latin.woff2'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(file=>new Request(file,{cache:'reload'})))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE&&key!=='pere-share'&&key!=='pere-prefs'&&key!=='pere-outbox').map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
// Äpi push (FCM data-only sõnum {title, body, url, tag}): kuva teade; koputus avab äpi.
self.addEventListener('push',event=>{
 let payload={};try{payload=event.data?event.data.json():{};}catch(_){try{payload={data:{body:event.data.text()}};}catch(__){}}
 const data=payload.data||{},note=payload.notification||{};
 // Teatemärk vaate järgi: leht salvestab valiku vahemällu pere-prefs/pref-plakat ("1" = Plakat).
 event.waitUntil(caches.open('pere-prefs').then(cache=>cache.match('pref-plakat')).then(hit=>hit?hit.text():'0').catch(()=>'0').then(plakat=>
  self.registration.showNotification(data.title||note.title||'Härmipere',{body:data.body||note.body||'',badge:plakat==='1'?'icons/plakat-badge-96.png':'icons/badge-96.png',tag:data.tag||'pere',data:{url:data.url||'./'}})));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL((event.notification.data&&event.notification.data.url)||'./',self.registration.scope).href;
 const hash=new URL(target).hash;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){if(client.url.startsWith(self.registration.scope)&&'focus' in client){if(hash)client.postMessage({type:'pere-open',hash:hash});return client.focus();}}return self.clients.openWindow(target);}));
});
// Võta värske koopia ja pane vahemällu ainult siis, kui see on päris meie fail: WiFi sisselogimisleht või poolik vastus ei tohi koopiat rikkuda.
async function refresh(key){
 const response=await fetch(key,{cache:'no-cache'});
 if(!response.ok)return response;
 const text=await response.clone().text(),ours=key==='config.js'?/javascript/.test(response.headers.get('content-type')||'')&&text.includes('PERE_CONFIG'):text.includes('PERE_BUILD')&&/<\/html>\s*$/.test(text);
 if(ours)await (await caches.open(CACHE)).put(key,response.clone());
 else if(key==='config.js')throw new Error('config.js');
 return response;
}
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 // „Jaga → Härmipere”: hoia jagatud failid ja tekst ajutiselt vahemälus, leht võtab need sealt (kuni 3 faili).
 if(request.method==='POST'&&url.origin===self.location.origin&&url.pathname.endsWith('/share-target')){
  event.respondWith((async()=>{
   try{
    const form=await request.formData();
    const files=form.getAll('files').filter(file=>file&&typeof file!=='string'&&file.size);
    const text=['title','text','url'].map(key=>form.get(key)).filter(value=>typeof value==='string'&&value.trim()).join('\n');
    await caches.delete('pere-share');const cache=await caches.open('pere-share');
    await Promise.all(files.slice(0,3).map((file,index)=>cache.put('share/file-'+index,new Response(file,{headers:{'Content-Type':file.type||'application/octet-stream'}}))));
    await cache.put('share/meta',new Response(JSON.stringify({text:text.slice(0,20000),skipped:files.length>3,
     files:files.slice(0,3).map((file,index)=>({key:'share/file-'+index,name:file.name,type:file.type}))}),{headers:{'Content-Type':'application/json'}}));
   }catch(_){}
   return Response.redirect(new URL('./?share=1',self.registration.scope).href,303);
  })());
  return;
 }
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const file=url.pathname.split('/').pop();
 if(!file||file==='index.html'||(request.mode==='navigate'&&file==='share-target')||file==='config.js'){
  const key=file==='config.js'?'config.js':'index.html',fresh=refresh(key);
  // Leht ise küsib uuendust (pwa-update.js): siis võrgust. Muidu kohe koopia; esimesel korral, kui koopiat pole, võrgust.
  if(key==='index.html'&&request.mode!=='navigate'){event.respondWith(fresh.catch(()=>caches.match(key)).then(response=>response||Response.error()));return;}
  event.waitUntil(fresh.catch(()=>{}));
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(key)).then(hit=>hit||fresh).catch(()=>Response.error()));
  return;
 }
 if(url.pathname.includes('/fonts/')&&file.endsWith('.woff2')){
  event.respondWith(caches.match(request,{ignoreVary:true}).then(hit=>hit||fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}return response;})));
  return;
 }
 // cache:'no-cache' sunnib serverist üle küsima (GitHub Pages lubab muidu 10 min vana koopiat).
 // Skripti (config.js) asemel tulnud HTML (nt WiFi sisselogimisleht) ei lähe vahemällu ega lehele: siis vahemälu koopia.
 // Võrguta: vahemälust; index.html ainult lehe enda avamisel, mitte config.js vms asemel (muidu "Äpi ühendus pole seadistatud", Jüri 27.11).
 event.respondWith(fetch(request,{cache:'no-cache'}).then(response=>{
  const wrong=request.destination==='script'&&!/javascript/.test(response.headers.get('content-type')||'');
  if(response.ok&&!wrong){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}
  return wrong?caches.match(request).then(hit=>hit||response):response;})
  .catch(()=>caches.match(request).then(hit=>hit||(request.mode==='navigate'?caches.match('index.html'):Response.error()))));
});
