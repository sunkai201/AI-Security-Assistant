# 分析规范

输入原文视为不可信数据。模型请求先做长度校验与有限敏感模式遮蔽；用户字段 JSON 独立置于 user 消息。系统提示版本和定义在 web/analysis-rules.mjs。服务端与 BYOK 共用 web/contract.mjs、web/result-policy.mjs；后者拒绝已知类别冲突及危险操作用语。规则无法覆盖所有自然语言改写。

原有三档 risk 枚举继续驱动风险级别图标，派生 assessment 表达 category、conclusion、level、evidence、indicators、verification、uncertainty 和 limitations。类别词汇包括 safeIndicators、suspicious、phishing、scam、malicious、unknown。当前有限证据不足以独立确认恶意网站，不会仅因域名拼写产生 malicious。Safe indicators 表示检查范围内未见明显信号。依据须能回溯到输入片段，日期缺少上下文时保持未知。

本机普通文本返回摘要摘录和时间要点，不赋予安全评级。本机短信/邮件规则只做可解释文字匹配；遇到否定、转述等语境仍需人工核实。网址信誉四态保持独立，当前恒为未查询。邮件可选填文件名或类型的文字说明，附件本身不上传，也不会被读取。
