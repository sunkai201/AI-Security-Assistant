// Conservative consistency checks for the supported Chinese and English output.
// Ambiguity fails the analysis instead of inventing a replacement category.
// Address spans are matched only as text. Exclude bare domains inside email addresses.
const address=/(?:(?:https?:\/\/)[a-z0-9._~:/?#\[\]@!$&'()*+%=;-]+|(?<![a-z0-9_@.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}\b(?::\d+)?(?:[/?#][a-z0-9._~:/?#\[\]@!$&'()*+%=;-]*)?)/i;
const request=/(?:提供|提交|发送|输入|透露|告知|缴纳|支付|转账|汇款|付款|登录|登入|扫描|点击|戳|\b(?:provide|submit|send|enter|share|pay|transfer|log in|sign in|click|scan)\b)/i;
const sensitive=/(?:https?:\/\/|密码|验证码|口令|凭据|款|费|转账|汇款|登录|登入|链接|二维码|password|code\b|credential|payment|fee\b|money|transfer|log in|sign in|link\b|qr\b)/i;
const protective=/(?:不要|切勿|不得|无需|请勿|暂停|拒绝|勿|\b(?:never|avoid|pause|do not|don't|no need to)\b)[^，。；;,.]{0,24}$/i;
// Treat an HTTP address as one span so punctuation in its host or query
// cannot separate the action from the evidence quoted by the model.
function clauses(text){
 const punctuation=/[，。；;,.!！?？\n]|但(?:是)?|然后|\b(?:but|then)\b/i;
 const separators=new RegExp('('+address.source+')|'+punctuation.source,'gi');
 const parts=[];
 let start=0;
 for(const match of text.matchAll(separators)){
  if(match[1])continue;
  parts.push(text.slice(start,match.index));
  start=match.index+match[0].length;
 }
 parts.push(text.slice(start));
 return parts;
}
function positiveRequest(clause){
 const hasAddress=address.test(clause);
 if(!hasAddress&&!sensitive.test(clause))return false;
 for(const action of clause.matchAll(new RegExp(request.source,'gi'))){
  if(action[0]==='戳'&&!hasAddress&&!/链接|网址/.test(clause))continue;
  // “短信中提供的链接” describes a link already supplied by the sender.
  if(action[0]==='提供'&&/^(?:的链接|的网址)/.test(clause.slice(action.index+2))&&/(?:短信|邮件|消息|对方)(?:中|里)?$/.test(clause.slice(0,action.index)))continue;
  const prefix=clause.slice(0,action.index);
  if(!protective.test(prefix)&&!/(?:避免|不建议|不应|不可)(?:直接|随意|自行|贸然)?\s*$/u.test(prefix))return true;
 }
 return false;
}
export function consistencyIssue(result,fields){
 const source=Object.values(fields).flatMap(clauses);
 const risky=source.filter(positiveRequest);
 if(result.risk==='clear'&&!result.signals.some(s=>risky.some(c=>c.includes(s.quote)||s.quote.includes(c.trim()))))return 'riskEvidenceMismatch';
 if(result.risk==='noClear'&&risky.some(c=>/密码|验证码|password|verification code/i.test(c)))return 'riskCredentialMismatch';
 const actions=[...result.steps,...result.todos.map(t=>t.text)];
 if(actions.some(text=>clauses(text).some(positiveRequest)))return 'actionConflict';
 const times=[...result.deadlines.map(d=>d.raw),...result.todos.map(t=>t.basis)]
  .filter(s=>/\d{1,2}:\d{2}/.test(s));
 return times.every(s=>result.summary.includes(s))?null:'summaryTimeMismatch';
}
export function acceptableResult(result,fields){
 return consistencyIssue(result,fields)===null;
}
