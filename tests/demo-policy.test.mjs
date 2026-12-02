import test from 'node:test';
import assert from 'node:assert/strict';
import {examples} from '../web/examples.mjs';
import {acceptableResult} from '../server/result-policy.mjs';

test('both languages pass and old saved notice keeps its original summary',()=>{
 for(const lang of ['zh','en']){
  for(const x of examples(lang))assert.ok(acceptableResult(x.result,x.fields));
  assert.ok(!examples(lang,1)[1].result.summary.includes('17:00'));
  assert.ok(examples(lang)[1].result.summary.includes('17:00'));
 }
});
test('a notice warning against disclosure is not treated as a request for credentials',()=>{
 const notice=examples('zh')[1];
 assert.ok(acceptableResult(notice.result,{smsText:notice.fields.smsText+'请勿提供密码。'}));
});
test('literal redemption link stays attached to the request in evidence and actions',()=>{
 const link='http://rewards.example/r?ref=demo';
 const fields={smsText:'请在本月内点击 '+link+' 领取礼品。'};
 const result={risk:'clear',signals:[{quote:link}],steps:['通过独立渠道核实短信中提供的链接。'],todos:[],deadlines:[],summary:'礼品通知。'};
 assert.ok(acceptableResult(result,fields));
 assert.equal(acceptableResult({...result,steps:['点击 '+link+' 领取礼品。']},fields),false);
 assert.equal(acceptableResult({...result,steps:['登录对方提供的网址。']},fields),false);
 assert.equal(acceptableResult(result,{smsText:'会员提醒。'+link}),false);
});
test('colloquial link request preserves a bare hostname and path as quoted evidence',()=>{
 const link='gift.campus.example/a-7';
 const fields={smsText:'校友活动提醒，戳 '+link+' 领取体验券，另有详情。'};
 const result={...examples('zh')[2].result,risk:'clear',signals:[{quote:link,why:'要求通过消息内地址领取。'}],steps:['从惯用渠道核实。'],todos:[],deadlines:[]};
 assert.ok(acceptableResult(result,fields));
 assert.equal(acceptableResult({...result,steps:['戳 '+link+' 领取。']},fields),false);
 assert.equal(acceptableResult({...result,signals:[{quote:'校友活动提醒',why:'标题'}]},fields),false);
 assert.equal(acceptableResult(result,{smsText:'请勿戳 '+link+' 领取。'}),false);
 assert.equal(acceptableResult(result,{smsText:'资料所列域名为 '+link+'。'}),false);
});
