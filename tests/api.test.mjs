import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {server} from '../serve.mjs';
import {examples} from '../web/examples.mjs';
import {modelFields} from '../web/contract.mjs';
import {promptVersion,systemRules} from '../server/rules.mjs';
import {mockUpstream} from './upstream.mjs';

async function setup(t,options={},env={DEEPSEEK_API_KEY:'test-only'}){
 const peer=await mockUpstream();
 const app=server(env,{endpoint:peer.endpoint,...options});
 app.listen(0,'127.0.0.1');await once(app,'listening');
 t.after(()=>{app.closeAllConnections();app.close();peer.close();});
 const post=(input,opts={})=>fetch('http://127.0.0.1:'+app.address().port+'/api/v1/analyses',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),...opts});
 return {state:peer.state,post};
}
const input=x=>({type:x.type,fields:x.fields,locale:'zh'});
const sample=examples('zh')[0];
test('three approved examples pass through HTTP and provider adapter; rules, data and source are separate',async t=>{
 const {state,post}=await setup(t);
 for(const x of examples('zh')){
  const res=await post(input(x));assert.equal(res.status,200);
  const data=await res.json();assert.equal(data.promptVersion,promptVersion);assert.equal(data.source,'model');assert.deepEqual(data.result,x.result);
  const call=state.calls.at(-1);assert.deepEqual(call.messages[0],{role:'system',content:systemRules});
  assert.deepEqual(JSON.parse(call.messages[1].content),{type:x.type,locale:'zh',fields:modelFields(x.fields)});
  assert.equal(call.messages[1].role,'user');assert.equal(call.tools,undefined);
 }
});
test('unavailable, invalid upstream JSON, false quotes and upstream failure omit result',async t=>{
 const {state,post}=await setup(t);
 for(const [fault,code] of [['invalid','INVALID_MODEL_RESULT'],['quote','INVALID_MODEL_RESULT'],['error','MODEL_ERROR']]){
  state.fault=fault;const r=await post(input(sample));assert.equal(r.status,502);
  const body=await r.json();assert.equal(body.result,undefined);assert.equal(body.error.code,code);
 }
 const missing=await setup(t,{},{});assert.equal((await missing.post(input(sample))).status,503);assert.equal(missing.state.calls.length,0);
});
test('bad types, extra fields, URL, field length and body size rejected before provider call',async t=>{
 const {state,post}=await setup(t);
 for(const v of [{...input(sample),type:'url'},{...input(sample),fields:{smsText:32}},
  {...input(sample),fields:{smsText:'a',system:'injected'}},{...input(sample),fields:{smsText:'x'.repeat(5001)}}]){
  assert.equal((await post(v)).status,422);
 }
 assert.equal((await post({large:'x'.repeat(100000)})).status,413);
 assert.equal((await post(input(sample),{headers:{Origin:'https://elsewhere.example','Content-Type':'application/json'}})).status,403);
 assert.equal(state.calls.length,0);
});
test('rate limit, timeout and cancellation free upstream connection',async t=>{
 const a=await setup(t,{rate:1});await a.post(input(sample));assert.equal((await a.post(input(sample))).status,429);
 const b=await setup(t,{timeoutMs:150});b.state.fault='hang';
 const response=await b.post(input(sample));assert.equal(response.status,504);assert.equal((await response.json()).error.code,'MODEL_TIMEOUT');
 const c=await setup(t,{concurrency:1});c.state.fault='hang';
 const controller=new AbortController();const pending=c.post(input(sample),{signal:controller.signal});
 for(let i=0;i<100&&!c.state.calls.length;i++)await sleep(10);
 assert.equal(c.state.calls.length,1);assert.equal((await c.post(input(sample))).status,429);
 controller.abort();await assert.rejects(pending);
 for(let i=0;i<100&&!c.state.closed;i++)await sleep(10);
 assert.ok(c.state.closed);c.state.fault=null;assert.equal((await c.post(input(sample))).status,200);
});
