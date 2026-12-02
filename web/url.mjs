import {parse} from './vendor/tldts.mjs';

// Provider adapters may return one of these outcomes. No adapter is called by inspection.
export function reputationResult(status='not_queried'){
 if(!['hit','not_listed','not_queried','service_failed'].includes(status))throw Error('Invalid reputation status');
 return {status};
}

export function parseAddress(raw) {
 const s = raw.trim();
 if (!/^https?:\/\/[^/\s?#]/i.test(s) || /[\s\\\u0000-\u001f\u007f]/u.test(s)) throw Error('badUrl');
 const u = new URL(s);
 return {protocol:u.protocol.slice(0,-1),userinfo:u.username || u.password ? null : '',hostname:u.hostname,port:u.port,path:u.pathname,query:u.search ? null : '',fragment:u.hash ? null : ''};
}

export function analyseAddress(raw){
 const parts=parseAddress(raw);
 const authority=raw.trim().split('://')[1].split(/[/?#]/,1)[0];
 const hostPort=authority.slice(authority.lastIndexOf('@')+1);
 const writtenHost=hostPort.replace(/:\d*$/,'');
 const suffix=parse(parts.hostname,{allowPrivateDomains:true,extractHostname:false});
 const known=suffix.isIcann||suffix.isPrivate;
 const observations=[];
 if(authority.includes('@'))observations.push('obsUserinfo');
 if(suffix.isIp){
  observations.push(parts.hostname.startsWith('[')?'obsIPv6':'obsIPv4');
  if(writtenHost.toLowerCase()!==parts.hostname)observations.push('obsNormalizedIP');
 }else if(!known)observations.push('obsUnknownSuffix');
 if(parts.hostname.split('.').some(label=>label.startsWith('xn--')))observations.push('obsIdn');
 else if(/[^\x00-\x7f]/.test(writtenHost))observations.push('obsMappedHost');
 if(suffix.isPrivate)observations.push('obsPrivate');
 if(known && suffix.subdomain?.includes('.'))observations.push('obsSubdomains');
 if(parts.port)observations.push('obsPort');
 observations.push(parts.protocol==='https'?'https':'obsHttp');
 return {
  parts:{...parts,userinfo:authority.includes('@')?null:'',port:hostPort.match(/:(\d+)$/)?.[1]||parts.port,
   registrableDomain:known?suffix.domain:null,subdomain:known?suffix.subdomain:null,
   publicSuffix:known?suffix.publicSuffix:null},
  observations,checked:['urlScope','suffixScope'],unchecked:['redirectScope','identityScope'],
  reputation:reputationResult()
 };
}
