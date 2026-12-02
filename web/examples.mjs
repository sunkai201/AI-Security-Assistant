// Version 1 is immutable. Saved references resolve against this catalogue.
export function examples(lang,version=3) {
 const t = (zh,en) => lang === 'en' ? en : zh;
 const independent = t('从你平时使用的学校门户找到相关部门，独立询问。','Find the department through your usual campus portal and ask independently.');
 const identity = t('发送者身份、通知真实性均未验证。','The sender’s identity and the authenticity of the notice are unverified.');
 const fee = t('缴纳手续费','pay a processing fee');
 const secrets = t('提供密码和验证码','provide your password and verification code');
 const registration = t('2026年12月8日 17:00','8 December 2026 at 17:00');
 const event = t('2026年12月10日 14:00','10 December 2026 at 14:00');
 const request = t('周五前完成','finish by Friday');
 const club = t('读书分享会','Reading circle');
 return [
 {id:'aid-fee',type:'sms',title:t('资助办理短信','Financial aid message'),fields:{smsText:t('【学校资助部门】领取助学金须先缴纳手续费，并提供密码和验证码。','[Campus financial aid office] To receive your grant, pay a processing fee and provide your password and verification code.')},
 result:{risk:'clear',conclusion:t('这条自称学校资助部门发来的短信同时索要费用和账户凭据。','A message claiming to be from campus financial aid requests money and account credentials.'),
 signals:[{quote:fee,why:t('把预付费用作为领取资助的条件。','Payment is presented as a condition for receiving aid.')},{quote:secrets,why:t('索要可用于进入账户的凭据。','The sender asks for credentials that could grant account access.')}],
 checked:[t('短信中的付款条件与凭据请求。','Payment conditions and credential requests in the text.')],unchecked:[identity],steps:[t('暂停付款，保留密码与验证码。','Pause payment and keep your credentials private.'),independent],summary:t('对方自称办理助学金，要求先付费并提供账户凭据。','The sender claims to handle grants and requests an upfront fee and credentials.'),deadlines:[],todos:[{text:independent,basis:fee,verify:true}]}},
 {id:'reading-circle',type:'sms',title:club,fields:{smsText:t('读书分享会通知：请于2026年12月8日 17:00前报名。活动时间为2026年12月10日 14:00，地点为校园阅读室。','Reading circle notice: register by 8 December 2026 at 17:00. The event is on 10 December 2026 at 14:00 in the campus reading room.')},
 result:{risk:'noClear',conclusion:t('通知列出了报名和活动安排，文本中未见索款或索取凭据的要求。','The notice gives registration and event details with no visible request for payment or credentials.'),
 signals:[{quote:club,why:t('原文描述一项阅读活动。','The text describes a reading event.')}],steps:[t('从校园活动公告独立确认时间和地点。','Confirm the time and venue independently through campus event listings.')],checked:[t('活动安排与原文要求。','Event details and requests in the text.')],unchecked:[identity],summary:version===1?t('校园阅读室将举办读书分享会，需提前报名。','The campus reading room will host a reading circle with advance registration.'):t(`校园阅读室读书分享会，报名截止 ${registration}，活动时间 ${event}。`,`Campus reading room reading circle: register by ${registration}. Event: ${event}.`),
 deadlines:[{raw:registration,time:'2026-12-08 17:00',uncertainty:t('报名截止，原文未注明时区。','Registration deadline. No time zone stated.')}],todos:[{text:t('如计划参加，记下报名截止时间。','Note the registration deadline if you plan to attend.'),basis:registration,verify:false},{text:t('记下活动时间。','Note the event time.'),basis:event,verify:false}]}},
 {id:'application-mail',type:'email',title:t('申请补材料邮件','Application follow-up email'),fields:{sender:'office@campus.example',subject:t('申请材料提醒','Application materials reminder'),body:t('你的申请需补材料，周五前完成，详情见附件。','Your application needs additional materials. Please finish by Friday. See the attachment for details.')},
 result:{risk:'review',conclusion:t('缺少附件和发送日期，尚无法确定材料要求及具体期限。','The missing attachment and sending date leave the requirements and deadline unclear.'),
 signals:[{quote:t('详情见附件','See the attachment'),why:t('当前输入没有提供附件。','The input does not include an attachment.')}],checked:[t('输入的发件地址、主题与正文。','The supplied sender address, subject and body.')],unchecked:[identity,t('附件内容及原始发送日期。','Attachment contents and original sending date.')],steps:[independent],summary:t('邮件称申请需补材料，具体要求在未提供的附件中。','The email requests additional materials and refers to an unavailable attachment.'),
 deadlines:[{raw:request,time:null,uncertainty:t('缺少发送日期。','The sending date is missing.')}],todos:[{text:t('独立确认材料清单和截止日期。','Independently confirm the materials list and deadline.'),basis:request,verify:true}]}}
 ];
}
