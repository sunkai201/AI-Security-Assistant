import {parseAddress} from './url.mjs';
import {config} from './copy.mjs';
import {examples} from './examples.mjs';
export const modes = {sms:['smsText'],email:['sender','subject','body'],url:['address'],general:['text']};
export function errors(type,fields) {
 const keys=modes[type], empty=keys.every(k=>!fields[k]?.trim()), issues={};
 if(type==='email' && typeof fields.attachmentInfo==='string' && [...fields.attachmentInfo].length>config.limit)issues.attachmentInfo='long';
 for (const k of keys) {
  const value=fields[k] || '';
  if (!value.trim()) issues[k]=empty?'blank':'required';
  else if ([...value].length>config.limit) issues[k]='long';
  else if (type==='url') {try { parseAddress(value); } catch { issues[k]='badUrl'; }}
 }
 return issues;
}
export {validResult} from './contract.mjs';
export function matchExample(lang,type,fields) {
 if(fields.attachmentInfo?.trim())return undefined;
 return examples(lang).find(x=>x.type===type && modes[type].every(k=>x.fields[k]===fields[k]));
}
