import {extractFacts,riskProfile,inspectText} from './engine.mjs';
import {storageKey} from './history.mjs';
import {analyseRemote,verifyProvider} from './api.mjs';
import {analyseAddress} from './url.mjs';
import {changeStore,readStore} from './history.mjs';
import {demoRequest} from './demo.mjs';
import {words,config,categories} from './copy.mjs';
import {examples} from './examples.mjs';
import {modes,errors,matchExample,validResult} from './core.mjs';
import {modelFields} from './contract.mjs';
import {device,ios} from './native.mjs';
const localHistory=device?{
 getItem(){const value=device.readHistory();if(value!=null||ios)return value;
  const old=localStorage.getItem(storageKey);if(old!==null){device.writeHistory(old);localStorage.removeItem(storageKey);}return old;},
 setItem(k,v){device.writeHistory(v);localStorage.removeItem(storageKey);}
}:localStorage;
const services=device?['cloud','openai','gemini',...(device.customInfo?['custom']:[])].filter(p=>p!=='cloud'||!device.hasGateway||device.hasGateway()):['cloud'];
const customInfo=()=>JSON.parse(device.customInfo()||'null');
let localMode=false,provider=services.includes(localStorage.getItem('assistant.provider'))?localStorage.getItem('assistant.provider'):services[0],gatewayToken='',facts=null;
const params=new URLSearchParams(location.search);
let nextDemoFault=params.get('demoFault');
let lang=(params.get('lang')||localStorage.getItem('assistant.language'))==='en'?'en':'zh';
const t=k=>words[k][lang==='en'?1:0];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shapes={
 general:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',home:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',history:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
 settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5"/><circle cx="16" cy="17" r="2.5"/>',
 sms:'<path d="M4 4h16v13H9l-5 4zM8 9h8M8 12h5"/>', email:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
 url:'<path d="m10 14 4-4m-6 2-2 2a3.5 3.5 0 0 0 5 5l3-3m-4-8 3-3a3.5 3.5 0 0 1 5 5l-2 2"/>',
 clear:'<path d="m12 3 10 18H2zM12 9v5m0 2v1"/>', review:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 2v1"/>',noClear:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
 mark:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5m4-5h10M7 14h7"/>',
 back:'<path d="m14 5-7 7 7 7"/>'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+(shapes[k]||shapes.sms)+'</svg>';
const btn=(a,label,cl='',attrs='')=>`<button type="button" class="${cl}" data-action="${a}" ${attrs}>${label}</button>`;
let exs=examples(lang);
const root=document.querySelector('#app');
const fresh=()=>({sms:{},email:{},url:{},general:{}});
let online=false, pending=null;
let page='home',mode='sms',draft=fresh(),issues={},busy=false,generation=0,status='',structure=null,current=null,search='',modal=null;
let state={enabled:false,rows:[]},readError=false;
function sync(){try{state=readStore(localHistory);readError=false;}catch{readError=true;}}
sync();
document.documentElement.lang=lang==='en'?'en':'zh-CN';
document.title=t('brand');
const keys=Object.keys(modes);
const risk=r=>`<span class="risk ${r}">${icon(r)}${t(categories[r])}</span>`;
const title=k=>`<h1 tabindex="-1">${t(k)}</h1>`;
const section=(k,body)=>`<section class="panel"><h2>${t(k)}</h2>${body}</section>`;
const list=xs=>xs.length?`<ul>${xs.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:`<p>${t('none')}</p>`;
function gallery(){return section('examples',exs.map((x,i)=>btn('example',icon(x.type)+esc(x.title),'example',`data-i="${i}"`)).join(''));}
function protectionStatus(){return device?.guardStatus?section('guardTitle','<p id="guard-status">'+esc(device.guardStatus(lang==='en'))+'</p>'+btn('openGuard',t('guardSetup'),'secondary')):'';}
function home(){return `<section class="hero"><div class="art" aria-hidden="true"><div class="paper"><i></i><i></i><i></i></div><div class="envelope">${icon('email')}</div><div class="lens">${icon('mark')}</div></div><div class="hero-copy"><p class="kicker">AI Security Assistant</p>${title('brand')}<p>${t('intro')}</p>${btn('start',icon('mark')+t('start'),'primary')}</div></section>
 ${protectionStatus()}<div class="tiles">${keys.map(k=>btn('modeHome',icon(k)+`<strong>${t(k)}</strong><small>${t(k+'Desc')}</small>`,'tile',`data-mode="${k}"`)).join('')}</div>
 ${state.enabled&&state.rows.length?section('recent',esc(state.rows[0].summary||(state.rows[0].version===4?t('localMode'):'')||exs.find(x=>x.id===state.rows[0].example)?.title||'')+btn('nav',t('history'),'secondary','data-page="history"')):''}${gallery()}<p class="scope">${icon('noClear')}${t(device?.openGuard?'guardScope':'scope')}</p>`;}
function field(k){
 const msg=issues[k]?t(issues[k]).replace('{field}',t(k)).replace('{limit}',config.limit):'';
 const attrs=`id="${k}" data-field="${k}" autocomplete="off" spellcheck="false" ${busy?'disabled':''} ${msg?`aria-invalid="true" aria-describedby="err-${k}"`:''}`;
 const v=esc(draft[mode][k]||'');
 const control=['smsText','body','text'].includes(k)?`<textarea ${attrs} rows="6">${v}</textarea>`:`<input ${attrs} inputmode="${k==='sender'?'email':k==='address'?'url':'text'}" value="${v}">`;
 return `<div class="field"><label for="${k}">${t(k)}</label>${control}${msg?`<div class="error" id="err-${k}">${msg} ${btn('edit',t('edit'),'link',`data-field-id="${k}"`)}</div>`:''}</div>`;
}
function urlParts(){
 if(!structure)return '';
 const {parts,observations,checked,unchecked,reputation}=structure;
 const rows=Object.entries(parts).map(([k,v])=>{
  const masked=v===null&&['userinfo','query','fragment'].includes(k);
  const value=masked?t('masked'):v||t(k==='port'?'defaultPort':'absent');
  return `<dt>${t(k)}</dt><dd><bdi>${esc(value)}</bdi></dd>`;
 }).join('');
 return section('structure',`<dl>${rows}</dl>`)+section('observations',list(observations.map(t)))+
  section('checked',list(checked.map(t)))+section('unchecked',list(unchecked.map(t)))+
  section('reputation',t(reputation.status));
}
let references=[];
function manualReview(){
 const links=references.map((r,i)=>btn('locateReference',t('locateQuote')+' '+(i+1),'secondary',`data-index="${i}"`)).join('');
 return `<details class="panel" id="manual-review" ${status?'open':''}><summary>${t('manualReview')}</summary>
 ${links?`<p>${t('referenceNote')}</p>${links}`:''}
 <p>${t('reviewLimit')}</p><ol>${['reviewClaim','reviewChannel','reviewDecision'].map(k=>'<li>'+t(k)+'</li>').join('')}</ol></details>`;
}
function input(){return title('input')+`<div class="tabs">${keys.map(k=>btn('mode',icon(k)+t(k),'',`data-mode="${k}" aria-pressed="${mode===k}" ${busy?'disabled':''}`)).join('')}</div>
 ${['url','general'].includes(mode)?'':`<section class="panel"><h2 id="analysis-mode-label">${t('analysisMode')}</h2><div class="analysis-modes" role="group" aria-labelledby="analysis-mode-label">${btn('demoMode',t('demoMode'),'',`aria-pressed="${!online&&!localMode}" ${busy?'disabled':''}`)}${btn('localMode',t('localMode'),'',`aria-pressed="${localMode}" ${busy?'disabled':''}`)}${btn('onlineMode',provider==='custom'?t('custom'):esc(serviceLabel()),'',`aria-pressed="${online}" ${busy?'disabled':''}`)}</div><p>${online?(provider==='cloud'?t('sendNotice'):t('transmit')+' '+esc(serviceLabel())):t(localMode?'localNotice':'demoNotice')}</p></section>`}
 ${structure?btn('editUrl',t('edit'),'secondary'):`<section class="panel">${(mode==='email'?[...modes.email,'attachmentInfo']:modes[mode]).map(field).join('')}${mode==='url'?`<p>${t('urlHint')} ${t('urlFormat')}</p>`:''}<small>${t('ephemeral')}</small>${online&&['sms','email'].includes(mode)?'<details><summary>'+t('outgoingPreview')+'</summary><pre id="outgoing-preview">'+esc(Object.values(modelFields(draft[mode])).join('\n'))+'</pre></details>':''}
 ${busy?`<div role="status"><h2>${t('loading')}</h2><p>${t('loadingNote')}</p></div>${btn('cancelAnalysis',t('cancelAnalysis'),'secondary')}`:btn('analyse',t('analyse'),'primary wide')}</section>`}
 ${status?`<section class="panel" role="alert"><strong>${t(status)}</strong>${status==='offline'?`<p>${t('offlineNote')}</p>`:btn('analyse',t('retry'),'secondary')}</section>`:''}${!busy&&['sms','email'].includes(mode)?manualReview():''}${urlParts()}${facts?'<section data-facts>'+section('summary',esc(facts.summary))+section('keyPoints',list(facts.points))+'</section>':''}${busy?'':gallery()}`;}
function result(){
 const r=current.ex.result;
 if(current.partial)return `<span class="kicker">${t('savedResult')} · ${t(current.local?'localMode':'onlineResult')}</span>${title('result')}<section class="verdict">${risk(r.risk)}</section>${current.local?'':section('summary',esc(r.summary))}<p>${t(current.local?'localFields':'partialNote')}</p>${btn('another',t('another'),'secondary')}`;
 return `<span class="kicker">${current.historic?t('savedResult')+' · ':''}${current.local?t('localMode'):current.live?esc(current.service||t('onlineResult')):t('demo')+' · '+t('fiction')}</span>${title('result')}
 <section class="verdict"><p>${esc(r.conclusion)}</p>${risk(r.risk)}<p>${t('category')} �� ${t(riskProfile(r).category)}</p></section>
 ${section('evidence',r.signals.length?r.signals.map(s=>`<blockquote>${esc(s.quote)}</blockquote><p>${esc(s.why)}</p>`).join(''):t('none'))}
 ${section('verify',list(r.steps))}${section('summary',esc(r.summary))}
 ${section('tasks',(r.deadlines.length?r.deadlines.map(d=>`<p><b>${esc(d.time||t('unclear'))}</b> · ${esc(d.raw)}<br>${esc(d.uncertainty)}</p>`).join(''):`<p>${t('noDate')}</p>`)+r.todos.map(d=>`<div class="todo"><small>${t('requested')}</small><p>${esc(d.basis)}</p><small>${t('suggest')}${d.verify?' · '+t('first'):''}</small><p>${esc(d.text)}</p></div>`).join('')+(r.todos.length?'':t('none')))}
 ${section('checked',list(r.checked))}${section('unchecked',list(r.unchecked)+`<p>${t('caveat')}</p>`)}
 <section class="panel">${current.historic?'':`<p>${t(current.local?'localFields':current.live?'liveFields':'fields')}</p>${current.saved?`<strong>${t('saved')}</strong>`:btn(state.enabled?'save':'enable',t(state.enabled?'save':'enable'),'primary')}`}${feedback()}${btn('another',t('another'),'secondary')}</section>`;
}
function feedback(){return readError||status?`<p role="alert" class="error">${t(readError?'readFail':status)}</p>`:'';}
function cards(){
 const rows=state.rows.filter(r=>[r.example||r.summary?.toLowerCase()||t(r.type).toLowerCase(),r.at.slice(0,10)].some(v=>v.includes(search.trim().toLowerCase())));
 return (!state.enabled?`<p>${t('off')}</p>`:'')+(rows.length?rows.map(r=>{
 const x=r.version===4?{title:t('localMode'),type:r.type,result:r}:r.version===2?{title:r.summary,type:r.type,result:r}:examples(lang,r.version).find(e=>e.id===r.example);
 return `<article class="panel"><small>${t(x.type)} · <time>${esc(r.at.replace('T',' ').slice(0,16))} UTC</time></small><h2>${esc(x.title)}</h2>${risk(x.result.risk)}<p>${r.version===4?t('localMode'):r.version===2?t('onlineResult'):t('id')+' · '+esc(x.id)}</p>${btn('view',t('view'),'secondary',`data-id="${esc(r.id)}"`)}${btn('deletePrompt',t('del'),'link',`data-id="${esc(r.id)}"`)}</article>`;
 }).join(''):search.trim()?t('noMatches'):state.enabled?t('empty'):'');
}
function historyPage(){return title('historyTitle')+(!state.enabled?btn('enable',t('enable'),'secondary'):'')+`<label for="search">${t('search')}</label><input id="search" type="search" value="${esc(search)}"><small>${t('searchHint')}</small>${feedback()}<div id="cards">${readError?'':cards()}</div>`;}
function serviceLabel(){if(provider==='custom')return t('custom')+(customInfo()?' · '+customInfo().base:'');return provider==='cloud'?t('modelMode'):provider==='openai'?'OpenAI BYOK':'Gemini BYOK';}
function controls(){return section('service',`<label>${t('service')}<select id="service">${services.map(k=>`<option value="${k}" ${provider===k?'selected':''}>${k==='cloud'?t('modelMode'):k==='custom'?t('custom'):k+' BYOK'}</option>`).join('')}</select></label>${provider==='custom'?'<p>'+esc(customInfo()?.base||t('customHint'))+'</p>':''}${btn('credential',t('credential'),'secondary')}${device?btn('removeKey',t('removeKey'),'secondary'):''}${provider!=='cloud'?btn('verifyKey',t('verifyKey'),'secondary'):''}<p id="keyStatus" role="status"></p>`)+
 section('preferences',btn('language',lang==='en'?'中文':'English','secondary')+btn('clearRows',t('clearRows'),'secondary')+btn('clearLocal',t('clearLocal'),'secondary'));}
function mailbox(){return device?.openMail?section('mailbox',btn('openMail',t(device.mailConnected()?'mailManage':'mailConnect'),'secondary')):'';}
function settings(){return title('settingsTitle')+mailbox()+(device?.openGuard?section('guardTitle',btn('openGuard',t('guardSetup'),'secondary')):'')+controls()+section('saving',`<label class="switch"><input type="checkbox" id="saving" ${state.enabled?'checked':''}>${t('saving')}</label><p>${t('saveNote')}</p><small>${t('offNote')}</small>${feedback()}`)+section('what',t('fields')+' '+t('liveFields')+' '+t('localFields'))+section('privacy',t('privacyNote'))+section('limits',`<p>${t('limitNote')}</p><p>${t('course')}</p>`);}
function render(focus=false){
 const tab=page==='history'||(page==='result'&&current?.historic)?'history':page==='settings'?'settings':'home';
 root.innerHTML=`<header><div class="mast">${page==='input'||page==='result'?btn('back',icon('back'),'back',`aria-label="${t('back')}"`):`<span class="logo">${icon('mark')}</span>`}<b>${t('campus')}</b><small class="demo-mode">${(page==='result'?current?.live:online)?(current?.service&&page==='result'?esc(current.service):esc(serviceLabel())):t((page==='result'?current?.local:localMode)?'localMode':'demoMode')}</small>${btn('help',icon('review'),'help','aria-label="'+t('help')+'"')}</div></header><main>${({home,input,result,history:historyPage,settings})[page]()}</main>
 <nav>${['home','history','settings'].map(k=>btn('nav',icon(k)+t(k),'',`data-page="${k}" ${tab===k?'aria-current="page"':''}`)).join('')}</nav>
 ${modal?.kind==='help'?`<dialog aria-labelledby="helpTitle"><h2 id="helpTitle">${t('help')}</h2><ol>${['helpInput','helpOnline','helpResults','helpHistory'].map(k=>'<li>'+t(k)+'</li>').join('')}</ol>${btn('dismiss',t('closeHelp'),'primary')}</dialog>`:modal?`<dialog><h2>${t(modal.kind==='delete'?'confirm':'consentReplace')}</h2>${btn('dismiss',t('cancel'),'secondary')}${btn('confirm',t(modal.kind==='delete'?'delete':'replace'),'primary')}</dialog>`:''}`;
 if(modal){const d=root.querySelector('dialog');d.showModal();d.oncancel=e=>{e.preventDefault();closeModal();};}
 if(focus){root.querySelector('h1')?.focus({preventScroll:true});window.scrollTo(0,0);}
}
function closeModal(){const m=modal;modal=null;render();root.querySelector(m.selector)?.focus();}
function invalidate(){references=[];generation++;facts=null;pending?.abort();pending=null;busy=false;status='';structure=null;issues={};modal=null;}
function go(p,push=true){invalidate();page=p;sync();if(push)history.pushState(p==='result'?{p,id:current.id,historic:current.historic}:{p},'','#'+p);render(true);}
function selectExample(i){const x=exs[i];mode=x.type;draft[mode]={...x.fields};go('input',page!=='input');}
async function analyse(){
 if(busy)return;
 invalidate();issues=errors(mode,draft[mode]);const first=Object.keys(issues)[0];
 if(first){render();document.getElementById(first).focus();return;}
 if(mode==='general'){facts=extractFacts(draft.general.text);render();return;}
 if(mode==='url'){
  structure=analyseAddress(draft.url.address);
  render();
  root.querySelector('dl').closest('section').scrollIntoView({block:'nearest'});
  return;
 }
 if(localMode){current={local:true,service:t('localMode'),ex:{type:mode,result:inspectText(draft[mode],lang)},id:crypto.randomUUID(),at:new Date().toISOString(),historic:false,saved:false};go('result');return;}
 const x=matchExample(lang,mode,draft[mode])||matchExample(lang==='en'?'zh':'en',mode,draft[mode]);
 if(!online&&!x){status='offline';render();return;}
 const id=generation;
 busy=true;render();root.querySelector('[data-action="cancelAnalysis"]').focus();
 let timer;
 try{
 let answer,stamp=new Date().toISOString();
 if(online){
  const controller=new AbortController();pending=controller;
  timer=setTimeout(()=>controller.abort(Error('timeout')),40000);
  const reply=await analyseRemote(mode,lang,{...draft[mode]},controller.signal,provider,gatewayToken);
  answer=reply.result;stamp=reply.analysedAt;
 }else{
  const fault=nextDemoFault;nextDemoFault=null;
  answer=await Promise.race([demoRequest(x,fault),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),config.timeout);})]);
  if(!validResult(answer,draft[mode]))throw Error('incomplete');
 }
 if(id!==generation)return;
 current={service:online?serviceLabel():null,live:online,ex:{...(online?{type:mode}:x),result:answer},id:crypto.randomUUID(),at:stamp,historic:false,saved:false};go('result');
 }catch(e){
  if(id!==generation)return;
  busy=false;
  const message=pending?.signal.aborted?'timeout':e.message;
  status=['network','timeout','incomplete','limited','unavailable','serviceError','keyRequired','billing','forbidden','endpointModel','redirect','invalidRequest','invalidCatalog','resultLength','resultEmpty','resultFiltered','resultJson','resultFields','resultQuotes','riskEvidenceMismatch','riskCredentialMismatch','actionConflict','summaryTimeMismatch'].includes(message)?message:'network';
  references=Array.isArray(e.references)?e.references.filter(r=>r&&Object.hasOwn(draft[mode],r.field)&&
   Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.start<r.end&&r.end<=draft[mode][r.field].length).slice(0,20):[];
  render();
 }finally{clearTimeout(timer);if(id===generation)pending=null;}
}
async function mutate(fn,fail){
 try{const commit=async()=>{if(ios){const next=readStore(localHistory);fn(next);const value=JSON.stringify(next);await ios({action:'history',value});window.initialHistory=value;state=next;}else state=changeStore(localHistory,fn);};if(navigator.locks)await navigator.locks.request('campus-history',commit);else await commit();status='';readError=false;return true;}
 catch{status=fail;return false;}
}
root.oninput=e=>{
 const k=e.target.dataset.field;
 if(k){if(status){references=[];const guide=root.querySelector('#manual-review');if(guide){status='';guide.outerHTML=manualReview();}}facts=null;if(mode==='general'&&page==='input'){for(const el of root.querySelectorAll('section[data-facts]'))el.remove();}draft[mode][k]=e.target.value;const preview=document.getElementById('outgoing-preview');if(preview)preview.textContent=Object.values(modelFields(draft[mode])).join('\n');status='';structure=null;delete issues[k];e.target.removeAttribute('aria-invalid');e.target.removeAttribute('aria-describedby');document.getElementById('err-'+k)?.remove();
 root.querySelector('[role="alert"]:not(.error)')?.remove();root.querySelector('dl')?.closest('section')?.remove();}
 if(e.target.id==='search'){search=e.target.value;document.getElementById('cards').innerHTML=readError?'':cards();}
};
root.onchange=async e=>{if(e.target.id==='service'){provider=e.target.value;localStorage.setItem('assistant.provider',provider);online=true;localMode=false;render();return;}if(e.target.id==='saving'){const val=e.target.checked;await mutate(s=>{s.enabled=val;},'saveFail');render();}};
root.onclick=async e=>{
 const b=e.target.closest('button');if(!b)return;
 const a=b.dataset.action;
 if(a==='help'){modal={kind:'help',selector:'[data-action="help"]'};render();}
 if(a==='nav')go(b.dataset.page);
 if(a==='back')go(current?.historic&&page==='result'?'history':page==='result'?'input':'home');
 if(a==='modeHome'||a==='mode'){mode=b.dataset.mode;go('input',page!=='input');}
 if(a==='credential'){if(device)await device.editCredential(provider,lang==='en');else {const el=document.createElement('input');el.type='password';el.autocomplete='off';el.setAttribute('aria-label',t('credential'));el.onchange=()=>{gatewayToken=el.value;el.remove();};b.after(el);el.focus();}}
 if(a==='removeKey'&&confirm(t('removeKey')+'?'))await device.removeCredential(provider);
 if(a==='verifyKey'){const label=document.getElementById('keyStatus');try{await verifyProvider(provider);label.textContent=t('verifiedKey');}catch(e){label.textContent=t(Object.hasOwn(words,e.message)?e.message:e.name==='TimeoutError'?'timeout':'serviceError');}}
 if(a==='clearRows'&&confirm(t('clearRows')+'?')){await mutate(s=>{s.rows=[];},'deleteFail');current=null;render();}
 if(a==='clearLocal'&&confirm(t('clearLocal')+'?')){invalidate();await device?.clearLocal();localStorage.removeItem(storageKey);localStorage.removeItem('assistant.language');localStorage.removeItem('assistant.provider');localMode=false;gatewayToken='';provider=services[0];online=false;draft=fresh();current=null;search='';go('home');}
 if(a==='language'){const chosen=lang==='en'?'zh':'en';localStorage.setItem('assistant.language',chosen);const url=new URL(location.href);url.searchParams.set('lang',chosen);lang=chosen;exs=examples(lang);history.replaceState(history.state,'',url);document.documentElement.lang=lang==='en'?'en':'zh-CN';document.title=t('brand');render();root.querySelector('[data-action=language]')?.focus({preventScroll:true});}
 if(a==='openMail')device.openMail(lang==='en');
 if(a==='openGuard')device.openGuard();
 if(a==='start')go('input');
 if(['demoMode','onlineMode','localMode'].includes(a)){localMode=a==='localMode';online=a==='onlineMode';invalidate();render();root.querySelector('[data-action='+a+']')?.focus({preventScroll:true});}
 if(a==='example'){const i=Number(b.dataset.i),x=exs[i];if(Object.values(draft[x.type]).some(Boolean)&&(!modes[x.type].every(k=>draft[x.type][k]===x.fields[k])||draft[x.type].attachmentInfo?.trim())){modal={kind:'replace',i,selector:`[data-i="${i}"]`};render();}else selectExample(i);}
 if(a==='locateReference'){const r=references[Number(b.dataset.index)];if(r){const el=document.getElementById(r.field);el.focus();el.setSelectionRange(r.start,r.end);}}
 if(a==='edit')document.getElementById(b.dataset.fieldId).focus();
 if(a==='editUrl'){invalidate();render();document.getElementById('address').focus();}
 if(a==='analyse')await analyse();
 if(a==='cancelAnalysis'){invalidate();render();document.getElementById(modes[mode][0]).focus();}
 if(a==='another'){draft=fresh();current=null;mode='sms';go('input');}
 if(a==='enable'){await mutate(s=>{s.enabled=true;},'saveFail');render();}
 if(a==='save'){const c=current;const ok=await mutate(s=>{if(!s.enabled)throw Error();if(!s.rows.some(r=>r.id===c.id))s.rows.unshift(c.local?{id:c.id,version:4,type:c.ex.type,at:c.at,risk:c.ex.result.risk}:c.live?{id:c.id,version:2,type:c.ex.type,at:c.at,risk:c.ex.result.risk,summary:c.ex.result.summary}:{id:c.id,version:3,example:c.ex.id,at:c.at});},'saveFail');if(ok)c.saved=true;render();}
 if(a==='view'){const row=state.rows.find(r=>r.id===b.dataset.id);if(row){current=savedDetail(row);go('result');}}
 if(a==='deletePrompt'){modal={kind:'delete',id:b.dataset.id,selector:`[data-action="deletePrompt"][data-id="${CSS.escape(b.dataset.id)}"]`};render();}
 if(a==='dismiss')closeModal();
 if(a==='confirm'&&modal){const m=modal;modal=null;if(m.kind==='replace')selectExample(m.i);else{if(await mutate(s=>{s.rows=s.rows.filter(r=>r.id!==m.id);},'deleteFail') && current?.id===m.id)current=null;render();}}
};
function savedDetail(row){
 if(row.version===4)return {historic:true,local:true,partial:true,id:row.id,ex:{result:row}};
 return row.version===2?{historic:true,partial:true,live:true,id:row.id,ex:{result:row}}:
  {historic:true,id:row.id,ex:examples(lang,row.version).find(x=>x.id===row.example)};
}
function restore(){
 const dest=location.hash.slice(1),entry=history.state;
 if(dest==='result'&&entry?.historic){
  sync();const row=state.rows.find(r=>r.id===entry.id);
  current=row?savedDetail(row):null;
  go(current?'result':'history',false);return;
 }
 go(['input','settings','history'].includes(dest)?dest:dest==='result'&&current&&entry?.id===current.id?'result':'home',false);
}
window.addEventListener('popstate',restore);
window.addEventListener('storage',()=>{sync();if(current?.historic&&!state.rows.some(r=>r.id===current.id)){current=null;go('history');}else if(page!=='input'){if(current)current.saved=state.rows.some(r=>r.id===current.id);render();}});
restore();
async function importShared(){
 const review=device?.takeReviewPreview?.();
 if(review){
  if(Object.values(draft.sms).some(Boolean)&&!confirm(t('replaceShared')))return;
  mode='sms';draft.sms={smsText:review};online=true;localMode=false;go('input');const details=document.getElementById('outgoing-preview')?.closest('details');if(details)details.open=true;return;
 }
 const text=await device?.takeShared();
 if(!text)return;
 const target=/^https?:\/\/[^\s]+$/i.test(text.trim())?'url':'general';
 if(Object.values(draft[target]).some(Boolean)&&!confirm(t('replaceShared')))return;
 mode=target;draft[target]={[modes[target][0]]:text};online=false;localMode=false;go('input');
}
window.addEventListener('providerChanged',()=>{if(page==='settings')render();});
window.addEventListener('incomingShare',importShared);
if(ios){ios({action:'readHistory'}).then(value=>{window.initialHistory=value;sync();render();importShared();}).catch(()=>{readError=true;render();});}else importShared();

if(device?.guardStatus)setInterval(()=>{
 const label=document.getElementById('guard-status');
 if(label&&!document.hidden){const value=device.guardStatus(lang==='en');if(label.textContent!==value)label.textContent=value;}
},3000);

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&page==='settings'&&device?.openMail)render();});
