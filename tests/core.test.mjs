import {parseAddress} from '../web/url.mjs';
import {readStore,changeStore} from '../web/history.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {examples} from '../web/examples.mjs';
import {words,categories,config} from '../web/copy.mjs';
import {validResult,errors,matchExample} from '../web/core.mjs';
test('bilingual catalogue, provenance, enums and exact matching',()=>{
 for(const pair of Object.values(words))assert.ok(pair.length===2&&pair.every(s=>s.trim()));
 for(const lang of ['zh','en']){
 const xs=examples(lang);assert.deepEqual(new Set(xs.map(x=>x.result.risk)),new Set(Object.keys(categories)));
 for(const x of xs){assert.ok(validResult(x.result,x.fields));assert.equal(matchExample(lang,x.type,x.fields).id,x.id);
 assert.equal(matchExample(lang,x.type,{...x.fields,[Object.keys(x.fields)[0]]:'changed'}),undefined);
 for(const k of Object.keys(x.result))assert.ok(!validResult({...x.result,[k]:undefined},x.fields));
 assert.ok(!validResult({...x.result,risk:'other'},x.fields));
 assert.ok(!validResult({...x.result,signals:[{quote:'invented',why:'reason'}]},x.fields));}
 }
});
test('URL authority, credentials, port, path, search and fragment',()=>{
 assert.equal(parseAddress('https://school.example@verify.example/').hostname,'verify.example');
 assert.deepEqual(parseAddress('https://user:secret@verify.example:8443/a?token=x#y'),{protocol:'https',userinfo:null,hostname:'verify.example',port:'8443',path:'/a',query:null,fragment:null});
 for(const s of ['invalid','https:///foo','https://a.example https://b.example','javascript:alert(1)','https://a.example:99999'])assert.equal(errors('url',{address:s}).address,'badUrl');
});
test('required, length in Unicode code points and no truncation',()=>{
 assert.equal(errors('sms',{}).smsText,'blank');assert.equal(errors('email',{sender:'office@campus.example'}).body,'required');
 const s='🙂'.repeat(config.limit);assert.deepEqual(errors('sms',{smsText:s}),{});assert.equal(errors('sms',{smsText:s+'x'}).smsText,'long');
});
test('preference does not create records; failed atomic write keeps old data',()=>{
 let value=null;const store={getItem:()=>value,setItem:(_,s)=>value=s};
 assert.deepEqual(readStore(store),{enabled:false,rows:[]});assert.equal(value,null);
 changeStore(store,s=>s.enabled=true);assert.deepEqual(readStore(store),{enabled:true,rows:[]});
 store.setItem=()=>{throw Error()};assert.throws(()=>changeStore(store,s=>s.enabled=false));assert.equal(readStore(store).enabled,true);
});
