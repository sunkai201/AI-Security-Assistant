import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {errors,matchExample} from '../web/core.mjs';
import {server} from '../serve.mjs';
import {extractFacts,inspectText,riskProfile} from '../web/engine.mjs';
import {examples} from '../web/examples.mjs';
import {analyseRemote,verifyProvider} from '../web/api.mjs';
import {changeStore,readStore} from '../web/history.mjs';

test('local processing preserves dates and separates excerpts from unverified risk',()=>{
 const x=examples('zh')[1];
 assert.ok(extractFacts(x.fields.smsText).points.some(p=>p.includes('17:00')));
 const result=inspectText({smsText:'请勿提供验证码。'},'zh');
 assert.equal(riskProfile(result).category,'unknown');
 assert.ok(result.unchecked.length);assert.ok(result.signals.length);
});
test('attachment descriptions are optional bounded text and invalidate an exact demo match',()=>{
 const m=examples('zh')[2];
 assert.deepEqual(errors('email',m.fields),{});
 assert.equal(matchExample('zh','email',{...m.fields,attachmentInfo:'notice.pdf'}),undefined);
 assert.equal(errors('email',{...m.fields,attachmentInfo:'a'.repeat(5001)}).attachmentInfo,'long');
});
test('BYOK adapter sends a redacted user message by native transport only; validates both providers and refuses malformed output',async()=>{
 const x=examples('en')[0],calls=[];
 const bridge={postMessage(raw){
  const m=JSON.parse(raw);calls.push(m);
  queueMicrotask(()=>bridge.onmessage({data:JSON.stringify({id:m.id,...(m.verify?{verified:true}:{choices:[{finish_reason:'stop',message:{content:JSON.stringify(x.result)}}]})})}));
 }};
 globalThis.window={campusAnalysis:bridge};
 try{
  for(const p of ['openai','gemini']){
   await verifyProvider(p);
   const ans=await analyseRemote('sms','en',{smsText:x.fields.smsText+' sender@college.example'},new AbortController().signal,p);
   assert.deepEqual(ans.result,x.result);
   const m=calls.at(-1);
   assert.equal(m.provider,p);assert.equal(m.payload.messages[1].role,'user');
   assert.ok(!m.payload.messages[1].content.includes('sender@college.example'));
   assert.equal(m.payload.apiKey,undefined);
  }
  bridge.postMessage=raw=>queueMicrotask(()=>bridge.onmessage({data:JSON.stringify({id:JSON.parse(raw).id,choices:[]})}));
  await assert.rejects(analyseRemote('sms','en',x.fields,new AbortController().signal,'openai'),/incomplete/);
 }finally{delete globalThis.window;}
});
test('gateway public configuration fails closed and rejects missing/wrong credentials before analysis',async t=>{
 assert.throws(()=>server({PUBLIC_ORIGIN:'https://assistant.example'}),/requires/);
 const app=server({GATEWAY_ACCESS_TOKEN:'fixture-access'});app.listen(0,'127.0.0.1');await once(app,'listening');
 t.after(()=>{app.closeAllConnections();app.close();});
 for(const [token,expected] of [['',401],['incorrect',401],['fixture-access',422]]){
  const r=await fetch('http://127.0.0.1:'+app.address().port+'/api/v1/analyses',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  assert.equal(r.status,expected);
 }
});
test('local history stores only user-selected metadata and can be emptied',()=>{
 let bytes=null;const store={getItem:()=>bytes,setItem:(_,v)=>bytes=v};
 changeStore(store,s=>{s.enabled=true;s.rows.push({id:'fixture',at:'2026-12-01T00:00:00Z',type:'sms',risk:'review',version:4});});
 assert.equal(readStore(store).rows.length,1);
 changeStore(store,s=>{s.rows=[];});assert.deepEqual(readStore(store),{enabled:true,rows:[]});
});
