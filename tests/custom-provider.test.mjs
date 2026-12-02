import test from 'node:test';
import assert from 'node:assert/strict';
import {examples} from '../web/examples.mjs';

test('custom chat sends one compatible request and surfaces actionable failure codes',async()=>{
 let base='https://fictional.example';
 globalThis.CampusDevice={customInfo:()=>JSON.stringify({base,model:'fictional-model'})};
 const {analyseRemote,verifyProvider}=await import('../web/api.mjs');
 const fixture=examples('en')[1];
 let reply,calls=0;
 const bridge={postMessage(raw){
  const request=JSON.parse(raw);
  calls++;
  if(!request.verify){
   assert.equal(request.payload.model,'fictional-model');
   if(base==='https://api.deepseek.com'){
    assert.deepEqual(request.payload.response_format,{type:'json_object'});
    assert.equal(request.payload.thinking.type,'disabled');
   }else assert.equal(request.payload.response_format,undefined);
  }
  queueMicrotask(()=>bridge.onmessage({data:JSON.stringify({...reply,id:request.id})}));
 }};
 globalThis.window={campusAnalysis:bridge};
 const analyse=()=>analyseRemote('sms','en',fixture.fields,new AbortController().signal,'custom');
 try{
  const fence=String.fromCharCode(96).repeat(3);
  reply={choices:[{finish_reason:'stop',message:{content:[fence+'json',JSON.stringify(fixture.result),fence].join('\n')}}]};
  assert.deepEqual((await analyse()).result,fixture.result);
  assert.equal(calls,1);
  for(const [code,message] of Object.entries({BILLING:'billing',KEY_REQUIRED:'keyRequired',ENDPOINT_MODEL:'endpointModel',FORBIDDEN:'forbidden',RATE_LIMITED:'limited',INVALID_REQUEST:'invalidRequest',MODEL_UNAVAILABLE:'unavailable'})){
   reply={error:{code}};
   await assert.rejects(analyse(),{message});
   await assert.rejects(verifyProvider('custom'),{message});
  }
  reply={choices:[{finish_reason:'stop',message:{content:'{}'}}]};
  await assert.rejects(analyse(),{message:'resultFields'});
  base='https://api.deepseek.com';
  const fields={smsText:'虚构会员提醒：请在本月内兑换权益，请独立核实。'};
  const result={risk:'review',conclusion:'兑换通知需要核实。',signals:[],checked:['短信内容'],unchecked:['发送者身份'],steps:['避免点击短信中的兑换链接。'],summary:'通知要求本月内兑换权益。',deadlines:[{raw:'本月内',time:null,uncertainty:'缺少发送日期。'}],todos:[]};
  const check=()=>analyseRemote('sms','zh',fields,new AbortController().signal,'custom');
  const answer=(content,finish_reason='stop')=>({choices:[{message:{content},finish_reason}]});
  reply=answer(JSON.stringify(result));assert.deepEqual((await check()).result,result);
  for(const [response,message] of [
   [answer('','length'),'resultLength'],[answer('  '),'resultEmpty'],[answer('oops'),'resultJson'],
   [answer(JSON.stringify({...result,signals:[{quote:'短信没有这些字',why:'虚构测试'}]})),'resultQuotes'],
   [answer(JSON.stringify({...result,steps:['避免点击链接并提交验证码。']})),'actionConflict']
  ]){
   reply=response;await assert.rejects(check(),{message});
  }
 }finally{delete globalThis.window;delete globalThis.CampusDevice;}
});
