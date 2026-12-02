import {config} from './copy.mjs';
export function demoRequest(example,fault='') {
 return new Promise((resolve,reject)=>setTimeout(()=>{
  if (fault==='network') reject(Error('network'));
  else resolve(fault==='incomplete'?{}:example?.result);
 },fault==='timeout'?config.timeout+100:config.delay));
}
