// This schema is shared by the provider prompt, the API and the result view.
const text = {type:'string', minLength:1, maxLength:1200};
const snippet = {...text,maxLength:160};
const record = properties => ({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const list = (items,minItems=0) => ({type:'array',items,minItems,maxItems:20});
export const resultSchema = record({
 risk:{enum:['clear','review','noClear']}, conclusion:text,
 signals:list(record({quote:snippet,why:text})), checked:list(text,1), unchecked:list(text,1),
 steps:list(text,1), summary:text,
 deadlines:list(record({raw:snippet,time:{anyOf:[text,{type:'null'}]},uncertainty:text})),
 todos:list(record({text,basis:snippet,verify:{type:'boolean'}}))
});

function conforms(value,rule){
 if(rule.enum)return rule.enum.includes(value);
 if(rule.anyOf)return rule.anyOf.some(r=>conforms(value,r));
 switch(rule.type){
  case 'null':return value===null;
  case 'boolean':return typeof value==='boolean';
  case 'string':return typeof value==='string' && !!value.trim() && [...value].length<=rule.maxLength;
  case 'array':return Array.isArray(value) && value.length>=rule.minItems && value.length<=rule.maxItems && value.every(x=>conforms(x,rule.items));
  case 'object':return !!value && typeof value==='object' && !Array.isArray(value) &&
   Object.keys(value).length===rule.required.length && rule.required.every(k=>Object.hasOwn(value,k)&&conforms(value[k],rule.properties[k]));
  default:return false;
 }
}
export function resultIssue(result,fields){
 if(!conforms(result,resultSchema))return 'resultFields';
 const quoted=q=>Object.values(fields).some(value=>value.includes(q));
 return result.signals.every(s=>quoted(s.quote)) && result.deadlines.every(d=>quoted(d.raw)) && result.todos.every(t=>quoted(t.basis)) ? null : 'resultQuotes';
}
export function validResult(result,fields){
 return resultIssue(result,fields)===null;
}

export function modelFields(fields){
 const mask=value=>value
  .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[email]')
  .replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g,'[phone]')
  .replace(/((?:验证码|密码|verification code|password|OTP)\s*[:：=]\s*)[^\s，。；,;]+/gi,'$1[redacted]');
 return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,mask(v)]));
}

// Positions use the same UTF-16 offsets as input.setSelectionRange. Return
// positions only for quotations found verbatim in both model and original data.
export function sourceReferences(result,fields){
 if(!validResult(result,modelFields(fields)))return [];
 const references=[];
 for(const {quote} of result.signals){
  for(const [field,text] of Object.entries(fields)){
   const start=text.indexOf(quote);
   if(start<0)continue;
   if(!references.some(r=>r.field===field&&r.start===start&&r.end===start+quote.length)){
    references.push({field,start,end:start+quote.length});
   }
   break;
  }
 }
 return references;
}
