const bridge=globalThis.webkit?.messageHandlers?.assistant;
export const ios=bridge ? message=>bridge.postMessage(message) : null;
export const device=globalThis.CampusDevice || (ios && {
 readHistory:()=>window.initialHistory??null,
 editCredential:(provider,english)=>ios({action:'credential',provider,english}),
 removeCredential:provider=>ios({action:'deleteKey',provider}),
 clearLocal:async()=>{await ios({action:'clear'});window.initialHistory=null;},
 takeShared:()=>ios({action:'share'})
});
export async function nativeAppleRequest(payload,signal,provider,verify){
 const id=crypto.randomUUID();
 signal.throwIfAborted();
 const abort=()=>{ios({action:'cancel',id}).catch(()=>{});};
 signal.addEventListener('abort',abort,{once:true});
 try{return await ios({action:'request',payload,id,provider,verify});}
 finally{signal.removeEventListener('abort',abort);}
}
