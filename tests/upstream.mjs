import {createServer} from 'node:http';
import {once} from 'node:events';
import {examples} from '../web/examples.mjs';
import {modelFields} from '../web/contract.mjs';

// Test-only HTTP peer. Production code never imports fixture responses.
export async function mockUpstream(){
 const state={calls:[],fault:null,closed:false};
 const http=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  const request=JSON.parse(body);state.calls.push(request);
  const input=JSON.parse(request.messages[1].content);
  const ex=examples(input.locale).find(x=>x.type===input.type &&
   Object.entries(modelFields(x.fields)).every(([k,v])=>input.fields[k]===v));
  if(state.fault==='hang'){res.once('close',()=>{state.closed=true;});return;}
  if(state.fault==='error'){res.writeHead(500).end('upstream detail');return;}
  const result=structuredClone(state.resultOverride??ex?.result??{});
  if(state.fault==='quote')result.signals=[{quote:'invented quote',why:'invented'}];
  const content=state.fault==='invalid'?'not JSON':JSON.stringify(result);
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content}}]}));
 });
 http.listen(0,'127.0.0.1');await once(http,'listening');
 return {state,endpoint:'http://127.0.0.1:'+http.address().port+'/chat/completions',
 close(){http.closeAllConnections();http.close();}};
}
