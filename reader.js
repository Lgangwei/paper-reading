(()=>{
'use strict'
const $=id=>document.getElementById(id),gh='https://lgangwei.github.io/paper-reading/',host='https://dof-paper-reading.steven12123.chatgpt.site',onGH=location.hostname==='lgangwei.github.io';
const files=onGH?'./editions/':gh+'editions/';
const endpoint=(onGH?host:'')+'/api/unlock';
let key=null,article=null,version=0,urls=[],aborter=null,frame=null,authenticated=false,timer=0,pending=false;
const utf=new TextEncoder();
const positions=new Map();
const urlFor=(bytes,kind)=>{const u=URL.createObjectURL(new Blob([bytes],{type:kind}));urls.push(u);return u};
function flip(show){
 $('entry').hidden=show!=='entry';$('reading').hidden=show!=='reader';$('top').hidden=show==='reader';$('privacy').hidden=authenticated;
 document.title='DoF · Paper Reading';
}
function clean(){
 ++version;if(aborter)aborter.abort();if(releaseImages){releaseImages();releaseImages=null}
 if(frame){try{positions.set(frame.dataset.edition,frame.contentWindow.scrollY)}catch{}frame.remove();frame=null}
 urls.forEach(u=>URL.revokeObjectURL(u));urls=[];
}
function lock(){
 clean();positions.clear();article=null;key=null;authenticated=false;clearTimeout(timer);
 $('current').textContent='';$('work').textContent='';$('pct').textContent='';$('pdf').removeAttribute('href');$('msg').textContent='';$('pin').value='';$('pin').type='password';$('see').setAttribute('aria-pressed','false');$('see').setAttribute('aria-label','显示密码');
 history.replaceState(null,'',location.pathname);flip('entry');window.scrollTo(0,0);$('pin').focus({preventScroll:true})
}
function resetClock(){if(authenticated){clearTimeout(timer);timer=setTimeout(lock,2*60*60*1000)}}
function error(txt){$('msg').textContent=txt}
async function unpack(spec,k,signal,progress){
 const res=await fetch(files+spec.file,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok)throw Error('data');
 let data;
 if(res.body&&progress){
  const reader=res.body.getReader();data=new Uint8Array(spec.size);let offset=0;
  while(true){const {value,done}=await reader.read();if(done)break;data.set(value,offset);offset+=value.length;progress(value.length)}
  if(offset!==spec.size)throw Error('size');
 }else data=new Uint8Array(await res.arrayBuffer());
 const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:utf.encode(spec.name)},k,data.subarray(12));
 const s=new Blob([decrypted]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(s).arrayBuffer()
}
let releaseImages=null;
function attachImages(doc,asset,signal,revision){
 const pending=new Map(), failed=new Set(), ready=new Map();
 const active=()=>version===revision&&!signal.aborted;
 function tag(img){
   const attr=img.getAttribute('src')||'';
   if(!attr.startsWith('data:image/svg+xml,'))return '';
   const id=attr.split('#asset-')[1];return Object.hasOwn(asset.blobs,id)?id:'';
 }
 function clearRetry(){
   for(const el of failed)if(!el.isConnected||!tag(el))failed.delete(el);
   $('imageRetry').hidden=!failed.size;
 }
 async function load(id){
  if(ready.has(id))return ready.get(id);
  if(pending.has(id))return pending.get(id);
  const spec=asset.blobs[id];
  const task=(async()=>{
   for(let pass=0;pass<2;pass++){
    try{
     const buf=await unpack(spec,key,AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(30000)]):signal);
     if(!active())return;
     const url=urlFor(buf,spec.type);ready.set(id,url);return url
    }catch(e){
     if(!active())return;
     if(pass)throw e;
     await new Promise(r=>setTimeout(r,500));
    }
   }
  })();
  pending.set(id,task);
  try{return await task}finally{pending.delete(id)}
 }
 async function render(img,id){
   try{
     const url=await load(id);
     if(active()&&url&&tag(img)===id){img.src=url;failed.delete(img);clearRetry()}
   }catch{
     if(active()&&tag(img)===id&&img.isConnected){failed.add(img);clearRetry()}
   }
 }
 const io=new IntersectionObserver(items=>{
  for(const x of items)if(x.isIntersecting){
    io.unobserve(x.target);const id=tag(x.target);
    if(id)render(x.target,id);
  }
 },{root:null,rootMargin:'500px 0px'});
 function watch(img){
   const id=tag(img);
   if(!id){io.unobserve(img);return}
   if(ready.has(id))img.src=ready.get(id);
   else io.observe(img);
 }
 const mo=new MutationObserver(events=>{
   for(const item of events){
     if(item.type==='attributes'){if(item.target.tagName==='IMG')watch(item.target);continue}
     for(const el of item.removedNodes){
       if(el.nodeType!==1)continue;
       if(el.tagName==='IMG')io.unobserve(el);else el.querySelectorAll('img').forEach(i=>io.unobserve(i));
     }
     for(const el of item.addedNodes){
       if(el.nodeType!==1)continue;
       if(el.tagName==='IMG')watch(el);else el.querySelectorAll('img').forEach(watch);
     }
   }
   if(failed.size)clearRetry();
 });
 mo.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
 doc.querySelectorAll('img').forEach(watch);
 $('imageRetry').onclick=()=>{
   const list=Array.from(failed);failed.clear();clearRetry();
   for(const el of list)if(tag(el))render(el,tag(el));
 };
 return ()=>{io.disconnect();mo.disconnect();failed.clear();pending.clear();ready.clear();$('imageRetry').hidden=true;$('imageRetry').onclick=null}
}
function tabFromHash(){
 if(location.hash.endsWith('/atlas'))return 'atlas';
 if(/^#\/robot\/(?:decisions|calls|sources|animation)\/?$/.test(location.hash))return 'main';
 return 'study';
}
function sectionFromHash(){
 const id=location.hash.match(/^#\/robot\/reading\/([A-Za-z0-9_-]+)$/);
 return id?id[1]:'';
}
function setEdition(tab){
 const it=article;
 const href='#/'+it.id+'/'+tab;
 history.replaceState(null,'',href);route()
}
async function route(){
 if(!authenticated)return;
 const it=article,edition=tabFromHash(),study=edition==='study',atlas=edition==='atlas';
 const section=sectionFromHash();
 clean();resetClock();
 const asset=study?it.study:atlas?it.alt:it;
 flip('reader');$('current').textContent=it.title;$('pdf').href='https://arxiv.org/pdf/'+it.ax+'v1';document.title=it.title+' · DoF';
 $('alternates').hidden=false;
 for(const [id,mode,path] of [['aStudy','study','reading'],['aMain','main','animation'],['aAtlas','atlas','atlas']]){
  $(id).setAttribute('aria-pressed',String(edition===mode));
  $(id).onclick=()=>{if(edition!==mode)setEdition(path)};
 }
 const v=version;aborter=new AbortController();const signal=aborter.signal;
 $('loading').hidden=false;$('work').textContent=it.title;$('retry').hidden=true;$('meter').hidden=false;
 const bundle=[asset.main,...asset.files||[]];let total=bundle.reduce((s,p)=>s+p.size,0),current=0;
 function progress(n){if(version!==v)return;current+=n;$('pct').textContent='正在读取'+(atlas?'高清图稿':'精读内容')+'　'+(current/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB';$('meter').value=Math.floor(100*current/total)}
 progress(0);
 try{
  const result=await Promise.all(bundle.map(p=>unpack(p,key,signal,progress)));
  if(v!==version)return;
  let page=result[0];
  if(atlas){page=new TextDecoder().decode(page);asset.files.forEach((f,i)=>{page=page.replaceAll(f.original,urlFor(result[i+1],'image/webp'))})}
  const body=typeof page==='string'?page:new TextDecoder().decode(page);
  $('pct').textContent='正在显示页面…';
  frame=document.createElement('iframe');frame.title=it.title+(atlas?' 原图批注':study?' 原文精读':' 动画精读');frame.dataset.edition=edition;frame.setAttribute('allow','fullscreen; clipboard-write');frame.referrerPolicy='no-referrer';
  frame.onload=()=>{
   if(v!==version||!frame)return;
   $('loading').hidden=true;
   try{
    const w=frame.contentWindow,d=w.document;
    if(study){
      releaseImages=attachImages(d,asset,signal,v);
      const reflect=()=>{
        if(version!==v)return;
        const h=w.location.hash.slice(1);
        if(/^[a-zA-Z0-9_-]+$/.test(h))history.replaceState(null,'','#/robot/reading/'+h);
      };
      w.addEventListener('hashchange',reflect);
      d.addEventListener('change',e=>{if(e.target.id==='pageSelect')reflect()});
    }
    const y=positions.get(frame.dataset.edition);
    const anchor={'#/robot/decisions':'who-decides','#/robot/calls':'seven-calls','#/robot/sources':'raSources'}[location.hash];
    if (!atlas && anchor) d.getElementById(anchor)?.scrollIntoView({behavior:'instant',block:'start'});
    else if(!study&&y>0)w.scrollTo(0,y);
    for(const name of ['keydown','pointerdown','wheel','touchstart']) d.addEventListener(name,resetClock,{passive:true});
   }catch{}
  };
  if(study)frame.src=urlFor(body,'text/html;charset=UTF-8')+(section?'#'+section:'');
  else frame.srcdoc=body.replace(/<head(\s[^>]*)?>/i,tag=>tag+'<base href="about:srcdoc">');
  $('stage').append(frame);
  setTimeout(()=>{
    if(v!==version||!frame||$('loading').hidden)return;
    if(frame.contentDocument?.querySelector('h1')){$('loading').hidden=true;return}
    $('pct').textContent='页面未显示，请重新载入。';$('retry').hidden=false;$('meter').hidden=true
  },12000);
 }catch(e){if(v===version){$('pct').textContent='资料加载中断，请检查网络后重试。';$('retry').hidden=false;$('meter').hidden=true}}
}
$('gate').onsubmit=async e=>{
 e.preventDefault();if(pending)return;
 if(!window.crypto?.subtle||typeof DecompressionStream==='undefined'){error('请使用新版 Safari、Chrome 或 Edge 浏览器。');return}
 pending=true;$('open').disabled=true;$('open').textContent='正在验证…';error('');
 try{
  const r=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:$('pin').value,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
  if(r.status===401){error('密码不正确，请重新输入。');$('pin').value='';$('pin').focus();return}
  if(r.status===429){const b=await r.json();error('尝试次数过多，请在 '+(Math.ceil(b.wait/60)||10)+' 分钟后重试。');return}
  if(!r.ok)throw Error('login');
  const answer=await r.json();const bytes=Uint8Array.from(atob(answer.unlock),c=>c.charCodeAt(0));
  const secret=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);bytes.fill(0);
  $('open').textContent='正在打开论文…';
  const data=await unpack({file:'r2.bin?rev=1',name:'paper'},secret,AbortSignal.timeout(20000));
  article=JSON.parse(new TextDecoder().decode(data));key=secret;authenticated=true;$('pin').value='';route();
 }catch(e){
  error('连接失败，请稍后重试。');
  if(onGH){const a=document.createElement('a');a.href=host+'/'+location.hash;a.textContent='使用备用入口';$('msg').append(a)}
 }finally{pending=false;$('open').disabled=false;$('open').textContent='解锁阅读'}
};
$('see').onclick=()=>{const visible=$('pin').type==='password';$('pin').type=visible?'text':'password';$('see').setAttribute('aria-label',visible?'隐藏密码':'显示密码');$('see').setAttribute('aria-pressed',String(visible))};
$('lockagain').onclick=lock;$('retry').onclick=route;
window.addEventListener('hashchange',route);
window.addEventListener('pageshow',e=>{if(e.persisted)lock()});
window.addEventListener('pagehide',()=>{if(authenticated)lock()});
['keydown','pointerdown'].forEach(n=>document.addEventListener(n,resetClock,{passive:true}));
$('open').disabled=false;
})();
