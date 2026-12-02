import {randomUUID} from 'node:crypto';
import {modes,errors} from '../web/core.mjs';
import {modelFields,validResult,sourceReferences} from '../web/contract.mjs';
import {promptVersion,systemRules} from './rules.mjs';
import {riskProfile} from '../web/engine.mjs';
import {consistencyIssue} from '../web/result-policy.mjs';

const statuses={INVALID_INPUT:422, TOO_LARGE:413, UNSUPPORTED_MEDIA:415, RATE_LIMITED:429,
 MODEL_UNAVAILABLE:503, MODEL_ERROR:502, INVALID_MODEL_RESULT:502, MODEL_TIMEOUT:504};
class Failure extends Error {}
function fail(code){throw new Failure(code);}
const MAX_BODY=96*1024;
async function readJson(stream,limit,tooLarge,invalid){
 const chunks=[];let size=0;
 for await(const chunk of stream){
  size+=chunk.length;
  if(size>limit)fail(tooLarge);
  chunks.push(chunk);
 }
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(invalid);}
}
function validateInput(input){
 if(!input||!['sms','email'].includes(input.type)||!['zh','en'].includes(input.locale)||
    Object.keys(input).length!==3||!input.fields||typeof input.fields!=='object')fail('INVALID_INPUT');
 const keys=modes[input.type];
 const allowed=input.type==='email'?[...keys,'attachmentInfo']:keys;
 if(!Object.keys(input.fields).every(k=>allowed.includes(k)&&typeof input.fields[k]==='string') || !keys.every(k=>typeof input.fields[k]==='string') ||
    Object.keys(errors(input.type,input.fields)).length)fail('INVALID_INPUT');
}
function reply(res,status,body,headers={}){
 if(!res.destroyed && !res.writableEnded)res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}).end(JSON.stringify(body));
}
export function createAnalysis(env=process.env,{timeoutMs=30000,rate=8,concurrency=4,endpoint='https://api.deepseek.com/chat/completions'}={}){
 const clients=new Map();let active=0;
 const {DEEPSEEK_API_KEY:key,MODEL_ID:model='deepseek-flash'}=env;
 let url;
 if(endpoint){
  url=new URL(endpoint);
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||(local&&url.protocol==='http:')))throw Error('Invalid MODEL_ENDPOINT');
 }
 return async function analyse(req,res){
  const requestId=randomUUID();
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  res.once('close',cancel);
  let timer,started=false;
  try{
   if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')fail('UNSUPPORTED_MEDIA');
   const now=Date.now(),ip=req.socket.remoteAddress;
   for(const [k,v] of clients)if(v.end<=now)clients.delete(k);
   const window=clients.get(ip)??{end:now+60000,count:0};
   if(window.count>=rate||active>=concurrency||(!clients.has(ip)&&clients.size>=4096))fail('RATE_LIMITED');
   window.count++;clients.set(ip,window);
   if(Number(req.headers['content-length'])>MAX_BODY)fail('TOO_LARGE');
   const input=await readJson(req.iterator({destroyOnReturn:false}),MAX_BODY,'TOO_LARGE','INVALID_INPUT');validateInput(input);
   if(!url||!key||!model)fail('MODEL_UNAVAILABLE');
   if(active>=concurrency)fail('RATE_LIMITED');
   active++;started=true;
   const fields=modelFields(input.fields);
   timer=setTimeout(()=>controller.abort(new Failure('MODEL_TIMEOUT')),timeoutMs);
   const upstream=await fetch(url,{method:'POST',redirect:'error',signal:controller.signal,
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model,messages:[{role:'system',content:systemRules},
     {role:'user',content:JSON.stringify({type:input.type,locale:input.locale,fields})}],
     response_format:{type:'json_object'},max_tokens:3500,thinking:{type:'disabled'},stream:false})});
   if(!upstream.ok){
    await upstream.body?.cancel();
    fail(upstream.status===429||upstream.status===503?'MODEL_UNAVAILABLE':'MODEL_ERROR');
   }
   const response=await readJson(upstream.body,256*1024,'INVALID_MODEL_RESULT','INVALID_MODEL_RESULT');
   const choice=response?.choices?.[0];
   if(choice?.finish_reason!=='stop'||choice.message?.refusal||typeof choice.message?.content!=='string')fail('INVALID_MODEL_RESULT');
   let result;
   try{result=JSON.parse(choice.message.content);}catch{fail('INVALID_MODEL_RESULT');}
   if(!validResult(result,fields))fail('INVALID_MODEL_RESULT');
   const conflict=consistencyIssue(result,input.fields);
   if(conflict){
    reply(res,502,{requestId,error:{code:'INVALID_MODEL_RESULT',conflict,references:sourceReferences(result,input.fields)}});
    return;
   }
   reply(res,200,{schemaVersion:1,source:'model',promptVersion,requestId,analysedAt:new Date().toISOString(),result,assessment:riskProfile(result)});
  }catch(e){
   if(!req.complete)req.resume();
   if(res.destroyed)return;
   const reason=controller.signal.aborted?controller.signal.reason:e;
   const code=reason instanceof Failure?reason.message:'MODEL_ERROR';
   reply(res,statuses[code],{requestId,error:{code}},code==='RATE_LIMITED'?{'Retry-After':'60'}:{});
  }finally{
   clearTimeout(timer);res.off('close',cancel);if(started)active--;
  }
 };
}
