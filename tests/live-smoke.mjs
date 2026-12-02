// Explicit opt-in. Makes three real, billable calls using only the reviewed fixtures.
import {once} from 'node:events';
import {server} from '../serve.mjs';
import {examples} from '../web/examples.mjs';
import {modelFields,validResult} from '../web/contract.mjs';

if(!process.env.DEEPSEEK_API_KEY)throw Error('Configure DEEPSEEK_API_KEY in the server environment first.');
const app=server();app.listen(0,'127.0.0.1');await once(app,'listening');
try{
 for(const x of examples('zh')){
  const res=await fetch('http://127.0.0.1:'+app.address().port+'/api/v1/analyses',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:x.type,locale:'zh',fields:x.fields})});
  const data=await res.json();
  if(!res.ok||data.source!=='model'||!validResult(data.result,modelFields(x.fields))){
   process.exitCode=1;console.log(x.id,res.status,data.error?.code||'INVALID_MODEL_RESULT');
  }else console.log(x.id,res.status,data.promptVersion,'validated');
 }
}finally{app.closeAllConnections();app.close();}
