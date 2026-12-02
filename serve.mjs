import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash,timingSafeEqual} from 'node:crypto';
import {createAnalysis} from './server/analysis.mjs';
const assets=new Set(['index.html','app.mjs','copy.mjs','core.mjs','examples.mjs','url.mjs','history.mjs','demo.mjs','style.css']);
assets.add('contract.mjs');assets.add('api.mjs');assets.add('vendor/tldts.mjs');
for(const name of ['analysis-rules.mjs','result-policy.mjs','engine.mjs','native.mjs'])assets.add(name);
export function server(env=process.env,options){
 const analyse=createAnalysis(env,options);
 const secret=env.GATEWAY_ACCESS_TOKEN;
 if(env.PUBLIC_ORIGIN&&!secret)throw Error('PUBLIC_ORIGIN requires GATEWAY_ACCESS_TOKEN');
 if(env.PUBLIC_ORIGIN && (new URL(env.PUBLIC_ORIGIN).protocol!=='https:' || new URL(env.PUBLIC_ORIGIN).origin!==env.PUBLIC_ORIGIN))throw Error('PUBLIC_ORIGIN must be an exact HTTPS origin');
 const digest=s=>createHash('sha256').update(s).digest();
 return createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  if(req.url==='/api/v1/analyses'){
   const origin=req.headers.origin,host=req.headers.host||'';
   const local=/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
   const publicOrigin=env.PUBLIC_ORIGIN;
   if(!(local||publicOrigin&&host===new URL(publicOrigin).host) ||
      origin && !(origin==='https://appassets.androidplatform.net'||origin===publicOrigin||local&&origin==='http://'+host)){
    res.writeHead(403).end();return;
   }
   if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
   if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}).end();return;}
   if(req.method!=='POST'){res.writeHead(405,{Allow:'POST, OPTIONS'}).end();return;}
   if(secret&&!timingSafeEqual(digest(req.headers.authorization||''),digest('Bearer '+secret))){
    res.writeHead(401,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:{code:'UNAUTHORIZED'}}));return;
   }
   await analyse(req,res);return;
  }
  const name=req.url.split('?')[0].slice(1)||'index.html';
  if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
  try{
   const data=await readFile(new URL('./web/'+name,import.meta.url));
   const type=name.endsWith('.mjs')?'text/javascript':name.endsWith('.css')?'text/css':'text/html';
   res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"}).end(data);
  }catch{res.writeHead(500).end();}
 });
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.argv[2]||4173);
 server().listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'));
}
