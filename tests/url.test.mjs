import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseAddress,reputationResult} from '../web/url.mjs';

test('multi-label, private, wildcard and exception suffix rules',()=>{
 for(const [host,domain,sub] of [
  ['a.b.example.co.uk','example.co.uk','a.b'],
  ['docs.user.github.io','user.github.io','docs'],
  ['x.a.b.ck','a.b.ck','x'],['docs.www.ck','www.ck','docs']
 ]){
  const {parts}=analyseAddress('https://'+host);
  assert.equal(parts.registrableDomain,domain);assert.equal(parts.subdomain,sub);
 }
 assert.equal(analyseAddress('https://co.uk').parts.registrableDomain,null);
 assert.equal(analyseAddress('https://x.unknownexample').parts.registrableDomain,null);
});
test('IP forms, IDN and Unicode mapping',()=>{
 for(const [host,expected,observation] of [
  ['0x7f000001','127.0.0.1','obsNormalizedIP'],['[2001:db8::1]','[2001:db8::1]','obsIPv6'],
  ['bücher.de','xn--bcher-kva.de','obsIdn'],['xn--bcher-kva.de','xn--bcher-kva.de','obsIdn'],
  ['ｅxample.com','example.com','obsMappedHost']
 ]){
  const report=analyseAddress('https://'+host);
  assert.equal(report.parts.hostname,expected);assert.ok(report.observations.includes(observation));
 }
});
test('masked components, explicit default port and unresolved destination',()=>{
 const r=analyseAddress('https://school.example:private-pass@verify.example:443/a?token=private-token#private-fragment');
 assert.equal(r.parts.hostname,'verify.example');assert.equal(r.parts.port,'443');assert.equal(r.parts.path,'/a');
 assert.ok(r.observations.includes('obsUserinfo'));assert.ok(!JSON.stringify(r).includes('private-'));
 assert.ok(r.unchecked.includes('redirectScope'));assert.equal(r.reputation.status,'not_queried');
});
test('four distinct provider outcomes; unknown states rejected',()=>{
 for(const status of ['hit','not_listed','not_queried','service_failed'])assert.deepEqual(reputationResult(status),{status});
 assert.throws(()=>reputationResult('safe'));
});
