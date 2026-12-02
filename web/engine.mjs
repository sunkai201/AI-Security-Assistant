// Local text processing uses source excerpts; no model or network dependency.
export function extractFacts(text){
 const sentences=text.split(/(?<=[。！？!?])|(?<=\.)\s+|\n+/u).map(x=>x.trim()).filter(Boolean);
 const timed=sentences.filter(s=>/\d{1,2}[:点时]\d{0,2}|截止|deadline|by Friday/i.test(s));
 return {summary:sentences.slice(0,2).join(' '),points:[...new Set(timed)]};
}
export function riskProfile(result){
 const evidence=result.signals.map(s=>s.quote).join(' ');
 let category='unknown';
 if(result.risk==='noClear')category='safeIndicators';
 if(result.risk==='clear'){
  category='suspicious';
  if(/验证码|password|密码|verification code/i.test(evidence))category='phishing';
  else if(/转账|缴纳手续费|upfront fee|processing fee/i.test(evidence))category='scam';
 }
 return {category,conclusion:result.conclusion,level:result.risk,evidence:result.signals,indicators:result.risk==='noClear'?[]:result.signals.map(s=>s.quote),
  verification:result.steps,uncertainty:result.unchecked,limitations:result.unchecked};
}

export function inspectText(fields,locale){
 const t=(zh,en)=>locale==='en'?en:zh;
 const text=Object.values(fields).join('\n');
 const quote=text.match(/提供密码和验证码|提供验证码|缴纳手续费|pay a processing fee|provide your password and verification code/i)?.[0];
 const uncertain=t('有限的本地规则不能验证发送者或消息真实性。','Limited on-device rules cannot verify the sender or authenticity.');
 return {risk:'review',conclusion:quote?t('文字包含需要核实的请求。','The text contains a request worth verifying.'):uncertain,
  signals:quote?[{quote,why:t('命中本地费用或凭据用语；请结合上下文阅读。','A fee or credential phrase matched. Check its context.')}]:[],
  checked:[t('设备端文字规则','On-device text rules')],unchecked:[uncertain],steps:[t('独立联系所称机构核实。','Contact the claimed organisation independently.')],
  summary:extractFacts(text).summary,deadlines:[],todos:[]};
}
