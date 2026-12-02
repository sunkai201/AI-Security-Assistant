import {device,ios,nativeAppleRequest} from './native.mjs';
import {modelFields,resultIssue,validResult,sourceReferences} from './contract.mjs';
import {systemRules,promptVersion} from './analysis-rules.mjs';
import {consistencyIssue} from './result-policy.mjs';

const waiting=new Map();
function androidRequest(payload,signal,provider='cloud',verify=false){
 if(ios)return nativeAppleRequest(payload,signal,provider,verify);
 const bridge=window.campusAnalysis;
 if(!bridge)throw Error('serviceError');
 const id=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const cleanup=()=>{signal.removeEventListener('abort',cancel);waiting.delete(id);};
  const cancel=()=>{cleanup();bridge.postMessage(JSON.stringify({id,cancel:true}));reject(signal.reason);};
  bridge.onmessage=event=>{
   let reply;try{reply=JSON.parse(event.data);}catch{return;}
   waiting.get(reply.id)?.(reply);
  };
  waiting.set(id,reply=>{cleanup();resolve(reply);});
  if(signal.aborted){cancel();return;}
  signal.addEventListener('abort',cancel,{once:true});
  bridge.postMessage(JSON.stringify({id,payload,provider,verify}));
 });
}

const providerLabels={KEY_REQUIRED:'keyRequired',MODEL_TIMEOUT:'timeout',NETWORK:'network',INVALID_MODEL_RESULT:'incomplete',
 BILLING:'billing',FORBIDDEN:'forbidden',ENDPOINT_MODEL:'endpointModel',RATE_LIMITED:'limited',MODEL_UNAVAILABLE:'unavailable',
 REDIRECT:'redirect',INVALID_REQUEST:'invalidRequest',INVALID_CATALOG:'invalidCatalog'};
function checkProviderReply(reply){
 if(reply.error)throw Error(providerLabels[reply.error.code]||'serviceError');
}
export async function verifyProvider(provider){
 const reply=await androidRequest({},AbortSignal.timeout(35000),provider,true);
 checkProviderReply(reply);
 if(!reply.verified)throw Error('serviceError');
}
export function providerPayload(provider,type,locale,fields){
 const custom=provider==='custom'?JSON.parse(device.customInfo()||'null'):null;
 const deepseek=custom && ['https://api.deepseek.com','https://api.deepseek.com/v1'].includes(custom.base);
 const model=provider==='custom'?custom?.model:{openai:'gpt-4o-mini',gemini:'gemini-2.5-flash'}[provider];
 if(!model)throw Error('keyRequired');
 return {model,messages:[{role:'system',content:systemRules},
  {role:'user',content:JSON.stringify({type,locale,fields:modelFields(fields)})}],
  ...(provider!=='custom'||deepseek?{response_format:{type:'json_object'}}:{}),
  ...(deepseek?{max_tokens:4096,thinking:{type:'disabled'}}:{}),stream:false};
}
export async function analyseRemote(type,locale,fields,signal,provider='cloud',token=''){
 const payload={type,locale,fields};
 let reply;
 if(provider!=='cloud'){
  const data=await androidRequest(providerPayload(provider,type,locale,fields),signal,provider);
  checkProviderReply(data);
  const choice=data.choices?.[0];
  if(choice?.finish_reason==='length')throw Error('resultLength');
  if(choice?.finish_reason==='content_filter')throw Error('resultFiltered');
  if(choice?.finish_reason!=='stop')throw Error('incomplete');
  const content=choice.message?.content;
  if(typeof content!=='string'||!content.trim())throw Error('resultEmpty');
  let result;
  try{const body=content.trim();
   const fenced=/^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(body);
   result=JSON.parse(fenced?fenced[1]:body);}catch{throw Error('resultJson');}
  const issue=resultIssue(result,modelFields(fields));
  if(issue)throw Error(issue);
  const conflict=consistencyIssue(result,fields);
  if(conflict)throw Object.assign(Error(conflict),{references:sourceReferences(result,fields)});
  reply={schemaVersion:1,source:'model',promptVersion,analysedAt:new Date().toISOString(),result};
 }else if(ios||location.origin==='https://appassets.androidplatform.net'){
  reply=await androidRequest(payload,signal);
 }else{
  const response=await fetch('/api/v1/analyses',{method:'POST',credentials:'omit',redirect:'error',
   headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(payload),signal});
  try{reply=await response.json();}catch{throw Error(response.ok?'incomplete':'serviceError');}
  if(!response.ok&&!reply?.error)throw Error('serviceError');
 }
 if(reply.error){
  const {code,conflict,references}=reply.error;
  if(code==='INVALID_MODEL_RESULT'&&['riskEvidenceMismatch','riskCredentialMismatch','actionConflict','summaryTimeMismatch'].includes(conflict)){
   throw Object.assign(Error(conflict),{references});
  }
  const labels={UNAUTHORIZED:'keyRequired',MODEL_TIMEOUT:'timeout',INVALID_MODEL_RESULT:'incomplete',RATE_LIMITED:'limited',MODEL_UNAVAILABLE:'unavailable',NETWORK:'network'};
  throw Error(labels[reply.error.code]||'serviceError');
 }
 if(reply.schemaVersion!==1||reply.source!=='model'||typeof reply.promptVersion!=='string'||
   typeof reply.analysedAt!=='string'||!Number.isFinite(Date.parse(reply.analysedAt))||!validResult(reply.result,modelFields(fields)))throw Error('incomplete');
 return reply;
}
